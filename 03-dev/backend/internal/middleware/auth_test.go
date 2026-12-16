package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"pumve-backend/internal/security"
)

func TestRequireRoleAdmin(t *testing.T) {
	secret := "test-secret-key-minimum-32-characters-long"
	custTok, _ := security.IssueToken(secret, "u1", "CUSTOMER", 1)
	adminTok, _ := security.IssueToken(secret, "u2", "ADMIN", 1)

	protected := AuthRequired(secret)(RequireRole("ADMIN")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	// 1. Missing token -> 401
	req0 := httptest.NewRequest(http.MethodGet, "/api/v1/admin/products", nil)
	rec0 := httptest.NewRecorder()
	protected.ServeHTTP(rec0, req0)
	if rec0.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", rec0.Code)
	}

	// 2. Customer token -> 403
	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/admin/products", nil)
	req1.Header.Set("Authorization", "Bearer "+custTok)
	rec1 := httptest.NewRecorder()
	protected.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for customer, got %d", rec1.Code)
	}

	// 3. Admin token -> 200
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/admin/products", nil)
	req2.Header.Set("Authorization", "Bearer "+adminTok)
	rec2 := httptest.NewRecorder()
	protected.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin, got %d", rec2.Code)
	}
}
