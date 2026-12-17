package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/response"
)

type ShippingHandler struct {
	Pool     *pgxpool.Pool
	Biteship *biteship.Client
}

type shippingRatesRequest struct {
	AddressID string `json:"addressId"`
}

func (h *ShippingHandler) SearchAreas(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		q = strings.TrimSpace(r.URL.Query().Get("input"))
	}

	areas, err := h.Biteship.SearchAreas(r.Context(), q)
	if err != nil {
		response.Error(w, http.StatusBadGateway, "Gagal mengambil data area Biteship.", "BITESHIP_UPSTREAM_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Daftar area Biteship dimuat.", areas)
}

func (h *ShippingHandler) GetRates(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var req shippingRatesRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	if strings.TrimSpace(req.AddressID) == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Alamat pengiriman wajib dipilih.", "VALIDATION_ERROR", map[string]string{
			"addressId": "Alamat tujuan wajib diisi.",
		})
		return
	}

	var destAreaID, destPostal, destCity string
	err := h.Pool.QueryRow(r.Context(), `
		SELECT biteship_area_id, postal_code, city_name
		FROM user_addresses
		WHERE id::text = $1 AND user_id = $2
	`, strings.TrimSpace(req.AddressID), userID).Scan(&destAreaID, &destPostal, &destCity)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusUnprocessableEntity, "Alamat pengiriman tidak valid.", "INVALID_ADDRESS", map[string]string{
				"addressId": "Alamat tujuan tidak ditemukan.",
			})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa alamat.", "INTERNAL_ERROR", nil)
		return
	}

	rows, err := h.Pool.Query(r.Context(), `
		SELECT p.name, COALESCE(pv.price_override, p.base_price), p.weight_gram, ci.quantity
		FROM carts c
		JOIN cart_items ci ON ci.cart_id = c.id
		JOIN product_variants pv ON pv.id = ci.product_variant_id
		JOIN products p ON p.id = pv.product_id
		WHERE c.user_id = $1 AND p.is_active = TRUE
	`, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghitung berat keranjang.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	var totalWeightGram int
	var rateItems []biteship.RateItem
	for rows.Next() {
		var name string
		var price int64
		var weight, qty int
		if err := rows.Scan(&name, &price, &weight, &qty); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca item keranjang.", "INTERNAL_ERROR", nil)
			return
		}
		totalWeightGram += weight * qty
		rateItems = append(rateItems, biteship.RateItem{
			Name:     name,
			Value:    price,
			Weight:   weight,
			Quantity: qty,
		})
	}

	if len(rateItems) == 0 || totalWeightGram <= 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Keranjang belanja kosong.", "CART_EMPTY", map[string]string{
			"cart": "Tambahkan item ke keranjang sebelum menghitung ongkir.",
		})
		return
	}

	originAreaID, originPostalCode, originErr := ResolveShippingOrigin(r.Context(), h.Pool, h.Biteship)
	if originErr != nil {
		if errors.Is(originErr, errOriginNotConfigured) {
			response.Error(w, http.StatusUnprocessableEntity, "Lokasi asal pengiriman toko belum dikonfigurasi.", "ORIGIN_NOT_CONFIGURED", map[string]string{
				"origin": "Atur lokasi asal pengiriman melalui Panel Admin terlebih dahulu.",
			})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat konfigurasi asal pengiriman.", "INTERNAL_ERROR", nil)
		return
	}

	rates, err := h.Biteship.GetRates(r.Context(), biteship.RatesRequest{
		OriginAreaID:          originAreaID,
		OriginPostalCode:      originPostalCode,
		DestinationAreaID:     destAreaID,
		DestinationPostalCode: destPostal,
		DestinationCity:       destCity,
		TotalWeightGram:       totalWeightGram,
		Items:                 rateItems,
	})
	if err != nil {
		response.Error(w, http.StatusBadGateway, "Layanan ongkir Biteship sedang bermasalah atau timeout. Silakan coba lagi.", "BITESHIP_UPSTREAM_TIMEOUT", nil)
		return
	}

	response.Success(w, http.StatusOK, "Tarif pengiriman Biteship dimuat.", rates)
}
