package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/joho/godotenv"
	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
)

func TestD53AdminRoleLockHeroAndLookbookSearch(t *testing.T) {
	_ = godotenv.Load("../../.env")
	cfg := config.Load()
	if os.Getenv("DATABASE_URL") == "" && cfg.DatabaseURL == "" {
		cfg.DatabaseURL = "postgres://postgres:postgres@localhost:5432/pumve_db?sslmode=disable"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	pool, err := database.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		t.Fatalf("connect pumve_db: %v", err)
	}
	t.Cleanup(func() { pool.Close() })

	bs := biteship.NewClient("biteship_test_replace-me", "IDNP6JBR44191", "44191")
	mt := midtrans.NewClient("SB-Mid-server-replace-me", false)

	meH := &MeHandler{Pool: pool}
	cartH := &CartHandler{Pool: pool}
	shipH := &ShippingHandler{Pool: pool, Biteship: bs}
	ordH := &OrderHandler{Pool: pool, Biteship: bs, Midtrans: mt}
	lbH := &LookbookHandler{Pool: pool}
	catH := &CatalogHandler{Pool: pool}
	admH := &AdminHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/lookbook", lbH.ListPublic)
		api.Group(func(pub chi.Router) {
			pub.Use(middleware.OptionalAuth(cfg.JWTSecret))
			pub.Get("/home", catH.GetHome)
		})
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))
			auth.Get("/me", meH.GetMe)
			auth.Group(func(cust chi.Router) {
				cust.Use(middleware.RequireRole("CUSTOMER"))
				cust.Get("/cart", cartH.GetCart)
				cust.Post("/orders", ordH.CreateOrder)
				cust.Get("/shipping/areas", shipH.SearchAreas)
			})
			auth.Group(func(adm chi.Router) {
				adm.Use(middleware.RequireRole("ADMIN"))
				adm.Get("/admin/hero", admH.GetHero)
				adm.Put("/admin/hero", admH.UpdateHero)
			})
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	_, _, adminTok := fix.createUserWithAddress(t, cfg, "d53adm-"+tag+"@pumve.id", "ADMIN")
	_, _, custTok := fix.createUserWithAddress(t, cfg, "d53cust-"+tag+"@pumve.id", "CUSTOMER")

	// 1) Admin Role Lock on Customer Transaction Endpoints (403) while /me works (200)
	{
		meCode, _ := doTokenReq(r, http.MethodGet, "/api/v1/me", adminTok, "", nil)
		if meCode != http.StatusOK {
			t.Fatalf("expected 200 GET /me for ADMIN, got %d", meCode)
		}

		cartCode, cartEnv := doTokenReq(r, http.MethodGet, "/api/v1/cart", adminTok, "", nil)
		if cartCode != http.StatusForbidden || !strings.Contains(cartEnv.Message, "bukan transaksi belanja") {
			t.Fatalf("expected 403 for ADMIN GET /cart, got %d (%s)", cartCode, cartEnv.Message)
		}

		ordCode, ordEnv := doTokenReq(r, http.MethodPost, "/api/v1/orders", adminTok, "idem-adm-"+tag, map[string]any{
			"addressId": "00000000-0000-0000-0000-000000000001",
		})
		if ordCode != http.StatusForbidden {
			t.Fatalf("expected 403 for ADMIN POST /orders, got %d (%s)", ordCode, ordEnv.Message)
		}

		shipCode, _ := doTokenReq(r, http.MethodGet, "/api/v1/shipping/areas?q=Jakarta", adminTok, "", nil)
		if shipCode != http.StatusForbidden {
			t.Fatalf("expected 403 for ADMIN GET /shipping/areas, got %d", shipCode)
		}

		// Customer gets 200 on /cart
		cCartCode, _ := doTokenReq(r, http.MethodGet, "/api/v1/cart", custTok, "", nil)
		if cCartCode != http.StatusOK {
			t.Fatalf("expected 200 for CUSTOMER GET /cart, got %d", cCartCode)
		}
	}

	// 2) Hero Editor GET/PUT /api/v1/admin/hero -> Reflected in GET /api/v1/home
	{
		getCode, prevEnv := doTokenReq(r, http.MethodGet, "/api/v1/admin/hero", adminTok, "", nil)
		if getCode != http.StatusOK {
			t.Fatalf("expected 200 GET /admin/hero, got %d", getCode)
		}
		var prevHero models.HeroBannerConfig
		_ = json.Unmarshal(prevEnv.Data, &prevHero)
		t.Cleanup(func() {
			_, _ = doTokenReq(r, http.MethodPut, "/api/v1/admin/hero", adminTok, "", prevHero)
		})

		newTitle := "KOLEKSI TEST " + tag
		putCode, putEnv := doTokenReq(r, http.MethodPut, "/api/v1/admin/hero", adminTok, "", map[string]any{
			"eyebrow":  "STUDIO TEST",
			"title":    newTitle,
			"subtitle": "Subjudul hero uji otomatis D5.3",
			"imageUrl": "/images/editorial/p2_w001.png",
		})
		if putCode != http.StatusOK {
			t.Fatalf("expected 200 PUT /admin/hero, got %d (%s)", putCode, putEnv.Message)
		}

		hCode, hEnv := doTokenReq(r, http.MethodGet, "/api/v1/home", "", "", nil)
		if hCode != http.StatusOK {
			t.Fatalf("expected 200 GET /home, got %d", hCode)
		}
		var homeData models.HomePayload
		_ = json.Unmarshal(hEnv.Data, &homeData)
		if homeData.HeroBanner == nil || homeData.HeroBanner.Title != newTitle || homeData.HeroBanner.ImageURL != "/images/editorial/p2_w001.png" || homeData.HeroBanner.Eyebrow != "STUDIO TEST" {
			t.Fatalf("GET /home did not reflect updated heroBanner: %+v", homeData.HeroBanner)
		}
	}

	// 3) Lookbook Search ?q=heavyweight
	{
		sCode, sEnv := doTokenReq(r, http.MethodGet, "/api/v1/lookbook?q=heavyweight", "", "", nil)
		if sCode != http.StatusOK {
			t.Fatalf("expected 200 GET /lookbook?q=heavyweight, got %d", sCode)
		}
		var posts []models.LookbookPost
		_ = json.Unmarshal(sEnv.Data, &posts)
		if len(posts) == 0 {
			t.Fatalf("expected >=1 post matching 'heavyweight'")
		}

		eCode, eEnv := doTokenReq(r, http.MethodGet, "/api/v1/lookbook?q=nonexistent-query-xyz-999", "", "", nil)
		if eCode != http.StatusOK {
			t.Fatalf("expected 200 GET /lookbook empty search, got %d", eCode)
		}
		var empty []models.LookbookPost
		_ = json.Unmarshal(eEnv.Data, &empty)
		if len(empty) != 0 {
			t.Fatalf("expected 0 posts for non-matching query, got %d", len(empty))
		}
	}
}
