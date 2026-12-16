package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/joho/godotenv"
	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
)

func TestD52SizeChartMultiImageDeleteAndDynamicDrops(t *testing.T) {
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

	scH := &SizeChartHandler{Pool: pool}
	adminH := &AdminHandler{Pool: pool}
	catH := &CatalogHandler{Pool: pool}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/size-charts", scH.ListPublic)
		api.Group(func(pub chi.Router) {
			pub.Use(middleware.OptionalAuth(cfg.JWTSecret))
			pub.Get("/home", catH.GetHome)
			pub.Get("/drops/active", catH.GetActiveDrop)
			pub.Get("/products/{slug}", catH.GetProductBySlug)
		})
		api.Group(func(adm chi.Router) {
			adm.Use(middleware.AuthRequired(cfg.JWTSecret))
			adm.Use(middleware.RequireRole("ADMIN"))
			adm.Get("/admin/metrics", adminH.GetMetrics)
			adm.Get("/admin/size-charts", scH.ListPublic)
			adm.Post("/admin/size-charts", scH.CreateAdmin)
			adm.Patch("/admin/size-charts/{id}", scH.UpdateAdmin)
			adm.Delete("/admin/size-charts/{id}", scH.DeleteAdmin)
			adm.Post("/admin/products", adminH.CreateProduct)
			adm.Patch("/admin/products/{id}", adminH.UpdateProduct)
			adm.Delete("/admin/products/{id}", adminH.DeleteProduct)
			adm.Post("/admin/drops", adminH.CreateDrop)
			adm.Delete("/admin/drops/{id}", adminH.DeleteDrop)
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	adminUserID, _, adminTok := fix.createUserWithAddress(t, cfg, "d52adm-"+tag+"@pumve.id", "ADMIN")
	var tmplID, prodNoOrdersID, prodWithOrdersID, tempDropID string
	var tempOrderID string
	t.Cleanup(func() {
		c := context.Background()
		if tempOrderID != "" {
			_, _ = pool.Exec(c, `DELETE FROM order_items WHERE order_id::text = $1`, tempOrderID)
			_, _ = pool.Exec(c, `DELETE FROM orders WHERE id::text = $1`, tempOrderID)
		}
		if tempDropID != "" {
			_, _ = pool.Exec(c, `DELETE FROM drop_campaigns WHERE id::text = $1`, tempDropID)
		}
		if prodNoOrdersID != "" {
			_, _ = pool.Exec(c, `DELETE FROM products WHERE id::text = $1`, prodNoOrdersID)
		}
		if prodWithOrdersID != "" {
			_, _ = pool.Exec(c, `DELETE FROM products WHERE id::text = $1`, prodWithOrdersID)
		}
		if tmplID != "" {
			_, _ = pool.Exec(c, `DELETE FROM size_chart_templates WHERE id::text = $1`, tmplID)
		}
	})

	// 1) Size Chart Templates CRUD
	{
		badCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/admin/size-charts", adminTok, "", map[string]any{
			"name":    "Invalid One Col " + tag,
			"columns": []string{"Ukuran"},
			"rows":    [][]string{{"S"}},
		})
		if badCode != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 for <2 columns, got %d", badCode)
		}

		cCode, cEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/size-charts", adminTok, "", map[string]any{
			"name":    "Topi Bucket Test " + tag,
			"notes":   "Ukuran kepala dewasa",
			"columns": []string{"Ukuran", "Lingkar Kepala (cm)", "Brim (cm)"},
			"rows":    [][]string{{"ALL SIZE", "58", "6.5"}},
		})
		if cCode != http.StatusCreated {
			t.Fatalf("expected 201 create size chart template, got %d (%s)", cCode, cEnv.Message)
		}
		var tmpl models.SizeChartTemplate
		_ = json.Unmarshal(cEnv.Data, &tmpl)
		tmplID = tmpl.ID

		dupCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/admin/size-charts", adminTok, "", map[string]any{
			"name":    "Topi Bucket Test " + tag,
			"columns": []string{"Ukuran", "Lebar"},
			"rows":    [][]string{{"S", "50"}},
		})
		if dupCode != http.StatusConflict {
			t.Fatalf("expected 409 duplicate template name, got %d", dupCode)
		}

		pCode, pEnv := doTokenReq(r, http.MethodPatch, "/api/v1/admin/size-charts/"+tmplID, adminTok, "", map[string]any{
			"notes": "Updated notes " + tag,
		})
		if pCode != http.StatusOK {
			t.Fatalf("expected 200 update size chart, got %d (%s)", pCode, pEnv.Message)
		}
	}

	// 2) Multi-image validation (0 / >5 rejected 422, 3 photos accepted, PATCH 2 photos & sizeChartTemplateId)
	{
		tooMany := make([]map[string]any, 6)
		for i := range tooMany {
			tooMany[i] = map[string]any{"imageUrl": fmt.Sprintf("/images/editorial/p%d.png", i+1), "isPrimary": i == 0}
		}
		code6, _ := doTokenReq(r, http.MethodPost, "/api/v1/admin/products", adminTok, "", map[string]any{
			"categoryId": "baju",
			"name":       "Too Many Photos " + tag,
			"slug":       "too-many-" + tag,
			"gender":     "UNISEX",
			"basePrice":  250000,
			"weightGram": 300,
			"images":     tooMany,
			"variants": []map[string]any{
				{"skuCode": "SKU-6-" + tag, "size": "M", "colorName": "Black", "stockQty": 5},
			},
		})
		if code6 != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 for >5 images, got %d", code6)
		}

		prodSlug := "d52-multi-prod-" + tag
		cCode, cEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/products", adminTok, "", map[string]any{
			"categoryId":          "baju",
			"name":                "D52 Multi Image Tee " + tag,
			"slug":                prodSlug,
			"description":         "Produk uji multi foto",
			"gender":              "UNISEX",
			"materialInfo":        "Cotton 280 GSM",
			"basePrice":           299000,
			"weightGram":          320,
			"sizeChartTemplateId": tmplID,
			"images": []map[string]any{
				{"imageUrl": "/images/editorial/p1_w001.png", "isPrimary": true},
				{"imageUrl": "/images/editorial/p2_w001.png", "isPrimary": false},
				{"imageUrl": "/images/editorial/p3_w001.png", "isPrimary": false},
			},
			"variants": []map[string]any{
				{"skuCode": "SKU-M1-" + tag, "size": "ALL SIZE", "colorName": "Jet Black", "stockQty": 10},
			},
		})
		if cCode != http.StatusCreated {
			t.Fatalf("expected 201 create multi-image product, got %d (%s)", cCode, cEnv.Message)
		}
		var created models.Product
		_ = json.Unmarshal(cEnv.Data, &created)
		prodNoOrdersID = created.ID
		if !created.IsActive || len(created.Images) != 3 || created.SizeChartTemplate == nil || created.SizeChartTemplate.ID != tmplID {
			t.Fatalf("unexpected created product state: active=%v imgs=%d tmpl=%+v", created.IsActive, len(created.Images), created.SizeChartTemplate)
		}

		// Public GET /products/{slug} must include all 3 images and sizeChartTemplate
		pubCode, pubEnv := doTokenReq(r, http.MethodGet, "/api/v1/products/"+prodSlug, "", "", nil)
		if pubCode != http.StatusOK {
			t.Fatalf("expected 200 GET product by slug, got %d", pubCode)
		}
		var pubProd models.Product
		_ = json.Unmarshal(pubEnv.Data, &pubProd)
		if len(pubProd.Images) != 3 || pubProd.SizeChartTemplate == nil {
			t.Fatalf("expected 3 images & template on PDP, got imgs=%d tmpl=%v", len(pubProd.Images), pubProd.SizeChartTemplate)
		}

		// PATCH product to 2 images & clear sizeChartTemplateId = null
		uCode, uEnv := doTokenReq(r, http.MethodPatch, "/api/v1/admin/products/"+prodNoOrdersID, adminTok, "", map[string]any{
			"sizeChartTemplateId": nil,
			"images": []map[string]any{
				{"imageUrl": "/images/editorial/p4_w001.png", "isPrimary": false},
				{"imageUrl": "/images/editorial/p1_ov01.png", "isPrimary": true},
			},
		})
		if uCode != http.StatusOK {
			t.Fatalf("expected 200 PATCH product images, got %d (%s)", uCode, uEnv.Message)
		}
		var updated models.Product
		_ = json.Unmarshal(uEnv.Data, &updated)
		if len(updated.Images) != 2 || !updated.Images[0].IsPrimary || updated.Images[0].ImageURL != "/images/editorial/p1_ov01.png" || updated.SizeChartTemplate != nil {
			t.Fatalf("unexpected PATCH sync result: imgs=%+v tmpl=%v", updated.Images, updated.SizeChartTemplate)
		}
	}

	// 3) DELETE /api/v1/admin/products/{id}: hard-delete vs soft-archive
	{
		// 3a) Hard delete product without orders
		delCode, delEnv := doTokenReq(r, http.MethodDelete, "/api/v1/admin/products/"+prodNoOrdersID, adminTok, "", nil)
		if delCode != http.StatusOK {
			t.Fatalf("expected 200 hard delete, got %d (%s)", delCode, delEnv.Message)
		}
		var resMap map[string]bool
		_ = json.Unmarshal(delEnv.Data, &resMap)
		if !resMap["deleted"] || resMap["archived"] {
			t.Fatalf("expected deleted=true, archived=false, got %+v", resMap)
		}
		prodNoOrdersID = ""

		// 3b) Create second product + synthetic order_items -> must soft-archive!
		cCode, cEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/products", adminTok, "", map[string]any{
			"categoryId": "baju",
			"name":       "D52 Ordered Prod " + tag,
			"slug":       "d52-ordered-" + tag,
			"gender":     "UNISEX",
			"basePrice":  199000,
			"weightGram": 250,
			"images":     []map[string]any{{"imageUrl": "/images/editorial/p1_w001.png", "isPrimary": true}},
			"variants": []map[string]any{
				{"skuCode": "SKU-ORD-" + tag, "size": "M", "colorName": "Black", "stockQty": 5},
			},
		})
		if cCode != http.StatusCreated {
			t.Fatalf("expected 201 create second product, got %d", cCode)
		}
		var ordProd models.Product
		_ = json.Unmarshal(cEnv.Data, &ordProd)
		prodWithOrdersID = ordProd.ID
		varID := ordProd.Variants[0].ID

		if err := pool.QueryRow(ctx, `
			INSERT INTO orders (order_code, user_id, idempotency_key, status, subtotal_amount, total_amount)
			VALUES ($1, $2, $3, 'PAID', 199000, 199000)
			RETURNING id::text
		`, "PMV-TEST-ARCH-"+tag, adminUserID, "idem-arch-"+tag).Scan(&tempOrderID); err != nil {
			t.Fatalf("insert synthetic order: %v", err)
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO order_items (order_id, product_variant_id, product_name_snapshot, variant_label_snapshot, unit_price, quantity, weight_gram_snapshot)
			VALUES ($1, $2, 'Ordered', 'M / Black', 199000, 1, 250)
		`, tempOrderID, varID); err != nil {
			t.Fatalf("insert synthetic order item: %v", err)
		}

		archCode, archEnv := doTokenReq(r, http.MethodDelete, "/api/v1/admin/products/"+prodWithOrdersID, adminTok, "", nil)
		if archCode != http.StatusOK {
			t.Fatalf("expected 200 soft-archive, got %d (%s)", archCode, archEnv.Message)
		}
		var archMap map[string]bool
		_ = json.Unmarshal(archEnv.Data, &archMap)
		if !archMap["archived"] || archMap["deleted"] {
			t.Fatalf("expected archived=true, deleted=false, got %+v", archMap)
		}

		var isAct bool
		if err := pool.QueryRow(ctx, `SELECT is_active FROM products WHERE id::text = $1`, prodWithOrdersID).Scan(&isAct); err != nil || isAct {
			t.Fatalf("expected product is_active=false after archive, got active=%v err=%v", isAct, err)
		}
	}

	// 4) Dynamic Active / Empty First-Drop + Admin Metrics paidOrdersToShip
	{
		// Temporarily save active drops state, set all inactive, test /drops/active -> 200 data:null, then restore!
		var activeIDs []string
		rows, err := pool.Query(ctx, `SELECT id::text FROM drop_campaigns WHERE is_active = TRUE`)
		if err == nil {
			for rows.Next() {
				var did string
				if rows.Scan(&did) == nil {
					activeIDs = append(activeIDs, did)
				}
			}
			rows.Close()
		}
		defer func() {
			if len(activeIDs) > 0 {
				_, _ = pool.Exec(context.Background(), `UPDATE drop_campaigns SET is_active = TRUE WHERE id::text = ANY($1)`, activeIDs)
			}
		}()

		_, _ = pool.Exec(ctx, `UPDATE drop_campaigns SET is_active = FALSE WHERE is_active = TRUE`)

		emptyCode, emptyEnv := doTokenReq(r, http.MethodGet, "/api/v1/drops/active", "", "", nil)
		if emptyCode != http.StatusOK || string(emptyEnv.Data) != "null" {
			t.Fatalf("expected 200 with data:null when no active drop, got %d data=%s", emptyCode, string(emptyEnv.Data))
		}

		// Create temporary UPCOMING drop -> /drops/active returns UPCOMING; /home syncs same slug!
		now := time.Now().UTC()
		dCode, dEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/drops", adminTok, "", map[string]any{
			"title":           "Upcoming Test Drop " + tag,
			"slug":            "upcoming-drop-" + tag,
			"launchAt":        now.Add(2 * time.Hour),
			"endsAt":          now.Add(26 * time.Hour),
			"discountPercent": 40,
			"maxQuota":        5,
			"maxQtyPerUser":   1,
			"isActive":        true,
			"productIds":      []string{},
		})
		if dCode != http.StatusCreated {
			t.Fatalf("expected 201 create upcoming drop, got %d", dCode)
		}
		var dCamp models.DropCampaign
		_ = json.Unmarshal(dEnv.Data, &dCamp)
		tempDropID = dCamp.ID

		actCode, actEnv := doTokenReq(r, http.MethodGet, "/api/v1/drops/active", "", "", nil)
		if actCode != http.StatusOK {
			t.Fatalf("expected 200 active upcoming drop, got %d", actCode)
		}
		var actPayload models.DropDetailPayload
		_ = json.Unmarshal(actEnv.Data, &actPayload)
		if actPayload.Campaign.Slug != dCamp.Slug || actPayload.Campaign.Status != "UPCOMING" {
			t.Fatalf("expected UPCOMING drop %s, got %+v", dCamp.Slug, actPayload.Campaign)
		}

		mCode, mEnv := doTokenReq(r, http.MethodGet, "/api/v1/admin/metrics", adminTok, "", nil)
		if mCode != http.StatusOK {
			t.Fatalf("expected 200 admin metrics, got %d", mCode)
		}
		var mData models.AdminDashboardMetrics
		_ = json.Unmarshal(mEnv.Data, &mData)
		if mData.PaidOrdersToShip < 1 {
			t.Fatalf("expected paidOrdersToShip >= 1 (including synthetic PAID order), got %+v", mData)
		}
	}
}
