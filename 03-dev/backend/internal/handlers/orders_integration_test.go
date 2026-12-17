package handlers

import (
	"bytes"
	"context"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/integrations/mailer"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/ordersvc"
	"pumve-backend/internal/security"
	"pumve-backend/internal/worker"
)

type testEnv struct {
	pool     *pgxpool.Pool
	router   http.Handler
	midtrans *midtrans.Client
	biteship *biteship.Client
	cfg      config.Config
}

func setupOrderIntegrationEnv(t *testing.T) *testEnv {
	t.Helper()
	_ = godotenv.Load("../../.env")

	cfg := config.Load()
	if os.Getenv("DATABASE_URL") == "" && cfg.DatabaseURL == "" {
		cfg.DatabaseURL = "postgres://postgres:postgres@localhost:5432/pumve_db?sslmode=disable"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	pool, err := database.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		t.Fatalf("failed to connect pumve_db: %v", err)
	}
	t.Cleanup(func() { pool.Close() })

	if err := ordersvc.EnsureOrderSequence(ctx, pool); err != nil {
		t.Fatalf("EnsureOrderSequence: %v", err)
	}

	bs := biteship.NewClient("biteship_test_replace-me", "IDNP6JKT12110", "12110")
	mt := midtrans.NewClient("SB-Mid-server-replace-me", false)
	ml := mailer.NewClient("", "2525", "replace-me", "replace-me", "")

	orderH := &OrderHandler{Pool: pool, Biteship: bs, Midtrans: mt}
	shippingH := &ShippingHandler{Pool: pool, Biteship: bs}
	webhookH := &WebhookHandler{Pool: pool, Midtrans: mt, Mailer: ml}
	adminH := &AdminHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Post("/webhooks/midtrans", webhookH.HandleMidtrans)
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))
			auth.Get("/shipping/areas", shippingH.SearchAreas)
			auth.Post("/shipping/rates", shippingH.GetRates)
			auth.Post("/orders", orderH.CreateOrder)
			auth.Get("/orders", orderH.ListOrders)
			auth.Get("/orders/{orderCode}", orderH.GetOrderByCode)
			auth.Post("/orders/{orderCode}/cancel", orderH.CancelOrder)
			auth.Get("/orders/{orderCode}/tracking", orderH.GetTracking)
			auth.Post("/dev/midtrans/simulate-settlement", webhookH.SimulateDevSettlement)

			auth.Group(func(adm chi.Router) {
				adm.Use(middleware.RequireRole("ADMIN"))
				adm.Get("/admin/metrics", adminH.GetMetrics)
				adm.Get("/admin/orders", adminH.ListOrders)
				adm.Patch("/admin/orders/{orderCode}/status", adminH.UpdateOrderStatus)
			})
		})
	})

	return &testEnv{
		pool:     pool,
		router:   r,
		midtrans: mt,
		biteship: bs,
		cfg:      cfg,
	}
}

type apiEnvelope struct {
	Success bool              `json:"success"`
	Message string            `json:"message"`
	Data    json.RawMessage   `json:"data"`
	Errors  map[string]string `json:"errors"`
}

func doTokenReq(router http.Handler, method, path, token, idemKey string, body any) (int, apiEnvelope) {
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if idemKey != "" {
		req.Header.Set("Idempotency-Key", idemKey)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	var env apiEnvelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec.Code, env
}

type testFixture struct {
	pool       *pgxpool.Pool
	userIDs    []string
	productIDs []string
	dropIDs    []string
}

func newFixture(t *testing.T, pool *pgxpool.Pool) *testFixture {
	t.Helper()
	f := &testFixture{pool: pool}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if len(f.userIDs) > 0 {
			_, _ = pool.Exec(ctx, `DELETE FROM payment_logs WHERE order_id IN (SELECT id FROM orders WHERE user_id::text = ANY($1))`, f.userIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id::text = ANY($1))`, f.userIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM orders WHERE user_id::text = ANY($1)`, f.userIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id::text = ANY($1))`, f.userIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM carts WHERE user_id::text = ANY($1)`, f.userIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM user_addresses WHERE user_id::text = ANY($1)`, f.userIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM users WHERE id::text = ANY($1)`, f.userIDs)
		}
		if len(f.dropIDs) > 0 {
			_, _ = pool.Exec(ctx, `DELETE FROM drop_campaign_products WHERE drop_campaign_id::text = ANY($1)`, f.dropIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM drop_campaigns WHERE id::text = ANY($1)`, f.dropIDs)
		}
		if len(f.productIDs) > 0 {
			_, _ = pool.Exec(ctx, `DELETE FROM product_variants WHERE product_id::text = ANY($1)`, f.productIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM product_images WHERE product_id::text = ANY($1)`, f.productIDs)
			_, _ = pool.Exec(ctx, `DELETE FROM products WHERE id::text = ANY($1)`, f.productIDs)
		}
	})
	return f
}

func (f *testFixture) createUserWithAddress(t *testing.T, cfg config.Config, email, role string) (userID, addrID, token string) {
	t.Helper()
	ctx := context.Background()
	err := f.pool.QueryRow(ctx, `
		INSERT INTO users (full_name, email, password_hash, phone, role)
		VALUES ($1, $2, 'test-hash', '081234567899', $3)
		RETURNING id::text
	`, "D4 Test User", email, role).Scan(&userID)
	if err != nil {
		t.Fatalf("create user %s: %v", email, err)
	}
	f.userIDs = append(f.userIDs, userID)

	err = f.pool.QueryRow(ctx, `
		INSERT INTO user_addresses (
			user_id, recipient_name, phone, province_name, city_name, district_name,
			postal_code, biteship_area_id, address_detail, is_primary
		) VALUES ($1, 'Tester', '081234567899', 'DKI Jakarta', 'Jakarta Selatan', 'Kebayoran Baru', '12190', 'IDNP6DKI12190', 'Jl. Test No. 1', TRUE)
		RETURNING id::text
	`, userID).Scan(&addrID)
	if err != nil {
		t.Fatalf("create addr: %v", err)
	}

	tok, err := security.IssueToken(cfg.JWTSecret, userID, role, 2)
	if err != nil {
		t.Fatalf("issue token: %v", err)
	}
	return userID, addrID, tok
}

func (f *testFixture) createProductWithVariant(t *testing.T, suffix string, price int64, stock int) (prodID, variantID string) {
	t.Helper()
	ctx := context.Background()
	var catID string
	if err := f.pool.QueryRow(ctx, `SELECT id::text FROM categories ORDER BY sort_order ASC LIMIT 1`).Scan(&catID); err != nil {
		t.Fatalf("select category: %v", err)
	}

	err := f.pool.QueryRow(ctx, `
		INSERT INTO products (category_id, name, slug, description, gender, cutting_type, base_price, weight_gram, is_active)
		VALUES ($1, $2, $3, 'Test Desc', 'UNISEX', 'BOXY', $4, 350, TRUE)
		RETURNING id::text
	`, catID, "D4 Test Tee "+suffix, "d4-test-tee-"+suffix, price).Scan(&prodID)
	if err != nil {
		t.Fatalf("create product: %v", err)
	}
	f.productIDs = append(f.productIDs, prodID)

	err = f.pool.QueryRow(ctx, `
		INSERT INTO product_variants (product_id, sku_code, size, color_name, stock_qty)
		VALUES ($1, $2, 'M', 'Black', $3)
		RETURNING id::text
	`, prodID, "SKU-D4-"+suffix, stock).Scan(&variantID)
	if err != nil {
		t.Fatalf("create variant: %v", err)
	}
	return prodID, variantID
}

func (f *testFixture) createDropCampaign(t *testing.T, suffix string, prodID string, launchOffset, endOffset time.Duration, maxQuota int) string {
	t.Helper()
	ctx := context.Background()
	now := time.Now().UTC()
	var dropID string
	err := f.pool.QueryRow(ctx, `
		INSERT INTO drop_campaigns (
			title, slug, launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		) VALUES ($1, $2, $3, $4, 50, $5, $5, 1, TRUE)
		RETURNING id::text
	`, "D4 Drop "+suffix, "d4-drop-"+suffix, now.Add(launchOffset), now.Add(endOffset), maxQuota).Scan(&dropID)
	if err != nil {
		t.Fatalf("create drop: %v", err)
	}
	f.dropIDs = append(f.dropIDs, dropID)

	if prodID != "" {
		_, err = f.pool.Exec(ctx, `INSERT INTO drop_campaign_products (drop_campaign_id, product_id) VALUES ($1, $2)`, dropID, prodID)
		if err != nil {
			t.Fatalf("link drop product: %v", err)
		}
	}
	return dropID
}

func (f *testFixture) setUserCart(t *testing.T, userID, variantID string, qty int) {
	t.Helper()
	ctx := context.Background()
	var cartID string
	err := f.pool.QueryRow(ctx, `
		INSERT INTO carts (user_id) VALUES ($1)
		ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
		RETURNING id::text
	`, userID).Scan(&cartID)
	if err != nil {
		t.Fatalf("ensure cart: %v", err)
	}
	_, err = f.pool.Exec(ctx, `
		INSERT INTO cart_items (cart_id, product_variant_id, quantity) VALUES ($1, $2, $3)
		ON CONFLICT (cart_id, product_variant_id) DO UPDATE SET quantity = $3
	`, cartID, variantID, qty)
	if err != nil {
		t.Fatalf("add cart item: %v", err)
	}
}

func midtransSig(orderID, statusCode, grossAmount, serverKey string) string {
	sum := sha512.Sum512([]byte(orderID + statusCode + grossAmount + serverKey))
	return hex.EncodeToString(sum[:])
}

func TestConcurrencyAntiOversellingAndFirstDropQuota(t *testing.T) {
	env := setupOrderIntegrationEnv(t)
	fix := newFixture(t, env.pool)
	tag := fmt.Sprintf("%d", time.Now().UnixNano())

	// 1) Uji 10 goroutine serentak memperebutkan kuota First-Drop 3 & stok 5
	prodID, varID := fix.createProductWithVariant(t, "drop-"+tag, 300000, 5)
	dropID := fix.createDropCampaign(t, tag, prodID, -10*time.Minute, 2*time.Hour, 3)

	const goroutines = 10
	type racer struct {
		addrID string
		token  string
	}
	racers := make([]racer, goroutines)
	for i := 0; i < goroutines; i++ {
		uid, aid, tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("racer-%s-%d@pumve.id", tag, i), "CUSTOMER")
		fix.setUserCart(t, uid, varID, 1)
		racers[i] = racer{addrID: aid, token: tok}
	}

	var wg sync.WaitGroup
	var createdCount, conflictCount, unexpectedCount atomic.Int32
	for i := 0; i < goroutines; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			code, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", racers[idx].token, fmt.Sprintf("idem-drop-%s-%d", tag, idx), map[string]any{
				"addressId":      racers[idx].addrID,
				"courierCompany": "jne",
				"courierService": "reg",
				"dropCampaignId": dropID,
			})
			switch code {
			case http.StatusCreated:
				createdCount.Add(1)
			case http.StatusConflict:
				conflictCount.Add(1)
			default:
				unexpectedCount.Add(1)
			}
		}(i)
	}
	wg.Wait()

	if unexpectedCount.Load() != 0 {
		t.Fatalf("unexpected status codes count: %d", unexpectedCount.Load())
	}
	if createdCount.Load() != 3 {
		t.Fatalf("expected exactly 3 First-Drop winners, got %d (conflicts=%d)", createdCount.Load(), conflictCount.Load())
	}

	var stockAfter, remQuotaAfter int
	_ = env.pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id::text = $1`, varID).Scan(&stockAfter)
	_ = env.pool.QueryRow(context.Background(), `SELECT remaining_quota FROM drop_campaigns WHERE id::text = $1`, dropID).Scan(&remQuotaAfter)
	if stockAfter != 2 || stockAfter < 0 {
		t.Fatalf("expected stockAfter=2 (>=0), got %d", stockAfter)
	}
	if remQuotaAfter != 0 || remQuotaAfter < 0 {
		t.Fatalf("expected remaining_quota=0 (>=0), got %d", remQuotaAfter)
	}

	// 2) Uji 10 goroutine serentak tanpa promo pada SKU dengan stok terbatas = 4 -> tepat 4 lolos, 0 stok negatif
	_, varLimitedID := fix.createProductWithVariant(t, "stock-"+tag, 250000, 4)
	stockRacers := make([]racer, goroutines)
	for i := 0; i < goroutines; i++ {
		uid, aid, tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("stockracer-%s-%d@pumve.id", tag, i), "CUSTOMER")
		fix.setUserCart(t, uid, varLimitedID, 1)
		stockRacers[i] = racer{addrID: aid, token: tok}
	}

	var sCreated, sConflict, sUnexpected atomic.Int32
	for i := 0; i < goroutines; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			code, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", stockRacers[idx].token, fmt.Sprintf("idem-stk-%s-%d", tag, idx), map[string]any{
				"addressId":      stockRacers[idx].addrID,
				"courierCompany": "jne",
				"courierService": "reg",
			})
			switch code {
			case http.StatusCreated:
				sCreated.Add(1)
			case http.StatusConflict:
				sConflict.Add(1)
			default:
				sUnexpected.Add(1)
			}
		}(i)
	}
	wg.Wait()

	if sUnexpected.Load() != 0 || sCreated.Load() != 4 || sConflict.Load() != 6 {
		t.Fatalf("expected 4 created / 6 conflict / 0 unexpected, got created=%d conflict=%d unexpected=%d", sCreated.Load(), sConflict.Load(), sUnexpected.Load())
	}
	var finalStock int
	_ = env.pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id::text = $1`, varLimitedID).Scan(&finalStock)
	if finalStock != 0 {
		t.Fatalf("expected finalStock=0, got %d", finalStock)
	}
}

func TestIdempotencyWebhookSelfCancelAdminAndExpireWorker(t *testing.T) {
	env := setupOrderIntegrationEnv(t)
	fix := newFixture(t, env.pool)
	tag := fmt.Sprintf("%d", time.Now().UnixNano())

	custID, addrID, custToken := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("cust-%s@pumve.id", tag), "CUSTOMER")
	_, _, adminToken := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("admin-%s@pumve.id", tag), "ADMIN")
	prodID, varID := fix.createProductWithVariant(t, "flow-"+tag, 400000, 10)
	dropID := fix.createDropCampaign(t, "flow-"+tag, prodID, -10*time.Minute, 2*time.Hour, 3)

	// A) Idempotency-Key Test
	fix.setUserCart(t, custID, varID, 2)
	idemKey := "idem-single-" + tag
	code1, env1 := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", custToken, idemKey, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
		"dropCampaignId": dropID,
	})
	if code1 != http.StatusCreated {
		t.Fatalf("expected 201 on first checkout, got %d (%s)", code1, env1.Message)
	}
	var ord1 models.Order
	_ = json.Unmarshal(env1.Data, &ord1)

	code2, env2 := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", custToken, idemKey, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
		"dropCampaignId": dropID,
	})
	if code2 != http.StatusOK && code2 != http.StatusCreated {
		t.Fatalf("expected 200/201 on idempotent retry, got %d", code2)
	}
	var ord2 models.Order
	_ = json.Unmarshal(env2.Data, &ord2)
	if ord1.OrderCode != ord2.OrderCode || ord1.ID != ord2.ID {
		t.Fatalf("idempotency mismatch: %s vs %s", ord1.OrderCode, ord2.OrderCode)
	}

	var stockNow, quotaNow int
	_ = env.pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id::text = $1`, varID).Scan(&stockNow)
	_ = env.pool.QueryRow(context.Background(), `SELECT remaining_quota FROM drop_campaigns WHERE id::text = $1`, dropID).Scan(&quotaNow)
	if stockNow != 8 || quotaNow != 2 {
		t.Fatalf("expected stock=8 & quota=2 after single idempotent order, got stock=%d quota=%d", stockNow, quotaNow)
	}
	// Diskon harus max 1 pcs = 50% dari 400000 = 200000 (meski qty=2)
	if !ord1.PromoApplied || ord1.DiscountAmount != 200000 {
		t.Fatalf("expected promoApplied=true & discountAmount=200000, got promo=%v disc=%d", ord1.PromoApplied, ord1.DiscountAmount)
	}

	// B) Midtrans Webhook SHA-512 Test
	grossStr := fmt.Sprintf("%d.00", ord1.TotalAmount)
	badCode, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/webhooks/midtrans", "", "", map[string]any{
		"order_id":           ord1.OrderCode,
		"status_code":        "200",
		"gross_amount":       grossStr,
		"signature_key":      "invalid-signature",
		"transaction_id":     "trx-bad-" + tag,
		"payment_type":       "qris",
		"transaction_status": "settlement",
	})
	if badCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for fake signature, got %d", badCode)
	}

	validSig := midtransSig(ord1.OrderCode, "200", grossStr, env.midtrans.ServerKey)
	webhookPayload := map[string]any{
		"order_id":           ord1.OrderCode,
		"status_code":        "200",
		"gross_amount":       grossStr,
		"signature_key":      validSig,
		"transaction_id":     "trx-ok-" + tag,
		"payment_type":       "gopay",
		"transaction_status": "settlement",
		"fraud_status":       "accept",
	}
	okCode1, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/webhooks/midtrans", "", "", webhookPayload)
	okCode2, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/webhooks/midtrans", "", "", webhookPayload)
	if okCode1 != http.StatusOK || okCode2 != http.StatusOK {
		t.Fatalf("expected 200 for valid & idempotent webhook, got %d / %d", okCode1, okCode2)
	}

	var payLogCount int
	var orderStatus string
	_ = env.pool.QueryRow(context.Background(), `SELECT status FROM orders WHERE id::text = $1`, ord1.ID).Scan(&orderStatus)
	_ = env.pool.QueryRow(context.Background(), `SELECT COUNT(*) FROM payment_logs WHERE order_id::text = $1`, ord1.ID).Scan(&payLogCount)
	if orderStatus != "PAID" || payLogCount != 2 {
		t.Fatalf("expected status=PAID and 2 payment_logs, got status=%s logs=%d", orderStatus, payLogCount)
	}

	// Self-cancel pada order PAID harus ditolak 409
	cancelPaidCode, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/orders/"+ord1.OrderCode+"/cancel", custToken, "", nil)
	if cancelPaidCode != http.StatusConflict {
		t.Fatalf("expected 409 when self-cancelling PAID order, got %d", cancelPaidCode)
	}

	// C) Admin Fulfillment Test: PAID -> PACKED -> SHIPPED (wajib resi) -> DELIVERED
	pCode, _ := doTokenReq(env.router, http.MethodPatch, "/api/v1/admin/orders/"+ord1.OrderCode+"/status", adminToken, "", map[string]any{
		"status": "PACKED",
	})
	if pCode != http.StatusOK {
		t.Fatalf("expected 200 PAID->PACKED, got %d", pCode)
	}

	noResiCode, noResiEnv := doTokenReq(env.router, http.MethodPatch, "/api/v1/admin/orders/"+ord1.OrderCode+"/status", adminToken, "", map[string]any{
		"status": "SHIPPED",
	})
	if noResiCode != http.StatusUnprocessableEntity || noResiEnv.Errors["trackingNumber"] == "" {
		t.Fatalf("expected 422 with trackingNumber error, got %d errors=%+v", noResiCode, noResiEnv.Errors)
	}

	shipCode, _ := doTokenReq(env.router, http.MethodPatch, "/api/v1/admin/orders/"+ord1.OrderCode+"/status", adminToken, "", map[string]any{
		"status":         "SHIPPED",
		"courierCompany": "jne",
		"trackingNumber": "JP8829104412",
	})
	if shipCode != http.StatusOK {
		t.Fatalf("expected 200 PACKED->SHIPPED with resi, got %d", shipCode)
	}

	delivCode, _ := doTokenReq(env.router, http.MethodPatch, "/api/v1/admin/orders/"+ord1.OrderCode+"/status", adminToken, "", map[string]any{
		"status": "DELIVERED",
	})
	if delivCode != http.StatusOK {
		t.Fatalf("expected 200 SHIPPED->DELIVERED, got %d", delivCode)
	}

	invalidTransCode, _ := doTokenReq(env.router, http.MethodPatch, "/api/v1/admin/orders/"+ord1.OrderCode+"/status", adminToken, "", map[string]any{
		"status": "PACKED",
	})
	if invalidTransCode != http.StatusConflict {
		t.Fatalf("expected 409 for invalid transition DELIVERED->PACKED, got %d", invalidTransCode)
	}

	// D) Self-Cancel Test (user ke-2 membuat order PENDING_PAYMENT lalu batalkan mandiri -> stok & kuota kembali)
	cust2ID, addr2ID, cust2Tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("cust2-%s@pumve.id", tag), "CUSTOMER")
	fix.setUserCart(t, cust2ID, varID, 3)
	c2Code, c2Env := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", cust2Tok, "idem-cancel-"+tag, map[string]any{
		"addressId":      addr2ID,
		"courierCompany": "jne",
		"courierService": "reg",
		"dropCampaignId": dropID,
	})
	if c2Code != http.StatusCreated {
		t.Fatalf("expected 201 for cust2 order, got %d", c2Code)
	}
	var ordCancel models.Order
	_ = json.Unmarshal(c2Env.Data, &ordCancel)

	// Setelah order ke-2: stock=5 (8-3), quota=1 (2-1)
	cancelOK, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/orders/"+ordCancel.OrderCode+"/cancel", cust2Tok, "", nil)
	if cancelOK != http.StatusOK {
		t.Fatalf("expected 200 on self-cancel PENDING_PAYMENT, got %d", cancelOK)
	}
	_ = env.pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id::text = $1`, varID).Scan(&stockNow)
	_ = env.pool.QueryRow(context.Background(), `SELECT remaining_quota FROM drop_campaigns WHERE id::text = $1`, dropID).Scan(&quotaNow)
	if stockNow != 8 || quotaNow != 2 {
		t.Fatalf("expected stock=8 & quota=2 restored after self-cancel, got stock=%d quota=%d", stockNow, quotaNow)
	}

	// E) Auto-Expire Worker Test (user ke-3 order PENDING_PAYMENT, expires_at dimundurkan -> ProcessExpiredOrders)
	cust3ID, addr3ID, cust3Tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("cust3-%s@pumve.id", tag), "CUSTOMER")
	fix.setUserCart(t, cust3ID, varID, 2)
	c3Code, c3Env := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", cust3Tok, "idem-exp-"+tag, map[string]any{
		"addressId":      addr3ID,
		"courierCompany": "sicepat",
		"courierService": "best",
		"dropCampaignId": dropID,
	})
	if c3Code != http.StatusCreated {
		t.Fatalf("expected 201 for cust3 order, got %d", c3Code)
	}
	var ordExpire models.Order
	_ = json.Unmarshal(c3Env.Data, &ordExpire)

	_, err := env.pool.Exec(context.Background(), `
		UPDATE orders SET expires_at = NOW() - INTERVAL '5 minutes' WHERE id::text = $1
	`, ordExpire.ID)
	if err != nil {
		t.Fatalf("force expire order: %v", err)
	}

	expiredCount, err := worker.ProcessExpiredOrders(context.Background(), env.pool)
	if err != nil {
		t.Fatalf("ProcessExpiredOrders failed: %v", err)
	}
	if expiredCount < 1 {
		t.Fatalf("expected at least 1 expired order processed, got %d", expiredCount)
	}

	var expStatus string
	_ = env.pool.QueryRow(context.Background(), `SELECT status FROM orders WHERE id::text = $1`, ordExpire.ID).Scan(&expStatus)
	_ = env.pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id::text = $1`, varID).Scan(&stockNow)
	_ = env.pool.QueryRow(context.Background(), `SELECT remaining_quota FROM drop_campaigns WHERE id::text = $1`, dropID).Scan(&quotaNow)
	if expStatus != "CANCELLED" || stockNow != 8 || quotaNow != 2 {
		t.Fatalf("expected CANCELLED, stock=8, quota=2 after auto-expire; got status=%s stock=%d quota=%d", expStatus, stockNow, quotaNow)
	}
}

func TestDropNotLaunchedAndMidtrans502Rollback(t *testing.T) {
	env := setupOrderIntegrationEnv(t)
	fix := newFixture(t, env.pool)
	tag := fmt.Sprintf("%d", time.Now().UnixNano())

	custID, addrID, tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("rb-%s@pumve.id", tag), "CUSTOMER")
	prodID, varID := fix.createProductWithVariant(t, "rb-"+tag, 300000, 5)
	futureDropID := fix.createDropCampaign(t, "fut-"+tag, prodID, 2*time.Hour, 24*time.Hour, 3)

	fix.setUserCart(t, custID, varID, 1)
	codeNotLaunched, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", tok, "idem-fut-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
		"dropCampaignId": futureDropID,
	})
	if codeNotLaunched != http.StatusForbidden {
		t.Fatalf("expected 403 DROP_NOT_LAUNCHED, got %d", codeNotLaunched)
	}

	// Uji Rollback Guard saat Midtrans mengembalikan error 500 -> harus 502 dan stok tidak terpotong
	badMidtransSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer badMidtransSrv.Close()

	failingMt := midtrans.NewClient("SB-Mid-server-live-fail", false)
	failingMt.SnapBaseURL = badMidtransSrv.URL
	failingOrderH := &OrderHandler{Pool: env.pool, Biteship: env.biteship, Midtrans: failingMt}

	r := chi.NewRouter()
	r.Group(func(auth chi.Router) {
		auth.Use(middleware.AuthRequired(env.cfg.JWTSecret))
		auth.Post("/api/v1/orders", failingOrderH.CreateOrder)
	})

	liveDropID := fix.createDropCampaign(t, "live-rb-"+tag, prodID, -10*time.Minute, 2*time.Hour, 3)
	code502, _ := doTokenReq(r, http.MethodPost, "/api/v1/orders", tok, "idem-502-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
		"dropCampaignId": liveDropID,
	})
	if code502 != http.StatusBadGateway {
		t.Fatalf("expected 502 Bad Gateway when Midtrans fails, got %d", code502)
	}

	var stockAfter, quotaAfter int
	_ = env.pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id::text = $1`, varID).Scan(&stockAfter)
	_ = env.pool.QueryRow(context.Background(), `SELECT remaining_quota FROM drop_campaigns WHERE id::text = $1`, liveDropID).Scan(&quotaAfter)
	if stockAfter != 5 || quotaAfter != 3 {
		t.Fatalf("expected rollback preserving stock=5 and quota=3, got stock=%d quota=%d", stockAfter, quotaAfter)
	}
}

func TestDevSimulateSettlement(t *testing.T) {
	env := setupOrderIntegrationEnv(t)
	fix := newFixture(t, env.pool)
	tag := fmt.Sprintf("%d", time.Now().UnixNano())

	custID, addrID, tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("devsettle-%s@pumve.id", tag), "CUSTOMER")
	_, _, otherTok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("other-%s@pumve.id", tag), "CUSTOMER")
	_, varID := fix.createProductWithVariant(t, "devsettle-"+tag, 289000, 5)
	fix.setUserCart(t, custID, varID, 1)

	cCode, cEnv := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", tok, "idem-devsettle-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if cCode != http.StatusCreated {
		t.Fatalf("expected 201, got %d", cCode)
	}
	var ord models.Order
	_ = json.Unmarshal(cEnv.Data, &ord)

	// Cross-user attempt must return 403
	forbCode, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/dev/midtrans/simulate-settlement", otherTok, "", map[string]any{
		"orderCode": ord.OrderCode,
	})
	if forbCode != http.StatusForbidden {
		t.Fatalf("expected 403 for other customer, got %d", forbCode)
	}

	// Owner settle succeeds via SHA-512 webhook pipeline
	okCode, okEnv := doTokenReq(env.router, http.MethodPost, "/api/v1/dev/midtrans/simulate-settlement", tok, "", map[string]any{
		"orderCode": ord.OrderCode,
	})
	if okCode != http.StatusOK {
		t.Fatalf("expected 200 on simulate-settlement, got %d (%s)", okCode, okEnv.Message)
	}
	var paidOrd models.Order
	_ = json.Unmarshal(okEnv.Data, &paidOrd)
	if paidOrd.Status != "PAID" || paidOrd.PaidAt == nil {
		t.Fatalf("expected PAID status with paidAt, got status=%s paidAt=%v", paidOrd.Status, paidOrd.PaidAt)
	}
}

func TestSingleUserParallelCheckoutNoDuplicateOrders(t *testing.T) {
	env := setupOrderIntegrationEnv(t)
	fix := newFixture(t, env.pool)
	tag := fmt.Sprintf("%d", time.Now().UnixNano())

	custID, addrID, tok := fix.createUserWithAddress(t, env.cfg, fmt.Sprintf("single-par-%s@pumve.id", tag), "CUSTOMER")
	prodID, varID := fix.createProductWithVariant(t, "single-par-"+tag, 289000, 30)
	_ = fix.createDropCampaign(t, "drop-single-par-"+tag, prodID, -10*time.Minute, 2*time.Hour, 3)
	fix.setUserCart(t, custID, varID, 1)

	const totalReq = 5
	start := make(chan struct{})
	var wg sync.WaitGroup
	var created201, rejected, err500 int32

	for i := 0; i < totalReq; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-start
			code, _ := doTokenReq(env.router, http.MethodPost, "/api/v1/orders", tok, fmt.Sprintf("idem-sp-%s-%d", tag, idx), map[string]any{
				"addressId":           addrID,
				"courierCompany":      "jne",
				"courierService":      "reg",
				"continueNormalPrice": false,
			})
			switch code {
			case http.StatusCreated:
				atomic.AddInt32(&created201, 1)
			case http.StatusUnprocessableEntity, http.StatusConflict:
				atomic.AddInt32(&rejected, 1)
			default:
				if code >= 500 {
					atomic.AddInt32(&err500, 1)
				}
			}
		}(i)
	}
	close(start)
	wg.Wait()

	if created201 != 1 || rejected != 4 || err500 != 0 {
		t.Fatalf("expected 1x201 and 4x422/409 and 0x500, got created=%d rejected=%d err500=%d", created201, rejected, err500)
	}

	var dbOrders int
	_ = env.pool.QueryRow(context.Background(), `SELECT COUNT(*) FROM orders WHERE user_id::text = $1`, custID).Scan(&dbOrders)
	if dbOrders != 1 {
		t.Fatalf("expected exactly 1 order in DB for user, got %d", dbOrders)
	}
}
