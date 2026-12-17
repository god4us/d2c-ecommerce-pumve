package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/joho/godotenv"
	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/integrations/mailer"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/ordersvc"
)

func TestR5HeroCORSPutAndUpdate(t *testing.T) {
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

	adminH := &AdminHandler{Pool: pool}
	r := chi.NewRouter()
	r.Use(middleware.CORS([]string{"http://localhost:3000"}))
	r.Route("/api/v1", func(api chi.Router) {
		api.Group(func(adm chi.Router) {
			adm.Use(middleware.AuthRequired(cfg.JWTSecret))
			adm.Use(middleware.RequireRole("ADMIN"))
			adm.Get("/admin/hero", adminH.GetHero)
			adm.Put("/admin/hero", adminH.UpdateHero)
			adm.Patch("/admin/hero", adminH.UpdateHero)
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	_, _, adminTok := fix.createUserWithAddress(t, cfg, "r5hero-"+tag+"@pumve.id", "ADMIN")

	// Backup & restore current hero config
	_, prevEnv := doTokenReq(r, http.MethodGet, "/api/v1/admin/hero", adminTok, "", nil)
	var prevHero models.HeroBannerConfig
	_ = json.Unmarshal(prevEnv.Data, &prevHero)
	t.Cleanup(func() {
		_, _ = doTokenReq(r, http.MethodPut, "/api/v1/admin/hero", adminTok, "", prevHero)
	})

	// 1) Preflight OPTIONS with Access-Control-Request-Method: PUT
	optReq := httptest.NewRequest(http.MethodOptions, "/api/v1/admin/hero", nil)
	optReq.Header.Set("Origin", "http://localhost:3000")
	optReq.Header.Set("Access-Control-Request-Method", "PUT")
	optReq.Header.Set("Access-Control-Request-Headers", "Authorization, Content-Type")
	optRec := httptest.NewRecorder()
	r.ServeHTTP(optRec, optReq)
	if optRec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 preflight OPTIONS, got %d", optRec.Code)
	}
	allowMethods := optRec.Header().Get("Access-Control-Allow-Methods")
	if !strings.Contains(allowMethods, "PUT") || !strings.Contains(allowMethods, "PATCH") {
		t.Fatalf("expected Access-Control-Allow-Methods to include PUT and PATCH, got %q", allowMethods)
	}
	if optRec.Header().Get("Access-Control-Allow-Origin") != "http://localhost:3000" {
		t.Fatalf("unexpected Access-Control-Allow-Origin: %q", optRec.Header().Get("Access-Control-Allow-Origin"))
	}

	// 2) PUT /api/v1/admin/hero with Supabase URL -> 200 OK
	putBody, _ := json.Marshal(map[string]string{
		"eyebrow":  "STUDIO R5",
		"title":    "Koleksi R5 " + tag,
		"subtitle": "Hero dengan gambar Supabase Storage",
		"imageUrl": "https://demo-project.supabase.co/storage/v1/object/public/pumve-uploads/hero-r5.png",
	})
	putReq := httptest.NewRequest(http.MethodPut, "/api/v1/admin/hero", bytes.NewReader(putBody))
	putReq.Header.Set("Origin", "http://localhost:3000")
	putReq.Header.Set("Content-Type", "application/json")
	putReq.Header.Set("Authorization", "Bearer "+adminTok)
	putRec := httptest.NewRecorder()
	r.ServeHTTP(putRec, putReq)
	if putRec.Code != http.StatusOK {
		t.Fatalf("expected 200 PUT /admin/hero, got %d (%s)", putRec.Code, putRec.Body.String())
	}
	if putRec.Header().Get("Access-Control-Allow-Origin") != "http://localhost:3000" {
		t.Fatalf("missing CORS Allow-Origin on PUT response")
	}
}

func TestR5SelfCancel404And412AndWebhookExpireRestoreCart(t *testing.T) {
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
	_ = ordersvc.EnsureOrderSequence(ctx, pool)

	var mockCancelStatus = http.StatusNotFound
	var mockCoreTxStatus = "expire"
	mtSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/cancel") {
			w.WriteHeader(mockCancelStatus)
			_, _ = w.Write([]byte(`{"status_message":"mock response"}`))
			return
		}
		if strings.HasSuffix(r.URL.Path, "/status") {
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(map[string]string{
				"order_id":           "mock",
				"status_code":        "200",
				"gross_amount":       "265000.00",
				"transaction_status": mockCoreTxStatus,
				"fraud_status":       "accept",
			})
			return
		}
		// Snap create
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"token":"snap-r5-tok","redirect_url":"https://app.sandbox.midtrans.com/snap/v4/redirection/snap-r5-tok"}`))
	}))
	defer mtSrv.Close()

	serverKey := "SB-Mid-server-r5-cancel-test"
	mt := midtrans.NewClient(serverKey, false)
	mt.SnapBaseURL = mtSrv.URL + "/snap"
	mt.CoreBaseURL = mtSrv.URL

	bs := biteship.NewClient("biteship_test_replace-me", "IDNP6JKT12110", "12110")
	ml := mailer.NewClient("", "2525", "replace-me", "replace-me", "")

	cartH := &CartHandler{Pool: pool}
	ordH := &OrderHandler{Pool: pool, Biteship: bs, Midtrans: mt}
	whH := &WebhookHandler{Pool: pool, Midtrans: mt, Mailer: ml}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Post("/webhooks/midtrans", whH.HandleMidtrans)
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))
			auth.Get("/cart", cartH.GetCart)
			auth.Post("/cart/items", cartH.AddItem)
			auth.Post("/orders", ordH.CreateOrder)
			auth.Post("/orders/{orderCode}/cancel", ordH.CancelOrder)
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	_, addrID, custTok := fix.createUserWithAddress(t, cfg, "r5cancel-"+tag+"@pumve.id", "CUSTOMER")
	_, varID := fix.createProductWithVariant(t, "r5cancel-"+tag, 250000, 5)

	// 1) Self-Cancel when Midtrans returns 404 -> 200 OK & items restored to cart
	_, _ = doTokenReq(r, http.MethodPost, "/api/v1/cart/items", custTok, "", map[string]any{
		"productVariantId": varID,
		"quantity":         2,
	})
	o1Code, o1Env := doTokenReq(r, http.MethodPost, "/api/v1/orders", custTok, "idem-r5-1-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if o1Code != http.StatusCreated {
		t.Fatalf("expected 201 create order 1, got %d (%s)", o1Code, o1Env.Message)
	}
	var o1 models.Order
	_ = json.Unmarshal(o1Env.Data, &o1)

	mockCancelStatus = http.StatusNotFound
	c1Code, c1Env := doTokenReq(r, http.MethodPost, "/api/v1/orders/"+o1.OrderCode+"/cancel", custTok, "", nil)
	if c1Code != http.StatusOK {
		t.Fatalf("expected 200 Self-Cancel when Midtrans 404, got %d (%s)", c1Code, c1Env.Message)
	}
	var c1Order models.Order
	_ = json.Unmarshal(c1Env.Data, &c1Order)
	if c1Order.Status != "CANCELLED" || !c1Order.RestoredToCart {
		t.Fatalf("expected CANCELLED and restoredToCart=true, got status=%s restored=%v", c1Order.Status, c1Order.RestoredToCart)
	}

	_, cart1Env := doTokenReq(r, http.MethodGet, "/api/v1/cart", custTok, "", nil)
	var cart1 models.Cart
	_ = json.Unmarshal(cart1Env.Data, &cart1)
	if len(cart1.Items) != 1 || cart1.Items[0].Quantity != 2 {
		t.Fatalf("expected cart restored with qty=2 after 404 cancel, got %+v", cart1.Items)
	}

	// 2) Webhook expire automatically restores order items to cart (cart currently has 2, checkout empties it, then webhook restores it)
	o2Code, o2Env := doTokenReq(r, http.MethodPost, "/api/v1/orders", custTok, "idem-r5-2-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if o2Code != http.StatusCreated {
		t.Fatalf("expected 201 create order 2, got %d (%s)", o2Code, o2Env.Message)
	}
	var o2 models.Order
	_ = json.Unmarshal(o2Env.Data, &o2)

	sig := mt.ComputeSignature(o2.OrderCode, "202", "515000.00")
	whCode, whEnv := doTokenReq(r, http.MethodPost, "/api/v1/webhooks/midtrans", "", "", map[string]any{
		"order_id":           o2.OrderCode,
		"status_code":        "202",
		"gross_amount":       "515000.00",
		"signature_key":      sig,
		"transaction_status": "expire",
	})
	if whCode != http.StatusOK {
		t.Fatalf("expected 200 webhook expire, got %d (%s)", whCode, whEnv.Message)
	}

	_, cart2Env := doTokenReq(r, http.MethodGet, "/api/v1/cart", custTok, "", nil)
	var cart2 models.Cart
	_ = json.Unmarshal(cart2Env.Data, &cart2)
	if len(cart2.Items) != 1 || cart2.Items[0].Quantity != 2 {
		t.Fatalf("expected cart restored with qty=2 after webhook expire, got %+v", cart2.Items)
	}

	// 3) Self-Cancel when Midtrans returns 412 and transaction is already settlement -> syncs PAID & returns 409
	o3Code, o3Env := doTokenReq(r, http.MethodPost, "/api/v1/orders", custTok, "idem-r5-3-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if o3Code != http.StatusCreated {
		t.Fatalf("expected 201 create order 3, got %d (%s)", o3Code, o3Env.Message)
	}
	var o3 models.Order
	_ = json.Unmarshal(o3Env.Data, &o3)

	mockCancelStatus = http.StatusPreconditionFailed
	mockCoreTxStatus = "settlement"
	c3Code, _ := doTokenReq(r, http.MethodPost, "/api/v1/orders/"+o3.OrderCode+"/cancel", custTok, "", nil)
	if c3Code != http.StatusConflict {
		t.Fatalf("expected 409 when Midtrans 412 is already settled, got %d", c3Code)
	}
}

func TestR5DynamicDropEndedQuotaExhaustedAndHome(t *testing.T) {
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

	catH := &CatalogHandler{Pool: pool}
	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Group(func(pub chi.Router) {
			pub.Use(middleware.OptionalAuth(cfg.JWTSecret))
			pub.Get("/home", catH.GetHome)
			pub.Get("/drops/active", catH.GetActiveDrop)
			pub.Get("/drops/{slug}", catH.GetDropBySlug)
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	userID, _, _ := fix.createUserWithAddress(t, cfg, "r5drop-"+tag+"@pumve.id", "CUSTOMER")
	prodID, _ := fix.createProductWithVariant(t, "r5drop-"+tag, 300000, 10)

	// Temporarily pause existing active drops so our test campaigns control /home & /drops/active cleanly
	var prevActiveIDs []string
	rows, _ := pool.Query(ctx, `SELECT id::text FROM drop_campaigns WHERE is_active = TRUE`)
	for rows.Next() {
		var did string
		if rows.Scan(&did) == nil {
			prevActiveIDs = append(prevActiveIDs, did)
		}
	}
	rows.Close()
	_, _ = pool.Exec(ctx, `UPDATE drop_campaigns SET is_active = FALSE WHERE is_active = TRUE`)
	t.Cleanup(func() {
		if len(prevActiveIDs) > 0 {
			_, _ = pool.Exec(context.Background(), `UPDATE drop_campaigns SET is_active = TRUE WHERE id::text = ANY($1)`, prevActiveIDs)
		}
	})

	now := time.Now().UTC()
	// Create ended drop with remaining_quota = 0 and an order claimed 12 minutes after launch
	endedSlug := "ended-drop-" + tag
	var endedID string
	err = pool.QueryRow(ctx, `
		INSERT INTO drop_campaigns (
			title, slug, poster_url, banner_url, description,
			launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		) VALUES ($1, $2, '/images/editorial/p1_w001.png', '/images/editorial/p1_w001.png', 'Ended drop test',
			$3, $4, 50, 3, 0, 1, TRUE)
		RETURNING id::text
	`, "Ended Drop "+tag, endedSlug, now.Add(-2*time.Hour), now.Add(-5*time.Minute)).Scan(&endedID)
	if err != nil {
		t.Fatalf("insert ended drop: %v", err)
	}
	fix.dropIDs = append(fix.dropIDs, endedID)
	_, _ = pool.Exec(ctx, `INSERT INTO drop_campaign_products (drop_campaign_id, product_id) VALUES ($1, $2)`, endedID, prodID)

	// Insert qualifying drop order created 12 minutes after launch
	_, err = pool.Exec(ctx, `
		INSERT INTO orders (
			order_code, user_id, drop_campaign_id, idempotency_key, status,
			subtotal_amount, discount_amount, shipping_cost, total_amount, created_at
		) VALUES ($1, $2, $3, $4, 'PAID', 300000, 150000, 15000, 165000, $5)
	`, "PMV-R5-ENDED-"+tag, userID, endedID, "idem-r5-ended-"+tag, now.Add(-2*time.Hour+12*time.Minute))
	if err != nil {
		t.Fatalf("insert ended drop order: %v", err)
	}

	// Verify GET /drops/{slug} computes ENDED, isQuotaExhausted=true, and quotaSoldOutLabel="Habis dalam 12 menit"
	dCode, dEnv := doTokenReq(r, http.MethodGet, "/api/v1/drops/"+endedSlug, "", "", nil)
	if dCode != http.StatusOK {
		t.Fatalf("expected 200 GET /drops/%s, got %d", endedSlug, dCode)
	}
	var detail models.DropDetailPayload
	_ = json.Unmarshal(dEnv.Data, &detail)
	if !detail.Campaign.IsEnded || detail.Campaign.Status != "ENDED" || !detail.Campaign.IsQuotaExhausted {
		t.Fatalf("expected ENDED and isQuotaExhausted=true, got %+v", detail.Campaign)
	}
	if detail.Campaign.QuotaSoldOutLabel != "Habis dalam 12 menit" {
		t.Fatalf("expected quotaSoldOutLabel 'Habis dalam 12 menit', got %q", detail.Campaign.QuotaSoldOutLabel)
	}

	// Verify GET /home returns lastEndedDrop when no LIVE/UPCOMING drop exists
	hCode, hEnv := doTokenReq(r, http.MethodGet, "/api/v1/home", "", "", nil)
	if hCode != http.StatusOK {
		t.Fatalf("expected 200 GET /home, got %d", hCode)
	}
	var home models.HomePayload
	_ = json.Unmarshal(hEnv.Data, &home)
	if home.ActiveDropSummary != nil || home.LastEndedDrop == nil || home.LastEndedDrop.Slug != endedSlug {
		t.Fatalf("expected lastEndedDrop=%s on /home, got active=%+v ended=%+v", endedSlug, home.ActiveDropSummary, home.LastEndedDrop)
	}

	// Verify GET /drops/active falls back to the naturally ended drop (200 OK)
	aCode, aEnv := doTokenReq(r, http.MethodGet, "/api/v1/drops/active", "", "", nil)
	if aCode != http.StatusOK {
		t.Fatalf("expected 200 GET /drops/active, got %d", aCode)
	}
	var actDetail models.DropDetailPayload
	_ = json.Unmarshal(aEnv.Data, &actDetail)
	if !actDetail.Campaign.IsEnded || actDetail.Campaign.Slug != endedSlug {
		t.Fatalf("expected ended drop on /drops/active, got %+v", actDetail.Campaign)
	}
}
