package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSecurityHeadersMiddleware(t *testing.T) {
	handler := SecurityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// Check API route headers
	apiReq := httptest.NewRequest(http.MethodGet, "/api/v1/home", nil)
	apiRec := httptest.NewRecorder()
	handler.ServeHTTP(apiRec, apiReq)

	expectedCommon := map[string]string{
		"X-Content-Type-Options": "nosniff",
		"X-Frame-Options":        "DENY",
		"Referrer-Policy":        "strict-origin-when-cross-origin",
		"Permissions-Policy":     "camera=(), microphone=(), geolocation=()",
	}
	for k, want := range expectedCommon {
		if got := apiRec.Header().Get(k); got != want {
			t.Fatalf("API header %s = %q, want %q", k, got, want)
		}
	}
	if got := apiRec.Header().Get("Content-Security-Policy"); got != "default-src 'none'; frame-ancestors 'none'" {
		t.Fatalf("API CSP = %q", got)
	}

	// Check static /uploads/* CSP policy
	upReq := httptest.NewRequest(http.MethodGet, "/uploads/sample.png", nil)
	upRec := httptest.NewRecorder()
	handler.ServeHTTP(upRec, upReq)
	if got := upRec.Header().Get("Content-Security-Policy"); got != "default-src 'none'; img-src 'self'; frame-ancestors 'none'" {
		t.Fatalf("Uploads CSP = %q", got)
	}
	if got := upRec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("Uploads X-Content-Type-Options = %q", got)
	}
}
