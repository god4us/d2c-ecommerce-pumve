package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/joho/godotenv"
	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/integrations/mailer"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/security"
)

func TestD51LookbookCategoriesUsersResetGoogleAndUpload(t *testing.T) {
	_ = godotenv.Load("../../.env")
	cfg := config.Load()
	if os.Getenv("DATABASE_URL") == "" && cfg.DatabaseURL == "" {
		cfg.DatabaseURL = "postgres://postgres:postgres@localhost:5432/pumve_db?sslmode=disable"
	}
	cfg.AppEnv = "development"

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	pool, err := database.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		t.Fatalf("connect pumve_db: %v", err)
	}
	t.Cleanup(func() { pool.Close() })

	tmpUploadDir := t.TempDir()
	ml := mailer.NewClient("", "2525", "replace-me", "replace-me", "")
	googleSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tok := r.URL.Query().Get("id_token")
		if tok != "valid-google-token" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{
			"sub":            "google-sub-test-999",
			"email":          "google.tester." + fmt.Sprintf("%d", time.Now().UnixNano()) + "@pumve.id",
			"email_verified": "true",
			"name":           "Google Tester",
			"aud":            "test-google-client-id",
		})
	}))
	defer googleSrv.Close()

	cfgWithGoogle := cfg
	cfgWithGoogle.GoogleClientID = "test-google-client-id"

	authH := &AuthHandler{Pool: pool, Cfg: cfg, Mailer: ml}
	authGoogleH := &AuthHandler{Pool: pool, Cfg: cfgWithGoogle, Mailer: ml, GoogleTokenInfoURL: googleSrv.URL}
	catH := &CategoryHandler{Pool: pool}
	lbH := &LookbookHandler{Pool: pool}
	adminH := &AdminHandler{Pool: pool}
	uploadH := &UploadHandler{UploadDir: tmpUploadDir, AppBaseURL: "http://localhost:8080"}

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/categories", catH.ListPublic)
		api.Get("/lookbook", lbH.ListPublic)
		api.Get("/lookbook/{slug}", lbH.GetBySlugPublic)
		api.Post("/auth/register", authH.Register)
		api.Post("/auth/login", authH.Login)
		api.Post("/auth/forgot-password", authH.ForgotPassword)
		api.Post("/auth/reset-password", authH.ResetPassword)
		api.Post("/auth/google", authH.GoogleLogin)
		api.Post("/auth/google-configured", authGoogleH.GoogleLogin)

		api.Group(func(adm chi.Router) {
			adm.Use(middleware.AuthRequired(cfg.JWTSecret))
			adm.Use(middleware.RequireRole("ADMIN"))
			adm.Post("/admin/upload", uploadH.UploadImage)
			adm.Get("/admin/users", adminH.ListUsers)
			adm.Post("/admin/categories", catH.CreateAdmin)
			adm.Patch("/admin/categories/{id}", catH.UpdateAdmin)
			adm.Delete("/admin/categories/{id}", catH.DeleteAdmin)
			adm.Get("/admin/lookbook", lbH.ListAdmin)
			adm.Post("/admin/lookbook", lbH.CreateAdmin)
			adm.Patch("/admin/lookbook/{id}", lbH.UpdateAdmin)
			adm.Delete("/admin/lookbook/{id}", lbH.DeleteAdmin)
			adm.Post("/admin/products", adminH.CreateProduct)
		})
	})

	tag := fmt.Sprintf("%d", time.Now().UnixNano())
	fix := newFixture(t, pool)
	var createdCatID, createdPostID, createdProdID, googleUserEmail string
	t.Cleanup(func() {
		c := context.Background()
		if createdProdID != "" {
			_, _ = pool.Exec(c, `DELETE FROM product_variants WHERE product_id::text = $1`, createdProdID)
			_, _ = pool.Exec(c, `DELETE FROM product_images WHERE product_id::text = $1`, createdProdID)
			_, _ = pool.Exec(c, `DELETE FROM products WHERE id::text = $1`, createdProdID)
		}
		if createdCatID != "" {
			_, _ = pool.Exec(c, `DELETE FROM categories WHERE id::text = $1`, createdCatID)
		}
		if createdPostID != "" {
			_, _ = pool.Exec(c, `DELETE FROM lookbook_posts WHERE id::text = $1`, createdPostID)
		}
		if googleUserEmail != "" {
			_, _ = pool.Exec(c, `DELETE FROM users WHERE email = $1`, googleUserEmail)
		}
	})

	_, _, adminTok := fix.createUserWithAddress(t, cfg, "d51adm-"+tag+"@pumve.id", "ADMIN")

	// 1) Upload validation: reject .txt (422) & accept valid PNG (201)
	{
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		fw, _ := mw.CreateFormFile("file", "bad.txt")
		_, _ = fw.Write([]byte("not an image"))
		_ = mw.Close()

		req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/upload", &buf)
		req.Header.Set("Authorization", "Bearer "+adminTok)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 for non-image upload, got %d (%s)", rec.Code, rec.Body.String())
		}

		// Valid minimal PNG header + bytes
		pngBytes := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 'I', 'H', 'D', 'R'}
		var bufOk bytes.Buffer
		mwOk := multipart.NewWriter(&bufOk)
		fwOk, _ := mwOk.CreateFormFile("file", "photo.png")
		_, _ = fwOk.Write(pngBytes)
		_ = mwOk.Close()

		reqOk := httptest.NewRequest(http.MethodPost, "/api/v1/admin/upload", &bufOk)
		reqOk.Header.Set("Authorization", "Bearer "+adminTok)
		reqOk.Header.Set("Content-Type", mwOk.FormDataContentType())
		recOk := httptest.NewRecorder()
		r.ServeHTTP(recOk, reqOk)
		if recOk.Code != http.StatusCreated {
			t.Fatalf("expected 201 for PNG upload, got %d (%s)", recOk.Code, recOk.Body.String())
		}
		var upEnv apiEnvelope
		_ = json.Unmarshal(recOk.Body.Bytes(), &upEnv)
		var upData map[string]string
		_ = json.Unmarshal(upEnv.Data, &upData)
		if !strings.HasPrefix(upData["url"], "http://localhost:8080/uploads/") {
			t.Fatalf("unexpected upload url: %s", upData["url"])
		}
		if _, err := os.Stat(filepath.Join(tmpUploadDir, upData["filename"])); err != nil {
			t.Fatalf("uploaded file missing on disk: %v", err)
		}
	}

	// 2) Dynamic Categories CRUD + 409 when in use + Product with optional cuttingType & ALL SIZE
	{
		cCode, cEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/categories", adminTok, "", map[string]any{
			"name": "Aksesoris " + tag,
		})
		if cCode != http.StatusCreated {
			t.Fatalf("expected 201 create category, got %d (%s)", cCode, cEnv.Message)
		}
		var cat models.Category
		_ = json.Unmarshal(cEnv.Data, &cat)
		createdCatID = cat.ID

		// Create Product without cuttingType and with ALL SIZE
		pCode, pEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/products", adminTok, "", map[string]any{
			"categoryId":  cat.ID,
			"name":        "PUMVE Sling Bag " + tag,
			"slug":        "pumve-sling-bag-" + tag,
			"description": "Tas selempang",
			"gender":      "UNISEX",
			"cuttingType": "",
			"basePrice":   199000,
			"weightGram":  250,
			"isActive":    true,
			"imageUrl":    "/images/editorial/p1_w001.png",
			"variants": []map[string]any{
				{"skuCode": "SLG-" + tag, "size": "ALL SIZE", "colorName": "Black", "stockQty": 5},
			},
		})
		if pCode != http.StatusCreated {
			t.Fatalf("expected 201 create product without cuttingType, got %d (%s)", pCode, pEnv.Message)
		}
		var prod models.Product
		_ = json.Unmarshal(pEnv.Data, &prod)
		createdProdID = prod.ID
		if prod.CuttingType != "" || prod.Variants[0].Size != "ALL SIZE" {
			t.Fatalf("unexpected product fields: cutting=%q size=%q", prod.CuttingType, prod.Variants[0].Size)
		}

		// Delete category in use -> 409
		delInUse, _ := doTokenReq(r, http.MethodDelete, "/api/v1/admin/categories/"+cat.ID, adminTok, "", nil)
		if delInUse != http.StatusConflict {
			t.Fatalf("expected 409 when deleting category in use, got %d", delInUse)
		}
	}

	// 3) Lookbook CRUD
	{
		lCode, lEnv := doTokenReq(r, http.MethodPost, "/api/v1/admin/lookbook", adminTok, "", map[string]any{
			"title":         "Jurnal Uji " + tag,
			"tag":           "MATERIAL",
			"coverImageUrl": "/images/editorial/p1_ov01.png",
			"excerpt":       "Ringkasan jurnal uji",
			"content":       "Paragraf pertama.\n\nParagraf kedua.",
			"isPublished":   true,
		})
		if lCode != http.StatusCreated {
			t.Fatalf("expected 201 lookbook create, got %d (%s)", lCode, lEnv.Message)
		}
		var post models.LookbookPost
		_ = json.Unmarshal(lEnv.Data, &post)
		createdPostID = post.ID

		gCode, _ := doTokenReq(r, http.MethodGet, "/api/v1/lookbook/"+post.Slug, "", "", nil)
		if gCode != http.StatusOK {
			t.Fatalf("expected 200 public get lookbook by slug, got %d", gCode)
		}

		uCode, _ := doTokenReq(r, http.MethodPatch, "/api/v1/admin/lookbook/"+post.ID, adminTok, "", map[string]any{
			"tag": "VOL. 01",
		})
		if uCode != http.StatusOK {
			t.Fatalf("expected 200 update lookbook, got %d", uCode)
		}

		dCode, _ := doTokenReq(r, http.MethodDelete, "/api/v1/admin/lookbook/"+post.ID, adminTok, "", nil)
		if dCode != http.StatusOK {
			t.Fatalf("expected 200 delete lookbook, got %d", dCode)
		}
		createdPostID = ""
	}

	// 4) Admin Users (never exposes password_hash)
	{
		uCode, uEnv := doTokenReq(r, http.MethodGet, "/api/v1/admin/users?q=rifky", adminTok, "", nil)
		if uCode != http.StatusOK {
			t.Fatalf("expected 200 admin users, got %d", uCode)
		}
		if strings.Contains(string(uEnv.Data), "password") {
			t.Fatalf("admin/users leaked password field in JSON")
		}
	}

	// 5) Forgot Password & Reset Password
	{
		userEmail := "reset-" + tag + "@pumve.id"
		regCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/auth/register", "", "", map[string]any{
			"fullName": "Reset Tester",
			"email":    userEmail,
			"password": "oldpassword123",
			"phone":    "081234567890",
		})
		if regCode != http.StatusCreated {
			t.Fatalf("expected 201 register for reset test, got %d", regCode)
		}
		t.Cleanup(func() {
			_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE email = $1`, userEmail)
		})

		fCode, fEnv := doTokenReq(r, http.MethodPost, "/api/v1/auth/forgot-password", "", "", map[string]any{
			"email": userEmail,
		})
		if fCode != http.StatusOK {
			t.Fatalf("expected 200 forgot-password, got %d", fCode)
		}
		var fData map[string]string
		_ = json.Unmarshal(fEnv.Data, &fData)
		parsedURL, err := url.Parse(fData["devResetUrl"])
		if err != nil || parsedURL.Query().Get("token") == "" {
			t.Fatalf("expected devResetUrl with token, got %+v", fData)
		}
		rawTok := parsedURL.Query().Get("token")

		rCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/auth/reset-password", "", "", map[string]any{
			"token":       rawTok,
			"newPassword": "newpassword123",
		})
		if rCode != http.StatusOK {
			t.Fatalf("expected 200 reset-password, got %d", rCode)
		}

		// Reuse token must fail 400
		reuseCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/auth/reset-password", "", "", map[string]any{
			"token":       rawTok,
			"newPassword": "anotherpassword123",
		})
		if reuseCode != http.StatusBadRequest {
			t.Fatalf("expected 400 on reused reset token, got %d", reuseCode)
		}

		// Login with new password succeeds
		lCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/auth/login", "", "", map[string]any{
			"email":    userEmail,
			"password": "newpassword123",
		})
		if lCode != http.StatusOK {
			t.Fatalf("expected 200 login with new password, got %d", lCode)
		}
	}

	// 6) Google OAuth dual-mode: 501 when unconfigured, 200 with valid tokeninfo
	{
		unconfCode, _ := doTokenReq(r, http.MethodPost, "/api/v1/auth/google", "", "", map[string]any{
			"idToken": "anything",
		})
		if unconfCode != http.StatusNotImplemented && cfg.GoogleClientID == "" {
			t.Fatalf("expected 501 when GOOGLE_CLIENT_ID empty, got %d", unconfCode)
		}

		gCode, gEnv := doTokenReq(r, http.MethodPost, "/api/v1/auth/google-configured", "", "", map[string]any{
			"idToken": "valid-google-token",
		})
		if gCode != http.StatusOK {
			t.Fatalf("expected 200 google login, got %d (%s)", gCode, gEnv.Message)
		}
		var ap models.AuthPayload
		_ = json.Unmarshal(gEnv.Data, &ap)
		googleUserEmail = ap.User.Email
		if _, err := security.ParseToken(cfg.JWTSecret, ap.Token); err != nil {
			t.Fatalf("invalid JWT from google login: %v", err)
		}
	}
}
