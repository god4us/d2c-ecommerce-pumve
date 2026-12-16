package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type LookbookHandler struct {
	Pool *pgxpool.Pool
}

type lookbookPostRequest struct {
	Title         string     `json:"title"`
	Slug          string     `json:"slug"`
	Tag           string     `json:"tag"`
	CoverImageURL string     `json:"coverImageUrl"`
	Excerpt       string     `json:"excerpt"`
	Content       string     `json:"content"`
	IsPublished   *bool      `json:"isPublished"`
	PublishedAt   *time.Time `json:"publishedAt"`
}

func scanLookbookPost(row interface{ Scan(...any) error }) (models.LookbookPost, error) {
	var p models.LookbookPost
	err := row.Scan(
		&p.ID, &p.Title, &p.Slug, &p.Tag, &p.CoverImageURL,
		&p.Excerpt, &p.Content, &p.IsPublished, &p.PublishedAt, &p.CreatedAt, &p.UpdatedAt,
	)
	return p, err
}

func (h *LookbookHandler) ListPublic(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	clauses := []string{"is_published = TRUE"}
	args := []any{}
	argIdx := 1

	if tag := strings.TrimSpace(r.URL.Query().Get("tag")); tag != "" && !strings.EqualFold(tag, "ALL") && !strings.EqualFold(tag, "SEMUA") {
		clauses = append(clauses, fmt.Sprintf("UPPER(tag) = UPPER($%d)", argIdx))
		args = append(args, tag)
		argIdx++
	}

	if q := strings.TrimSpace(r.URL.Query().Get("q")); q != "" {
		clauses = append(clauses, fmt.Sprintf("(title ILIKE $%d OR excerpt ILIKE $%d OR content ILIKE $%d)", argIdx, argIdx, argIdx))
		args = append(args, "%"+q+"%")
		argIdx++
	}

	limitClause := ""
	if lVal, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("limit"))); err == nil && lVal > 0 && lVal <= 50 {
		limitClause = fmt.Sprintf("LIMIT $%d", argIdx)
		args = append(args, lVal)
	}

	query := fmt.Sprintf(`
		SELECT id::text, title, slug, tag, cover_image_url, excerpt, content,
		       is_published, published_at, created_at, updated_at
		FROM lookbook_posts
		WHERE %s
		ORDER BY published_at DESC, created_at DESC
		%s
	`, strings.Join(clauses, " AND "), limitClause)

	rows, err := h.Pool.Query(ctx, query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat artikel lookbook.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	posts := []models.LookbookPost{}
	for rows.Next() {
		p, err := scanLookbookPost(rows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca artikel lookbook.", "INTERNAL_ERROR", nil)
			return
		}
		posts = append(posts, p)
	}
	response.Success(w, http.StatusOK, "Daftar artikel lookbook dimuat.", posts)
}

func (h *LookbookHandler) GetBySlugPublic(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	row := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, title, slug, tag, cover_image_url, excerpt, content,
		       is_published, published_at, created_at, updated_at
		FROM lookbook_posts
		WHERE slug = $1 AND is_published = TRUE
	`, slug)

	p, err := scanLookbookPost(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Artikel lookbook tidak ditemukan.", "LOOKBOOK_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat artikel lookbook.", "INTERNAL_ERROR", nil)
		return
	}
	response.Success(w, http.StatusOK, "Detail artikel lookbook dimuat.", p)
}

func (h *LookbookHandler) ListAdmin(w http.ResponseWriter, r *http.Request) {
	rows, err := h.Pool.Query(r.Context(), `
		SELECT id::text, title, slug, tag, cover_image_url, excerpt, content,
		       is_published, published_at, created_at, updated_at
		FROM lookbook_posts
		ORDER BY published_at DESC, created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat artikel lookbook admin.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	posts := []models.LookbookPost{}
	for rows.Next() {
		p, err := scanLookbookPost(rows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca artikel lookbook.", "INTERNAL_ERROR", nil)
			return
		}
		posts = append(posts, p)
	}
	response.Success(w, http.StatusOK, "Daftar artikel lookbook admin dimuat.", posts)
}

func (h *LookbookHandler) CreateAdmin(w http.ResponseWriter, r *http.Request) {
	var req lookbookPostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	title := strings.TrimSpace(req.Title)
	cover := strings.TrimSpace(req.CoverImageURL)
	excerpt := strings.TrimSpace(req.Excerpt)
	content := strings.TrimSpace(req.Content)
	tag := strings.ToUpper(strings.TrimSpace(req.Tag))
	if tag == "" {
		tag = "EDITORIAL"
	}

	errs := map[string]string{}
	if len(title) < 3 {
		errs["title"] = "Judul artikel minimal 3 karakter."
	}
	if cover == "" {
		errs["coverImageUrl"] = "Gambar sampul artikel wajib diisi."
	}
	if excerpt == "" {
		errs["excerpt"] = "Ringkasan artikel wajib diisi."
	}
	if content == "" {
		errs["content"] = "Isi artikel wajib diisi."
	}
	if len(errs) > 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi artikel lookbook gagal.", "VALIDATION_ERROR", errs)
		return
	}

	slug := slugify(req.Slug)
	if slug == "" {
		slug = slugify(title)
	}
	isPublished := true
	if req.IsPublished != nil {
		isPublished = *req.IsPublished
	}
	pubAt := time.Now().UTC()
	if req.PublishedAt != nil && !req.PublishedAt.IsZero() {
		pubAt = *req.PublishedAt
	}

	row := h.Pool.QueryRow(r.Context(), `
		INSERT INTO lookbook_posts (title, slug, tag, cover_image_url, excerpt, content, is_published, published_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id::text, title, slug, tag, cover_image_url, excerpt, content,
		          is_published, published_at, created_at, updated_at
	`, title, slug, tag, cover, excerpt, content, isPublished, pubAt)

	created, err := scanLookbookPost(row)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Slug artikel sudah digunakan.", "SLUG_EXISTS", map[string]string{
				"slug": "Slug artikel sudah terdaftar.",
			})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membuat artikel lookbook.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusCreated, "Artikel lookbook berhasil diterbitkan.", created)
}

func (h *LookbookHandler) UpdateAdmin(w http.ResponseWriter, r *http.Request) {
	postID := chi.URLParam(r, "id")
	var req lookbookPostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	curRow := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, title, slug, tag, cover_image_url, excerpt, content,
		       is_published, published_at, created_at, updated_at
		FROM lookbook_posts WHERE id::text = $1
	`, postID)
	cur, err := scanLookbookPost(curRow)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Artikel tidak ditemukan.", "LOOKBOOK_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memuat artikel.", "INTERNAL_ERROR", nil)
		return
	}

	if strings.TrimSpace(req.Title) != "" {
		cur.Title = strings.TrimSpace(req.Title)
	}
	if strings.TrimSpace(req.Slug) != "" {
		cur.Slug = slugify(req.Slug)
	}
	if strings.TrimSpace(req.Tag) != "" {
		cur.Tag = strings.ToUpper(strings.TrimSpace(req.Tag))
	}
	if strings.TrimSpace(req.CoverImageURL) != "" {
		cur.CoverImageURL = strings.TrimSpace(req.CoverImageURL)
	}
	if strings.TrimSpace(req.Excerpt) != "" {
		cur.Excerpt = strings.TrimSpace(req.Excerpt)
	}
	if strings.TrimSpace(req.Content) != "" {
		cur.Content = strings.TrimSpace(req.Content)
	}
	if req.IsPublished != nil {
		cur.IsPublished = *req.IsPublished
	}
	if req.PublishedAt != nil && !req.PublishedAt.IsZero() {
		cur.PublishedAt = *req.PublishedAt
	}

	upRow := h.Pool.QueryRow(r.Context(), `
		UPDATE lookbook_posts
		SET title = $2, slug = $3, tag = $4, cover_image_url = $5, excerpt = $6,
		    content = $7, is_published = $8, published_at = $9, updated_at = NOW()
		WHERE id::text = $1
		RETURNING id::text, title, slug, tag, cover_image_url, excerpt, content,
		          is_published, published_at, created_at, updated_at
	`, postID, cur.Title, cur.Slug, cur.Tag, cur.CoverImageURL, cur.Excerpt, cur.Content, cur.IsPublished, cur.PublishedAt)

	updated, err := scanLookbookPost(upRow)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Slug artikel sudah digunakan.", "SLUG_EXISTS", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui artikel.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Artikel lookbook berhasil diperbarui.", updated)
}

func (h *LookbookHandler) DeleteAdmin(w http.ResponseWriter, r *http.Request) {
	postID := chi.URLParam(r, "id")
	res, err := h.Pool.Exec(r.Context(), `DELETE FROM lookbook_posts WHERE id::text = $1`, postID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus artikel.", "INTERNAL_ERROR", nil)
		return
	}
	if res.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "Artikel tidak ditemukan.", "LOOKBOOK_NOT_FOUND", nil)
		return
	}
	response.Success(w, http.StatusOK, "Artikel lookbook berhasil dihapus.", nil)
}
