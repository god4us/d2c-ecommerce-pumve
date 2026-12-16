package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
)

type SizeChartHandler struct {
	Pool *pgxpool.Pool
}

type sizeChartTemplateRequest struct {
	Name    string     `json:"name"`
	Notes   string     `json:"notes"`
	Columns []string   `json:"columns"`
	Rows    [][]string `json:"rows"`
}

func normalizeAndValidateSizeChart(name, notes string, cols []string, rows [][]string) (string, string, []string, [][]string, map[string]string) {
	errs := map[string]string{}
	cleanName := strings.TrimSpace(name)
	if len(cleanName) < 2 {
		errs["name"] = "Nama template size chart minimal 2 karakter."
	}

	cleanCols := make([]string, 0, len(cols))
	for _, c := range cols {
		trimmed := strings.TrimSpace(c)
		if trimmed != "" {
			cleanCols = append(cleanCols, trimmed)
		}
	}
	if len(cleanCols) < 2 {
		errs["columns"] = "Minimal 2 kolom ukuran (contoh: Ukuran dan Lebar Dada)."
	}

	cleanRows := make([][]string, 0, len(rows))
	for _, row := range rows {
		hasContent := false
		for _, cell := range row {
			if strings.TrimSpace(cell) != "" {
				hasContent = true
				break
			}
		}
		if !hasContent {
			continue
		}
		norm := make([]string, len(cleanCols))
		for i := range cleanCols {
			if i < len(row) {
				norm[i] = strings.TrimSpace(row[i])
			}
		}
		if strings.TrimSpace(norm[0]) == "" {
			errs["rows"] = "Kolom pertama pada setiap baris ukuran wajib diisi."
		}
		cleanRows = append(cleanRows, norm)
	}
	if len(cleanRows) < 1 {
		errs["rows"] = "Minimal 1 baris ukuran wajib disediakan."
	}

	if len(errs) > 0 {
		return cleanName, strings.TrimSpace(notes), cleanCols, cleanRows, errs
	}
	return cleanName, strings.TrimSpace(notes), cleanCols, cleanRows, nil
}

func (h *SizeChartHandler) ListPublic(w http.ResponseWriter, r *http.Request) {
	rows, err := h.Pool.Query(r.Context(), `
		SELECT id::text, name, notes, columns_json, rows_json, created_at, updated_at
		FROM size_chart_templates
		ORDER BY created_at ASC, name ASC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memuat template size chart.", "INTERNAL_ERROR", nil)
		return
	}
	defer rows.Close()

	list := []models.SizeChartTemplate{}
	for rows.Next() {
		var t models.SizeChartTemplate
		var colsRaw, rowsRaw []byte
		if err := rows.Scan(&t.ID, &t.Name, &t.Notes, &colsRaw, &rowsRaw, &t.CreatedAt, &t.UpdatedAt); err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal membaca template size chart.", "INTERNAL_ERROR", nil)
			return
		}
		_ = json.Unmarshal(colsRaw, &t.Columns)
		_ = json.Unmarshal(rowsRaw, &t.Rows)
		if t.Columns == nil {
			t.Columns = []string{}
		}
		if t.Rows == nil {
			t.Rows = [][]string{}
		}
		list = append(list, t)
	}
	response.Success(w, http.StatusOK, "Daftar template size chart dimuat.", list)
}

func (h *SizeChartHandler) CreateAdmin(w http.ResponseWriter, r *http.Request) {
	var req sizeChartTemplateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	name, notes, cols, tableRows, errs := normalizeAndValidateSizeChart(req.Name, req.Notes, req.Columns, req.Rows)
	if errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi template size chart gagal.", "VALIDATION_ERROR", errs)
		return
	}

	var dup bool
	if err := h.Pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM size_chart_templates WHERE LOWER(name) = LOWER($1))`, name).Scan(&dup); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa duplikasi template.", "INTERNAL_ERROR", nil)
		return
	}
	if dup {
		response.Error(w, http.StatusConflict, "Nama template size chart sudah digunakan.", "SIZE_CHART_EXISTS", map[string]string{
			"name": "Nama template sudah ada.",
		})
		return
	}

	colsJSON, _ := json.Marshal(cols)
	rowsJSON, _ := json.Marshal(tableRows)

	var created models.SizeChartTemplate
	var colsRaw, rowsRaw []byte
	err := h.Pool.QueryRow(r.Context(), `
		INSERT INTO size_chart_templates (name, notes, columns_json, rows_json)
		VALUES ($1, $2, $3::jsonb, $4::jsonb)
		RETURNING id::text, name, notes, columns_json, rows_json, created_at, updated_at
	`, name, notes, string(colsJSON), string(rowsJSON)).Scan(
		&created.ID, &created.Name, &created.Notes, &colsRaw, &rowsRaw, &created.CreatedAt, &created.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Nama template size chart sudah digunakan.", "SIZE_CHART_EXISTS", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan template size chart.", "INTERNAL_ERROR", nil)
		return
	}
	_ = json.Unmarshal(colsRaw, &created.Columns)
	_ = json.Unmarshal(rowsRaw, &created.Rows)

	response.Success(w, http.StatusCreated, "Template size chart berhasil dibuat.", created)
}

func (h *SizeChartHandler) UpdateAdmin(w http.ResponseWriter, r *http.Request) {
	tmplID := chi.URLParam(r, "id")
	var req sizeChartTemplateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	var cur models.SizeChartTemplate
	var colsRaw, rowsRaw []byte
	err := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, name, notes, columns_json, rows_json, created_at, updated_at
		FROM size_chart_templates WHERE id::text = $1
	`, tmplID).Scan(&cur.ID, &cur.Name, &cur.Notes, &colsRaw, &rowsRaw, &cur.CreatedAt, &cur.UpdatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "Template size chart tidak ditemukan.", "SIZE_CHART_NOT_FOUND", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal membaca template size chart.", "INTERNAL_ERROR", nil)
		return
	}
	_ = json.Unmarshal(colsRaw, &cur.Columns)
	_ = json.Unmarshal(rowsRaw, &cur.Rows)

	nextName := cur.Name
	if strings.TrimSpace(req.Name) != "" {
		nextName = req.Name
	}
	nextNotes := cur.Notes
	if req.Notes != "" {
		nextNotes = req.Notes
	}
	nextCols := cur.Columns
	if req.Columns != nil {
		nextCols = req.Columns
	}
	nextRows := cur.Rows
	if req.Rows != nil {
		nextRows = req.Rows
	}

	name, notes, cols, tableRows, errs := normalizeAndValidateSizeChart(nextName, nextNotes, nextCols, nextRows)
	if errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi template size chart gagal.", "VALIDATION_ERROR", errs)
		return
	}

	var dup bool
	if err := h.Pool.QueryRow(r.Context(), `
		SELECT EXISTS(SELECT 1 FROM size_chart_templates WHERE LOWER(name) = LOWER($1) AND id::text != $2)
	`, name, tmplID).Scan(&dup); err == nil && dup {
		response.Error(w, http.StatusConflict, "Nama template size chart sudah digunakan.", "SIZE_CHART_EXISTS", nil)
		return
	}

	colsJSON, _ := json.Marshal(cols)
	rowsJSON, _ := json.Marshal(tableRows)

	var updated models.SizeChartTemplate
	var outCols, outRows []byte
	err = h.Pool.QueryRow(r.Context(), `
		UPDATE size_chart_templates
		SET name = $2, notes = $3, columns_json = $4::jsonb, rows_json = $5::jsonb, updated_at = NOW()
		WHERE id::text = $1
		RETURNING id::text, name, notes, columns_json, rows_json, created_at, updated_at
	`, tmplID, name, notes, string(colsJSON), string(rowsJSON)).Scan(
		&updated.ID, &updated.Name, &updated.Notes, &outCols, &outRows, &updated.CreatedAt, &updated.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Nama template size chart sudah digunakan.", "SIZE_CHART_EXISTS", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui template size chart.", "INTERNAL_ERROR", nil)
		return
	}
	_ = json.Unmarshal(outCols, &updated.Columns)
	_ = json.Unmarshal(outRows, &updated.Rows)

	response.Success(w, http.StatusOK, "Template size chart berhasil diperbarui.", updated)
}

func (h *SizeChartHandler) DeleteAdmin(w http.ResponseWriter, r *http.Request) {
	tmplID := chi.URLParam(r, "id")
	res, err := h.Pool.Exec(r.Context(), `DELETE FROM size_chart_templates WHERE id::text = $1`, tmplID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menghapus template size chart.", "INTERNAL_ERROR", nil)
		return
	}
	if res.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "Template size chart tidak ditemukan.", "SIZE_CHART_NOT_FOUND", nil)
		return
	}
	response.Success(w, http.StatusOK, "Template size chart berhasil dihapus.", nil)
}
