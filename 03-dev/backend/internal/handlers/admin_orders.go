package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type adminUpdateOrderStatusRequest struct {
	Status         string  `json:"status"`
	TrackingNumber *string `json:"trackingNumber"`
	CourierCompany *string `json:"courierCompany"`
}

var validOrderTransitions = map[string]string{
	"PAID":    "PACKED",
	"PACKED":  "SHIPPED",
	"SHIPPED": "DELIVERED",
}

func (h *AdminHandler) GetMetrics(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var m models.AdminDashboardMetrics

	if err := h.Pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE p.is_active = TRUE),
			(SELECT COUNT(*) FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE p.is_active = TRUE AND pv.stock_qty < 5),
			(SELECT COUNT(*) FROM orders WHERE status IN ('PAID', 'PACKED')),
			(SELECT COUNT(*) FROM orders WHERE status = 'PAID')
	`).Scan(&m.TotalActiveSkus, &m.LowStockSkus, &m.OrdersToShip, &m.PaidOrdersToShip); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat metrik dashboard.", "INTERNAL_ERROR", nil)
		return
	}

	var maxQ, remQ int
	err := h.Pool.QueryRow(ctx, `
		SELECT max_quota, remaining_quota
		FROM drop_campaigns
		WHERE is_active = TRUE
		ORDER BY launch_at DESC
		LIMIT 1
	`).Scan(&maxQ, &remQ)
	if err == nil {
		m.DropQuotaTotal = maxQ
		if maxQ >= remQ {
			m.DropQuotaClaimed = maxQ - remQ
		}
	}

	response.Success(w, http.StatusOK, "Metrik dashboard admin dimuat.", m)
}

func (h *AdminHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var clauses []string
	var args []any
	argIdx := 1

	if status := strings.TrimSpace(r.URL.Query().Get("status")); status != "" && status != "ALL" {
		clauses = append(clauses, fmt.Sprintf("o.status = $%d", argIdx))
		args = append(args, status)
		argIdx++
	}
	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		clauses = append(clauses, fmt.Sprintf("(o.order_code ILIKE $%d OR u.full_name ILIKE $%d OR u.email ILIKE $%d)", argIdx, argIdx, argIdx))
		args = append(args, "%"+q+"%")
		argIdx++
	}

	whereClause := ""
	if len(clauses) > 0 {
		whereClause = "WHERE " + strings.Join(clauses, " AND ")
	}

	list, err := queryOrders(ctx, h.Pool, whereClause, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat daftar pesanan admin.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Daftar pesanan admin dimuat.", list)
}

func (h *AdminHandler) UpdateOrderStatus(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	orderCode := chi.URLParam(r, "orderCode")

	var req adminUpdateOrderStatusRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	targetStatus := strings.ToUpper(strings.TrimSpace(req.Status))
	if targetStatus == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Status target wajib diisi.", "VALIDATION_ERROR", map[string]string{
			"status": "Status target wajib diisi.",
		})
		return
	}

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi update status.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var orderID, currentStatus, currentCourier string
	var currentTracking *string
	err = tx.QueryRow(ctx, `
		SELECT id::text, status, courier_company, tracking_number
		FROM orders
		WHERE order_code = $1
		FOR UPDATE
	`, orderCode).Scan(&orderID, &currentStatus, &currentCourier, &currentTracking)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	expectedNext, ok := validOrderTransitions[currentStatus]
	if !ok || expectedNext != targetStatus {
		response.Error(
			w,
			http.StatusConflict,
			fmt.Sprintf("Transisi status dari %s ke %s tidak valid.", currentStatus, targetStatus),
			"INVALID_STATUS_TRANSITION",
			nil,
		)
		return
	}

	effectiveTracking := ""
	if currentTracking != nil {
		effectiveTracking = strings.TrimSpace(*currentTracking)
	}
	if req.TrackingNumber != nil {
		effectiveTracking = strings.TrimSpace(*req.TrackingNumber)
	}

	effectiveCourier := strings.ToLower(strings.TrimSpace(currentCourier))
	if req.CourierCompany != nil {
		effectiveCourier = strings.ToLower(strings.TrimSpace(*req.CourierCompany))
	}

	if targetStatus == "SHIPPED" {
		errs := map[string]string{}
		if effectiveTracking == "" {
			errs["trackingNumber"] = "Nomor resi wajib diisi untuk status SHIPPED"
		}
		if effectiveCourier == "" {
			errs["courierCompany"] = "Kurir pengiriman wajib diisi untuk status SHIPPED"
		}
		if len(errs) > 0 {
			response.Error(w, http.StatusUnprocessableEntity, "Nomor resi dan kurir wajib diisi sebelum mengubah status ke SHIPPED.", "TRACKING_NUMBER_REQUIRED", errs)
			return
		}
	}

	var trackingParam *string
	if effectiveTracking != "" {
		trackingParam = &effectiveTracking
	}

	if _, err := tx.Exec(ctx, `
		UPDATE orders
		SET status = $2,
		    courier_company = $3,
		    tracking_number = $4,
		    updated_at = NOW()
		WHERE id::text = $1
	`, orderID, targetStatus, effectiveCourier, trackingParam); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui status pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan pembaruan status pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	updated, err := fetchOrderByCode(ctx, h.Pool, orderCode)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Status diperbarui tetapi gagal memuat pesanan.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, fmt.Sprintf("Status pesanan berhasil diubah ke %s.", targetStatus), updated)
}
