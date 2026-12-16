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

func buildMultipartPNGRequest(t *testing.T, filename string) *http.Request {
	t.Helper()
	pngBytes := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 'I', 'H', 'D', 'R'}
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := fw.Write(pngBytes); err != nil {
		t.Fatalf("Write png bytes: %v", err)
	}
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/upload", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func TestUploadImageDualModeSupabaseAndLocalFallback(t *testing.T) {
	t.Run("local fallback when supabase env empty", func(t *testing.T) {
		tmpDir := t.TempDir()
		h := &UploadHandler{
			UploadDir:  tmpDir,
			AppBaseURL: "http://localhost:8080",
		}
		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartPNGRequest(t, "local.png"))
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

	t.Run("supabase storage upload when configured", func(t *testing.T) {
		var gotMethod, gotPath, gotAuth, gotAPIKey, gotCT, gotUpsert string
		var gotBodyLen int
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotMethod = r.Method
			gotPath = r.URL.Path
			gotAuth = r.Header.Get("Authorization")
			gotAPIKey = r.Header.Get("apikey")
			gotCT = r.Header.Get("Content-Type")
			gotUpsert = r.Header.Get("x-upsert")
			b, _ := io.ReadAll(r.Body)
			gotBodyLen = len(b)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"Key":"pumve-uploads/ok.png"}`))
		}))
		defer srv.Close()

		tmpDir := t.TempDir()
		h := &UploadHandler{
			UploadDir:              tmpDir,
			AppBaseURL:             "https://api.pumve.id",
			SupabaseURL:            srv.URL,
			SupabaseServiceRoleKey: "sb-secret-role-key",
			SupabaseStorageBucket:  "pumve-uploads",
			HTTPClient:             srv.Client(),
		}

		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartPNGRequest(t, "cloud.png"))
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201, got %d (%s)", rec.Code, rec.Body.String())
		}
		if gotMethod != http.MethodPost || !strings.HasPrefix(gotPath, "/storage/v1/object/pumve-uploads/") {
			t.Fatalf("unexpected supabase request %s %s", gotMethod, gotPath)
		}
		if gotAuth != "Bearer sb-secret-role-key" || gotAPIKey != "sb-secret-role-key" || gotCT != "image/png" || gotUpsert != "false" {
			t.Fatalf("unexpected headers auth=%q apikey=%q ct=%q upsert=%q", gotAuth, gotAPIKey, gotCT, gotUpsert)
		}
		if gotBodyLen == 0 {
			t.Fatalf("expected non-empty PNG body sent to supabase")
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

	t.Run("supabase upstream failure returns 502", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
		}))
		defer srv.Close()

		h := &UploadHandler{
			UploadDir:              t.TempDir(),
			SupabaseURL:            srv.URL,
			SupabaseServiceRoleKey: "sb-secret-role-key",
			SupabaseStorageBucket:  "pumve-uploads",
			HTTPClient:             srv.Client(),
		}
		rec := httptest.NewRecorder()
		h.UploadImage(rec, buildMultipartPNGRequest(t, "fail.png"))
		if rec.Code != http.StatusBadGateway {
			t.Fatalf("expected 502 on upstream failure, got %d (%s)", rec.Code, rec.Body.String())
		}
	})
}
