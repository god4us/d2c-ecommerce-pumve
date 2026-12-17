package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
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
)

func TestR4AdminNewProductPDPAndSlugNormalization(t *testing.T) {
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
	catH := &CatalogHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Group(func(pub chi.Router) {
			pub.Use(middleware.OptionalAuth(cfg.JWTSecret))
			pub.Get("/products", catH.ListProducts)
			pub.Get("/products/{slug}", catH.GetProductBySlug)
		})
		api.Group(func(adm chi.Router) {
			adm.Use(middleware.AuthRequired(cfg.JWTSecret))
			adm.Use(middleware.RequireRole("ADMIN"))
			adm.Post("/admin/products", adminH.CreateProduct)
			adm.Patch("/admin/products/{id}", adminH.UpdateProduct)
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	_, _, adminTok := fix.createUserWithAddress(t, cfg, "r4adm-"+tag+"@pumve.id", "ADMIN")

	var catID string
	if err := pool.QueryRow(ctx, `SELECT id::text FROM categories ORDER BY sort_order ASC LIMIT 1`).Scan(&catID); err != nil {
		t.Fatalf("select category: %v", err)
	}

	var createdProdIDs []string
	t.Cleanup(func() {
		for _, pid := range createdProdIDs {
			_, _ = pool.Exec(context.Background(), `DELETE FROM product_variants WHERE product_id::text = $1`, pid)
			_, _ = pool.Exec(context.Background(), `DELETE FROM product_images WHERE product_id::text = $1`, pid)
			_, _ = pool.Exec(context.Background(), `DELETE FROM products WHERE id::text = $1`, pid)
		}
	})

	// Admin creates product with uppercase/symbols in name, empty sizeChartTemplateId, Supabase URL, priceOverride: null
	prodName := "PUMVE Obsidian Jacket / Vol. 2 — Special! " + tag
	cCode, cEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/products", adminTok, "", map[string]any{
		"categoryId":          catID,
		"name":                prodName,
		"slug":                "Obsidian Jacket / Vol 2 " + tag,
		"description":         "Jaket monokrom rilisan admin tanpa template size chart.",
		"gender":              "UNISEX",
		"cuttingType":         "OVERSIZED",
		"materialInfo":        "Cotton Canvas 320 GSM",
		"basePrice":           599000,
		"weightGram":          650,
		"sizeChartTemplateId": "",
		"images": []map[string]any{
			{
				"imageUrl":  "https://demo-project.supabase.co/storage/v1/object/public/pumve-uploads/test123.png",
				"altText":   "Obsidian Jacket",
				"isPrimary": true,
				"sortOrder": 1,
			},
		},
		"variants": []map[string]any{
			{"skuCode": "OBS-JKT-" + tag + "-M", "size": "M", "colorName": "Onyx", "priceOverride": nil, "stockQty": 5},
		},
	})
	if cCode != http.StatusCreated {
		t.Fatalf("expected 201 CreateProduct, got %d (%s)", cCode, cEnv.Message)
	}

	var created models.Product
	_ = json.Unmarshal(cEnv.Data, &created)
	createdProdIDs = append(createdProdIDs, created.ID)

	if strings.ContainsAny(created.Slug, " /ABCDEFGHIJKLMNOPQRSTUVWXYZ") || created.Slug == "" {
		t.Fatalf("expected URL-safe lowercase kebab-case slug, got %q", created.Slug)
	}
	if !created.IsActive {
		t.Fatalf("expected created product to default isActive=true")
	}

	// Verify product appears in GET /api/v1/products
	listCode, listEnv := doTokenReq(r, http.MethodGet, "/api/v1/products?q="+url.QueryEscape(tag), "", "", nil)
	if listCode != http.StatusOK {
		t.Fatalf("expected 200 GET /products, got %d", listCode)
	}
	var listed []models.Product
	_ = json.Unmarshal(listEnv.Data, &listed)
	foundInList := false
	for _, item := range listed {
		if item.ID == created.ID {
			foundInList = true
			break
		}
	}
	if !foundInList {
		t.Fatalf("created product %s missing from GET /products", created.ID)
	}

	// Verify GET /api/v1/products/{slug} returns 200 OK with images, variants, and category
	pdpCode, pdpEnv := doTokenReq(r, http.MethodGet, "/api/v1/products/"+created.Slug, "", "", nil)
	if pdpCode != http.StatusOK {
		t.Fatalf("expected 200 GET /products/%s, got %d (%s)", created.Slug, pdpCode, pdpEnv.Message)
	}
	var pdp models.Product
	_ = json.Unmarshal(pdpEnv.Data, &pdp)
	if pdp.ID != created.ID || len(pdp.Images) != 1 || len(pdp.Variants) != 1 || pdp.CategoryName == "" || pdp.CategorySlug == "" {
		t.Fatalf("incomplete PDP payload: %+v", pdp)
	}

	// Case-insensitive lookup also returns 200 OK
	upperCode, _ := doTokenReq(r, http.MethodGet, "/api/v1/products/"+strings.ToUpper(created.Slug), "", "", nil)
	if upperCode != http.StatusOK {
		t.Fatalf("expected 200 for case-insensitive slug lookup, got %d", upperCode)
	}

	// Duplicate slug/name auto-appends unique suffix instead of failing
	dupCode, dupEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/products", adminTok, "", map[string]any{
		"categoryId": catID,
		"name":       prodName,
		"slug":       "",
		"gender":     "UNISEX",
		"basePrice":  599000,
		"weightGram": 650,
		"imageUrl":   "https://demo-project.supabase.co/storage/v1/object/public/pumve-uploads/test123.png",
		"variants": []map[string]any{
			{"skuCode": "OBS-JKT2-" + tag + "-L", "size": "L", "colorName": "Onyx", "priceOverride": nil, "stockQty": 3},
		},
	})
	if dupCode != http.StatusCreated {
		t.Fatalf("expected 201 for auto-generated unique slug, got %d (%s)", dupCode, dupEnv.Message)
	}
	var dupProd models.Product
	_ = json.Unmarshal(dupEnv.Data, &dupProd)
	createdProdIDs = append(createdProdIDs, dupProd.ID)
	if dupProd.Slug == "" {
		t.Fatalf("expected non-empty auto-generated slug")
	}
}

func TestR4MidtransWebhookSyncAndGoogleAuth(t *testing.T) {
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

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	serverKey := "SB-Mid-server-r4-real-test-key"

	// Mock Midtrans Core Status API + Snap API
	var mockMidtransTxStatus = "settlement"
	mtSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/status") {
			parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
			orderCode := parts[0]
			if len(parts) >= 2 {
				orderCode = parts[len(parts)-2]
			}
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(map[string]string{
				"order_id":           orderCode,
				"status_code":        "200",
				"gross_amount":       "289000.00",
				"transaction_id":     "tx-sync-" + tag,
				"payment_type":       "qris",
				"transaction_status": mockMidtransTxStatus,
				"fraud_status":       "accept",
			})
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"token":"snap-live-tok","redirect_url":"https://app.sandbox.midtrans.com/snap/v4/redirection/snap-live-tok"}`))
	}))
	defer mtSrv.Close()

	mt := midtrans.NewClient(serverKey, false)
	mt.SnapBaseURL = mtSrv.URL + "/snap"
	mt.CoreBaseURL = mtSrv.URL
	mt.FrontendURL = "https://pumve.id"

	bs := biteship.NewClient("biteship_test_replace-me", "IDNP6JKT12110", "12110")
	ml := mailer.NewClient("", "2525", "replace-me", "replace-me", "")

	// Mock Google tokeninfo endpoint
	googleEmail := "google.r4." + tag + "@pumve.id"
	adminGoogleEmail := "admin.google.r4." + tag + "@pumve.id"
	var currentTokenEmail = googleEmail
	var currentTokenSub = "gsub-new-" + tag
	googleSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{
			"sub":            currentTokenSub,
			"email":          currentTokenEmail,
			"email_verified": "true",
			"name":           "R4 Google User",
			"aud":            "r4-google-client-id",
		})
	}))
	defer googleSrv.Close()

	cfgGoogle := cfg
	cfgGoogle.GoogleClientID = "r4-google-client-id"
	authH := &AuthHandler{Pool: pool, Cfg: cfgGoogle, Mailer: ml, GoogleTokenInfoURL: googleSrv.URL}
	webhookH := &WebhookHandler{Pool: pool, Midtrans: mt, Mailer: ml}
	orderH := &OrderHandler{Pool: pool, Biteship: bs, Midtrans: mt}
	cartH := &CartHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Post("/auth/login", authH.Login)
		api.Post("/auth/google", authH.GoogleLogin)
		api.Post("/webhooks/midtrans", webhookH.HandleMidtrans)
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))
			auth.Post("/cart/items", cartH.AddItem)
			auth.Post("/orders", orderH.CreateOrder)
			auth.Post("/orders/{orderCode}/sync-payment", webhookH.SyncOrderPayment)
		})
	})

	// 1) Midtrans webhook test notification (payment_notif_test_...) -> 200 OK
	testOrderID := "payment_notif_test_170000"
	sig := mt.ComputeSignature(testOrderID, "200", "10000.00")
	wCode, wEnv := doTokenReq(r, http.MethodPost, "/api/v1/webhooks/midtrans", "", "", map[string]any{
		"order_id":           testOrderID,
		"status_code":        "200",
		"gross_amount":       "10000.00",
		"signature_key":      sig,
		"transaction_status": "settlement",
	})
	if wCode != http.StatusOK || !wEnv.Success {
		t.Fatalf("expected 200 for Midtrans payment_notif_test_, got %d (%s)", wCode, wEnv.Message)
	}

	// 2) SyncOrderPayment maps settlement -> PAID
	fix := newFixture(t, pool)
	_, addrID, custTok := fix.createUserWithAddress(t, cfg, "sync-"+tag+"@pumve.id", "CUSTOMER")
	_, varID := fix.createProductWithVariant(t, "sync-"+tag, 274000, 5)
	_, _ = doTokenReq(r, http.MethodPost, "/api/v1/cart/items", custTok, "", map[string]any{
		"productVariantId": varID,
		"quantity":         1,
	})
	ordCode, ordEnv := doTokenReq(r, http.MethodPost, "/api/v1/orders", custTok, "idem-sync-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if ordCode != http.StatusCreated {
		t.Fatalf("expected 201 CreateOrder, got %d (%s)", ordCode, ordEnv.Message)
	}
	var createdOrder models.Order
	_ = json.Unmarshal(ordEnv.Data, &createdOrder)

	syncCode, syncEnv := doTokenReq(r, http.MethodPost, "/api/v1/orders/"+createdOrder.OrderCode+"/sync-payment", custTok, "", nil)
	if syncCode != http.StatusOK {
		t.Fatalf("expected 200 sync-payment, got %d (%s)", syncCode, syncEnv.Message)
	}
	var synced models.Order
	_ = json.Unmarshal(syncEnv.Data, &synced)
	if synced.Status != "PAID" {
		t.Fatalf("expected synced order status PAID, got %s", synced.Status)
	}

	// 3) Google Auth: new customer isNewUser=true, Google-only password login returns 401 friendly msg, existing ADMIN preserves ADMIN role & isNewUser=false
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE email IN ($1, $2)`, googleEmail, adminGoogleEmail)
	})

	g1Code, g1Env := doTokenReq(r, http.MethodPost, "/api/v1/auth/google", "", "", map[string]any{"idToken": "tok1"})
	if g1Code != http.StatusOK {
		t.Fatalf("expected 200 google signup, got %d (%s)", g1Code, g1Env.Message)
	}
	var g1Payload models.AuthPayload
	_ = json.Unmarshal(g1Env.Data, &g1Payload)
	if g1Payload.User.Role != "CUSTOMER" || g1Payload.IsNewUser == nil || !*g1Payload.IsNewUser {
		t.Fatalf("expected CUSTOMER with isNewUser=true, got role=%s isNewUser=%v", g1Payload.User.Role, g1Payload.IsNewUser)
	}

	// Password login on Google-only account returns friendly 401
	lCode, lEnv := doTokenReq(r, http.MethodPost, "/api/v1/auth/login", "", "", map[string]any{
		"email":    googleEmail,
		"password": "anypassword123",
	})
	if lCode != http.StatusUnauthorized || !strings.Contains(lEnv.Message, "Lanjutkan dengan Google") {
		t.Fatalf("expected 401 Google-only message, got %d (%s)", lCode, lEnv.Message)
	}

	// Pre-seeded ADMIN user logging in via Google must preserve ADMIN role and return isNewUser=false
	if _, err := pool.Exec(ctx, `
		INSERT INTO users (full_name, email, password_hash, phone, role)
		VALUES ('Admin Google', $1, '!google-oauth-only', '', 'ADMIN')
	`, adminGoogleEmail); err != nil {
		t.Fatalf("insert admin user: %v", err)
	}
	currentTokenEmail = adminGoogleEmail
	currentTokenSub = "gsub-adm-" + tag
	g2Code, g2Env := doTokenReq(r, http.MethodPost, "/api/v1/auth/google", "", "", map[string]any{"idToken": "tok2"})
	if g2Code != http.StatusOK {
		t.Fatalf("expected 200 admin google login, got %d (%s)", g2Code, g2Env.Message)
	}
	var g2Payload models.AuthPayload
	_ = json.Unmarshal(g2Env.Data, &g2Payload)
	if g2Payload.User.Role != "ADMIN" || g2Payload.IsNewUser == nil || *g2Payload.IsNewUser {
		t.Fatalf("expected preserved ADMIN role and isNewUser=false, got role=%s isNewUser=%v", g2Payload.User.Role, g2Payload.IsNewUser)
	}
}
