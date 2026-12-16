package middleware

import (
	"context"
	"net/http"
	"strings"

	"pumve-backend/internal/response"
	"pumve-backend/internal/security"
)

type ctxKey string

const (
	ctxUserID   ctxKey = "userID"
	ctxUserRole ctxKey = "userRole"
)

func UserIDFromContext(ctx context.Context) (string, bool) {
	v, ok := ctx.Value(ctxUserID).(string)
	return v, ok && v != ""
}

func UserRoleFromContext(ctx context.Context) (string, bool) {
	v, ok := ctx.Value(ctxUserRole).(string)
	return v, ok && v != ""
}

func WithUserContext(ctx context.Context, userID, role string) context.Context {
	ctx = context.WithValue(ctx, ctxUserID, userID)
	return context.WithValue(ctx, ctxUserRole, role)
}

func extractBearer(r *http.Request) string {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if auth == "" {
		return ""
	}
	parts := strings.SplitN(auth, " ", 2)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return ""
	}
	return strings.TrimSpace(parts[1])
}

func AuthRequired(jwtSecret string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			tokenStr := extractBearer(r)
			if tokenStr == "" {
				response.Error(w, http.StatusUnauthorized, "Token autentikasi diperlukan.", "UNAUTHORIZED", nil)
				return
			}
			claims, err := security.ParseToken(jwtSecret, tokenStr)
			if err != nil {
				response.Error(w, http.StatusUnauthorized, "Sesi tidak valid atau telah berakhir.", "INVALID_TOKEN", nil)
				return
			}
			next.ServeHTTP(w, r.WithContext(WithUserContext(r.Context(), claims.UserID, claims.Role)))
		})
	}
}

func OptionalAuth(jwtSecret string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if tokenStr := extractBearer(r); tokenStr != "" {
				if claims, err := security.ParseToken(jwtSecret, tokenStr); err == nil {
					r = r.WithContext(WithUserContext(r.Context(), claims.UserID, claims.Role))
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func RequireRole(requiredRole string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			role, ok := UserRoleFromContext(r.Context())
			if !ok || role != requiredRole {
				if requiredRole == "CUSTOMER" {
					response.Error(w, http.StatusForbidden, "Akun Admin hanya untuk pengelolaan toko, bukan transaksi belanja.", "FORBIDDEN_CUSTOMER_ONLY", nil)
					return
				}
				response.Error(w, http.StatusForbidden, "Akses ditolak. Halaman ini khusus Admin PUMVE.", "FORBIDDEN_ADMIN_ONLY", nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
