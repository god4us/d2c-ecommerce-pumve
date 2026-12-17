package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/ordersvc"
	"pumve-backend/internal/response"
)

type OrderHandler struct {
	Pool     *pgxpool.Pool
	Biteship *biteship.Client
	Midtrans *midtrans.Client
}

type createOrderRequest struct {
	AddressID           string  `json:"addressId"`
	CourierCompany      string  `json:"courierCompany"`
	CourierService      string  `json:"courierService"`
	DropCampaignID      *string `json:"dropCampaignId"`
	ContinueNormalPrice bool    `json:"continueNormalPrice"`
	AllowNormalPrice    bool    `json:"allowNormalPrice"`
}

func hydrateOrders(ctx context.Context, db interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, orders []models.Order) ([]models.Order, error) {
	if len(orders) == 0 {
		return orders, nil
	}
	orderIDs := make([]string, len(orders))
	idxMap := make(map[string]int, len(orders))
	for i := range orders {
		orders[i].Items = []models.OrderItemSnapshot{}
		orderIDs[i] = orders[i].ID
		idxMap[orders[i].ID] = i
	}

	rows, err := db.Query(ctx, `
		SELECT oi.id::text, oi.order_id::text, pv.product_id::text, oi.product_variant_id::text,
		       oi.product_name_snapshot, p.slug,
		       COALESCE((SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1), '/images/editorial/p1_w001.png') AS image_url,
		       COALESCE(p.cutting_type, ''), pv.size, pv.color_name, pv.sku_code,
		       oi.unit_price, oi.discount_amount, oi.quantity, oi.weight_gram_snapshot
		FROM order_items oi
		JOIN product_variants pv ON pv.id = oi.product_variant_id
		JOIN products p ON p.id = pv.product_id
		WHERE oi.order_id::text = ANY($1)
		ORDER BY oi.created_at ASC, oi.id ASC
	`, orderIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var it models.OrderItemSnapshot
		var oid string
		if err := rows.Scan(
			&it.ID, &oid, &it.ProductID, &it.ProductVariantID,
			&it.ProductName, &it.ProductSlug, &it.ImageURL,
			&it.CuttingType, &it.Size, &it.ColorName, &it.SKUCode,
			&it.UnitPrice, &it.DiscountAmount, &it.Quantity, &it.WeightGram,
		); err != nil {
			return nil, err
		}
		if idx, ok := idxMap[oid]; ok {
			orders[idx].Items = append(orders[idx].Items, it)
		}
	}
	return orders, nil
}

func queryOrders(ctx context.Context, pool *pgxpool.Pool, whereClause string, args ...any) ([]models.Order, error) {
	query := fmt.Sprintf(`
		SELECT o.id::text, o.order_code, o.user_id::text, u.full_name, u.email, u.phone,
		       o.drop_campaign_id::text, o.status, o.subtotal_amount, o.discount_amount,
		       o.shipping_cost, o.total_amount, o.courier_company, o.courier_service,
		       o.tracking_number, o.shipping_address_snapshot,
		       o.midtrans_snap_token, o.midtrans_redirect_url,
		       o.expires_at, o.paid_at, o.cancelled_at, o.created_at
		FROM orders o
		JOIN users u ON u.id = o.user_id
		%s
		ORDER BY o.created_at DESC
	`, whereClause)

	rows, err := pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := []models.Order{}
	for rows.Next() {
		var o models.Order
		var snapRaw []byte
		var snapToken, snapURL *string
		if err := rows.Scan(
			&o.ID, &o.OrderCode, &o.UserID, &o.CustomerName, &o.CustomerEmail, &o.CustomerPhone,
			&o.DropCampaignID, &o.Status, &o.SubtotalAmount, &o.DiscountAmount,
			&o.ShippingCost, &o.TotalAmount, &o.CourierCompany, &o.CourierService,
			&o.TrackingNumber, &snapRaw, &snapToken, &snapURL,
			&o.ExpiresAt, &o.PaidAt, &o.CancelledAt, &o.CreatedAt,
		); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(snapRaw, &o.ShippingAddress)
		o.ShippingAddressSnapshot = o.ShippingAddress
		o.PromoApplied = o.DropCampaignID != nil && o.DiscountAmount > 0
		if snapToken != nil && *snapToken != "" {
			redirect := ""
			if snapURL != nil {
				redirect = *snapURL
			}
			o.Payment = &models.OrderPaymentInfo{
				SnapToken:   *snapToken,
				RedirectURL: redirect,
			}
		}
		list = append(list, o)
	}
	return hydrateOrders(ctx, pool, list)
}

func fetchOrderByCode(ctx context.Context, pool *pgxpool.Pool, orderCode string) (models.Order, error) {
	list, err := queryOrders(ctx, pool, `WHERE o.order_code = $1`, orderCode)
	if err != nil {
		return models.Order{}, err
	}
	if len(list) == 0 {
		return models.Order{}, pgx.ErrNoRows
	}
	return list[0], nil
}

func (h *OrderHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID, ok := middleware.UserIDFromContext(ctx)
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var req createOrderRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	req.AddressID = strings.TrimSpace(req.AddressID)
	req.CourierCompany = strings.ToLower(strings.TrimSpace(req.CourierCompany))
	req.CourierService = strings.ToLower(strings.TrimSpace(req.CourierService))
	fieldErrs := map[string]string{}
	if req.AddressID == "" {
		fieldErrs["addressId"] = "Alamat pengiriman wajib dipilih."
	}
	if req.CourierCompany == "" {
		fieldErrs["courierCompany"] = "Kurir pengiriman wajib dipilih."
	}
	if req.CourierService == "" {
		fieldErrs["courierService"] = "Layanan kurir wajib dipilih."
	}
	if len(fieldErrs) > 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Data checkout belum lengkap.", "VALIDATION_ERROR", fieldErrs)
		return
	}

	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	hasClientIdem := idemKey != ""
	if hasClientIdem {
		var existingCode, existingUserID string
		err := h.Pool.QueryRow(ctx, `
			SELECT order_code, user_id::text FROM orders WHERE idempotency_key = $1
		`, idemKey).Scan(&existingCode, &existingUserID)
		if err == nil {
			if existingUserID != userID {
				response.Error(w, http.StatusConflict, "Idempotency-Key sudah digunakan oleh akun lain.", "IDEMPOTENCY_CONFLICT", nil)
				return
			}
			existingOrder, err := fetchOrderByCode(ctx, h.Pool, existingCode)
			if err != nil {
				response.Error(w, http.StatusInternalServerError, "Gagal memuat pesanan idempoten.", "INTERNAL_ERROR", nil)
				return
			}
			response.Success(w, http.StatusOK, "Pesanan sudah dibuat sebelumnya (idempoten).", existingOrder)
			return
		} else if !errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa idempotency key.", "INTERNAL_ERROR", nil)
			return
		}
	} else {
		idemKey = ordersvc.RandomIdempotencyKey()
	}

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi checkout.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// 1. Ambil profil pembeli & alamat pengiriman milik user
	var custName, custEmail, custPhone string
	if err := tx.QueryRow(ctx, `
		SELECT full_name, email, phone FROM users WHERE id = $1
	`, userID).Scan(&custName, &custEmail, &custPhone); err != nil {
		response.Error(w, http.StatusUnauthorized, "Akun pembeli tidak ditemukan.", "USER_NOT_FOUND", nil)
		return
	}

	var addr models.OrderShippingAddress
	err = tx.QueryRow(ctx, `
		SELECT recipient_name, phone, province_name, city_name, district_name,
		       postal_code, biteship_area_id, address_detail
		FROM user_addresses
		WHERE id::text = $1 AND user_id = $2
	`, req.AddressID, userID).Scan(
		&addr.RecipientName, &addr.Phone, &addr.ProvinceName, &addr.CityName, &addr.DistrictName,
		&addr.PostalCode, &addr.BiteshipAreaID, &addr.AddressDetail,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusUnprocessableEntity, "Alamat pengiriman tidak ditemukan.", "INVALID_ADDRESS", map[string]string{
				"addressId": "Alamat tidak valid.",
			})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membaca alamat pengiriman.", "INTERNAL_ERROR", nil)
		return
	}

	// 2. Kunci baris carts milik user agar checkout paralel per user ter-serialize tanpa duplicate order
	var lockedCartID string
	err = tx.QueryRow(ctx, `
		SELECT id::text
		FROM carts
		WHERE user_id = $1
		FOR UPDATE
	`, userID).Scan(&lockedCartID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusUnprocessableEntity, "Keranjang belanja kosong.", "CART_EMPTY", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal mengunci keranjang belanja.", "INTERNAL_ERROR", nil)
		return
	}

	// Re-check Idempotency-Key di dalam transaksi setelah lock carts dilepas transaksi sebelumnya
	if hasClientIdem {
		var existingCode, existingUserID string
		err := tx.QueryRow(ctx, `
			SELECT order_code, user_id::text FROM orders WHERE idempotency_key = $1
		`, idemKey).Scan(&existingCode, &existingUserID)
		if err == nil {
			if existingUserID != userID {
				response.Error(w, http.StatusConflict, "Idempotency-Key sudah digunakan oleh akun lain.", "IDEMPOTENCY_CONFLICT", nil)
				return
			}
			_ = tx.Rollback(ctx)
			existingOrder, fErr := fetchOrderByCode(ctx, h.Pool, existingCode)
			if fErr != nil {
				response.Error(w, http.StatusInternalServerError, "Gagal memuat pesanan idempoten.", "INTERNAL_ERROR", nil)
				return
			}
			response.Success(w, http.StatusOK, "Pesanan sudah dibuat sebelumnya (idempoten).", existingOrder)
			return
		} else if !errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa idempotency key.", "INTERNAL_ERROR", nil)
			return
		}
	}

	// 2b. Muat item keranjang user
	type cartCheckoutLine struct {
		VariantID     string
		ProductID     string
		SKUCode       string
		Size          string
		ColorName     string
		ProductName   string
		ProductSlug   string
		CuttingType   string
		ImageURL      string
		UnitPrice     int64
		WeightGram    int
		Quantity      int
		DiscountAmt   int64
	}

	cRows, err := tx.Query(ctx, `
		SELECT ci.product_variant_id::text, pv.product_id::text, pv.sku_code, pv.size, pv.color_name,
		       p.name, p.slug, COALESCE(p.cutting_type, ''),
		       COALESCE((SELECT pi.image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1), '/images/editorial/p1_w001.png') AS image_url,
		       COALESCE(pv.price_override, p.base_price) AS unit_price,
		       p.weight_gram, ci.quantity
		FROM carts c
		JOIN cart_items ci ON ci.cart_id = c.id
		JOIN product_variants pv ON pv.id = ci.product_variant_id
		JOIN products p ON p.id = pv.product_id
		WHERE c.user_id = $1 AND p.is_active = TRUE
		ORDER BY ci.product_variant_id ASC
	`, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal membaca keranjang belanja.", "INTERNAL_ERROR", nil)
		return
	}

	var lines []cartCheckoutLine
	variantIDSet := make(map[string]struct{})
	productIDSet := make(map[string]struct{})
	var totalWeightGram int
	var rateItems []biteship.RateItem

	for cRows.Next() {
		var l cartCheckoutLine
		if err := cRows.Scan(
			&l.VariantID, &l.ProductID, &l.SKUCode, &l.Size, &l.ColorName,
			&l.ProductName, &l.ProductSlug, &l.CuttingType, &l.ImageURL,
			&l.UnitPrice, &l.WeightGram, &l.Quantity,
		); err != nil {
			cRows.Close()
			response.Error(w, http.StatusInternalServerError, "Gagal memproses item keranjang.", "INTERNAL_ERROR", nil)
			return
		}
		lines = append(lines, l)
		variantIDSet[l.VariantID] = struct{}{}
		productIDSet[l.ProductID] = struct{}{}
		totalWeightGram += l.WeightGram * l.Quantity
		rateItems = append(rateItems, biteship.RateItem{
			Name:     l.ProductName,
			Value:    l.UnitPrice,
			Weight:   l.WeightGram,
			Quantity: l.Quantity,
		})
	}
	cRows.Close()

	if len(lines) == 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Keranjang belanja kosong.", "CART_EMPTY", nil)
		return
	}

	originAreaID, originPostalCode, originErr := ResolveShippingOrigin(ctx, h.Pool, h.Biteship)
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

	// 3. Validasi tarif ongkir Biteship untuk kurir yang dipilih
	rates, err := h.Biteship.GetRates(ctx, biteship.RatesRequest{
		OriginAreaID:          originAreaID,
		OriginPostalCode:      originPostalCode,
		DestinationAreaID:     addr.BiteshipAreaID,
		DestinationPostalCode: addr.PostalCode,
		DestinationCity:       addr.CityName,
		TotalWeightGram:       totalWeightGram,
		Items:                 rateItems,
	})
	if err != nil {
		response.Error(w, http.StatusBadGateway, "Layanan perhitungan ongkos kirim sedang sibuk. Silakan coba lagi.", "BITESHIP_UPSTREAM_TIMEOUT", nil)
		return
	}

	var matchedRate *models.ShippingRate
	for i := range rates {
		if strings.ToLower(rates[i].CourierCompany) == req.CourierCompany &&
			strings.ToLower(rates[i].CourierService) == req.CourierService {
			matchedRate = &rates[i]
			break
		}
	}
	if matchedRate == nil {
		response.Error(w, http.StatusUnprocessableEntity, "Layanan kurir yang dipilih tidak tersedia.", "INVALID_COURIER", map[string]string{
			"courierService": "Pilih layanan kurir yang tersedia.",
		})
		return
	}

	// 4. Row-Level Lock SKU secara terurut ascending (mencegah deadlock antar transaksi serentak)
	variantIDs := make([]string, 0, len(variantIDSet))
	for vid := range variantIDSet {
		variantIDs = append(variantIDs, vid)
	}
	sort.Strings(variantIDs)

	lockRows, err := tx.Query(ctx, `
		SELECT id::text, stock_qty
		FROM product_variants
		WHERE id::text = ANY($1)
		ORDER BY id ASC
		FOR UPDATE
	`, variantIDs)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal mengunci stok SKU.", "INTERNAL_ERROR", nil)
		return
	}

	stockByVariant := make(map[string]int, len(variantIDs))
	for lockRows.Next() {
		var vid string
		var stockQty int
		if err := lockRows.Scan(&vid, &stockQty); err != nil {
			lockRows.Close()
			response.Error(w, http.StatusInternalServerError, "Gagal membaca stok terkunci.", "INTERNAL_ERROR", nil)
			return
		}
		stockByVariant[vid] = stockQty
	}
	lockRows.Close()

	for _, l := range lines {
		avail := stockByVariant[l.VariantID]
		if avail < l.Quantity {
			response.ErrorWithData(
				w,
				http.StatusConflict,
				fmt.Sprintf("Stok %s (%s) tidak mencukupi (%d tersisa).", l.ProductName, l.Size, avail),
				map[string]any{
					"errorCode":      "OUT_OF_STOCK",
					"variantId":      l.VariantID,
					"availableStock": avail,
				},
				nil,
			)
			return
		}
	}

	// 5. Row-Level Lock Drop Campaign & Promo 3 Tercepat 50%
	allowNormal := req.AllowNormalPrice || req.ContinueNormalPrice
	productIDs := make([]string, 0, len(productIDSet))
	for pid := range productIDSet {
		productIDs = append(productIDs, pid)
	}

	var targetDropID string
	explicitDrop := req.DropCampaignID != nil && strings.TrimSpace(*req.DropCampaignID) != ""
	if explicitDrop {
		targetDropID = strings.TrimSpace(*req.DropCampaignID)
	} else {
		err := tx.QueryRow(ctx, `
			SELECT dc.id::text
			FROM drop_campaigns dc
			JOIN drop_campaign_products dcp ON dcp.drop_campaign_id = dc.id
			WHERE dcp.product_id::text = ANY($1)
			  AND dc.is_active = TRUE
			  AND dc.launch_at <= NOW()
			  AND dc.ends_at >= NOW()
			ORDER BY dc.launch_at ASC
			LIMIT 1
		`, productIDs).Scan(&targetDropID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa promo drop aktif.", "INTERNAL_ERROR", nil)
			return
		}
	}

	var appliedDropID *string
	promoApplied := false

	if targetDropID != "" {
		var launchAt, endsAt, serverNow time.Time
		var discountPct, remainingQuota, maxQtyPerUser int
		var isActive bool
		err := tx.QueryRow(ctx, `
			SELECT launch_at, ends_at, NOW(), discount_percent, remaining_quota, max_qty_per_user, is_active
			FROM drop_campaigns
			WHERE id::text = $1
			FOR UPDATE
		`, targetDropID).Scan(&launchAt, &endsAt, &serverNow, &discountPct, &remainingQuota, &maxQtyPerUser, &isActive)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				response.Error(w, http.StatusNotFound, "Campaign First-Drop tidak ditemukan.", "DROP_NOT_FOUND", nil)
				return
			}
			response.Error(w, http.StatusInternalServerError, "Gagal mengunci kuota drop campaign.", "INTERNAL_ERROR", nil)
			return
		}

		if explicitDrop && serverNow.Before(launchAt) {
			response.Error(w, http.StatusForbidden, "First-Drop belum diluncurkan berdasarkan waktu server.", "DROP_NOT_LAUNCHED", nil)
			return
		}

		if isActive && !serverNow.Before(launchAt) && !serverNow.After(endsAt) {
			// Cek produk mana di keranjang yang termasuk campaign ini
			eligRows, err := tx.Query(ctx, `
				SELECT product_id::text FROM drop_campaign_products
				WHERE drop_campaign_id::text = $1 AND product_id::text = ANY($2)
			`, targetDropID, productIDs)
			if err != nil {
				response.Error(w, http.StatusInternalServerError, "Gagal memeriksa kelayakan produk drop.", "INTERNAL_ERROR", nil)
				return
			}
			eligibleProducts := make(map[string]bool)
			for eligRows.Next() {
				var pid string
				if eligRows.Scan(&pid) == nil {
					eligibleProducts[pid] = true
				}
			}
			eligRows.Close()

			if len(eligibleProducts) > 0 {
				var alreadyClaimed bool
				if err := tx.QueryRow(ctx, `
					SELECT EXISTS(
						SELECT 1 FROM orders
						WHERE user_id = $1 AND drop_campaign_id::text = $2 AND status != 'CANCELLED'
					)
				`, userID, targetDropID).Scan(&alreadyClaimed); err != nil {
					response.Error(w, http.StatusInternalServerError, "Gagal memeriksa riwayat klaim drop.", "INTERNAL_ERROR", nil)
					return
				}

				if !alreadyClaimed && !allowNormal {
					if remainingQuota <= 0 {
						response.ErrorWithData(
							w,
							http.StatusConflict,
							"Kuota diskon 50% untuk 3 pembeli tercepat baru saja penuh.",
							map[string]any{
								"errorCode":              "DROP_QUOTA_EXHAUSTED",
								"canContinueNormalPrice": true,
							},
							nil,
						)
						return
					}

					// Terapkan diskon pada maksimal 1 pcs item drop termahal di keranjang
					bestIdx := -1
					var bestPrice int64 = -1
					for i, l := range lines {
						if eligibleProducts[l.ProductID] && l.UnitPrice > bestPrice {
							bestPrice = l.UnitPrice
							bestIdx = i
						}
					}

					if bestIdx >= 0 && discountPct > 0 {
						disc := int64(math.Round(float64(lines[bestIdx].UnitPrice*int64(discountPct)) / 100.0))
						lines[bestIdx].DiscountAmt = disc
						promoApplied = true
						idCopy := targetDropID
						appliedDropID = &idCopy

						if _, err := tx.Exec(ctx, `
							UPDATE drop_campaigns
							SET remaining_quota = remaining_quota - 1, updated_at = NOW()
							WHERE id::text = $1
						`, targetDropID); err != nil {
							response.Error(w, http.StatusInternalServerError, "Gagal mengurangi kuota drop.", "INTERNAL_ERROR", nil)
							return
						}
					}
				}
			}
		}
	}

	// 6. Kurangi stok SKU & hitung total
	var subtotalAmount, totalDiscountAmount int64
	for _, l := range lines {
		if _, err := tx.Exec(ctx, `
			UPDATE product_variants
			SET stock_qty = stock_qty - $2, updated_at = NOW()
			WHERE id::text = $1
		`, l.VariantID, l.Quantity); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal mengurangi stok varian.", "INTERNAL_ERROR", nil)
			return
		}
		subtotalAmount += l.UnitPrice * int64(l.Quantity)
		totalDiscountAmount += l.DiscountAmt
	}

	shippingCost := matchedRate.Price
	totalAmount := subtotalAmount - totalDiscountAmount + shippingCost
	if totalAmount < 0 {
		totalAmount = 0
	}

	orderCode, err := ordersvc.NextOrderCode(ctx, tx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal membuat nomor pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	expireMinutes := 30
	if promoApplied {
		expireMinutes = 15
	}
	addrBytes, _ := json.Marshal(addr)

	var orderID string
	err = tx.QueryRow(ctx, `
		INSERT INTO orders (
			order_code, user_id, drop_campaign_id, idempotency_key, status,
			subtotal_amount, discount_amount, shipping_cost, total_amount,
			courier_company, courier_service, shipping_address_snapshot, expires_at
		) VALUES (
			$1, $2, $3, $4, 'PENDING_PAYMENT',
			$5, $6, $7, $8,
			$9, $10, $11::jsonb, NOW() + make_interval(mins => $12)
		)
		RETURNING id::text
	`, orderCode, userID, appliedDropID, idemKey,
		subtotalAmount, totalDiscountAmount, shippingCost, totalAmount,
		matchedRate.CourierCompany, matchedRate.CourierService, string(addrBytes), expireMinutes,
	).Scan(&orderID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" && hasClientIdem {
			_ = tx.Rollback(ctx)
			var existingCode, existingUserID string
			if qErr := h.Pool.QueryRow(ctx, `SELECT order_code, user_id::text FROM orders WHERE idempotency_key = $1`, idemKey).Scan(&existingCode, &existingUserID); qErr == nil && existingUserID == userID {
				existingOrder, fErr := fetchOrderByCode(ctx, h.Pool, existingCode)
				if fErr == nil {
					response.Success(w, http.StatusOK, "Pesanan sudah dibuat sebelumnya (idempoten).", existingOrder)
					return
				}
			}
			response.Error(w, http.StatusConflict, "Terjadi konflik idempotency atau klaim promo aktif.", "ORDER_CONFLICT", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	// 7. Simpan order_items snapshot
	var snapItems []midtrans.SnapItem
	for _, l := range lines {
		variantLabel := fmt.Sprintf("%s • %s (%s)", l.Size, l.ColorName, l.SKUCode)
		if _, err := tx.Exec(ctx, `
			INSERT INTO order_items (
				order_id, product_variant_id, product_name_snapshot, variant_label_snapshot,
				unit_price, discount_amount, quantity, weight_gram_snapshot
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		`, orderID, l.VariantID, l.ProductName, variantLabel, l.UnitPrice, l.DiscountAmt, l.Quantity, l.WeightGram); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menyimpan item snapshot pesanan.", "INTERNAL_ERROR", nil)
			return
		}
		snapItems = append(snapItems, midtrans.SnapItem{
			ID:       l.SKUCode,
			Price:    l.UnitPrice,
			Quantity: l.Quantity,
			Name:     l.ProductName,
		})
	}
	if totalDiscountAmount > 0 {
		snapItems = append(snapItems, midtrans.SnapItem{
			ID:       "FIRST-DROP-50",
			Price:    -totalDiscountAmount,
			Quantity: 1,
			Name:     "Diskon First-Drop 50%",
		})
	}
	if shippingCost > 0 {
		snapItems = append(snapItems, midtrans.SnapItem{
			ID:       "SHIPPING",
			Price:    shippingCost,
			Quantity: 1,
			Name:     matchedRate.ServiceName,
		})
	}

	// 8. Terbitkan Midtrans Snap Token (Rollback Guard bila gagal/timeout -> 502)
	snapResp, err := h.Midtrans.CreateSnapTransaction(ctx, midtrans.SnapTransactionRequest{
		OrderCode:   orderCode,
		GrossAmount: totalAmount,
		CustomerDetails: midtrans.SnapCustomer{
			FirstName: custName,
			Email:     custEmail,
			Phone:     custPhone,
		},
		Items: snapItems,
	})
	if err != nil {
		response.Error(w, http.StatusBadGateway, "Layanan pembayaran sedang sibuk. Keranjang Anda tidak berubah, silakan coba lagi.", "MIDTRANS_UPSTREAM_TIMEOUT", nil)
		return
	}

	if _, err := tx.Exec(ctx, `
		UPDATE orders
		SET midtrans_snap_token = $2, midtrans_redirect_url = $3, updated_at = NOW()
		WHERE id = $1
	`, orderID, snapResp.SnapToken, snapResp.RedirectURL); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan token Midtrans.", "INTERNAL_ERROR", nil)
		return
	}

	// 9. Kosongkan keranjang belanja milik user
	if _, err := tx.Exec(ctx, `
		DELETE FROM cart_items ci USING carts c
		WHERE ci.cart_id = c.id AND c.user_id = $1
	`, userID); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal mengosongkan keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyelesaikan checkout.", "INTERNAL_ERROR", nil)
		return
	}

	createdOrder, err := fetchOrderByCode(ctx, h.Pool, orderCode)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Pesanan tersimpan tetapi gagal dimuat.", "INTERNAL_ERROR", nil)
		return
	}

	msg := "Pesanan berhasil dibuat. Selesaikan pembayaran dalam 30 menit."
	if promoApplied {
		msg = "Pesanan berhasil dibuat. Slot diskon 50% First-Drop berhasil diamankan selama 15 menit."
	}
	response.Success(w, http.StatusCreated, msg, createdOrder)
}

func (h *OrderHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID, ok := middleware.UserIDFromContext(ctx)
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	clauses := []string{"o.user_id = $1"}
	args := []any{userID}
	argIdx := 2

	if status := strings.TrimSpace(r.URL.Query().Get("status")); status != "" && status != "ALL" {
		clauses = append(clauses, fmt.Sprintf("o.status = $%d", argIdx))
		args = append(args, status)
		argIdx++
	}
	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		clauses = append(clauses, fmt.Sprintf("o.order_code ILIKE $%d", argIdx))
		args = append(args, "%"+q+"%")
		argIdx++
	}

	list, err := queryOrders(ctx, h.Pool, "WHERE "+strings.Join(clauses, " AND "), args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat daftar pesanan.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Daftar pesanan dimuat.", list)
}

func (h *OrderHandler) GetOrderByCode(w http.ResponseWriter, r *http.Request) {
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
		response.Error(w, http.StatusInternalServerError, "Gagal memuat detail pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	if role != "ADMIN" && order.UserID != userID {
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses ke pesanan ini.", "FORBIDDEN", nil)
		return
	}

	response.Success(w, http.StatusOK, "Detail pesanan dimuat.", order)
}

func (h *OrderHandler) CancelOrder(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID, ok := middleware.UserIDFromContext(ctx)
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	role, _ := middleware.UserRoleFromContext(ctx)
	orderCode := chi.URLParam(r, "orderCode")

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi pembatalan.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var orderID, ownerID, status string
	var dropCampaignID *string
	err = tx.QueryRow(ctx, `
		SELECT id::text, user_id::text, drop_campaign_id::text, status
		FROM orders
		WHERE order_code = $1
		FOR UPDATE
	`, orderCode).Scan(&orderID, &ownerID, &dropCampaignID, &status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	if role != "ADMIN" && ownerID != userID {
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses membatalkan pesanan ini.", "FORBIDDEN", nil)
		return
	}
	if status != "PENDING_PAYMENT" {
		response.Error(w, http.StatusConflict, "Hanya pesanan menunggu pembayaran yang bisa dibatalkan mandiri.", "ORDER_NOT_CANCELLABLE", nil)
		return
	}

	if err := h.Midtrans.CancelTransaction(ctx, orderCode); err != nil {
		if errors.Is(err, midtrans.ErrAlreadyPaid) {
			if _, uErr := tx.Exec(ctx, `
				UPDATE orders
				SET status = 'PAID', paid_at = COALESCE(paid_at, NOW()), expires_at = NULL, updated_at = NOW()
				WHERE id::text = $1 AND status = 'PENDING_PAYMENT'
			`, orderID); uErr == nil {
				_ = tx.Commit(ctx)
			}
			response.Error(w, http.StatusConflict, "Pesanan ini sudah dibayar dan tidak dapat dibatalkan.", "ORDER_ALREADY_PAID", nil)
			return
		}
		response.Error(w, http.StatusBadGateway, "Gagal membatalkan pesanan. Silakan coba lagi.", "MIDTRANS_CANCEL_FAILED", nil)
		return
	}

	if err := ordersvc.CancelAndRestorePendingOrderTx(ctx, tx, orderID, dropCampaignID); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal membatalkan pesanan dan mengembalikan stok.", "INTERNAL_ERROR", nil)
		return
	}

	restoredToCart, err := ordersvc.RestoreOrderItemsToCartTx(ctx, tx, ownerID, orderID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal mengembalikan barang ke keranjang.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyelesaikan pembatalan pesanan.", "INTERNAL_ERROR", nil)
		return
	}

	updated, err := fetchOrderByCode(ctx, h.Pool, orderCode)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Pesanan dibatalkan tetapi gagal dimuat.", "INTERNAL_ERROR", nil)
		return
	}
	updated.RestoredToCart = restoredToCart
	cancelMsg := "Pesanan dibatalkan. Barang telah dikembalikan ke keranjang Anda."
	if !restoredToCart {
		cancelMsg = "Pesanan berhasil dibatalkan."
	}
	response.Success(w, http.StatusOK, cancelMsg, updated)
}

func (h *OrderHandler) GetTracking(w http.ResponseWriter, r *http.Request) {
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
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses melacak pesanan ini.", "FORBIDDEN", nil)
		return
	}

	resi := ""
	if order.TrackingNumber != nil {
		resi = strings.TrimSpace(*order.TrackingNumber)
	}
	if resi == "" {
		response.Success(w, http.StatusOK, "Nomor resi belum tersedia.", models.OrderTracking{
			OrderCode:      order.OrderCode,
			CourierCompany: order.CourierCompany,
			CourierService: order.CourierService,
			TrackingNumber: "-",
			Status:         order.Status,
			History:        []models.TrackingHistoryItem{},
		})
		return
	}

	tracking, err := h.Biteship.TrackShipment(
		ctx,
		order.OrderCode,
		order.CourierCompany,
		order.CourierService,
		resi,
		order.Status,
		order.ShippingAddress.CityName,
		order.CreatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusBadGateway, "Gagal memuat status pengiriman paket.", "BITESHIP_TRACKING_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Linimasa pelacakan paket dimuat.", tracking)
}
