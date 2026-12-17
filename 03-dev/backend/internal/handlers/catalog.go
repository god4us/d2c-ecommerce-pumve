package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type CatalogHandler struct {
	Pool *pgxpool.Pool
}

func computeDropStatus(launchAt, endsAt, now time.Time, isActive bool) string {
	if !isActive {
		return "ENDED"
	}
	if now.Before(launchAt) {
		return "UPCOMING"
	}
	if !now.Before(endsAt) {
		return "ENDED"
	}
	return "LIVE"
}

func formatSoldOutDurationLabel(secs int64) string {
	if secs < 0 {
		secs = 0
	}
	if secs < 60 {
		return "Habis dalam < 1 menit"
	}
	if secs < 3600 {
		return fmt.Sprintf("Habis dalam %d menit", secs/60)
	}
	hours := secs / 3600
	mins := (secs % 3600) / 60
	if mins > 0 {
		return fmt.Sprintf("Habis dalam %d jam %d menit", hours, mins)
	}
	return fmt.Sprintf("Habis dalam %d jam", hours)
}

func enrichDropCampaign(ctx context.Context, pool *pgxpool.Pool, camp *models.DropCampaign, products []models.Product) {
	now := time.Now().UTC()
	camp.Status = computeDropStatus(camp.LaunchAt, camp.EndsAt, now, camp.IsActive)
	camp.IsEnded = camp.Status == "ENDED"
	camp.IsQuotaExhausted = camp.MaxQuota > 0 && camp.RemainingQuota <= 0

	if len(products) > 0 {
		allSoldOut := true
		for _, p := range products {
			if !p.IsSoldOut {
				allSoldOut = false
				break
			}
		}
		camp.IsAllProductsSoldOut = allSoldOut
	} else if pool != nil && camp.ID != "" {
		var prodCount int
		var allZero bool
		_ = pool.QueryRow(ctx, `
			SELECT COUNT(*)::int,
			       COALESCE(BOOL_AND(COALESCE((
			         SELECT SUM(pv.stock_qty) FROM product_variants pv WHERE pv.product_id = p.id
			       ), 0) <= 0), FALSE)
			FROM drop_campaign_products dcp
			JOIN products p ON p.id = dcp.product_id
			WHERE dcp.drop_campaign_id = $1::uuid AND p.is_active = TRUE
		`, camp.ID).Scan(&prodCount, &allZero)
		camp.IsAllProductsSoldOut = prodCount > 0 && allZero
	}

	if camp.IsQuotaExhausted && pool != nil && camp.ID != "" {
		var lastClaimedAt *time.Time
		if err := pool.QueryRow(ctx, `
			SELECT MAX(created_at)
			FROM orders
			WHERE drop_campaign_id = $1::uuid AND discount_amount > 0 AND status != 'CANCELLED'
		`, camp.ID).Scan(&lastClaimedAt); err == nil && lastClaimedAt != nil {
			diff := int64(lastClaimedAt.Sub(camp.LaunchAt).Seconds())
			if diff < 0 {
				diff = 0
			}
			camp.QuotaSoldOutInSeconds = &diff
			camp.QuotaSoldOutLabel = formatSoldOutDurationLabel(diff)
		}
	}
}

func dropCampaignToSummary(camp models.DropCampaign, now time.Time) models.DropSummary {
	return models.DropSummary{
		ID:                    camp.ID,
		Slug:                  camp.Slug,
		Title:                 camp.Title,
		PosterURL:             camp.PosterURL,
		LaunchAt:              camp.LaunchAt,
		EndsAt:                camp.EndsAt,
		DiscountPercent:       camp.DiscountPercent,
		MaxQuota:              camp.MaxQuota,
		RemainingQuota:        camp.RemainingQuota,
		ServerTime:            now,
		Status:                camp.Status,
		IsQuotaExhausted:      camp.IsQuotaExhausted,
		IsEnded:               camp.IsEnded,
		IsAllProductsSoldOut:  camp.IsAllProductsSoldOut,
		QuotaSoldOutInSeconds: camp.QuotaSoldOutInSeconds,
		QuotaSoldOutLabel:     camp.QuotaSoldOutLabel,
	}
}

func hydrateProducts(ctx context.Context, pool *pgxpool.Pool, products []models.Product) ([]models.Product, error) {
	if len(products) == 0 {
		return products, nil
	}
	ids := make([]string, len(products))
	indexMap := make(map[string]int, len(products))
	for i := range products {
		products[i].Images = []models.ProductImage{}
		products[i].Variants = []models.ProductVariant{}
		ids[i] = products[i].ID
		indexMap[products[i].ID] = i
	}

	imgRows, err := pool.Query(ctx, `
		SELECT id::text, product_id::text, image_url, COALESCE(alt_text, ''), is_primary, sort_order
		FROM product_images
		WHERE product_id::text = ANY($1)
		ORDER BY is_primary DESC, sort_order ASC
	`, ids)
	if err != nil {
		return nil, err
	}
	defer imgRows.Close()
	for imgRows.Next() {
		var img models.ProductImage
		var pid string
		if err := imgRows.Scan(&img.ID, &pid, &img.ImageURL, &img.AltText, &img.IsPrimary, &img.SortOrder); err != nil {
			return nil, err
		}
		if idx, ok := indexMap[pid]; ok {
			products[idx].Images = append(products[idx].Images, img)
		}
	}

	varRows, err := pool.Query(ctx, `
		SELECT id::text, product_id::text, COALESCE(sku_code, ''), COALESCE(size, ''), COALESCE(color_name, ''), price_override, stock_qty
		FROM product_variants
		WHERE product_id::text = ANY($1)
		ORDER BY CASE size WHEN 'S' THEN 1 WHEN 'M' THEN 2 WHEN 'L' THEN 3 WHEN 'XL' THEN 4 ELSE 5 END
	`, ids)
	if err != nil {
		return nil, err
	}
	defer varRows.Close()
	for varRows.Next() {
		var v models.ProductVariant
		var pid string
		if err := varRows.Scan(&v.ID, &pid, &v.SKUCode, &v.Size, &v.ColorName, &v.PriceOverride, &v.StockQty); err != nil {
			return nil, err
		}
		if idx, ok := indexMap[pid]; ok {
			products[idx].Variants = append(products[idx].Variants, v)
		}
	}

	for i := range products {
		totalStock := 0
		for _, v := range products[i].Variants {
			if v.StockQty > 0 {
				totalStock += v.StockQty
			}
		}
		products[i].IsSoldOut = totalStock <= 0
	}

	// Hydrate sizeChartTemplate for products referencing size_chart_templates
	tmplIDSet := map[string]struct{}{}
	for i := range products {
		if products[i].SizeChartTemplateID != nil && *products[i].SizeChartTemplateID != "" {
			tmplIDSet[*products[i].SizeChartTemplateID] = struct{}{}
		}
	}
	if len(tmplIDSet) > 0 {
		tmplIDs := make([]string, 0, len(tmplIDSet))
		for tid := range tmplIDSet {
			tmplIDs = append(tmplIDs, tid)
		}
		tmplRows, err := pool.Query(ctx, `
			SELECT id::text, name, COALESCE(notes, ''), COALESCE(columns_json, '[]'::jsonb), COALESCE(rows_json, '[]'::jsonb), created_at, updated_at
			FROM size_chart_templates
			WHERE id::text = ANY($1)
		`, tmplIDs)
		if err != nil {
			return nil, err
		}
		defer tmplRows.Close()

		tmplMap := make(map[string]models.SizeChartTemplate, len(tmplIDs))
		for tmplRows.Next() {
			var tmpl models.SizeChartTemplate
			var colsRaw, rowsRaw []byte
			if err := tmplRows.Scan(&tmpl.ID, &tmpl.Name, &tmpl.Notes, &colsRaw, &rowsRaw, &tmpl.CreatedAt, &tmpl.UpdatedAt); err != nil {
				return nil, err
			}
			_ = json.Unmarshal(colsRaw, &tmpl.Columns)
			_ = json.Unmarshal(rowsRaw, &tmpl.Rows)
			if tmpl.Columns == nil {
				tmpl.Columns = []string{}
			}
			if tmpl.Rows == nil {
				tmpl.Rows = [][]string{}
			}
			tmplMap[tmpl.ID] = tmpl
		}
		for i := range products {
			if products[i].SizeChartTemplateID != nil {
				if tmpl, ok := tmplMap[*products[i].SizeChartTemplateID]; ok {
					tmplCopy := tmpl
					products[i].SizeChartTemplate = &tmplCopy
				}
			}
		}
	}

	return products, nil
}

func findCurrentOrUpcomingDrop(ctx context.Context, pool *pgxpool.Pool) (*models.DropCampaign, error) {
	var camp models.DropCampaign
	err := pool.QueryRow(ctx, `
		SELECT id::text, title, slug, poster_url, banner_url, description,
		       launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		FROM drop_campaigns
		WHERE is_active = TRUE AND ends_at > NOW()
		ORDER BY CASE WHEN launch_at <= NOW() THEN 0 ELSE 1 END ASC, launch_at ASC
		LIMIT 1
	`).Scan(
		&camp.ID, &camp.Title, &camp.Slug, &camp.PosterURL, &camp.BannerURL, &camp.Description,
		&camp.LaunchAt, &camp.EndsAt, &camp.DiscountPercent, &camp.MaxQuota, &camp.RemainingQuota,
		&camp.MaxQtyPerUser, &camp.IsActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	camp.ProductIDs = []string{}
	enrichDropCampaign(ctx, pool, &camp, nil)
	return &camp, nil
}

func findLastEndedDrop(ctx context.Context, pool *pgxpool.Pool) (*models.DropCampaign, error) {
	var camp models.DropCampaign
	err := pool.QueryRow(ctx, `
		SELECT id::text, title, slug, poster_url, banner_url, description,
		       launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		FROM drop_campaigns
		WHERE is_active = TRUE AND ends_at <= NOW()
		ORDER BY ends_at DESC, updated_at DESC
		LIMIT 1
	`).Scan(
		&camp.ID, &camp.Title, &camp.Slug, &camp.PosterURL, &camp.BannerURL, &camp.Description,
		&camp.LaunchAt, &camp.EndsAt, &camp.DiscountPercent, &camp.MaxQuota, &camp.RemainingQuota,
		&camp.MaxQtyPerUser, &camp.IsActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	camp.ProductIDs = []string{}
	enrichDropCampaign(ctx, pool, &camp, nil)
	return &camp, nil
}

func findNextUpcomingDrop(ctx context.Context, pool *pgxpool.Pool, excludeID string) (*models.DropSummary, error) {
	now := time.Now().UTC()
	var camp models.DropCampaign
	err := pool.QueryRow(ctx, `
		SELECT id::text, title, slug, poster_url, banner_url, description,
		       launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		FROM drop_campaigns
		WHERE is_active = TRUE AND launch_at > NOW() AND ($1 = '' OR id::text <> $1)
		ORDER BY launch_at ASC
		LIMIT 1
	`, excludeID).Scan(
		&camp.ID, &camp.Title, &camp.Slug, &camp.PosterURL, &camp.BannerURL, &camp.Description,
		&camp.LaunchAt, &camp.EndsAt, &camp.DiscountPercent, &camp.MaxQuota, &camp.RemainingQuota,
		&camp.MaxQtyPerUser, &camp.IsActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	enrichDropCampaign(ctx, pool, &camp, nil)
	summary := dropCampaignToSummary(camp, now)
	return &summary, nil
}

func buildDropDetailPayload(ctx context.Context, pool *pgxpool.Pool, camp models.DropCampaign, userID string, hasUser bool) (models.DropDetailPayload, error) {
	now := time.Now().UTC()
	if camp.ProductIDs == nil {
		camp.ProductIDs = []string{}
	}

	userHasClaimed := false
	if hasUser && userID != "" {
		_ = pool.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM orders
				WHERE user_id = $1 AND drop_campaign_id = $2 AND status != 'CANCELLED'
			)
		`, userID, camp.ID).Scan(&userHasClaimed)
	}

	rows, err := pool.Query(ctx, `
		SELECT p.id::text, COALESCE(p.category_id::text, ''), COALESCE(c.name, ''), COALESCE(c.slug, ''), p.name, p.slug,
		       COALESCE(p.description, ''), p.gender, COALESCE(p.cutting_type, ''), COALESCE(p.material_info, ''),
		       COALESCE(p.size_chart_json, '[]'::jsonb), p.size_chart_template_id::text, p.base_price, p.weight_gram, p.is_active,
		       TRUE AS is_first_drop_eligible, p.created_at
		FROM drop_campaign_products dcp
		JOIN products p ON p.id = dcp.product_id
		LEFT JOIN categories c ON c.id = p.category_id
		WHERE dcp.drop_campaign_id = $1 AND p.is_active = TRUE
		ORDER BY p.created_at DESC
	`, camp.ID)
	if err != nil {
		return models.DropDetailPayload{}, err
	}
	defer rows.Close()

	products := []models.Product{}
	for rows.Next() {
		var p models.Product
		var chartRaw []byte
		if err := rows.Scan(
			&p.ID, &p.CategoryID, &p.CategoryName, &p.CategorySlug, &p.Name, &p.Slug,
			&p.Description, &p.Gender, &p.CuttingType, &p.MaterialInfo,
			&chartRaw, &p.SizeChartTemplateID, &p.BasePrice, &p.WeightGram, &p.IsActive,
			&p.IsFirstDropEligible, &p.CreatedAt,
		); err != nil {
			return models.DropDetailPayload{}, err
		}
		_ = json.Unmarshal(chartRaw, &p.SizeChart)
		camp.ProductIDs = append(camp.ProductIDs, p.ID)
		products = append(products, p)
	}

	products, err = hydrateProducts(ctx, pool, products)
	if err != nil {
		return models.DropDetailPayload{}, err
	}

	enrichDropCampaign(ctx, pool, &camp, products)
	nextUpcoming, _ := findNextUpcomingDrop(ctx, pool, camp.ID)

	return models.DropDetailPayload{
		Campaign:         camp,
		ServerTime:       now,
		UserHasClaimed:   userHasClaimed,
		NextUpcomingDrop: nextUpcoming,
		Products:         products,
	}, nil
}

func (h *CatalogHandler) GetHome(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	now := time.Now().UTC()

	bannerRows, err := h.Pool.Query(ctx, `
		SELECT id::text, title, subtitle, image_desktop_url, image_mobile_url,
		       cta_label, cta_url, banner_type, sort_order, is_active
		FROM editorial_banners
		WHERE is_active = TRUE AND banner_type = 'HERO'
		ORDER BY sort_order ASC, created_at DESC
		LIMIT 1
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat banner.", "INTERNAL_ERROR", nil)
		return
	}
	defer bannerRows.Close()

	banners := []models.EditorialBanner{}
	var heroBanner *models.EditorialBanner
	for bannerRows.Next() {
		var b models.EditorialBanner
		if err := bannerRows.Scan(
			&b.ID, &b.Title, &b.Subtitle, &b.ImageDesktopURL, &b.ImageMobileURL,
			&b.CTALabel, &b.CTAURL, &b.BannerType, &b.SortOrder, &b.IsActive,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca banner.", "INTERNAL_ERROR", nil)
			return
		}
		eyebrow := strings.TrimSpace(b.CTALabel)
		if eyebrow == "" || strings.EqualFold(eyebrow, "JELAJAHI KOLEKSI") {
			eyebrow = "PUMVE STUDIO INDONESIA"
		}
		b.Eyebrow = eyebrow
		b.ImageURL = strings.TrimSpace(b.ImageDesktopURL)
		if b.ImageURL == "" {
			b.ImageURL = "/images/editorial/p1_w001.png"
		}
		banners = append(banners, b)
		bCopy := b
		heroBanner = &bCopy
	}
	if heroBanner == nil {
		heroBanner = &models.EditorialBanner{
			Eyebrow:         "PUMVE STUDIO INDONESIA",
			Title:           "Koleksi Terbaru",
			Subtitle:        "Rilis resmi langsung dari studio PUMVE. Siluet monokrom heavyweight dengan konstruksi garmen presisi.",
			ImageURL:        "/images/editorial/p1_w001.png",
			ImageDesktopURL: "/images/editorial/p1_w001.png",
			ImageMobileURL:  "/images/editorial/p1_w001.png",
			CTALabel:        "PUMVE STUDIO INDONESIA",
			CTAURL:          "/catalog",
			BannerType:      "HERO",
			SortOrder:       1,
			IsActive:        true,
		}
	}

	var dropSummary *models.DropSummary
	var lastEndedDrop *models.DropSummary
	var nextUpcomingDrop *models.DropSummary
	if activeDrop, dropErr := findCurrentOrUpcomingDrop(ctx, h.Pool); dropErr == nil && activeDrop != nil {
		s := dropCampaignToSummary(*activeDrop, now)
		dropSummary = &s
		nextUpcomingDrop, _ = findNextUpcomingDrop(ctx, h.Pool, activeDrop.ID)
	} else if endedDrop, endErr := findLastEndedDrop(ctx, h.Pool); endErr == nil && endedDrop != nil {
		s := dropCampaignToSummary(*endedDrop, now)
		lastEndedDrop = &s
		nextUpcomingDrop, _ = findNextUpcomingDrop(ctx, h.Pool, endedDrop.ID)
	} else {
		nextUpcomingDrop, _ = findNextUpcomingDrop(ctx, h.Pool, "")
	}

	prodRows, err := h.Pool.Query(ctx, `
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
		WHERE p.is_active = TRUE
		ORDER BY p.created_at DESC
		LIMIT 4
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat produk unggulan.", "INTERNAL_ERROR", nil)
		return
	}
	defer prodRows.Close()

	featured := []models.Product{}
	for prodRows.Next() {
		var p models.Product
		var chartRaw []byte
		if err := prodRows.Scan(
			&p.ID, &p.CategoryID, &p.CategoryName, &p.CategorySlug, &p.Name, &p.Slug,
			&p.Description, &p.Gender, &p.CuttingType, &p.MaterialInfo,
			&chartRaw, &p.SizeChartTemplateID, &p.BasePrice, &p.WeightGram, &p.IsActive,
			&p.IsFirstDropEligible, &p.CreatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca produk.", "INTERNAL_ERROR", nil)
			return
		}
		_ = json.Unmarshal(chartRaw, &p.SizeChart)
		featured = append(featured, p)
	}

	featured, err = hydrateProducts(ctx, h.Pool, featured)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal melengkapi varian produk.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Beranda berhasil dimuat.", models.HomePayload{
		HeroBanner:        heroBanner,
		Banners:           banners,
		ActiveDropSummary: dropSummary,
		LastEndedDrop:     lastEndedDrop,
		NextUpcomingDrop:  nextUpcomingDrop,
		FeaturedProducts:  featured,
	})
}

func (h *CatalogHandler) GetActiveDrop(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	camp, err := findCurrentOrUpcomingDrop(ctx, h.Pool)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa kampanye First-Drop aktif.", "INTERNAL_ERROR", nil)
		return
	}
	if camp == nil {
		camp, err = findLastEndedDrop(ctx, h.Pool)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa kampanye First-Drop.", "INTERNAL_ERROR", nil)
			return
		}
	}
	if camp == nil {
		response.Success(w, http.StatusOK, "Belum ada kampanye First-Drop aktif.", nil)
		return
	}
	userID, hasUser := middleware.UserIDFromContext(ctx)
	payload, err := buildDropDetailPayload(ctx, h.Pool, *camp, userID, hasUser)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat detail First-Drop aktif.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Detail First-Drop aktif dimuat.", payload)
}

func (h *CatalogHandler) GetDropBySlug(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	slug := chi.URLParam(r, "slug")

	var camp models.DropCampaign
	err := h.Pool.QueryRow(ctx, `
		SELECT id::text, title, slug, poster_url, banner_url, description,
		       launch_at, ends_at, discount_percent, max_quota, remaining_quota, max_qty_per_user, is_active
		FROM drop_campaigns
		WHERE slug = $1
	`, slug).Scan(
		&camp.ID, &camp.Title, &camp.Slug, &camp.PosterURL, &camp.BannerURL, &camp.Description,
		&camp.LaunchAt, &camp.EndsAt, &camp.DiscountPercent, &camp.MaxQuota, &camp.RemainingQuota,
		&camp.MaxQtyPerUser, &camp.IsActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Kampanye First-Drop tidak ditemukan.", "DROP_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat drop campaign.", "INTERNAL_ERROR", nil)
		return
	}

	userID, hasUser := middleware.UserIDFromContext(ctx)
	payload, err := buildDropDetailPayload(ctx, h.Pool, camp, userID, hasUser)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal melengkapi detail produk drop.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Detail First-Drop dimuat.", payload)
}

func (h *CatalogHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	q := r.URL.Query()

	whereClauses := []string{"p.is_active = TRUE"}
	args := []any{}
	argIdx := 1

	if search := strings.TrimSpace(q.Get("q")); search != "" {
		whereClauses = append(whereClauses, fmt.Sprintf(
			"(p.name ILIKE $%d OR COALESCE(p.cutting_type, '') ILIKE $%d OR c.name ILIKE $%d OR p.gender ILIKE $%d)",
			argIdx, argIdx, argIdx, argIdx,
		))
		args = append(args, "%"+search+"%")
		argIdx++
	}
	if cat := strings.TrimSpace(q.Get("category")); cat != "" && !strings.EqualFold(cat, "ALL") {
		whereClauses = append(whereClauses, fmt.Sprintf("(LOWER(c.slug) = LOWER($%d) OR c.id::text = $%d)", argIdx, argIdx))
		args = append(args, cat)
		argIdx++
	}
	if gender := strings.ToUpper(strings.TrimSpace(q.Get("gender"))); gender != "" && gender != "ALL" {
		whereClauses = append(whereClauses, fmt.Sprintf("p.gender = $%d", argIdx))
		args = append(args, gender)
		argIdx++
	}
	if cutting := strings.ToUpper(strings.TrimSpace(q.Get("cutting"))); cutting != "" && cutting != "ALL" {
		whereClauses = append(whereClauses, fmt.Sprintf("p.cutting_type = $%d", argIdx))
		args = append(args, cutting)
		argIdx++
	}
	if size := strings.ToUpper(strings.TrimSpace(q.Get("size"))); size != "" && size != "ALL" {
		whereClauses = append(whereClauses, fmt.Sprintf(
			"EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id AND pv.size = $%d AND pv.stock_qty > 0)",
			argIdx,
		))
		args = append(args, size)
		argIdx++
	}

	whereSQL := strings.Join(whereClauses, " AND ")

	var totalItems int
	countQuery := fmt.Sprintf(`SELECT COUNT(*) FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE %s`, whereSQL)
	if err := h.Pool.QueryRow(ctx, countQuery, args...).Scan(&totalItems); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghitung produk.", "INTERNAL_ERROR", nil)
		return
	}

	page := 1
	if pVal, err := strconv.Atoi(q.Get("page")); err == nil && pVal > 0 {
		page = pVal
	}
	limit := 12
	if lVal, err := strconv.Atoi(q.Get("limit")); err == nil && lVal > 0 && lVal <= 50 {
		limit = lVal
	}
	totalPages := int(math.Max(1, math.Ceil(float64(totalItems)/float64(limit))))
	offset := (page - 1) * limit

	orderBy := "p.created_at DESC"
	switch strings.TrimSpace(q.Get("sort")) {
	case "price_asc":
		orderBy = "p.base_price ASC, p.created_at DESC"
	case "price_desc":
		orderBy = "p.base_price DESC, p.created_at DESC"
	}

	listQuery := fmt.Sprintf(`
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
		WHERE %s
		ORDER BY %s
		LIMIT $%d OFFSET $%d
	`, whereSQL, orderBy, argIdx, argIdx+1)

	queryArgs := append(args, limit, offset)
	rows, err := h.Pool.Query(ctx, listQuery, queryArgs...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat katalog produk.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	items := []models.Product{}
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
		items = append(items, p)
	}

	items, err = hydrateProducts(ctx, h.Pool, items)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal melengkapi varian produk.", "INTERNAL_ERROR", nil)
		return
	}

	response.SuccessPaginated(w, "Katalog produk dimuat.", items, response.PaginationMeta{
		Page:       page,
		Limit:      limit,
		TotalItems: totalItems,
		TotalPages: totalPages,
	})
}

func (h *CatalogHandler) GetProductBySlug(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	rawSlug := chi.URLParam(r, "slug")
	if unescaped, uErr := url.PathUnescape(rawSlug); uErr == nil {
		rawSlug = unescaped
	}
	slug := strings.TrimSpace(rawSlug)

	var p models.Product
	var chartRaw []byte
	err := h.Pool.QueryRow(ctx, `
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
		WHERE LOWER(TRIM(p.slug)) = LOWER($1) AND p.is_active = TRUE
		LIMIT 1
	`, slug).Scan(
		&p.ID, &p.CategoryID, &p.CategoryName, &p.CategorySlug, &p.Name, &p.Slug,
		&p.Description, &p.Gender, &p.CuttingType, &p.MaterialInfo,
		&chartRaw, &p.SizeChartTemplateID, &p.BasePrice, &p.WeightGram, &p.IsActive,
		&p.IsFirstDropEligible, &p.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Produk tidak ditemukan atau sudah diarsipkan.", "PRODUCT_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat detail produk.", "INTERNAL_ERROR", nil)
		return
	}
	_ = json.Unmarshal(chartRaw, &p.SizeChart)

	hydrated, err := hydrateProducts(ctx, h.Pool, []models.Product{p})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal melengkapi detail produk.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Detail produk dimuat.", hydrated[0])
}
