package middleware

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestAuthLoginRateLimiter(t *testing.T) {
	limiter := NewMemoryRateLimiter()
	mw := AuthEmailRateLimit(
		limiter,
		"login",
		10,
		60,
		time.Minute,
		"Terlalu banyak percobaan login. Silakan coba lagi dalam 1 menit.",
	)

	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if !bytes.Contains(bytes.ToLower(body), []byte("alice@pumve.id")) && !bytes.Contains(bytes.ToLower(body), []byte("bob@pumve.id")) {
			t.Fatalf("expected request body preserved for downstream handler, got %s", string(body))
		}
		w.WriteHeader(http.StatusUnauthorized)
	}))

	// 1..10 requests for alice@pumve.id must reach the handler (401)
	for i := 1; i <= 10; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"Alice@pumve.id","password":"wrong"}`))
		req.RemoteAddr = "127.0.0.1:12345"
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d expected 401 downstream, got %d", i, rec.Code)
		}
	}

	// Attempt 11+ for alice@pumve.id must be blocked with 429 Too Many Requests
	req11 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"alice@pumve.id","password":"wrong"}`))
	req11.RemoteAddr = "127.0.0.1:12345"
	rec11 := httptest.NewRecorder()
	handler.ServeHTTP(rec11, req11)
	if rec11.Code != http.StatusTooManyRequests {
		t.Fatalf("attempt 11 expected 429 Too Many Requests, got %d", rec11.Code)
	}
	if rec11.Header().Get("Retry-After") == "" {
		t.Fatalf("expected Retry-After header on 429 response")
	}

	var body struct {
		Success bool              `json:"success"`
		Message string            `json:"message"`
		Data    map[string]string `json:"data"`
	}
	if err := json.Unmarshal(rec11.Body.Bytes(), &body); err != nil {
		t.Fatalf("expected valid JSON body on 429: %v", err)
	}
	if body.Success || body.Data["errorCode"] != "RATE_LIMIT_EXCEEDED" {
		t.Fatalf("unexpected 429 envelope: %+v", body)
	}

	// Distinct user bob@pumve.id from same IP is NOT blocked by Alice's bucket
	reqBob := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"bob@pumve.id","password":"wrong"}`))
	reqBob.RemoteAddr = "127.0.0.1:12345"
	recBob := httptest.NewRecorder()
	handler.ServeHTTP(recBob, reqBob)
	if recBob.Code != http.StatusUnauthorized {
		t.Fatalf("different user bob expected 401 (not blocked), got %d", recBob.Code)
	}
}

func TestAuthLoginRateLimiterProxyForwardedIP(t *testing.T) {
	limiter := NewMemoryRateLimiter()
	mw := AuthEmailRateLimit(
		limiter,
		"login",
		10,
		60,
		time.Minute,
		"Terlalu banyak percobaan login. Silakan coba lagi dalam 1 menit.",
	)
	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))

	// 10 attempts via reverse proxy from client 203.0.113.10
	for i := 0; i < 10; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"shared@pumve.id","password":"bad"}`))
		req.RemoteAddr = "10.0.0.1:8080"
		req.Header.Set("X-Forwarded-For", "203.0.113.10, 10.0.0.1")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", rec.Code)
		}
	}

	// 11th attempt from 203.0.113.10 -> 429
	reqBlocked := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"shared@pumve.id","password":"bad"}`))
	reqBlocked.RemoteAddr = "10.0.0.1:8080"
	reqBlocked.Header.Set("X-Forwarded-For", "203.0.113.10, 10.0.0.1")
	recBlocked := httptest.NewRecorder()
	handler.ServeHTTP(recBlocked, reqBlocked)
	if recBlocked.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 for proxy client 203.0.113.10, got %d", recBlocked.Code)
	}

	// Different real client IP behind same proxy 10.0.0.1 -> allowed (401)
	reqOtherClient := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"shared@pumve.id","password":"bad"}`))
	reqOtherClient.RemoteAddr = "10.0.0.1:8080"
	reqOtherClient.Header.Set("X-Forwarded-For", "198.51.100.20, 10.0.0.1")
	recOther := httptest.NewRecorder()
	handler.ServeHTTP(recOther, reqOtherClient)
	if recOther.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for distinct forwarded client 198.51.100.20, got %d", recOther.Code)
	}

	// Fly-Client-IP extraction check
	reqFly := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"email":"shared@pumve.id","password":"bad"}`))
	reqFly.RemoteAddr = "172.16.0.1:443"
	reqFly.Header.Set("Fly-Client-IP", "192.0.2.55")
	if got := extractClientIP(reqFly); got != "192.0.2.55" {
		t.Fatalf("expected Fly-Client-IP 192.0.2.55, got %s", got)
	}
}
