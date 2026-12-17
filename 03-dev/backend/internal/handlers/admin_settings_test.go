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
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
)

func TestAdminShippingSettingsAndPrivacyAndRatesIntegration(t *testing.T) {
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

	if err := database.MigrateUp(ctx, pool); err != nil {
		t.Fatalf("MigrateUp: %v", err)
	}

	// Capture Biteship payload sent by ShippingHandler.GetRates
	var lastBiteshipPayload map[string]any
	bsSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/rates/couriers" {
			_ = json.NewDecoder(r.Body).Decode(&lastBiteshipPayload)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"pricing":[{"company":"jne","courier_name":"JNE","courier_service_code":"reg","courier_service_name":"JNE Reguler","shipment_duration_range":"1-2","shipment_duration_unit":"days","price":18000}]}`))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"areas":[]}`))
	}))
	defer bsSrv.Close()

	// Use empty env origin to prove DB store_settings drives shipping/rates and empty DB+env yields 422
	bsLive := biteship.NewClient("biteship_live_mock_key_for_test", "", "")
	bsLive.BaseURL = bsSrv.URL

	bsSim := biteship.NewClient("biteship_test_replace-me", "", "")

	adminSettingsH := &AdminSettingsHandler{Pool: pool, Biteship: bsSim}
	shippingH := &ShippingHandler{Pool: pool, Biteship: bsLive}
	cartH := &CartHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))
			auth.Group(func(cust chi.Router) {
				cust.Use(middleware.RequireRole("CUSTOMER"))
				cust.Post("/cart/items", cartH.AddItem)
				cust.Post("/shipping/rates", shippingH.GetRates)
			})
			auth.Group(func(adm chi.Router) {
				adm.Use(middleware.RequireRole("ADMIN"))
				adm.Get("/admin/settings/shipping", adminSettingsH.GetShippingSettings)
				adm.Patch("/admin/settings/shipping", adminSettingsH.UpdateShippingSettings)
				adm.Get("/admin/settings/shipping/areas", adminSettingsH.SearchShippingAreas)
			})
		})
	})

	// Preserve original store_settings row and restore after test
	var prevLabel, prevArea, prevPostal string
	_ = pool.QueryRow(ctx, `SELECT origin_label, origin_area_id, origin_postal_code FROM public.store_settings WHERE id = 1`).Scan(&prevLabel, &prevArea, &prevPostal)
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `
			INSERT INTO public.store_settings (id, origin_label, origin_area_id, origin_postal_code, updated_at)
			VALUES (1, $1, $2, $3, NOW())
			ON CONFLICT (id) DO UPDATE SET
				origin_label = EXCLUDED.origin_label,
				origin_area_id = EXCLUDED.origin_area_id,
				origin_postal_code = EXCLUDED.origin_postal_code,
				updated_at = NOW()
		`, prevLabel, prevArea, prevPostal)
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	_, _, adminTok := fix.createUserWithAddress(t, cfg, "admset-"+tag+"@pumve.id", "ADMIN")
	_, custAddrID, custTok := fix.createUserWithAddress(t, cfg, "custset-"+tag+"@pumve.id", "CUSTOMER")
	_, varID := fix.createProductWithVariant(t, "set-"+tag, 250000, 10)

	// Add item to customer cart so shipping/rates works
	addCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/cart/items", custTok, "", map[string]any{
		"productVariantId": varID,
		"quantity":         1,
	})
	if addCode != http.StatusCreated && addCode != http.StatusOK {
		t.Fatalf("expected cart add 200/201, got %d", addCode)
	}

	// 1) CUSTOMER must receive 403 on admin settings endpoints
	if code, _ := doTokenReq(r, http.MethodGet, "/api/v1/admin/settings/shipping", custTok, "", nil); code != http.StatusForbidden {
		t.Fatalf("expected 403 for CUSTOMER GET /admin/settings/shipping, got %d", code)
	}
	if code, _ := doTokenReq(r, http.MethodPatch, "/api/v1/admin/settings/shipping", custTok, "", map[string]any{
		"originLabel":      "Bandung",
		"originAreaId":     "IDNP6JBR40115",
		"originPostalCode": "40115",
	}); code != http.StatusForbidden {
		t.Fatalf("expected 403 for CUSTOMER PATCH /admin/settings/shipping, got %d", code)
	}
	if code, _ := doTokenReq(r, http.MethodGet, "/api/v1/admin/settings/shipping/areas?q=Bandung", custTok, "", nil); code != http.StatusForbidden {
		t.Fatalf("expected 403 for CUSTOMER GET /admin/settings/shipping/areas, got %d", code)
	}

	// 2) Invalid postal code returns 422
	badCode, badEnv := doTokenReq(r, http.MethodPatch, "/api/v1/admin/settings/shipping", adminTok, "", map[string]any{
		"originLabel":      "Bandung Wetan",
		"originAreaId":     "IDNP6JBR40115",
		"originPostalCode": "4011",
	})
	if badCode != http.StatusUnprocessableEntity || badEnv.Errors["originPostalCode"] == "" {
		t.Fatalf("expected 422 for invalid postal code, got %d (%+v)", badCode, badEnv)
	}

	// 3) Admin search areas returns 200
	areaCode, _ := doTokenReq(r, http.MethodGet, "/api/v1/admin/settings/shipping/areas?q=Bandung", adminTok, "", nil)
	if areaCode != http.StatusOK {
		t.Fatalf("expected 200 for admin area search, got %d", areaCode)
	}

	// 4) Admin valid update -> 200 and read by POST /shipping/rates without leaking origin
	updCode, updEnv := doTokenReq(r, http.MethodPatch, "/api/v1/admin/settings/shipping", adminTok, "", map[string]any{
		"originLabel":      "Bandung Wetan, Kota Bandung",
		"originAreaId":     "IDNP6JBR40115",
		"originPostalCode": "40115",
	})
	if updCode != http.StatusOK {
		t.Fatalf("expected 200 PATCH /admin/settings/shipping, got %d (%s)", updCode, updEnv.Message)
	}
	var saved models.ShippingSettings
	_ = json.Unmarshal(updEnv.Data, &saved)
	if saved.OriginPostalCode != "40115" || saved.OriginAreaID != "IDNP6JBR40115" {
		t.Fatalf("unexpected saved settings: %+v", saved)
	}

	reqBody, _ := json.Marshal(map[string]string{"addressId": custAddrID})
	rateReq := httptest.NewRequest(http.MethodPost, "/api/v1/shipping/rates", bytes.NewReader(reqBody))
	rateReq.Header.Set("Content-Type", "application/json")
	rateReq.Header.Set("Authorization", "Bearer "+custTok)
	rateRec := httptest.NewRecorder()
	r.ServeHTTP(rateRec, rateReq)
	if rateRec.Code != http.StatusOK {
		t.Fatalf("expected 200 POST /shipping/rates, got %d (%s)", rateRec.Code, rateRec.Body.String())
	}
	if lastBiteshipPayload["origin_postal_code"] != "40115" || lastBiteshipPayload["origin_area_id"] != "IDNP6JBR40115" {
		t.Fatalf("expected Biteship payload to use store_settings origin (40115), got %+v", lastBiteshipPayload)
	}
	rawRateResp := rateRec.Body.String()
	if strings.Contains(rawRateResp, "40115") || strings.Contains(rawRateResp, "IDNP6JBR40115") || strings.Contains(rawRateResp, "Bandung Wetan") {
		t.Fatalf("POST /shipping/rates leaked origin data in customer response: %s", rawRateResp)
	}

	// 5) When both store_settings and env origin are empty -> 422
	if _, err := pool.Exec(ctx, `UPDATE public.store_settings SET origin_label = '', origin_area_id = '', origin_postal_code = '' WHERE id = 1`); err != nil {
		t.Fatalf("clear store_settings: %v", err)
	}
	emptyCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/shipping/rates", custTok, "", map[string]any{"addressId": custAddrID})
	if emptyCode != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422 when both store_settings and env origin are empty, got %d", emptyCode)
	}
}
