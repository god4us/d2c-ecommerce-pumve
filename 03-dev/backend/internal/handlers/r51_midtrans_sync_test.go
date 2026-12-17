package handlers

import (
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
)

func TestR51SyncPaymentSettlement404And401AndWebhook(t *testing.T) {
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
	serverKey := "SB-Mid-server-r51-test-key"

	var mtMode = "404"
	mtSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v2/") && strings.HasSuffix(r.URL.Path, "/status") {
			parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
			orderCode := parts[1]
			w.Header().Set("Content-Type", "application/json")
			switch mtMode {
			case "404":
				w.WriteHeader(http.StatusOK)
				_ = json.NewEncoder(w).Encode(map[string]string{
					"status_code":    "404",
					"status_message": "Transaction doesn't exist.",
				})
			case "401":
				w.WriteHeader(http.StatusOK)
				_ = json.NewEncoder(w).Encode(map[string]string{
					"status_code":    "401",
					"status_message": "Access denied due to unauthorized transaction, please check client or server key",
				})
			case "settlement":
				// Payload nyata Midtrans Core API GET /v2/{orderCode}/status tanpa signature_key & fraud_status kosong
				w.WriteHeader(http.StatusOK)
				_ = json.NewEncoder(w).Encode(map[string]string{
					"order_id":           orderCode,
					"status_code":        "200",
					"status_message":     "Success, transaction is found",
					"gross_amount":       "248500.00",
					"transaction_id":     "tx-r51-" + tag,
					"payment_type":       "qris",
					"transaction_status": "settlement",
					"fraud_status":       "",
				})
			}
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"token":"snap-r51-tok","redirect_url":"https://app.sandbox.midtrans.com/snap/v4/redirection/snap-r51-tok"}`))
	}))
	defer mtSrv.Close()

	mt := midtrans.NewClient(serverKey, false)
	mt.SnapBaseURL = mtSrv.URL + "/snap/v1/transactions"
	mt.CoreBaseURL = mtSrv.URL + "/v2"
	mt.FrontendURL = "http://localhost:3000"

	bs := biteship.NewClient("biteship_test_replace-me", "IDNP6JKT12110", "12110")
	ml := mailer.NewClient("", "2525", "replace-me", "replace-me", "")

	orderH := &OrderHandler{Pool: pool, Biteship: bs, Midtrans: mt}
	webhookH := &WebhookHandler{Pool: pool, Midtrans: mt, Mailer: ml}
	cartH := &CartHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Post("/webhooks/midtrans", webhookH.HandleMidtrans)
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))
			auth.Post("/cart/items", cartH.AddItem)
			auth.Post("/orders", orderH.CreateOrder)
			auth.Post("/orders/{orderCode}/sync-payment", webhookH.SyncOrderPayment)
		})
	})

	fix := newFixture(t, pool)
	_, addrID, custTok := fix.createUserWithAddress(t, cfg, "r51-"+tag+"@pumve.id", "CUSTOMER")
	_, varID := fix.createProductWithVariant(t, "r51-"+tag, 233500, 5)
	_, _ = doTokenReq(r, http.MethodPost, "/api/v1/cart/items", custTok, "", map[string]any{
		"productVariantId": varID,
		"quantity":         1,
	})
	cCode, cEnv := doTokenReq(r, http.MethodPost, "/api/v1/orders", custTok, "idem-r51-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if cCode != http.StatusCreated {
		t.Fatalf("expected 201 CreateOrder, got %d (%s)", cCode, cEnv.Message)
	}
	var ord models.Order
	_ = json.Unmarshal(cEnv.Data, &ord)

	var beforeLogs int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM payment_logs WHERE order_id::text = $1`, ord.ID).Scan(&beforeLogs)

	// 1. Midtrans HTTP 200 dengan body JSON status_code "404" -> tetap aman, tidak mengembalikan sukses palsu
	mtMode = "404"
	s404Code, s404Env := doTokenReq(r, http.MethodPost, "/api/v1/orders/"+ord.OrderCode+"/sync-payment", custTok, "", nil)
	if s404Code != http.StatusOK {
		t.Fatalf("expected 200 safe pending for 404 status_code, got %d (%s)", s404Code, s404Env.Message)
	}
	var ord404 models.Order
	_ = json.Unmarshal(s404Env.Data, &ord404)
	if ord404.Status != "PENDING_PAYMENT" {
		t.Fatalf("expected order to remain PENDING_PAYMENT on 404, got %s", ord404.Status)
	}
	if s404Env.Message != "Pembayaran masih menunggu konfirmasi." {
		t.Fatalf("unexpected pending message: %q", s404Env.Message)
	}

	// 2. Midtrans HTTP 200 dengan body JSON status_code "401" -> kembalikan 502 (tidak disamarkan 200 OK)
	mtMode = "401"
	s401Code, _ := doTokenReq(r, http.MethodPost, "/api/v1/orders/"+ord.OrderCode+"/sync-payment", custTok, "", nil)
	if s401Code != http.StatusBadGateway {
		t.Fatalf("expected 502 for Midtrans Core API 401, got %d", s401Code)
	}

	// 3. Midtrans HTTP 200 settlement tanpa signature_key & fraud_status kosong -> PAID + paid_at + 1 baris payment_logs
	mtMode = "settlement"
	sPaidCode, sPaidEnv := doTokenReq(r, http.MethodPost, "/api/v1/orders/"+ord.OrderCode+"/sync-payment", custTok, "", nil)
	if sPaidCode != http.StatusOK {
		t.Fatalf("expected 200 sync-payment settlement, got %d (%s)", sPaidCode, sPaidEnv.Message)
	}
	var ordPaid models.Order
	_ = json.Unmarshal(sPaidEnv.Data, &ordPaid)
	if ordPaid.Status != "PAID" || ordPaid.PaidAt == nil {
		t.Fatalf("expected synced order PAID with paidAt, got status=%s paidAt=%v", ordPaid.Status, ordPaid.PaidAt)
	}
	if sPaidEnv.Message != "Status pembayaran pesanan diperbarui." {
		t.Fatalf("expected updated message, got %q", sPaidEnv.Message)
	}

	var dbStatus string
	var dbPaidAt *time.Time
	if err := pool.QueryRow(ctx, `SELECT status, paid_at FROM orders WHERE id::text = $1`, ord.ID).Scan(&dbStatus, &dbPaidAt); err != nil {
		t.Fatalf("query db order: %v", err)
	}
	if dbStatus != "PAID" || dbPaidAt == nil {
		t.Fatalf("expected DB order PAID with paid_at NOT NULL, got status=%s paid_at=%v", dbStatus, dbPaidAt)
	}

	var afterLogs int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM payment_logs WHERE order_id::text = $1`, ord.ID).Scan(&afterLogs)
	if afterLogs != beforeLogs+1 {
		t.Fatalf("expected payment_logs to increase by 1 (%d -> %d), got %d", beforeLogs, beforeLogs+1, afterLogs)
	}

	// 4. MidtransWebhook langsung dengan settlement & fraud_status kosong
	_, _ = doTokenReq(r, http.MethodPost, "/api/v1/cart/items", custTok, "", map[string]any{
		"productVariantId": varID,
		"quantity":         1,
	})
	wOrdCode, wOrdEnv := doTokenReq(r, http.MethodPost, "/api/v1/orders", custTok, "idem-r51-wh-"+tag, map[string]any{
		"addressId":      addrID,
		"courierCompany": "jne",
		"courierService": "reg",
	})
	if wOrdCode != http.StatusCreated {
		t.Fatalf("expected 201 second order, got %d (%s)", wOrdCode, wOrdEnv.Message)
	}
	var ord2 models.Order
	_ = json.Unmarshal(wOrdEnv.Data, &ord2)

	grossStr := fmt.Sprintf("%d.00", ord2.TotalAmount)
	sig := mt.ComputeSignature(ord2.OrderCode, "200", grossStr)
	whCode, whEnv := doTokenReq(r, http.MethodPost, "/api/v1/webhooks/midtrans", "", "", map[string]any{
		"order_id":           ord2.OrderCode,
		"status_code":        "200",
		"gross_amount":       grossStr,
		"signature_key":      sig,
		"transaction_id":     "wh-r51-" + tag,
		"payment_type":       "qris",
		"transaction_status": "settlement",
		"fraud_status":       "",
	})
	if whCode != http.StatusOK || !whEnv.Success {
		t.Fatalf("expected 200 webhook settlement, got %d (%s)", whCode, whEnv.Message)
	}

	var dbStatus2 string
	if err := pool.QueryRow(ctx, `SELECT status FROM orders WHERE id::text = $1`, ord2.ID).Scan(&dbStatus2); err != nil {
		t.Fatalf("query second db order: %v", err)
	}
	if dbStatus2 != "PAID" {
		t.Fatalf("expected webhook order status PAID, got %s", dbStatus2)
	}
}
