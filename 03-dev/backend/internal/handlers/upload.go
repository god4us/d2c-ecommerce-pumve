package handlers

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"pumve-backend/internal/response"
)

type UploadHandler struct {
	UploadDir              string
	AppBaseURL             string
	SupabaseURL            string
	SupabaseServiceRoleKey string
	SupabaseStorageBucket  string
	HTTPClient             *http.Client
}

const maxUploadBytes = 5 << 20 // 5MB

var allowedImageExtByMIME = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
}

var allowedImageExts = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".jfif": true,
	".png":  true,
	".webp": true,
}

func randomHex16() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func sanitizeConfigToken(raw string) string {
	return strings.TrimSpace(strings.Trim(strings.TrimSpace(raw), `"'`))
}

func isSupabaseJWT(key string) bool {
	return strings.Count(key, ".") == 2 && !strings.ContainsAny(key, " \t\r\n")
}

func (h *UploadHandler) UploadImage(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadBytes+4096)
	if err := r.ParseMultipartForm(maxUploadBytes); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			response.Error(w, http.StatusUnprocessableEntity, "Ukuran file gambar maksimal 5MB.", "FILE_TOO_LARGE", map[string]string{
				"file": "Maksimal ukuran gambar 5MB.",
			})
			return
		}
		response.Error(w, http.StatusUnprocessableEntity, "Form upload tidak valid.", "INVALID_UPLOAD", map[string]string{
			"file": "Gagal membaca file multipart.",
		})
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Field 'file' wajib diisi.", "FILE_REQUIRED", map[string]string{
			"file": "Pilih file gambar JPG, PNG, atau WEBP.",
		})
		return
	}
	defer file.Close()

	if header.Size > maxUploadBytes {
		response.Error(w, http.StatusUnprocessableEntity, "Ukuran file gambar maksimal 5MB.", "FILE_TOO_LARGE", map[string]string{
			"file": "Maksimal ukuran gambar 5MB.",
		})
		return
	}

	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(header.Filename)))
	if !allowedImageExts[ext] {
		response.Error(w, http.StatusUnprocessableEntity, "Format file harus .jpg, .jpeg, .jfif, .png, atau .webp.", "UNSUPPORTED_FILE_TYPE", map[string]string{
			"file": "Ekstensi gambar tidak didukung.",
		})
		return
	}

	data, err := io.ReadAll(io.LimitReader(file, maxUploadBytes+1))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal membaca isi file.", "INTERNAL_ERROR", nil)
		return
	}
	if len(data) == 0 || len(data) > maxUploadBytes {
		response.Error(w, http.StatusUnprocessableEntity, "Ukuran file harus antara 1 byte dan 5MB.", "INVALID_FILE_SIZE", map[string]string{
			"file": "Ukuran gambar tidak valid.",
		})
		return
	}

	detectedMIME := http.DetectContentType(data)
	canonicalExt, ok := allowedImageExtByMIME[detectedMIME]
	if !ok {
		response.Error(w, http.StatusUnprocessableEntity, "Isi file bukan gambar JPEG, PNG, atau WEBP yang valid.", "INVALID_IMAGE_MIME", map[string]string{
			"file": "MIME gambar tidak valid (" + detectedMIME + ").",
		})
		return
	}
	if ext == ".jpeg" || ext == ".jpg" {
		canonicalExt = ext
	}

	filename := randomHex16() + canonicalExt

	// Dual-mode: Supabase Storage when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set;
	// fallback to local uploads directory in local dev / tests.
	supabaseURL := strings.TrimRight(sanitizeConfigToken(h.SupabaseURL), "/")
	supabaseKey := sanitizeConfigToken(h.SupabaseServiceRoleKey)
	if supabaseURL != "" && supabaseKey != "" {
		bucket := strings.Trim(sanitizeConfigToken(h.SupabaseStorageBucket), "/")
		if bucket == "" {
			bucket = "pumve-uploads"
		}
		keyMode := "secret_key"
		if isSupabaseJWT(supabaseKey) {
			keyMode = "jwt"
		}

		objectEndpoint := supabaseURL + "/storage/v1/object/" + bucket + "/" + filename
		upReq, err := http.NewRequestWithContext(r.Context(), http.MethodPost, objectEndpoint, bytes.NewReader(data))
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menyiapkan unggahan storage cloud.", "INTERNAL_ERROR", nil)
			return
		}
		upReq.ContentLength = int64(len(data))
		upReq.Header.Set("apikey", supabaseKey)
		if keyMode == "jwt" {
			upReq.Header.Set("Authorization", "Bearer "+supabaseKey)
		}
		upReq.Header.Set("Content-Type", detectedMIME)
		upReq.Header.Set("x-upsert", "true")
		upReq.Header.Set("cache-control", "3600")

		client := h.HTTPClient
		if client == nil {
			client = &http.Client{Timeout: 20 * time.Second}
		}
		upRes, err := client.Do(upReq)
		if err != nil {
			log.Printf("[upload] supabase storage network error bucket=%s keyMode=%s err=%v", bucket, keyMode, err)
			response.Error(w, http.StatusBadGateway, "Layanan storage gambar tidak terjangkau.", "STORAGE_UPSTREAM_ERROR", nil)
			return
		}
		resBody, _ := io.ReadAll(io.LimitReader(upRes.Body, 300))
		_ = upRes.Body.Close()

		if upRes.StatusCode < 200 || upRes.StatusCode >= 300 {
			snippet := strings.TrimSpace(string(resBody))
			if len(snippet) > 300 {
				snippet = snippet[:300]
			}
			log.Printf("[upload] supabase storage error status=%d bucket=%s keyMode=%s body=%q", upRes.StatusCode, bucket, keyMode, snippet)
			response.Error(w, http.StatusBadGateway, "Gagal mengunggah gambar ke storage cloud.", "STORAGE_UPSTREAM_ERROR", nil)
			return
		}

		publicURL := supabaseURL + "/storage/v1/object/public/" + bucket + "/" + filename
		response.Success(w, http.StatusCreated, "Gambar berhasil diunggah.", map[string]string{
			"url":      publicURL,
			"filename": filename,
		})
		return
	}

	uploadDir := sanitizeConfigToken(h.UploadDir)
	if uploadDir == "" {
		uploadDir = "uploads"
	}
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyiapkan direktori upload.", "INTERNAL_ERROR", nil)
		return
	}

	destPath := filepath.Join(uploadDir, filename)
	if err := os.WriteFile(destPath, data, 0o644); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan gambar ke server.", "INTERNAL_ERROR", nil)
		return
	}

	baseURL := strings.TrimRight(sanitizeConfigToken(h.AppBaseURL), "/")
	if baseURL == "" {
		baseURL = "http://localhost:8080"
	}
	fileURL := baseURL + "/uploads/" + filename

	response.Success(w, http.StatusCreated, "Gambar berhasil diunggah.", map[string]string{
		"url":      fileURL,
		"filename": filename,
	})
}
