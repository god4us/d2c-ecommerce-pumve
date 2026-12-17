package handlers

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func buildMultipartImageRequest(t *testing.T, filename string, payload []byte) *http.Request {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := fw.Write(payload); err != nil {
		t.Fatalf("Write bytes: %v", err)
	}
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/upload", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func samplePNGBytes() []byte {
	return []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 'I', 'H', 'D', 'R'}
}

func sampleJPEGBytes() []byte {
	return []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xFF, 0xD9}
}

func TestUploadImageDualModeSupabaseAndLocalFallback(t *testing.T) {
	t.Run("local fallback when supabase env empty", func(t *testing.T) {
		tmpDir := t.TempDir()
		h := &UploadHandler{
			UploadDir:  tmpDir,
			AppBaseURL: "http://localhost:8080",
		}
		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartImageRequest(t, "local.png", samplePNGBytes()))
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201, got %d (%s)", rec.Code, rec.Body.String())
		}
		var env struct {
			Success bool              `json:"success"`
			Data    map[string]string `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatalf("unmarshal: %v", err)
		}
		if !strings.HasPrefix(env.Data["url"], "http://localhost:8080/uploads/") {
			t.Fatalf("expected local uploads URL, got %s", env.Data["url"])
		}
		if _, err := os.Stat(filepath.Join(tmpDir, env.Data["filename"])); err != nil {
			t.Fatalf("expected file written on disk: %v", err)
		}
	})

	t.Run("supports uppercase .PNG and .jfif jpeg images", func(t *testing.T) {
		tmpDir := t.TempDir()
		h := &UploadHandler{
			UploadDir:  tmpDir,
			AppBaseURL: "http://localhost:8080",
		}

		recPNG := httptest.NewRecorder()
		h.UploadImage(recPNG, buildMultipartImageRequest(t, "PHOTO.PNG", samplePNGBytes()))
		if recPNG.Code != http.StatusCreated {
			t.Fatalf("expected 201 for uppercase .PNG, got %d (%s)", recPNG.Code, recPNG.Body.String())
		}

		recJFIF := httptest.NewRecorder()
		h.UploadImage(recJFIF, buildMultipartImageRequest(t, "EDITORIAL.JFIF", sampleJPEGBytes()))
		if recJFIF.Code != http.StatusCreated {
			t.Fatalf("expected 201 for .JFIF, got %d (%s)", recJFIF.Code, recJFIF.Body.String())
		}
	})

	t.Run("supabase storage upload with JWT service_role key sends Authorization Bearer and apikey", func(t *testing.T) {
		var gotMethod, gotPath, gotAuth, gotAPIKey, gotCT, gotUpsert, gotCache string
		var gotBodyLen int
		var gotContentLength int64
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotMethod = r.Method
			gotPath = r.URL.Path
			gotAuth = r.Header.Get("Authorization")
			gotAPIKey = r.Header.Get("apikey")
			gotCT = r.Header.Get("Content-Type")
			gotUpsert = r.Header.Get("x-upsert")
			gotCache = r.Header.Get("cache-control")
			gotContentLength = r.ContentLength
			b, _ := io.ReadAll(r.Body)
			gotBodyLen = len(b)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"Key":"pumve-uploads/ok.png"}`))
		}))
		defer srv.Close()

		jwtKey := "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig123"
		tmpDir := t.TempDir()
		h := &UploadHandler{
			UploadDir:              tmpDir,
			AppBaseURL:             "https://api.pumve.id",
			SupabaseURL:            ` "` + srv.URL + `/" `,
			SupabaseServiceRoleKey: ` "` + jwtKey + `" `,
			SupabaseStorageBucket:  `"pumve-uploads"`,
			HTTPClient:             srv.Client(),
		}

		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartImageRequest(t, "cloud.png", samplePNGBytes()))
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201, got %d (%s)", rec.Code, rec.Body.String())
		}
		if gotMethod != http.MethodPost || !strings.HasPrefix(gotPath, "/storage/v1/object/pumve-uploads/") {
			t.Fatalf("unexpected supabase request %s %s", gotMethod, gotPath)
		}
		if gotAuth != "Bearer "+jwtKey || gotAPIKey != jwtKey || gotCT != "image/png" || gotUpsert != "true" || gotCache != "3600" {
			t.Fatalf("unexpected headers auth=%q apikey=%q ct=%q upsert=%q cache=%q", gotAuth, gotAPIKey, gotCT, gotUpsert, gotCache)
		}
		if gotBodyLen == 0 || gotContentLength != int64(gotBodyLen) {
			t.Fatalf("expected accurate Content-Length=%d matching bodyLen=%d", gotContentLength, gotBodyLen)
		}

		var env struct {
			Success bool              `json:"success"`
			Data    map[string]string `json:"data"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &env)
		wantPrefix := srv.URL + "/storage/v1/object/public/pumve-uploads/"
		if !strings.HasPrefix(env.Data["url"], wantPrefix) {
			t.Fatalf("expected public url prefix %s, got %s", wantPrefix, env.Data["url"])
		}
		if _, err := os.Stat(filepath.Join(tmpDir, env.Data["filename"])); !os.IsNotExist(err) {
			t.Fatalf("expected NO local disk file written when uploading to supabase")
		}
	})

	t.Run("supabase storage upload with sb_secret key omits Authorization Bearer header", func(t *testing.T) {
		var gotAuth, gotAPIKey, gotCT, gotUpsert, gotCache string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotAuth = r.Header.Get("Authorization")
			gotAPIKey = r.Header.Get("apikey")
			gotCT = r.Header.Get("Content-Type")
			gotUpsert = r.Header.Get("x-upsert")
			gotCache = r.Header.Get("cache-control")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"Key":"pumve-uploads/ok.jpg"}`))
		}))
		defer srv.Close()

		secretKey := "sb_secret_test_key_without_dots_123"
		h := &UploadHandler{
			UploadDir:              t.TempDir(),
			SupabaseURL:            srv.URL,
			SupabaseServiceRoleKey: secretKey,
			SupabaseStorageBucket:  "pumve-uploads",
			HTTPClient:             srv.Client(),
		}

		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartImageRequest(t, "look.jfif", sampleJPEGBytes()))
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201, got %d (%s)", rec.Code, rec.Body.String())
		}
		if gotAuth != "" {
			t.Fatalf("expected empty Authorization header for sb_secret key, got %q", gotAuth)
		}
		if gotAPIKey != secretKey || gotCT != "image/jpeg" || gotUpsert != "true" || gotCache != "3600" {
			t.Fatalf("unexpected headers apikey=%q ct=%q upsert=%q cache=%q", gotAPIKey, gotCT, gotUpsert, gotCache)
		}
	})

	t.Run("supabase upstream failure returns 502 without leaking secret", func(t *testing.T) {
		secretKey := "sb_secret_do_not_leak_me"
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"statusCode":"400","error":"Invalid Compact JWS"}`))
		}))
		defer srv.Close()

		h := &UploadHandler{
			UploadDir:              t.TempDir(),
			SupabaseURL:            srv.URL,
			SupabaseServiceRoleKey: secretKey,
			SupabaseStorageBucket:  "pumve-uploads",
			HTTPClient:             srv.Client(),
		}
		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartImageRequest(t, "fail.png", samplePNGBytes()))
		if rec.Code != http.StatusBadGateway {
			t.Fatalf("expected 502 on upstream failure, got %d (%s)", rec.Code, rec.Body.String())
		}
		if strings.Contains(rec.Body.String(), secretKey) {
			t.Fatalf("response leaked secret key")
		}
	})
}
