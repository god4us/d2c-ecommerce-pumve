package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
	"pumve-backend/internal/validation"
)

type AdminHandler struct {
	Pool *pgxpool.Pool
}

type adminVariantInput struct {
	ID            string `json:"id"`
	SKUCode       string `json:"skuCode"`
	Size          string `json:"size"`
	ColorName     string `json:"colorName"`
	PriceOverride *int64 `json:"priceOverride"`
	StockQty      int    `json:"stockQty"`
}

type adminProductImageInput struct {
	ImageURL  string `json:"imageUrl"`
	AltText   string `json:"altText"`
	IsPrimary bool   `json:"isPrimary"`
	SortOrder int    `json:"sortOrder"`
}

type optionalString struct {
	Set   bool
	Value string
}

func (o *optionalString) UnmarshalJSON(data []byte) error {
	o.Set = true
	if string(data) == "null" {
		o.Value = ""
		return nil
	}
	var s string
	if err := json.Unmarshal(data, &s); err != nil {
		return err
	}
	o.Value = strings.TrimSpace(s)
	return nil
}

type adminProductRequest struct {
	CategoryID          string                   `json:"categoryId"`
	Name                string                   `json:"name"`
	Slug                string                   `json:"slug"`
	Description         string                   `json:"description"`
	Gender              string                   `json:"gender"`
	CuttingType         string                   `json:"cuttingType"`
	MaterialInfo        string                   `json:"materialInfo"`
	BasePrice           int64                    `json:"basePrice"`
	WeightGram          int                      `json:"weightGram"`
	IsActive            *bool                    `json:"isActive"`
	IsFirstDropEligible bool                     `json:"isFirstDropEligible"`
	ImageURL            string                   `json:"imageUrl"`
	Images              []adminProductImageInput `json:"images"`
	SizeChart           []models.SizeChartRow    `json:"sizeChart"`
	SizeChartTemplateID string                   `json:"sizeChartTemplateId"`
	Variants            []adminVariantInput      `json:"variants"`
}

type adminDropRequest struct {
	Title           string    `json:"title"`
	Slug            string    `json:"slug"`
	PosterURL       string    `json:"posterUrl"`
	BannerURL       string    `json:"bannerUrl"`
	Description     string    `json:"description"`
	LaunchAt        time.Time `json:"launchAt"`
	EndsAt          time.Time `json:"endsAt"`
	DiscountPercent int       `json:"discountPercent"`
	MaxQuota        int       `json:"maxQuota"`
	MaxQtyPerUser   int       `json:"maxQtyPerUser"`
	IsActive        bool      `json:"isActive"`
	ProductIDs      []string  `json:"productIds"`
}

type adminBannerRequest struct {
	ID              string `json:"id"`
	Title           string `json:"title"`
	Subtitle        string `json:"subtitle"`
	ImageDesktopURL string `json:"imageDesktopUrl"`
	ImageMobileURL  string `json:"imageMobileUrl"`
	CTALabel        string `json:"ctaLabel"`
	CTAURL          string `json:"ctaUrl"`
	BannerType      string `json:"bannerType"`
	SortOrder       int    `json:"sortOrder"`
	IsActive        bool   `json:"isActive"`
}

func normalizeAdminImages(images []adminProductImageInput, legacyURL, defaultAlt string) ([]adminProductImageInput, string) {
	cleaned := make([]adminProductImageInput, 0, len(images))
	for _, img := range images {
		u := strings.TrimSpace(img.ImageURL)
		if u == "" {
			continue
		}
		alt := strings.TrimSpace(img.AltText)
		if alt == "" {
			alt = defaultAlt
		}
		cleaned = append(cleaned, adminProductImageInput{
			ImageURL:  u,
			AltText:   alt,
			IsPrimary: img.IsPrimary,
			SortOrder: img.SortOrder,
		})
	}
	if len(cleaned) == 0 && strings.TrimSpace(legacyURL) != "" {
		cleaned = append(cleaned, adminProductImageInput{
			ImageURL:  strings.TrimSpace(legacyURL),
			AltText:   defaultAlt,
			IsPrimary: true,
			SortOrder: 1,
		})
	}
	if len(cleaned) < 1 || len(cleaned) > 5 {
		return nil, "Produk wajib memiliki minimal 1 dan maksimal 5 foto."
	}

	primaryIdx := -1
	for i := range cleaned {
		if cleaned[i].IsPrimary {
			primaryIdx = i
			break
		}
	}
	if primaryIdx == -1 {
		primaryIdx = 0
	}
	for i := range cleaned {
		cleaned[i].IsPrimary = (i == primaryIdx)
		cleaned[i].SortOrder = i + 1
	}
	return cleaned, ""
}

func validateAdminProductPayload(req adminProductRequest) ([]adminProductImageInput, map[string]string) {
	errs := map[string]string{}
	if strings.TrimSpace(req.Name) == "" {
		errs["name"] = "Nama produk wajib diisi."
	}
	if req.BasePrice <= 0 {
		errs["basePrice"] = "Harga dasar harus lebih dari 0."
	}
	if req.WeightGram <= 0 {
		errs["weightGram"] = "Berat gram harus lebih dari 0."
	}
	if !validation.IsValidGender(req.Gender) {
		errs["gender"] = "Gender harus UNISEX, MEN, atau WOMEN."
	}
	normalizedImages, imgErr := normalizeAdminImages(req.Images, req.ImageURL, strings.TrimSpace(req.Name))
	if imgErr != "" {
		errs["images"] = imgErr
	}
	if len(req.Variants) == 0 {
		errs["variants"] = "Minimal 1 varian SKU wajib disediakan."
	} else {
		for _, v := range req.Variants {
			if strings.TrimSpace(v.SKUCode) == "" || !validation.IsValidSize(v.Size) || v.StockQty < 0 {
				errs["variants"] = "Setiap varian wajib memiliki SKU valid, ukuran valid (maks 32 karakter), dan stok >= 0."
				break
			}
		}
	}
	if len(errs) == 0 {
		return normalizedImages, nil
	}
	return nil, errs
}

func ensureUniqueProductSlug(ctx context.Context, tx pgx.Tx, rawSlug, productName, excludeID string) (string, error) {
	base := validation.Slugify(rawSlug)
	if base == "" {
		base = validation.Slugify(productName)
	}
	if base == "" {
		base = "produk"
	}

	candidate := base
	for i := 2; i <= 25; i++ {
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM products
				WHERE LOWER(slug) = LOWER($1)
				  AND ($2 = '' OR id::text <> $2)
			)
		`, candidate, excludeID).Scan(&exists); err != nil {
			return "", err
		}
		if !exists {
			return candidate, nil
		}
		candidate = fmt.Sprintf("%s-%d", base, i)
	}
	return fmt.Sprintf("%s-%s", base, randomHex16()[:6]), nil
}

func (h *AdminHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	rows, err := h.Pool.Query(ctx, `
		SELECT p.id::text, COALESCE(p.category_id::text, ''), COALESCE(c.name, ''), COALESCE(c.slug, ''), p.name, p.slug,
		       COALESCE(p.description, ''), p.gender, COALESCE(p.cutting_type, ''), COALESCE(p.material_info, ''),
		       COALESCE(p.size_chart_json, '[]'::jsonb), p.size_chart_template_id::text, p.base_price, p.weight_gram, p.is_active,
		       EXISTS(
		         SELECT 1 FROM drop_campaign_products dcp
		         JOIN drop_campaigns dc ON dc.id = dcp.drop_campaign_id
		         WHERE dcp.product_id = p.id AND dc.is_active = TRUE AND dc.ends_at > NOW()
		       ) AS is_first_drop_eligible,
		       p.created_at
		FROM products p
		LEFT JOIN categories c ON c.id = p.category_id
		ORDER BY p.created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat produk admin.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	list := []models.Product{}
	for rows.Next() {
		var p models.Product
		var chartRaw []byte
		if err := rows.Scan(
			&p.ID, &p.CategoryID, &p.CategoryName, &p.CategorySlug, &p.Name, &p.Slug,
			&p.Description, &p.Gender, &p.CuttingType, &p.MaterialInfo,
			&chartRaw, &p.SizeChartTemplateID, &p.BasePrice, &p.WeightGram, &p.IsActive,
			&p.IsFirstDropEligible, &p.CreatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca produk.", "INTERNAL_ERROR", nil)
			return
		}
		_ = json.Unmarshal(chartRaw, &p.SizeChart)
		list = append(list, p)
	}

	list, err = hydrateProducts(ctx, h.Pool, list)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal melengkapi varian produk.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Daftar produk admin dimuat.", list)
}

func (h *AdminHandler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	var req adminProductRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	normalizedImages, errs := validateAdminProductPayload(req)
	if errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi produk gagal.", "VALIDATION_ERROR", errs)
		return
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	tmplID := strings.TrimSpace(req.SizeChartTemplateID)
	if tmplID != "" {
		var tmplExists bool
		if err := h.Pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM size_chart_templates WHERE id::text = $1)`, tmplID).Scan(&tmplExists); err != nil || !tmplExists {
			response.Error(w, http.StatusUnprocessableEntity, "Template size chart tidak ditemukan.", "VALIDATION_ERROR", map[string]string{
				"sizeChartTemplateId": "Template size chart tidak valid.",
			})
			return
		}
	}

	chartBytes := []byte("[]")
	if len(req.SizeChart) > 0 {
		chartBytes, _ = json.Marshal(req.SizeChart)
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	catKey := strings.TrimPrefix(strings.TrimSpace(req.CategoryID), "cat-")
	var categoryUUID string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text FROM categories WHERE id::text = $1 OR LOWER(slug) = LOWER($2) LIMIT 1
	`, strings.TrimSpace(req.CategoryID), catKey).Scan(&categoryUUID)
	if err != nil {
		_ = tx.QueryRow(r.Context(), `SELECT id::text FROM categories ORDER BY sort_order ASC LIMIT 1`).Scan(&categoryUUID)
	}
	if categoryUUID == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Kategori produk belum tersedia.", "VALIDATION_ERROR", map[string]string{
			"categoryId": "Pilih kategori produk yang valid.",
		})
		return
	}

	normalizedSlug, err := ensureUniqueProductSlug(r.Context(), tx, req.Slug, req.Name, "")
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memvalidasi slug produk.", "INTERNAL_ERROR", nil)
		return
	}

	var prodID string
	err = tx.QueryRow(r.Context(), `
		INSERT INTO products (
			category_id, name, slug, description, gender, cutting_type,
			material_info, size_chart_json, size_chart_template_id, base_price, weight_gram, is_active
		) VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''), $7, $8::jsonb, NULLIF($9, '')::uuid, $10, $11, $12)
		RETURNING id::text
	`, categoryUUID, strings.TrimSpace(req.Name), normalizedSlug, req.Description,
		req.Gender, strings.TrimSpace(req.CuttingType), req.MaterialInfo, string(chartBytes),
		tmplID, req.BasePrice, req.WeightGram, isActive,
	).Scan(&prodID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Slug produk sudah digunakan.", "SLUG_EXISTS", map[string]string{
				"slug": "Slug sudah terdaftar.",
			})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membuat produk.", "INTERNAL_ERROR", nil)
		return
	}

	for _, img := range normalizedImages {
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
			VALUES ($1, $2, $3, $4, $5)
		`, prodID, img.ImageURL, img.AltText, img.IsPrimary, img.SortOrder); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menyimpan gambar produk.", "INTERNAL_ERROR", nil)
			return
		}
	}

	for _, v := range req.Variants {
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO product_variants (product_id, sku_code, size, color_name, price_override, stock_qty)
			VALUES ($1, $2, $3, $4, $5, $6)
		`, prodID, strings.TrimSpace(v.SKUCode), v.Size, strings.TrimSpace(v.ColorName), v.PriceOverride, v.StockQty); err != nil {
			response.Error(w, http.StatusConflict, "Gagal menyimpan varian (kemungkinan kode SKU duplikat).", "VARIANT_CONFLICT", nil)
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyelesaikan transaksi.", "INTERNAL_ERROR", nil)
		return
	}

	created, err := h.fetchProductByID(r, prodID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Produk dibuat tetapi gagal dimuat.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusCreated, "Produk berhasil dibuat.", created)
}

type adminProductPatchRequest struct {
	CategoryID          *string                   `json:"categoryId"`
	Name                *string                   `json:"name"`
	Slug                *string                   `json:"slug"`
	Description         *string                   `json:"description"`
	Gender              *string                   `json:"gender"`
	CuttingType         *string                   `json:"cuttingType"`
	MaterialInfo        *string                   `json:"materialInfo"`
	BasePrice           *int64                    `json:"basePrice"`
	WeightGram          *int                      `json:"weightGram"`
	ImageURL            *string                   `json:"imageUrl"`
	Images              *[]adminProductImageInput `json:"images"`
	SizeChartTemplateID optionalString            `json:"sizeChartTemplateId"`
	IsActive            *bool                     `json:"isActive"`
	IsFirstDropEligible *bool                     `json:"isFirstDropEligible"`
	Variants            []adminVariantInput       `json:"variants"`
}

func (h *AdminHandler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	prodID := chi.URLParam(r, "id")
	var req adminProductPatchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	cur, err := h.fetchProductByID(r, prodID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Produk tidak ditemukan.", "PRODUCT_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat produk.", "INTERNAL_ERROR", nil)
		return
	}

	if req.Name != nil {
		cur.Name = strings.TrimSpace(*req.Name)
	}
	if req.Description != nil {
		cur.Description = *req.Description
	}
	if req.Gender != nil {
		cur.Gender = *req.Gender
	}
	if req.CuttingType != nil {
		cur.CuttingType = *req.CuttingType
	}
	if req.MaterialInfo != nil {
		cur.MaterialInfo = *req.MaterialInfo
	}
	if req.BasePrice != nil {
		cur.BasePrice = *req.BasePrice
	}
	if req.WeightGram != nil {
		cur.WeightGram = *req.WeightGram
	}
	if req.IsActive != nil {
		cur.IsActive = *req.IsActive
	}

	if cur.Name == "" || cur.BasePrice <= 0 || cur.WeightGram <= 0 || !validation.IsValidGender(cur.Gender) {
		response.Error(w, http.StatusUnprocessableEntity, "Data pembaruan produk tidak valid.", "VALIDATION_ERROR", nil)
		return
	}

	var normalizedImages []adminProductImageInput
	hasNewImages := req.Images != nil
	if hasNewImages {
		var imgErr string
		normalizedImages, imgErr = normalizeAdminImages(*req.Images, "", cur.Name)
		if imgErr != "" {
			response.Error(w, http.StatusUnprocessableEntity, imgErr, "VALIDATION_ERROR", map[string]string{
				"images": imgErr,
			})
			return
		}
	}

	nextTmplID := ""
	if cur.SizeChartTemplateID != nil {
		nextTmplID = *cur.SizeChartTemplateID
	}
	if req.SizeChartTemplateID.Set {
		nextTmplID = req.SizeChartTemplateID.Value
		if nextTmplID != "" {
			var tmplExists bool
			if err := h.Pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM size_chart_templates WHERE id::text = $1)`, nextTmplID).Scan(&tmplExists); err != nil || !tmplExists {
				response.Error(w, http.StatusUnprocessableEntity, "Template size chart tidak ditemukan.", "VALIDATION_ERROR", map[string]string{
					"sizeChartTemplateId": "Template size chart tidak valid.",
				})
				return
			}
		}
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	if req.CategoryID != nil && strings.TrimSpace(*req.CategoryID) != "" {
		catKey := strings.TrimPrefix(strings.TrimSpace(*req.CategoryID), "cat-")
		var newCatUUID string
		if err := tx.QueryRow(r.Context(), `
			SELECT id::text FROM categories WHERE id::text = $1 OR LOWER(slug) = LOWER($2) LIMIT 1
		`, strings.TrimSpace(*req.CategoryID), catKey).Scan(&newCatUUID); err == nil {
			cur.CategoryID = newCatUUID
		}
	}

	if req.Slug != nil {
		nextSlug, sErr := ensureUniqueProductSlug(r.Context(), tx, *req.Slug, cur.Name, prodID)
		if sErr != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal memvalidasi slug produk.", "INTERNAL_ERROR", nil)
			return
		}
		cur.Slug = nextSlug
	} else if cur.Slug == "" || cur.Slug != validation.Slugify(cur.Slug) {
		nextSlug, sErr := ensureUniqueProductSlug(r.Context(), tx, cur.Slug, cur.Name, prodID)
		if sErr != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal memvalidasi slug produk.", "INTERNAL_ERROR", nil)
			return
		}
		cur.Slug = nextSlug
	}

	_, err = tx.Exec(r.Context(), `
		UPDATE products
		SET category_id = $2, name = $3, slug = $4, description = $5, gender = $6, cutting_type = NULLIF($7, ''),
		    material_info = $8, size_chart_template_id = NULLIF($9, '')::uuid, base_price = $10, weight_gram = $11, is_active = $12, updated_at = NOW()
		WHERE id::text = $1
	`, prodID, cur.CategoryID, cur.Name, cur.Slug, cur.Description, cur.Gender, strings.TrimSpace(cur.CuttingType),
		cur.MaterialInfo, nextTmplID, cur.BasePrice, cur.WeightGram, cur.IsActive,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui produk.", "INTERNAL_ERROR", nil)
		return
	}

	if hasNewImages {
		if _, err := tx.Exec(r.Context(), `DELETE FROM product_images WHERE product_id::text = $1`, prodID); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menyinkronkan foto produk.", "INTERNAL_ERROR", nil)
			return
		}
		for _, img := range normalizedImages {
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
				VALUES ($1, $2, $3, $4, $5)
			`, prodID, img.ImageURL, img.AltText, img.IsPrimary, img.SortOrder); err != nil {
				response.Error(w, http.StatusInternalServerError, "Gagal menyimpan foto produk.", "INTERNAL_ERROR", nil)
				return
			}
		}
	} else if req.ImageURL != nil && strings.TrimSpace(*req.ImageURL) != "" {
		resImg, err := tx.Exec(r.Context(), `
			UPDATE product_images SET image_url = $2, updated_at = NOW()
			WHERE product_id::text = $1 AND is_primary = TRUE
		`, prodID, strings.TrimSpace(*req.ImageURL))
		if err == nil && resImg.RowsAffected() == 0 {
			_, _ = tx.Exec(r.Context(), `
				INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
				VALUES ($1, $2, $3, TRUE, 1)
			`, prodID, strings.TrimSpace(*req.ImageURL), cur.Name)
		}
	}

	if len(req.Variants) > 0 {
		for _, v := range req.Variants {
			if strings.TrimSpace(v.SKUCode) == "" || !validation.IsValidSize(v.Size) || v.StockQty < 0 {
				response.Error(w, http.StatusUnprocessableEntity, "Varian SKU tidak valid.", "VALIDATION_ERROR", nil)
				return
			}
			_, err := tx.Exec(r.Context(), `
				INSERT INTO product_variants (product_id, sku_code, size, color_name, price_override, stock_qty)
				VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (sku_code) DO UPDATE
				SET size = EXCLUDED.size, color_name = EXCLUDED.color_name,
				    price_override = EXCLUDED.price_override, stock_qty = EXCLUDED.stock_qty, updated_at = NOW()
			`, prodID, strings.TrimSpace(v.SKUCode), strings.TrimSpace(v.Size), strings.TrimSpace(v.ColorName), v.PriceOverride, v.StockQty)
			if err != nil {
				response.Error(w, http.StatusInternalServerError, "Gagal memperbarui varian SKU.", "INTERNAL_ERROR", nil)
				return
			}
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan pembaruan produk.", "INTERNAL_ERROR", nil)
		return
	}

	updated, err := h.fetchProductByID(r, prodID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat produk.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Produk berhasil diperbarui.", updated)
}

func (h *AdminHandler) DeleteProduct(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	prodID := chi.URLParam(r, "id")

	var exists bool
	if err := h.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id::text = $1)`, prodID).Scan(&exists); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa produk.", "INTERNAL_ERROR", nil)
		return
	}
	if !exists {
		response.Error(w, http.StatusNotFound, "Produk tidak ditemukan.", "PRODUCT_NOT_FOUND", nil)
		return
	}

	var hasOrders bool
	if err := h.Pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM order_items oi
			JOIN product_variants pv ON pv.id = oi.product_variant_id
			WHERE pv.product_id::text = $1
		)
	`, prodID).Scan(&hasOrders); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa riwayat pesanan produk.", "INTERNAL_ERROR", nil)
		return
	}

	if hasOrders {
		if _, err := h.Pool.Exec(ctx, `UPDATE products SET is_active = FALSE, updated_at = NOW() WHERE id::text = $1`, prodID); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal mengarsipkan produk.", "INTERNAL_ERROR", nil)
			return
		}
		response.Success(w, http.StatusOK, "Produk diarsipkan karena sudah memiliki riwayat pesanan.", map[string]bool{
			"archived": true,
			"deleted":  false,
		})
		return
	}

	if _, err := h.Pool.Exec(ctx, `DELETE FROM products WHERE id::text = $1`, prodID); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus produk.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Produk berhasil dihapus permanen.", map[string]bool{
		"archived": false,
		"deleted":  true,
	})
}

func (h *AdminHandler) fetchProductByID(r *http.Request, prodID string) (models.Product, error) {
	var p models.Product
	var chartRaw []byte
	err := h.Pool.QueryRow(r.Context(), `
		SELECT p.id::text, COALESCE(p.category_id::text, ''), COALESCE(c.name, ''), COALESCE(c.slug, ''), p.name, p.slug,
		       COALESCE(p.description, ''), p.gender, COALESCE(p.cutting_type, ''), COALESCE(p.material_info, ''),
		       COALESCE(p.size_chart_json, '[]'::jsonb), p.size_chart_template_id::text, p.base_price, p.weight_gram, p.is_active,
		       EXISTS(
		         SELECT 1 FROM drop_campaign_products dcp
		         JOIN drop_campaigns dc ON dc.id = dcp.drop_campaign_id
		         WHERE dcp.product_id = p.id AND dc.is_active = TRUE AND dc.ends_at > NOW()
		       ) AS is_first_drop_eligible,
		       p.created_at
		FROM products p
		LEFT JOIN categories c ON c.id = p.category_id
		WHERE p.id::text = $1
	`, prodID).Scan(
		&p.ID, &p.CategoryID, &p.CategoryName, &p.CategorySlug, &p.Name, &p.Slug,
		&p.Description, &p.Gender, &p.CuttingType, &p.MaterialInfo,
		&chartRaw, &p.SizeChartTemplateID, &p.BasePrice, &p.WeightGram, &p.IsActive,
		&p.IsFirstDropEligible, &p.CreatedAt,
	)
	if err != nil {
		return p, err
	}
	_ = json.Unmarshal(chartRaw, &p.SizeChart)
	list, err := hydrateProducts(r.Context(), h.Pool, []models.Product{p})
	if err != nil || len(list) == 0 {
		return p, err
	}
	return list[0], nil
}

func (h *AdminHandler) ListDrops(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	now := time.Now().UTC()
	rows, err := h.Pool.Query(ctx, `
		SELECT id::text, title, slug, poster_url, banner_url, description,
		       launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		FROM drop_campaigns
		ORDER BY launch_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat drop campaigns.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	drops := []models.DropCampaign{}
	for rows.Next() {
		var d models.DropCampaign
		if err := rows.Scan(
			&d.ID, &d.Title, &d.Slug, &d.PosterURL, &d.BannerURL, &d.Description,
			&d.LaunchAt, &d.EndsAt, &d.DiscountPercent, &d.MaxQuota, &d.RemainingQuota,
			&d.MaxQtyPerUser, &d.IsActive,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca drop campaign.", "INTERNAL_ERROR", nil)
			return
		}
		d.Status = computeDropStatus(d.LaunchAt, d.EndsAt, now)
		d.ProductIDs = []string{}
		drops = append(drops, d)
	}

	for i := range drops {
		pRows, err := h.Pool.Query(ctx, `SELECT product_id::text FROM drop_campaign_products WHERE drop_campaign_id = $1`, drops[i].ID)
		if err == nil {
			for pRows.Next() {
				var pid string
				if pRows.Scan(&pid) == nil {
					drops[i].ProductIDs = append(drops[i].ProductIDs, pid)
				}
			}
			pRows.Close()
		}
	}

	response.Success(w, http.StatusOK, "Drop campaigns dimuat.", drops)
}

func (h *AdminHandler) CreateDrop(w http.ResponseWriter, r *http.Request) {
	var req adminDropRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	if strings.TrimSpace(req.Title) == "" || strings.TrimSpace(req.Slug) == "" || req.MaxQuota < 0 || req.DiscountPercent < 0 || req.DiscountPercent > 100 {
		response.Error(w, http.StatusUnprocessableEntity, "Data drop campaign tidak valid.", "VALIDATION_ERROR", nil)
		return
	}
	if req.MaxQtyPerUser <= 0 {
		req.MaxQtyPerUser = 1
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var d models.DropCampaign
	err = tx.QueryRow(r.Context(), `
		INSERT INTO drop_campaigns (
			title, slug, poster_url, banner_url, description, launch_at, ends_at,
			discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11)
		RETURNING id::text, title, slug, poster_url, banner_url, description,
		          launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
	`, strings.TrimSpace(req.Title), strings.TrimSpace(req.Slug), req.PosterURL, req.BannerURL,
		req.Description, req.LaunchAt, req.EndsAt, req.DiscountPercent, req.MaxQuota, req.MaxQtyPerUser, req.IsActive,
	).Scan(
		&d.ID, &d.Title, &d.Slug, &d.PosterURL, &d.BannerURL, &d.Description,
		&d.LaunchAt, &d.EndsAt, &d.DiscountPercent, &d.MaxQuota, &d.RemainingQuota,
		&d.MaxQtyPerUser, &d.IsActive,
	)
	if err != nil {
		response.Error(w, http.StatusConflict, "Gagal membuat drop campaign (cek duplikasi slug).", "DROP_CREATE_FAILED", nil)
		return
	}

	for _, pid := range req.ProductIDs {
		_, _ = tx.Exec(r.Context(), `
			INSERT INTO drop_campaign_products (drop_campaign_id, product_id)
			VALUES ($1, $2) ON CONFLICT DO NOTHING
		`, d.ID, pid)
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan drop campaign.", "INTERNAL_ERROR", nil)
		return
	}

	d.Status = computeDropStatus(d.LaunchAt, d.EndsAt, time.Now().UTC())
	d.ProductIDs = req.ProductIDs
	response.Success(w, http.StatusCreated, "Drop campaign berhasil dibuat.", d)
}

func (h *AdminHandler) UpdateDrop(w http.ResponseWriter, r *http.Request) {
	dropID := chi.URLParam(r, "id")
	var req adminDropRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var d models.DropCampaign
	posterURL := strings.TrimSpace(req.PosterURL)
	bannerURL := strings.TrimSpace(req.BannerURL)
	if bannerURL == "" {
		bannerURL = posterURL
	}
	err = tx.QueryRow(r.Context(), `
		UPDATE drop_campaigns
		SET title = $2, slug = $3, description = $4, launch_at = $5, ends_at = $6,
		    discount_percent = $7, max_quota = $8, max_qty_per_user = $9, is_active = $10,
		    poster_url = CASE WHEN $11 <> '' THEN $11 ELSE poster_url END,
		    banner_url = CASE WHEN $12 <> '' THEN $12 ELSE banner_url END,
		    updated_at = NOW()
		WHERE id::text = $1
		RETURNING id::text, title, slug, poster_url, banner_url, description,
		          launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
	`, dropID, strings.TrimSpace(req.Title), strings.TrimSpace(req.Slug), req.Description,
		req.LaunchAt, req.EndsAt, req.DiscountPercent, req.MaxQuota, req.MaxQtyPerUser, req.IsActive,
		posterURL, bannerURL,
	).Scan(
		&d.ID, &d.Title, &d.Slug, &d.PosterURL, &d.BannerURL, &d.Description,
		&d.LaunchAt, &d.EndsAt, &d.DiscountPercent, &d.MaxQuota, &d.RemainingQuota,
		&d.MaxQtyPerUser, &d.IsActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Drop campaign tidak ditemukan.", "DROP_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui drop campaign.", "INTERNAL_ERROR", nil)
		return
	}

	if req.ProductIDs != nil {
		_, _ = tx.Exec(r.Context(), `DELETE FROM drop_campaign_products WHERE drop_campaign_id = $1`, d.ID)
		for _, pid := range req.ProductIDs {
			_, _ = tx.Exec(r.Context(), `
				INSERT INTO drop_campaign_products (drop_campaign_id, product_id)
				VALUES ($1, $2) ON CONFLICT DO NOTHING
			`, d.ID, pid)
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan drop campaign.", "INTERNAL_ERROR", nil)
		return
	}

	d.Status = computeDropStatus(d.LaunchAt, d.EndsAt, time.Now().UTC())
	d.ProductIDs = req.ProductIDs
	response.Success(w, http.StatusOK, "Drop campaign berhasil diperbarui.", d)
}

func (h *AdminHandler) ListBanners(w http.ResponseWriter, r *http.Request) {
	rows, err := h.Pool.Query(r.Context(), `
		SELECT id::text, title, subtitle, image_desktop_url, image_mobile_url,
		       cta_label, cta_url, banner_type, sort_order, is_active
		FROM editorial_banners
		ORDER BY sort_order ASC, created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat banner.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	list := []models.EditorialBanner{}
	for rows.Next() {
		var b models.EditorialBanner
		if err := rows.Scan(
			&b.ID, &b.Title, &b.Subtitle, &b.ImageDesktopURL, &b.ImageMobileURL,
			&b.CTALabel, &b.CTAURL, &b.BannerType, &b.SortOrder, &b.IsActive,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca banner.", "INTERNAL_ERROR", nil)
			return
		}
		list = append(list, b)
	}
	response.Success(w, http.StatusOK, "Daftar banner dimuat.", list)
}

func (h *AdminHandler) UpsertBanner(w http.ResponseWriter, r *http.Request) {
	var req adminBannerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	if strings.TrimSpace(req.Title) == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Judul banner wajib diisi.", "VALIDATION_ERROR", map[string]string{
			"title": "Judul wajib diisi.",
		})
		return
	}

	var b models.EditorialBanner
	var err error
	if strings.TrimSpace(req.ID) != "" {
		err = h.Pool.QueryRow(r.Context(), `
			UPDATE editorial_banners
			SET title = $2, subtitle = $3, image_desktop_url = $4, image_mobile_url = $5,
			    cta_label = $6, cta_url = $7, banner_type = $8, sort_order = $9, is_active = $10, updated_at = NOW()
			WHERE id::text = $1
			RETURNING id::text, title, subtitle, image_desktop_url, image_mobile_url,
			          cta_label, cta_url, banner_type, sort_order, is_active
		`, req.ID, req.Title, req.Subtitle, req.ImageDesktopURL, req.ImageMobileURL,
			req.CTALabel, req.CTAURL, req.BannerType, req.SortOrder, req.IsActive,
		).Scan(&b.ID, &b.Title, &b.Subtitle, &b.ImageDesktopURL, &b.ImageMobileURL,
			&b.CTALabel, &b.CTAURL, &b.BannerType, &b.SortOrder, &b.IsActive)
	} else {
		err = h.Pool.QueryRow(r.Context(), `
			INSERT INTO editorial_banners (
				title, subtitle, image_desktop_url, image_mobile_url,
				cta_label, cta_url, banner_type, sort_order, is_active
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			RETURNING id::text, title, subtitle, image_desktop_url, image_mobile_url,
			          cta_label, cta_url, banner_type, sort_order, is_active
		`, req.Title, req.Subtitle, req.ImageDesktopURL, req.ImageMobileURL,
			req.CTALabel, req.CTAURL, req.BannerType, req.SortOrder, req.IsActive,
		).Scan(&b.ID, &b.Title, &b.Subtitle, &b.ImageDesktopURL, &b.ImageMobileURL,
			&b.CTALabel, &b.CTAURL, &b.BannerType, &b.SortOrder, &b.IsActive)
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan banner.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Banner berhasil disimpan.", b)
}

func (h *AdminHandler) UpdateBannerByID(w http.ResponseWriter, r *http.Request) {
	bannerID := chi.URLParam(r, "id")
	var req adminBannerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	var b models.EditorialBanner
	err := h.Pool.QueryRow(r.Context(), `
		UPDATE editorial_banners
		SET title = $2,
		    subtitle = $3,
		    image_desktop_url = CASE WHEN $4 <> '' THEN $4 ELSE image_desktop_url END,
		    image_mobile_url = CASE WHEN $5 <> '' THEN $5 ELSE image_mobile_url END,
		    cta_label = $6,
		    cta_url = $7,
		    banner_type = CASE WHEN $8 <> '' THEN $8 ELSE banner_type END,
		    is_active = $9,
		    updated_at = NOW()
		WHERE id::text = $1
		RETURNING id::text, title, subtitle, image_desktop_url, image_mobile_url,
		          cta_label, cta_url, banner_type, sort_order, is_active
	`, bannerID, req.Title, req.Subtitle, strings.TrimSpace(req.ImageDesktopURL), strings.TrimSpace(req.ImageMobileURL),
		req.CTALabel, req.CTAURL, strings.TrimSpace(req.BannerType), req.IsActive).Scan(
		&b.ID, &b.Title, &b.Subtitle, &b.ImageDesktopURL, &b.ImageMobileURL,
		&b.CTALabel, &b.CTAURL, &b.BannerType, &b.SortOrder, &b.IsActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Banner tidak ditemukan.", "BANNER_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui banner.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Banner berhasil diperbarui.", b)
}

func (h *AdminHandler) DeleteBanner(w http.ResponseWriter, r *http.Request) {
	bannerID := chi.URLParam(r, "id")
	res, err := h.Pool.Exec(r.Context(), `DELETE FROM editorial_banners WHERE id::text = $1`, bannerID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus banner.", "INTERNAL_ERROR", nil)
		return
	}
	if res.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "Banner tidak ditemukan.", "BANNER_NOT_FOUND", nil)
		return
	}
	response.Success(w, http.StatusOK, "Banner berhasil dihapus.", nil)
}

func defaultHeroBannerConfig() models.HeroBannerConfig {
	return models.HeroBannerConfig{
		Eyebrow:  "PUMVE STUDIO INDONESIA",
		Title:    "Koleksi Terbaru",
		Subtitle: "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.",
		ImageURL: "/images/editorial/p1_w001.png",
	}
}

func (h *AdminHandler) GetHero(w http.ResponseWriter, r *http.Request) {
	cfg := defaultHeroBannerConfig()
	var title, subtitle, imgURL, eyebrow string
	err := h.Pool.QueryRow(r.Context(), `
		SELECT title, subtitle, image_desktop_url, cta_label
		FROM editorial_banners
		WHERE banner_type = 'HERO'
		ORDER BY is_active DESC, sort_order ASC, created_at DESC
		LIMIT 1
	`).Scan(&title, &subtitle, &imgURL, &eyebrow)
	if err == nil {
		if strings.TrimSpace(title) != "" {
			cfg.Title = strings.TrimSpace(title)
		}
		if strings.TrimSpace(subtitle) != "" {
			cfg.Subtitle = strings.TrimSpace(subtitle)
		}
		if strings.TrimSpace(imgURL) != "" {
			cfg.ImageURL = strings.TrimSpace(imgURL)
		}
		cleanEyebrow := strings.TrimSpace(eyebrow)
		if cleanEyebrow != "" && !strings.EqualFold(cleanEyebrow, "JELAJAHI KOLEKSI") {
			cfg.Eyebrow = cleanEyebrow
		}
	}
	response.Success(w, http.StatusOK, "Pengaturan Hero Beranda dimuat.", cfg)
}

func (h *AdminHandler) UpdateHero(w http.ResponseWriter, r *http.Request) {
	var req models.HeroBannerConfig
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	title := strings.TrimSpace(req.Title)
	subtitle := strings.TrimSpace(req.Subtitle)
	eyebrow := strings.TrimSpace(req.Eyebrow)
	imageURL := strings.TrimSpace(req.ImageURL)

	errs := map[string]string{}
	if title == "" {
		errs["title"] = "Judul utama Hero wajib diisi."
	}
	if imageURL == "" {
		errs["imageUrl"] = "Foto Hero Beranda wajib diisi atau diunggah."
	}
	if len(errs) > 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi Hero Beranda gagal.", "VALIDATION_ERROR", errs)
		return
	}
	if eyebrow == "" {
		eyebrow = "PUMVE STUDIO INDONESIA"
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi Hero Beranda.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var heroID string
	err = tx.QueryRow(r.Context(), `
		SELECT id::text FROM editorial_banners
		WHERE banner_type = 'HERO'
		ORDER BY is_active DESC, sort_order ASC, created_at DESC
		LIMIT 1
	`).Scan(&heroID)

	if err == nil && heroID != "" {
		if _, err := tx.Exec(r.Context(), `
			UPDATE editorial_banners
			SET title = $2, subtitle = $3, image_desktop_url = $4, image_mobile_url = $4,
			    cta_label = $5, cta_url = '/catalog', sort_order = 1, is_active = TRUE, updated_at = NOW()
			WHERE id::text = $1
		`, heroID, title, subtitle, imageURL, eyebrow); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal memperbarui Hero Beranda.", "INTERNAL_ERROR", nil)
			return
		}
		_, _ = tx.Exec(r.Context(), `
			UPDATE editorial_banners SET is_active = FALSE, updated_at = NOW()
			WHERE banner_type = 'HERO' AND id::text != $1
		`, heroID)
	} else {
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO editorial_banners (
				title, subtitle, image_desktop_url, image_mobile_url,
				cta_label, cta_url, banner_type, sort_order, is_active
			) VALUES ($1, $2, $3, $3, $4, '/catalog', 'HERO', 1, TRUE)
		`, title, subtitle, imageURL, eyebrow); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal menyimpan Hero Beranda.", "INTERNAL_ERROR", nil)
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyelesaikan transaksi Hero Beranda.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Hero Beranda berhasil disimpan.", models.HeroBannerConfig{
		Eyebrow:  eyebrow,
		Title:    title,
		Subtitle: subtitle,
		ImageURL: imageURL,
	})
}

func (h *AdminHandler) DeleteDrop(w http.ResponseWriter, r *http.Request) {
	dropID := chi.URLParam(r, "id")
	res, err := h.Pool.Exec(r.Context(), `DELETE FROM drop_campaigns WHERE id::text = $1`, dropID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus drop campaign.", "INTERNAL_ERROR", nil)
		return
	}
	if res.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "Drop campaign tidak ditemukan.", "DROP_NOT_FOUND", nil)
		return
	}
	response.Success(w, http.StatusOK, "Drop campaign berhasil dihapus.", nil)
}

func (h *AdminHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var clauses []string
	var args []any
	argIdx := 1

	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		clauses = append(clauses, fmt.Sprintf("(u.full_name ILIKE $%d OR u.email ILIKE $%d OR u.phone ILIKE $%d)", argIdx, argIdx, argIdx))
		args = append(args, "%"+q+"%")
		argIdx++
	}
	if role := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("role"))); role != "" && role != "ALL" {
		clauses = append(clauses, fmt.Sprintf("u.role = $%d", argIdx))
		args = append(args, role)
	}

	whereSQL := ""
	if len(clauses) > 0 {
		whereSQL = "WHERE " + strings.Join(clauses, " AND ")
	}

	query := fmt.Sprintf(`
		SELECT u.id::text, u.full_name, u.email, u.phone, u.role, u.created_at,
		       COUNT(o.id) FILTER (WHERE o.status != 'CANCELLED')::int AS order_count,
		       COALESCE(SUM(o.total_amount) FILTER (WHERE o.status != 'CANCELLED'), 0)::bigint AS total_spent,
		       (u.google_sub IS NOT NULL) AS has_google_auth
		FROM users u
		LEFT JOIN orders o ON o.user_id = u.id
		%s
		GROUP BY u.id
		ORDER BY u.created_at DESC
	`, whereSQL)

	rows, err := h.Pool.Query(ctx, query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat daftar pelanggan.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	users := []models.AdminUserSummary{}
	for rows.Next() {
		var u models.AdminUserSummary
		if err := rows.Scan(
			&u.ID, &u.FullName, &u.Email, &u.Phone, &u.Role, &u.CreatedAt,
			&u.OrderCount, &u.TotalSpent, &u.HasGoogleAuth,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca data pelanggan.", "INTERNAL_ERROR", nil)
			return
		}
		users = append(users, u)
	}

	response.Success(w, http.StatusOK, "Daftar pelanggan dimuat.", users)
}
