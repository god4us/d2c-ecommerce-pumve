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

func (h *WebhookHandler) applyOrderTransactionStatus(
	ctx context.Context,
	orderCode string,
	txStatusRaw string,
	fraudStatusRaw string,
	transactionID string,
	paymentType string,
	rawBody []byte,
) (httpStatus int, message, errCode, finalStatus string) {
	payloadJSON := strings.TrimSpace(string(rawBody))
	if payloadJSON == "" || !json.Valid([]byte(payloadJSON)) {
		fallback, _ := json.Marshal(map[string]string{
			"order_id":           orderCode,
			"transaction_id":     transactionID,
			"payment_type":       paymentType,
			"transaction_status": txStatusRaw,
			"fraud_status":       fraudStatusRaw,
		})
		payloadJSON = string(fallback)
	}

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		log.Printf("[midtrans-tx] order_id=%q reason=\"db error: begin tx\" err=%v", orderCode, err)
		return http.StatusInternalServerError, "Gagal memulai transaksi pembayaran.", "INTERNAL_ERROR", ""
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
	`, strings.TrimSpace(orderCode)).Scan(&orderID, &userID, &dropCampaignID, &currentStatus, &totalAmount)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[midtrans-tx] order_id=%q reason=\"order not found\"", orderCode)
			return http.StatusNotFound, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND", ""
		}
		log.Printf("[midtrans-tx] order_id=%q reason=\"db error: select order\" err=%v", orderCode, err)
		return http.StatusInternalServerError, "Gagal memeriksa pesanan.", "INTERNAL_ERROR", ""
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO payment_logs (order_id, midtrans_transaction_id, payment_type, transaction_status, raw_payload)
		VALUES ($1, $2, $3, $4, $5::jsonb)
	`, orderID, transactionID, paymentType, txStatusRaw, payloadJSON); err != nil {
		log.Printf("[midtrans-tx] order_id=%q reason=\"db error: insert payment_logs\" err=%v", orderCode, err)
		return http.StatusInternalServerError, "Gagal mencatat log pembayaran.", "INTERNAL_ERROR", ""
	}

	txStatus := strings.ToLower(strings.TrimSpace(txStatusRaw))
	fraudStatus := strings.ToLower(strings.TrimSpace(fraudStatusRaw))
	finalStatus = currentStatus
	shouldSendEmail := false
	var customerEmail, customerName string

	// Settlement selalu memindahkan pesanan ke PAID tanpa mensyaratkan fraud_status.
	// Syarat fraud_status == "accept" hanya berlaku untuk kartu kredit capture.
	isPaid := txStatus == "settlement" || (txStatus == "capture" && fraudStatus == "accept")
	isCancelled := txStatus == "expire" || txStatus == "cancel" || txStatus == "deny"

	if isPaid {
		if currentStatus == "PENDING_PAYMENT" {
			if _, err := tx.Exec(ctx, `
				UPDATE orders
				SET status = 'PAID',
					paid_at = COALESCE(paid_at, NOW()),
					expires_at = NULL,
					updated_at = NOW()
				WHERE id::text = $1 AND status = 'PENDING_PAYMENT'
			`, orderID); err != nil {
				log.Printf("[midtrans-tx] order_id=%q reason=\"db error: update order PAID\" err=%v", orderCode, err)
				return http.StatusInternalServerError, "Gagal memperbarui status pembayaran.", "INTERNAL_ERROR", ""
			}
			finalStatus = "PAID"
			shouldSendEmail = true
			_ = tx.QueryRow(ctx, `SELECT email, full_name FROM users WHERE id::text = $1`, userID).Scan(&customerEmail, &customerName)
		}
	} else if isCancelled {
		if currentStatus == "PENDING_PAYMENT" {
			if err := ordersvc.CancelAndRestorePendingOrderTx(ctx, tx, orderID, dropCampaignID); err != nil {
				log.Printf("[midtrans-tx] order_id=%q reason=\"db error: cancel pending order\" err=%v", orderCode, err)
				return http.StatusInternalServerError, "Gagal membatalkan pesanan kadaluarsa.", "INTERNAL_ERROR", ""
			}
			if _, err := ordersvc.RestoreOrderItemsToCartTx(ctx, tx, userID, orderID); err != nil {
				log.Printf("[midtrans-tx] order_id=%q reason=\"db error: restore cart\" err=%v", orderCode, err)
				return http.StatusInternalServerError, "Gagal mengembalikan barang ke keranjang.", "INTERNAL_ERROR", ""
			}
			finalStatus = "CANCELLED"
		}
	}

	if err := tx.Commit(ctx); err != nil {
		log.Printf("[midtrans-tx] order_id=%q reason=\"db error: commit tx\" err=%v", orderCode, err)
		return http.StatusInternalServerError, "Gagal menyimpan pembaruan pembayaran.", "INTERNAL_ERROR", ""
	}

	if shouldSendEmail && h.Mailer != nil {
		h.Mailer.SendOrderPaidEmailAsync(customerEmail, customerName, orderCode, totalAmount)
	}

	return http.StatusOK, "Status pembayaran berhasil diproses.", "", finalStatus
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
		log.Printf("[midtrans-webhook] order_id=%q reason=\"signature mismatch\"", req.OrderID)
		return http.StatusUnauthorized, "Signature Midtrans tidak valid.", "INVALID_SIGNATURE", ""
	}

	if strings.HasPrefix(strings.TrimSpace(req.OrderID), "payment_notif_test_") {
		return http.StatusOK, "Notifikasi uji dashboard Midtrans diterima.", "", "TEST_OK"
	}

	httpStatus, msg, errCode, finalStatus := h.applyOrderTransactionStatus(
		ctx,
		req.OrderID,
		req.TransactionStatus,
		req.FraudStatus,
		req.TransactionID,
		req.PaymentType,
		rawBody,
	)
	if httpStatus != http.StatusOK {
		return httpStatus, msg, errCode, finalStatus
	}

	return http.StatusOK, "Webhook Midtrans berhasil diproses.", "", finalStatus
}

func (h *WebhookHandler) HandleMidtrans(w http.ResponseWriter, r *http.Request) {
	rawBody, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		log.Printf("[midtrans-webhook] reason=\"read body failed\" err=%v", err)
		response.Error(w, http.StatusBadRequest, "Gagal membaca body webhook.", "BAD_REQUEST", nil)
		return
	}

	var req midtransWebhookPayload
	if err := json.Unmarshal(rawBody, &req); err != nil {
		log.Printf("[midtrans-webhook] reason=\"invalid json\" err=%v", err)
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
			if errors.Is(err, midtrans.ErrTransactionNotFound) {
				log.Printf("[midtrans-sync] order=%s belum terdaftar di Midtrans (404), tetap PENDING_PAYMENT", order.OrderCode)
				response.Success(w, http.StatusOK, "Pembayaran masih menunggu konfirmasi.", order)
				return
			}
			if errors.Is(err, midtrans.ErrUnauthorized) {
				log.Printf("[midtrans-sync] order=%s Core API unauthorized (401): %v", order.OrderCode, err)
				response.Error(w, http.StatusBadGateway, "Gagal memeriksa status pembayaran. Silakan coba lagi.", "MIDTRANS_AUTH_ERROR", nil)
				return
			}
			log.Printf("[midtrans-sync] order=%s status error=%v", order.OrderCode, err)
			response.Error(w, http.StatusBadGateway, "Gagal memeriksa status pembayaran. Silakan coba lagi.", "MIDTRANS_STATUS_ERROR", nil)
			return
		}

		// Respons server-to-server Core API tidak memerlukan signature_key.
		applyStatus, applyMsg, applyErrCode, _ := h.applyOrderTransactionStatus(
			ctx,
			order.OrderCode,
			st.TransactionStatus,
			st.FraudStatus,
			st.TransactionID,
			st.PaymentType,
			rawBody,
		)
		if applyStatus != http.StatusOK {
			log.Printf("[midtrans-sync] order=%s apply failed status=%d code=%s msg=%s", order.OrderCode, applyStatus, applyErrCode, applyMsg)
			response.Error(w, http.StatusBadGateway, "Gagal memperbarui status pembayaran pesanan.", "MIDTRANS_SYNC_FAILED", nil)
			return
		}
	}

	latest, err := fetchOrderByCode(ctx, h.Pool, order.OrderCode)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat status pesanan terbaru.", "INTERNAL_ERROR", nil)
		return
	}
	if latest.Status == "PENDING_PAYMENT" {
		response.Success(w, http.StatusOK, "Pembayaran masih menunggu konfirmasi.", latest)
		return
	}
	response.Success(w, http.StatusOK, "Status pembayaran pesanan diperbarui.", latest)
}
