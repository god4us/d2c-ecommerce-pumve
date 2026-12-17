package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/integrations/mailer"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/ordersvc"
	"pumve-backend/internal/response"
)

type WebhookHandler struct {
	Pool     *pgxpool.Pool
	Midtrans *midtrans.Client
	Mailer   *mailer.Client
}

// rawJSONString mempertahankan representasi mentah dari JSON (baik string maupun angka)
// sehingga perhitungan SHA-512 Midtrans selalu memakai nilai asli persis dari payload.
type rawJSONString string

func (r *rawJSONString) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*r = ""
		return nil
	}
	if strings.HasPrefix(trimmed, `"`) {
		var s string
		if err := json.Unmarshal(data, &s); err != nil {
			return err
		}
		*r = rawJSONString(s)
		return nil
	}
	*r = rawJSONString(trimmed)
	return nil
}

type midtransWebhookPayload struct {
	OrderID           string        `json:"order_id"`
	StatusCode        rawJSONString `json:"status_code"`
	GrossAmount       rawJSONString `json:"gross_amount"`
	SignatureKey      string        `json:"signature_key"`
	TransactionID     string        `json:"transaction_id"`
	PaymentType       string        `json:"payment_type"`
	TransactionStatus string        `json:"transaction_status"`
	FraudStatus       string        `json:"fraud_status"`
}

type devSimulateSettlementRequest struct {
	OrderCode   string `json:"orderCode"`
	PaymentType string `json:"paymentType"`
}

func (h *WebhookHandler) processMidtransWebhook(
	ctx context.Context,
	rawBody []byte,
	req midtransWebhookPayload,
) (httpStatus int, message, errCode, finalStatus string) {
	statusCodeRaw := string(req.StatusCode)
	grossAmountRaw := string(req.GrossAmount)
	sigValid := h.Midtrans.VerifySignature(req.OrderID, statusCodeRaw, grossAmountRaw, req.SignatureKey)
	log.Printf("[midtrans-webhook] order_id=%q status_code=%q gross_amount=%q tx_status=%q payment_type=%q signature_valid=%t",
		req.OrderID, statusCodeRaw, grossAmountRaw, req.TransactionStatus, req.PaymentType, sigValid)

	// Wajib verifikasi SHA-512 secara constant-time (tidak pernah di-bypass)
	if !sigValid {
		return http.StatusUnauthorized, "Signature Midtrans tidak valid.", "INVALID_SIGNATURE", ""
	}

	if strings.HasPrefix(strings.TrimSpace(req.OrderID), "payment_notif_test_") {
		return http.StatusOK, "Notifikasi uji dashboard Midtrans diterima.", "", "TEST_OK"
	}

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		return http.StatusInternalServerError, "Gagal memulai transaksi webhook.", "INTERNAL_ERROR", ""
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var orderID, userID, currentStatus string
	var dropCampaignID *string
	var totalAmount int64
	err = tx.QueryRow(ctx, `
		SELECT id::text, user_id::text, drop_campaign_id::text, status, total_amount
		FROM orders
		WHERE order_code = $1
		FOR UPDATE
	`, strings.TrimSpace(req.OrderID)).Scan(&orderID, &userID, &dropCampaignID, &currentStatus, &totalAmount)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return http.StatusNotFound, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND", ""
		}
		return http.StatusInternalServerError, "Gagal memeriksa pesanan.", "INTERNAL_ERROR", ""
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO payment_logs (order_id, midtrans_transaction_id, payment_type, transaction_status, raw_payload)
		VALUES ($1, $2, $3, $4, $5::jsonb)
	`, orderID, req.TransactionID, req.PaymentType, req.TransactionStatus, string(rawBody)); err != nil {
		return http.StatusInternalServerError, "Gagal mencatat log pembayaran.", "INTERNAL_ERROR", ""
	}

	txStatus := strings.ToLower(strings.TrimSpace(req.TransactionStatus))
	fraudStatus := strings.ToLower(strings.TrimSpace(req.FraudStatus))
	finalStatus = currentStatus
	shouldSendEmail := false
	var customerEmail, customerName string

	isPaid := txStatus == "settlement" || (txStatus == "capture" && (fraudStatus == "accept" || fraudStatus == ""))
	isCancelled := txStatus == "expire" || txStatus == "cancel" || txStatus == "deny"

	if isPaid {
		if currentStatus == "PENDING_PAYMENT" {
			if _, err := tx.Exec(ctx, `
				UPDATE orders
				SET status = 'PAID', paid_at = NOW(), expires_at = NULL, updated_at = NOW()
				WHERE id::text = $1
			`, orderID); err != nil {
				return http.StatusInternalServerError, "Gagal memperbarui status pembayaran.", "INTERNAL_ERROR", ""
			}
			finalStatus = "PAID"
			shouldSendEmail = true
			_ = tx.QueryRow(ctx, `SELECT email, full_name FROM users WHERE id::text = $1`, userID).Scan(&customerEmail, &customerName)
		}
	} else if isCancelled {
		if currentStatus == "PENDING_PAYMENT" {
			if err := ordersvc.CancelAndRestorePendingOrderTx(ctx, tx, orderID, dropCampaignID); err != nil {
				return http.StatusInternalServerError, "Gagal membatalkan pesanan kadaluarsa.", "INTERNAL_ERROR", ""
			}
			if _, err := ordersvc.RestoreOrderItemsToCartTx(ctx, tx, userID, orderID); err != nil {
				return http.StatusInternalServerError, "Gagal mengembalikan barang ke keranjang.", "INTERNAL_ERROR", ""
			}
			finalStatus = "CANCELLED"
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return http.StatusInternalServerError, "Gagal menyimpan pembaruan webhook.", "INTERNAL_ERROR", ""
	}

	if shouldSendEmail && h.Mailer != nil {
		h.Mailer.SendOrderPaidEmailAsync(customerEmail, customerName, req.OrderID, totalAmount)
	}

	return http.StatusOK, "Webhook Midtrans berhasil diproses.", "", finalStatus
}

func (h *WebhookHandler) HandleMidtrans(w http.ResponseWriter, r *http.Request) {
	rawBody, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		response.Error(w, http.StatusBadRequest, "Gagal membaca body webhook.", "BAD_REQUEST", nil)
		return
	}

	var req midtransWebhookPayload
	if err := json.Unmarshal(rawBody, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "Payload JSON webhook tidak valid.", "BAD_REQUEST", nil)
		return
	}

	status, msg, errCode, finalStatus := h.processMidtransWebhook(r.Context(), rawBody, req)
	if status != http.StatusOK {
		response.Error(w, status, msg, errCode, nil)
		return
	}

	response.Success(w, http.StatusOK, msg, map[string]string{
		"orderCode": req.OrderID,
		"status":    finalStatus,
	})
}

// SimulateDevSettlement hanya aktif di APP_ENV=development dengan MIDTRANS_SERVER_KEY placeholder.
// Endpoint ini membentuk payload settlement resmi beserta SHA-512 signature lalu mengeksekusi jalur webhook resmi.
func (h *WebhookHandler) SimulateDevSettlement(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID, ok := middleware.UserIDFromContext(ctx)
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	role, _ := middleware.UserRoleFromContext(ctx)

	var req devSimulateSettlementRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	orderCode := strings.TrimSpace(req.OrderCode)
	if orderCode == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Kode pesanan wajib diisi.", "VALIDATION_ERROR", map[string]string{
			"orderCode": "Kode pesanan wajib diisi.",
		})
		return
	}

	order, err := fetchOrderByCode(ctx, h.Pool, orderCode)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa pesanan.", "INTERNAL_ERROR", nil)
		return
	}
	if role != "ADMIN" && order.UserID != userID {
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses ke pesanan ini.", "FORBIDDEN", nil)
		return
	}

	paymentType := strings.ToLower(strings.TrimSpace(req.PaymentType))
	if paymentType == "" {
		paymentType = "qris"
	}
	grossAmount := fmt.Sprintf("%d.00", order.TotalAmount)
	statusCode := "200"
	sig := h.Midtrans.ComputeSignature(order.OrderCode, statusCode, grossAmount)

	payload := midtransWebhookPayload{
		OrderID:           order.OrderCode,
		StatusCode:        rawJSONString(statusCode),
		GrossAmount:       rawJSONString(grossAmount),
		SignatureKey:      sig,
		TransactionID:     fmt.Sprintf("dev-snap-%s-%d", order.OrderCode, time.Now().UTC().UnixNano()),
		PaymentType:       paymentType,
		TransactionStatus: "settlement",
		FraudStatus:       "accept",
	}
	rawBody, _ := json.Marshal(payload)

	httpStatus, msg, errCode, _ := h.processMidtransWebhook(ctx, rawBody, payload)
	if httpStatus != http.StatusOK {
		response.Error(w, httpStatus, msg, errCode, nil)
		return
	}

	updated, err := fetchOrderByCode(ctx, h.Pool, order.OrderCode)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Pembayaran terproses tetapi gagal memuat pesanan.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Pembayaran sandbox dev berhasil disimulasikan via SHA-512 webhook.", updated)
}

// SyncOrderPayment menyinkronkan status transaksi Midtrans dari localhost / pasca-Snap tanpa menunggu webhook.
func (h *WebhookHandler) SyncOrderPayment(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID, ok := middleware.UserIDFromContext(ctx)
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	role, _ := middleware.UserRoleFromContext(ctx)
	orderCode := chi.URLParam(r, "orderCode")

	order, err := fetchOrderByCode(ctx, h.Pool, orderCode)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat pesanan.", "INTERNAL_ERROR", nil)
		return
	}
	if role != "ADMIN" && order.UserID != userID {
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses ke pesanan ini.", "FORBIDDEN", nil)
		return
	}

	if !h.Midtrans.IsMockMode() && order.Status == "PENDING_PAYMENT" {
		st, rawBody, err := h.Midtrans.GetTransactionStatus(ctx, order.OrderCode)
		if err != nil {
			// Midtrans Core API mengembalikan HTTP 404 bila pelanggan menutup popup sebelum memilih metode bayar
			if strings.Contains(err.Error(), "HTTP 404") {
				log.Printf("[midtrans-sync] order=%s belum terdaftar di Midtrans (404), tetap PENDING_PAYMENT", order.OrderCode)
				response.Success(w, http.StatusOK, "Menunggu penyelesaian pembayaran.", order)
				return
			}
			log.Printf("[midtrans-sync] order=%s status error=%v", order.OrderCode, err)
			response.Error(w, http.StatusBadGateway, "Gagal memeriksa status pembayaran. Silakan coba lagi.", "MIDTRANS_STATUS_ERROR", nil)
			return
		}
		gross := st.GrossAmount
		if strings.TrimSpace(gross) == "" {
			gross = fmt.Sprintf("%d.00", order.TotalAmount)
		}
		statusCode := st.StatusCode
		if strings.TrimSpace(statusCode) == "" {
			statusCode = "200"
		}
		sig := st.SignatureKey
		if strings.TrimSpace(sig) == "" {
			sig = h.Midtrans.ComputeSignature(order.OrderCode, statusCode, gross)
		}

		payload := midtransWebhookPayload{
			OrderID:           order.OrderCode,
			StatusCode:        rawJSONString(statusCode),
			GrossAmount:       rawJSONString(gross),
			SignatureKey:      sig,
			TransactionID:     st.TransactionID,
			PaymentType:       st.PaymentType,
			TransactionStatus: st.TransactionStatus,
			FraudStatus:       st.FraudStatus,
		}
		_, _, _, _ = h.processMidtransWebhook(ctx, rawBody, payload)
	}

	latest, err := fetchOrderByCode(ctx, h.Pool, order.OrderCode)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat status pesanan terbaru.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Status pembayaran pesanan diperbarui.", latest)
}
