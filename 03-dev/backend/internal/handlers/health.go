package handlers

import (
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/response"
)

type HealthHandler struct {
	Pool *pgxpool.Pool
}

func (h *HealthHandler) Check(w http.ResponseWriter, r *http.Request) {
	if err := h.Pool.Ping(r.Context()); err != nil {
		response.Error(w, http.StatusServiceUnavailable, "Database tidak dapat dijangkau.", "DB_UNAVAILABLE", nil)
		return
	}
	response.Success(w, http.StatusOK, "PUMVE API beroperasi normal.", map[string]any{
		"status":     "ok",
		"database":   "connected",
		"serverTime": time.Now().UTC().Format(time.RFC3339),
	})
}
