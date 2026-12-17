package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
	"pumve-backend/internal/validation"
)

type MeHandler struct {
	Pool *pgxpool.Pool
}

type updateProfileRequest struct {
	FullName string `json:"fullName"`
	Phone    string `json:"phone"`
}

type addressRequest struct {
	RecipientName  string `json:"recipientName"`
	Phone          string `json:"phone"`
	ProvinceName   string `json:"provinceName"`
	CityName       string `json:"cityName"`
	DistrictName   string `json:"districtName"`
	PostalCode     string `json:"postalCode"`
	BiteshipAreaID string `json:"biteshipAreaId"`
	AddressDetail  string `json:"addressDetail"`
	IsPrimary      bool   `json:"isPrimary"`
}

func (h *MeHandler) GetMe(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var user models.User
	err := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, full_name, email, phone, role, (google_sub IS NOT NULL AND google_sub <> ''), created_at
		FROM users
		WHERE id = $1
	`, userID).Scan(&user.ID, &user.FullName, &user.Email, &user.Phone, &user.Role, &user.HasGoogleAuth, &user.CreatedAt)
	if err != nil {
		response.Error(w, http.StatusNotFound, "Akun tidak ditemukan.", "USER_NOT_FOUND", nil)
		return
	}

	response.Success(w, http.StatusOK, "Profil berhasil dimuat.", user)
}

func (h *MeHandler) UpdateMe(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var req updateProfileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	if errs := validation.ValidateProfile(req.FullName, req.Phone); errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Data profil tidak valid.", "VALIDATION_ERROR", errs)
		return
	}

	phoneNorm := validation.NormalizePhone(req.Phone)
	var user models.User
	err := h.Pool.QueryRow(r.Context(), `
		UPDATE users
		SET full_name = $2, phone = $3, updated_at = NOW()
		WHERE id = $1
		RETURNING id::text, full_name, email, phone, role, (google_sub IS NOT NULL AND google_sub <> ''), created_at
	`, userID, strings.TrimSpace(req.FullName), phoneNorm).Scan(
		&user.ID, &user.FullName, &user.Email, &user.Phone, &user.Role, &user.HasGoogleAuth, &user.CreatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui profil.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Profil berhasil diperbarui.", user)
}

func (h *MeHandler) ListAddresses(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	rows, err := h.Pool.Query(r.Context(), `
		SELECT id::text, user_id::text, recipient_name, phone, province_name, city_name,
		       district_name, postal_code, biteship_area_id, address_detail, is_primary, created_at
		FROM user_addresses
		WHERE user_id = $1
		ORDER BY is_primary DESC, created_at DESC
	`, userID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat daftar alamat.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	list := []models.UserAddress{}
	for rows.Next() {
		var a models.UserAddress
		if err := rows.Scan(
			&a.ID, &a.UserID, &a.RecipientName, &a.Phone, &a.ProvinceName, &a.CityName,
			&a.DistrictName, &a.PostalCode, &a.BiteshipAreaID, &a.AddressDetail, &a.IsPrimary, &a.CreatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca alamat.", "INTERNAL_ERROR", nil)
			return
		}
		list = append(list, a)
	}

	response.Success(w, http.StatusOK, "Daftar alamat dimuat.", list)
}

func (h *MeHandler) CreateAddress(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}

	var req addressRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	if errs := validation.ValidateAddress(req.RecipientName, req.Phone, req.PostalCode, req.BiteshipAreaID, req.AddressDetail); errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi alamat gagal.", "VALIDATION_ERROR", errs)
		return
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var existingCount int
	if err := tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM user_addresses WHERE user_id = $1`, userID).Scan(&existingCount); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa alamat.", "INTERNAL_ERROR", nil)
		return
	}

	makePrimary := req.IsPrimary || existingCount == 0
	if makePrimary {
		if _, err := tx.Exec(r.Context(), `UPDATE user_addresses SET is_primary = FALSE, updated_at = NOW() WHERE user_id = $1`, userID); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal mereset alamat utama.", "INTERNAL_ERROR", nil)
			return
		}
	}

	var created models.UserAddress
	err = tx.QueryRow(r.Context(), `
		INSERT INTO user_addresses (
			user_id, recipient_name, phone, province_name, city_name, district_name,
			postal_code, biteship_area_id, address_detail, is_primary
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id::text, user_id::text, recipient_name, phone, province_name, city_name,
		          district_name, postal_code, biteship_area_id, address_detail, is_primary, created_at
	`, userID, strings.TrimSpace(req.RecipientName), validation.NormalizePhone(req.Phone),
		strings.TrimSpace(req.ProvinceName), strings.TrimSpace(req.CityName), strings.TrimSpace(req.DistrictName),
		strings.TrimSpace(req.PostalCode), strings.TrimSpace(req.BiteshipAreaID), strings.TrimSpace(req.AddressDetail),
		makePrimary,
	).Scan(
		&created.ID, &created.UserID, &created.RecipientName, &created.Phone, &created.ProvinceName, &created.CityName,
		&created.DistrictName, &created.PostalCode, &created.BiteshipAreaID, &created.AddressDetail, &created.IsPrimary, &created.CreatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan alamat.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan alamat.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusCreated, "Alamat berhasil ditambahkan.", created)
}

func (h *MeHandler) UpdateAddress(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	addrID := chi.URLParam(r, "id")

	var patch map[string]any
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var cur models.UserAddress
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, user_id::text, recipient_name, phone, province_name, city_name,
		       district_name, postal_code, biteship_area_id, address_detail, is_primary, created_at
		FROM user_addresses
		WHERE id::text = $1
	`, addrID).Scan(
		&cur.ID, &cur.UserID, &cur.RecipientName, &cur.Phone, &cur.ProvinceName, &cur.CityName,
		&cur.DistrictName, &cur.PostalCode, &cur.BiteshipAreaID, &cur.AddressDetail, &cur.IsPrimary, &cur.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Alamat tidak ditemukan.", "ADDRESS_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membaca alamat.", "INTERNAL_ERROR", nil)
		return
	}
	if cur.UserID != userID {
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses ke alamat ini.", "FORBIDDEN", nil)
		return
	}

	if v, ok := patch["recipientName"].(string); ok {
		cur.RecipientName = v
	}
	if v, ok := patch["phone"].(string); ok {
		cur.Phone = v
	}
	if v, ok := patch["provinceName"].(string); ok {
		cur.ProvinceName = v
	}
	if v, ok := patch["cityName"].(string); ok {
		cur.CityName = v
	}
	if v, ok := patch["districtName"].(string); ok {
		cur.DistrictName = v
	}
	if v, ok := patch["postalCode"].(string); ok {
		cur.PostalCode = v
	}
	if v, ok := patch["biteshipAreaId"].(string); ok {
		cur.BiteshipAreaID = v
	}
	if v, ok := patch["addressDetail"].(string); ok {
		cur.AddressDetail = v
	}
	if v, ok := patch["isPrimary"].(bool); ok {
		cur.IsPrimary = v
	}

	if errs := validation.ValidateAddress(cur.RecipientName, cur.Phone, cur.PostalCode, cur.BiteshipAreaID, cur.AddressDetail); errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi alamat gagal.", "VALIDATION_ERROR", errs)
		return
	}

	if cur.IsPrimary {
		if _, err := tx.Exec(r.Context(), `UPDATE user_addresses SET is_primary = FALSE, updated_at = NOW() WHERE user_id = $1`, userID); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal memperbarui status utama.", "INTERNAL_ERROR", nil)
			return
		}
	}

	var updated models.UserAddress
	err = tx.QueryRow(r.Context(), `
		UPDATE user_addresses
		SET recipient_name = $2, phone = $3, province_name = $4, city_name = $5,
		    district_name = $6, postal_code = $7, biteship_area_id = $8,
		    address_detail = $9, is_primary = $10, updated_at = NOW()
		WHERE id = $1 AND user_id = $11
		RETURNING id::text, user_id::text, recipient_name, phone, province_name, city_name,
		          district_name, postal_code, biteship_area_id, address_detail, is_primary, created_at
	`, cur.ID, strings.TrimSpace(cur.RecipientName), validation.NormalizePhone(cur.Phone),
		strings.TrimSpace(cur.ProvinceName), strings.TrimSpace(cur.CityName), strings.TrimSpace(cur.DistrictName),
		strings.TrimSpace(cur.PostalCode), strings.TrimSpace(cur.BiteshipAreaID), strings.TrimSpace(cur.AddressDetail),
		cur.IsPrimary, userID,
	).Scan(
		&updated.ID, &updated.UserID, &updated.RecipientName, &updated.Phone, &updated.ProvinceName, &updated.CityName,
		&updated.DistrictName, &updated.PostalCode, &updated.BiteshipAreaID, &updated.AddressDetail, &updated.IsPrimary, &updated.CreatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui alamat.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui alamat.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Alamat berhasil diperbarui.", updated)
}

func (h *MeHandler) DeleteAddress(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Harap masuk akun.", "UNAUTHORIZED", nil)
		return
	}
	addrID := chi.URLParam(r, "id")

	var ownerID string
	err := h.Pool.QueryRow(r.Context(), `SELECT user_id::text FROM user_addresses WHERE id::text = $1`, addrID).Scan(&ownerID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Alamat tidak ditemukan.", "ADDRESS_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa alamat.", "INTERNAL_ERROR", nil)
		return
	}
	if ownerID != userID {
		response.Error(w, http.StatusForbidden, "Anda tidak memiliki akses menghapus alamat ini.", "FORBIDDEN", nil)
		return
	}

	if _, err := h.Pool.Exec(r.Context(), `DELETE FROM user_addresses WHERE id::text = $1 AND user_id = $2`, addrID, userID); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus alamat.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Alamat berhasil dihapus.", nil)
}
