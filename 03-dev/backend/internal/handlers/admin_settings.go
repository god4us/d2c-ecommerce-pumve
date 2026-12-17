package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type AdminSettingsHandler struct {
	Pool     *pgxpool.Pool
	Biteship *biteship.Client
}

type updateShippingSettingsRequest struct {
	OriginLabel      string `json:"originLabel"`
	OriginAreaID     string `json:"originAreaId"`
	OriginPostalCode string `json:"originPostalCode"`
}

var (
	settingsPostalRegex    = regexp.MustCompile(`^[0-9]{5}$`)
	errOriginNotConfigured = errors.New("shipping origin is not configured")
)

func ResolveShippingOrigin(ctx context.Context, pool *pgxpool.Pool, bs *biteship.Client) (areaID, postalCode string, err error) {
	if pool != nil {
		var dbArea, dbPostal string
		qErr := pool.QueryRow(ctx, `
			SELECT COALESCE(origin_area_id, ''), COALESCE(origin_postal_code, '')
			FROM public.store_settings
			WHERE id = 1
		`).Scan(&dbArea, &dbPostal)
		if qErr == nil {
			areaID = strings.TrimSpace(dbArea)
			postalCode = strings.TrimSpace(dbPostal)
		} else if !errors.Is(qErr, pgx.ErrNoRows) {
			return "", "", qErr
		}
	}

	if postalCode == "" && bs != nil {
		envPostal := strings.TrimSpace(bs.OriginPostalCode)
		if envPostal != "" {
			postalCode = envPostal
		}
		if areaID == "" {
			envArea := strings.TrimSpace(bs.OriginAreaID)
			if envArea != "" && !strings.HasPrefix(envArea, "replace-") {
				areaID = envArea
			}
		}
	}

	if postalCode == "" && areaID == "" {
		return "", "", errOriginNotConfigured
	}
	return areaID, postalCode, nil
}

func (h *AdminSettingsHandler) GetShippingSettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	var s models.ShippingSettings
	var updatedAt time.Time
	err := h.Pool.QueryRow(ctx, `
		SELECT COALESCE(origin_label, ''), COALESCE(origin_area_id, ''), COALESCE(origin_postal_code, ''), updated_at
		FROM public.store_settings
		WHERE id = 1
	`).Scan(&s.OriginLabel, &s.OriginAreaID, &s.OriginPostalCode, &updatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if h.Biteship != nil {
				envArea := strings.TrimSpace(h.Biteship.OriginAreaID)
				if strings.HasPrefix(envArea, "replace-") {
					envArea = ""
				}
				s.OriginAreaID = envArea
				s.OriginPostalCode = strings.TrimSpace(h.Biteship.OriginPostalCode)
			}
			response.Success(w, http.StatusOK, "Pengaturan asal pengiriman dimuat.", s)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat pengaturan asal pengiriman.", "INTERNAL_ERROR", nil)
		return
	}
	s.UpdatedAt = &updatedAt
	response.Success(w, http.StatusOK, "Pengaturan asal pengiriman dimuat.", s)
}

func (h *AdminSettingsHandler) UpdateShippingSettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID, _ := middleware.UserIDFromContext(ctx)

	var req updateShippingSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	label := strings.TrimSpace(req.OriginLabel)
	areaID := strings.TrimSpace(req.OriginAreaID)
	postal := strings.TrimSpace(req.OriginPostalCode)

	errs := map[string]string{}
	if label == "" || utf8.RuneCountInString(label) > 160 {
		errs["originLabel"] = "Label lokasi asal wajib diisi (maksimal 160 karakter)."
	}
	if !settingsPostalRegex.MatchString(postal) {
		errs["originPostalCode"] = "Kode pos asal wajib tepat 5 digit angka."
	}
	if len(areaID) > 120 {
		errs["originAreaId"] = "ID area Biteship maksimal 120 karakter."
	}
	if len(errs) > 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi pengaturan asal pengiriman gagal.", "VALIDATION_ERROR", errs)
		return
	}

	var saved models.ShippingSettings
	var updatedAt time.Time
	err := h.Pool.QueryRow(ctx, `
		INSERT INTO public.store_settings (id, origin_label, origin_area_id, origin_postal_code, updated_by, created_at, updated_at)
		VALUES (1, $1, $2, $3, NULLIF($4, '')::uuid, NOW(), NOW())
		ON CONFLICT (id) DO UPDATE SET
			origin_label = EXCLUDED.origin_label,
			origin_area_id = EXCLUDED.origin_area_id,
			origin_postal_code = EXCLUDED.origin_postal_code,
			updated_by = EXCLUDED.updated_by,
			updated_at = NOW()
		RETURNING origin_label, origin_area_id, origin_postal_code, updated_at
	`, label, areaID, postal, strings.TrimSpace(userID)).Scan(
		&saved.OriginLabel, &saved.OriginAreaID, &saved.OriginPostalCode, &updatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan pengaturan asal pengiriman.", "INTERNAL_ERROR", nil)
		return
	}
	saved.UpdatedAt = &updatedAt
	response.Success(w, http.StatusOK, "Lokasi asal pengiriman berhasil diperbarui.", saved)
}

func (h *AdminSettingsHandler) SearchShippingAreas(w http.ResponseWriter, r *http.Request) {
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
