package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type CartHandler struct {
	Pool *pgxpool.Pool
}

type addCartItemRequest struct {
	ProductVariantID string `json:"productVariantId"`
	Quantity         int    `json:"quantity"`
}

type updateCartItemRequest struct {
	Quantity int `json:"quantity"`
}

type syncCartRequest struct {
	Items []models.GuestCartItem `json:"items"`
}

func ensureUserCartID(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, userID string) (string, error) {
	var cartID string
	err := db.QueryRow(ctx, `
		INSERT INTO carts (user_id) VALUES ($1)
		ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
		RETURNING id::text
	`, userID).Scan(&cartID)
	return cartID, err
}

func loadUserCartPayload(ctx context.Context, pool *pgxpool.Pool, userID string) (models.Cart, error) {
	cart := models.Cart{Items: []models.CartItem{}}

	var discountPercent int
	var hasLiveDrop bool
	err := pool.QueryRow(ctx, `
		SELECT discount_percent
		FROM drop_campaigns
		WHERE is_active = TRUE AND remaining_quota > 0 AND launch_at <= NOW() AND ends_at >= NOW()
		ORDER BY launch_at ASC
		LIMIT 1
	`).Scan(&discountPercent)
	if err == nil {
		hasLiveDrop = true
	}

	rows, err := pool.Query(ctx, `
		SELECT ci.id::text, p.id::text, pv.id::text, p.name, p.slug,
		       COALESCE((SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1), '/images/editorial/p1_w001.png') AS image_url,
		       COALESCE(p.cutting_type, ''), pv.size, pv.color_name, pv.sku_code,
		       COALESCE(pv.price_override, p.base_price) AS unit_price,
		       p.weight_gram, ci.quantity, pv.stock_qty,
		       EXISTS(
		         SELECT 1 FROM drop_campaign_products dcp
		         JOIN drop_campaigns dc ON dc.id = dcp.drop_campaign_id
		         WHERE dcp.product_id = p.id AND dc.is_active = TRUE AND dc.ends_at >= NOW()
		       ) AS is_first_drop_eligible
		FROM carts c
		JOIN cart_items ci ON ci.cart_id = c.id
		JOIN product_variants pv ON pv.id = ci.product_variant_id
		JOIN products p ON p.id = pv.product_id
		WHERE c.user_id = $1 AND p.is_active = TRUE AND pv.stock_qty > 0
		ORDER BY ci.created_at ASC
	`, userID)
	if err != nil {
		return cart, err
	}
	defer rows.Close()

	for rows.Next() {
		var item models.CartItem
		if err := rows.Scan(
			&item.ID, &item.ProductID, &item.ProductVariantID, &item.ProductName, &item.ProductSlug,
			&item.ImageURL, &item.CuttingType, &item.Size, &item.ColorName, &item.SKUCode,
			&item.UnitPrice, &item.WeightGram, &item.Quantity, &item.StockQty, &item.IsFirstDropEligible,
		); err != nil {
			return cart, err
		}
		if item.Quantity > item.StockQty {
			item.Quantity = item.StockQty
		}
		cart.Items = append(cart.Items, item)
		cart.TotalItems += item.Quantity
		cart.TotalWeightGram += item.WeightGram * item.Quantity
		cart.SubtotalAmount += item.UnitPrice * int64(item.Quantity)

		if hasLiveDrop && item.IsFirstDropEligible && cart.EstimatedDropDiscount == 0 {
			cart.EstimatedDropDiscount = int64(math.Round(float64(item.UnitPrice*int64(discountPercent)) / 100.0))
		}
	}

	cart.HasActiveDropPromo = cart.EstimatedDropDiscount > 0
	return cart, nil
}

func (h *CartHandler) GetCart(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	cart, err := loadUserCartPayload(r.Context(), h.Pool, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Keranjang dimuat.", cart)
}

func (h *CartHandler) AddItem(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var req addCartItemRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	if req.Quantity <= 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Jumlah item minimal 1.", "INVALID_QUANTITY", map[string]string{
			"quantity": "Kuantitas minimal 1.",
		})
		return
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var stockQty int
	var size string
	err = tx.QueryRow(r.Context(), `
		SELECT pv.stock_qty, pv.size
		FROM product_variants pv
		JOIN products p ON p.id = pv.product_id
		WHERE pv.id::text = $1 AND p.is_active = TRUE
		FOR UPDATE
	`, req.ProductVariantID).Scan(&stockQty, &size)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Varian ukuran tidak ditemukan.", "VARIANT_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membaca varian.", "INTERNAL_ERROR", nil)
		return
	}
	if stockQty <= 0 {
		response.Error(w, http.StatusConflict, "Stok varian ukuran ini sudah habis.", "OUT_OF_STOCK", nil)
		return
	}

	cartID, err := ensureUserCartID(r.Context(), tx, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal membuat keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	var existingQty int
	err = tx.QueryRow(r.Context(), `
		SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_variant_id::text = $2
	`, cartID, req.ProductVariantID).Scan(&existingQty)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	totalRequested := existingQty + req.Quantity
	if totalRequested > stockQty {
		response.Error(w, http.StatusConflict, fmt.Sprintf("Stok tersisa untuk ukuran %s hanya %d pcs.", size, stockQty), "INSUFFICIENT_STOCK", nil)
		return
	}

	_, err = tx.Exec(r.Context(), `
		INSERT INTO cart_items (cart_id, product_variant_id, quantity)
		VALUES ($1, $2, $3)
		ON CONFLICT (cart_id, product_variant_id) DO UPDATE SET quantity = $3, updated_at = NOW()
	`, cartID, req.ProductVariantID, totalRequested)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan item ke keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyelesaikan transaksi.", "INTERNAL_ERROR", nil)
		return
	}

	cart, err := loadUserCartPayload(r.Context(), h.Pool, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat ulang keranjang.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Item ditambahkan ke keranjang.", cart)
}

func (h *CartHandler) UpdateItem(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	itemOrVariantID := chi.URLParam(r, "id")

	var req updateCartItemRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	if req.Quantity < 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Kuantitas tidak boleh negatif.", "INVALID_QUANTITY", nil)
		return
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var cartItemID string
	var stockQty int
	err = tx.QueryRow(r.Context(), `
		SELECT ci.id::text, pv.stock_qty
		FROM cart_items ci
		JOIN carts c ON c.id = ci.cart_id
		JOIN product_variants pv ON pv.id = ci.product_variant_id
		WHERE c.user_id = $1 AND (ci.id::text = $2 OR ci.product_variant_id::text = $2)
		FOR UPDATE
	`, userID, itemOrVariantID).Scan(&cartItemID, &stockQty)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Item keranjang tidak ditemukan.", "CART_ITEM_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa item keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	if req.Quantity == 0 {
		if _, err := tx.Exec(r.Context(), `DELETE FROM cart_items WHERE id = $1`, cartItemID); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menghapus item.", "INTERNAL_ERROR", nil)
			return
		}
	} else {
		if req.Quantity > stockQty {
			response.Error(w, http.StatusConflict, fmt.Sprintf("Maksimum stok tersedia hanya %d pcs.", stockQty), "INSUFFICIENT_STOCK", nil)
			return
		}
		if _, err := tx.Exec(r.Context(), `UPDATE cart_items SET quantity = $2, updated_at = NOW() WHERE id = $1`, cartItemID, req.Quantity); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal memperbarui jumlah item.", "INTERNAL_ERROR", nil)
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyelesaikan transaksi.", "INTERNAL_ERROR", nil)
		return
	}

	cart, err := loadUserCartPayload(r.Context(), h.Pool, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat keranjang.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Keranjang diperbarui.", cart)
}

func (h *CartHandler) DeleteItem(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	itemOrVariantID := chi.URLParam(r, "id")

	res, err := h.Pool.Exec(r.Context(), `
		DELETE FROM cart_items ci
		USING carts c
		WHERE ci.cart_id = c.id
		  AND c.user_id = $1
		  AND (ci.id::text = $2 OR ci.product_variant_id::text = $2)
	`, userID, itemOrVariantID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus item keranjang.", "INTERNAL_ERROR", nil)
		return
	}
	if res.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "Item keranjang tidak ditemukan.", "CART_ITEM_NOT_FOUND", nil)
		return
	}

	cart, err := loadUserCartPayload(r.Context(), h.Pool, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat keranjang.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Item dihapus dari keranjang.", cart)
}

func (h *CartHandler) SyncGuestCart(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var req syncCartRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi sync.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	cartID, err := ensureUserCartID(r.Context(), tx, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyiapkan keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	adjustments := []string{}
	for _, guestItem := range req.Items {
		var prodName, size string
		var stockQty int
		err := tx.QueryRow(r.Context(), `
			SELECT p.name, pv.size, pv.stock_qty
			FROM product_variants pv
			JOIN products p ON p.id = pv.product_id
			WHERE pv.id::text = $1 AND p.is_active = TRUE
			FOR UPDATE
		`, guestItem.ProductVariantID).Scan(&prodName, &size, &stockQty)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				adjustments = append(adjustments, "Salah satu varian produk tidak lagi tersedia dan dilewati.")
				continue
			}
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa varian saat sync.", "INTERNAL_ERROR", nil)
			return
		}

		var existingQty int
		err = tx.QueryRow(r.Context(), `
			SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_variant_id::text = $2
		`, cartID, guestItem.ProductVariantID).Scan(&existingQty)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa item keranjang.", "INTERNAL_ERROR", nil)
			return
		}

		decision := ComputeSyncQuantity(prodName, size, existingQty, guestItem.Quantity, stockQty)
		if decision.AdjustmentNote != "" {
			adjustments = append(adjustments, decision.AdjustmentNote)
		}
		if decision.Skip {
			continue
		}

		_, err = tx.Exec(r.Context(), `
			INSERT INTO cart_items (cart_id, product_variant_id, quantity)
			VALUES ($1, $2, $3)
			ON CONFLICT (cart_id, product_variant_id) DO UPDATE SET quantity = $3, updated_at = NOW()
		`, cartID, guestItem.ProductVariantID, decision.FinalQty)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menggabungkan keranjang.", "INTERNAL_ERROR", nil)
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan sinkronisasi keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	cart, err := loadUserCartPayload(r.Context(), h.Pool, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Keranjang berhasil disinkronkan.", models.CartSyncResponse{
		Cart:        cart,
		Adjustments: adjustments,
	})
}
