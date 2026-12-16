package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type CategoryHandler struct {
	Pool *pgxpool.Pool
}

type categoryRequest struct {
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	ImageURL  string `json:"imageUrl"`
	SortOrder *int   `json:"sortOrder"`
}

var nonSlugCharsRegex = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = nonSlugCharsRegex.ReplaceAllString(s, "-")
	return strings.Trim(s, "-")
}

func (h *CategoryHandler) ListPublic(w http.ResponseWriter, r *http.Request) {
	rows, err := h.Pool.Query(r.Context(), `
		SELECT id::text, name, slug, image_url, sort_order
		FROM categories
		ORDER BY sort_order ASC, name ASC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat kategori.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	list := []models.Category{}
	for rows.Next() {
		var c models.Category
		if err := rows.Scan(&c.ID, &c.Name, &c.Slug, &c.ImageURL, &c.SortOrder); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca kategori.", "INTERNAL_ERROR", nil)
			return
		}
		list = append(list, c)
	}
	response.Success(w, http.StatusOK, "Daftar kategori dimuat.", list)
}

func (h *CategoryHandler) CreateAdmin(w http.ResponseWriter, r *http.Request) {
	var req categoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	name := strings.TrimSpace(req.Name)
	if len(name) < 2 {
		response.Error(w, http.StatusUnprocessableEntity, "Nama kategori minimal 2 karakter.", "VALIDATION_ERROR", map[string]string{
			"name": "Nama kategori minimal 2 karakter.",
		})
		return
	}

	slug := slugify(req.Slug)
	if slug == "" {
		slug = slugify(name)
	}
	if slug == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Slug kategori tidak valid.", "VALIDATION_ERROR", map[string]string{
			"slug": "Slug kategori tidak valid.",
		})
		return
	}

	sortOrder := 10
	if req.SortOrder != nil {
		sortOrder = *req.SortOrder
	}

	var dupExists bool
	if err := h.Pool.QueryRow(r.Context(), `
		SELECT EXISTS(SELECT 1 FROM categories WHERE LOWER(name) = LOWER($1) OR slug = $2)
	`, name, slug).Scan(&dupExists); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa duplikasi kategori.", "INTERNAL_ERROR", nil)
		return
	}
	if dupExists {
		response.Error(w, http.StatusConflict, "Kategori atau slug sudah terdaftar.", "CATEGORY_EXISTS", map[string]string{
			"name": "Nama atau slug kategori sudah digunakan.",
		})
		return
	}

	var created models.Category
	err := h.Pool.QueryRow(r.Context(), `
		INSERT INTO categories (name, slug, image_url, sort_order)
		VALUES ($1, $2, $3, $4)
		RETURNING id::text, name, slug, image_url, sort_order
	`, name, slug, strings.TrimSpace(req.ImageURL), sortOrder).Scan(
		&created.ID, &created.Name, &created.Slug, &created.ImageURL, &created.SortOrder,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Slug kategori sudah terdaftar.", "CATEGORY_EXISTS", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membuat kategori.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusCreated, "Kategori berhasil ditambahkan.", created)
}

func (h *CategoryHandler) UpdateAdmin(w http.ResponseWriter, r *http.Request) {
	catID := chi.URLParam(r, "id")
	var req categoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	var cur models.Category
	err := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, name, slug, image_url, sort_order FROM categories WHERE id::text = $1
	`, catID).Scan(&cur.ID, &cur.Name, &cur.Slug, &cur.ImageURL, &cur.SortOrder)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Kategori tidak ditemukan.", "CATEGORY_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membaca kategori.", "INTERNAL_ERROR", nil)
		return
	}

	if strings.TrimSpace(req.Name) != "" {
		cur.Name = strings.TrimSpace(req.Name)
	}
	if strings.TrimSpace(req.Slug) != "" {
		cur.Slug = slugify(req.Slug)
	}
	if req.ImageURL != "" {
		cur.ImageURL = strings.TrimSpace(req.ImageURL)
	}
	if req.SortOrder != nil {
		cur.SortOrder = *req.SortOrder
	}

	var updated models.Category
	err = h.Pool.QueryRow(r.Context(), `
		UPDATE categories
		SET name = $2, slug = $3, image_url = $4, sort_order = $5, updated_at = NOW()
		WHERE id::text = $1
		RETURNING id::text, name, slug, image_url, sort_order
	`, catID, cur.Name, cur.Slug, cur.ImageURL, cur.SortOrder).Scan(
		&updated.ID, &updated.Name, &updated.Slug, &updated.ImageURL, &updated.SortOrder,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Slug kategori sudah digunakan.", "CATEGORY_EXISTS", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui kategori.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Kategori berhasil diperbarui.", updated)
}

func (h *CategoryHandler) DeleteAdmin(w http.ResponseWriter, r *http.Request) {
	catID := chi.URLParam(r, "id")

	var inUseCount int
	if err := h.Pool.QueryRow(r.Context(), `SELECT COUNT(*) FROM products WHERE category_id::text = $1`, catID).Scan(&inUseCount); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa penggunaan kategori.", "INTERNAL_ERROR", nil)
		return
	}
	if inUseCount > 0 {
		response.Error(w, http.StatusConflict, "Kategori tidak dapat dihapus karena masih digunakan oleh produk.", "CATEGORY_IN_USE", nil)
		return
	}

	res, err := h.Pool.Exec(r.Context(), `DELETE FROM categories WHERE id::text = $1`, catID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus kategori.", "INTERNAL_ERROR", nil)
		return
	}
	if res.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "Kategori tidak ditemukan.", "CATEGORY_NOT_FOUND", nil)
		return
	}

	response.Success(w, http.StatusOK, "Kategori berhasil dihapus.", nil)
}
