package handlers

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/config"
	"pumve-backend/internal/integrations/mailer"
	"pumve-backend/internal/models"
	"pumve-backend/internal/response"
	"pumve-backend/internal/security"
	"pumve-backend/internal/validation"
)

type AuthHandler struct {
	Pool               *pgxpool.Pool
	Cfg                config.Config
	Mailer             *mailer.Client
	GoogleTokenInfoURL string
}

type registerRequest struct {
	FullName string `json:"fullName"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Phone    string `json:"phone"`
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type forgotPasswordRequest struct {
	Email string `json:"email"`
}

type resetPasswordRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"newPassword"`
}

type googleAuthRequest struct {
	IDToken string `json:"idToken"`
}

func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	if errs := validation.ValidateRegister(req.FullName, req.Email, req.Password, req.Phone); errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi pendaftaran gagal.", "VALIDATION_ERROR", errs)
		return
	}

	hash, err := security.HashPassword(req.Password)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memproses password.", "INTERNAL_ERROR", nil)
		return
	}

	emailNorm := validation.NormalizeEmail(req.Email)
	phoneNorm := validation.NormalizePhone(req.Phone)
	var user models.User
	err = h.Pool.QueryRow(r.Context(), `
		INSERT INTO users (full_name, email, password_hash, phone, role)
		VALUES ($1, $2, $3, $4, 'CUSTOMER')
		RETURNING id::text, full_name, email, phone, role, created_at
	`, strings.TrimSpace(req.FullName), emailNorm, hash, phoneNorm).Scan(
		&user.ID, &user.FullName, &user.Email, &user.Phone, &user.Role, &user.CreatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "Email sudah terdaftar. Silakan masuk dengan akun Anda.", "EMAIL_ALREADY_EXISTS", map[string]string{
				"email": "Email sudah digunakan.",
			})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal mendaftarkan akun.", "INTERNAL_ERROR", nil)
		return
	}

	user.HasGoogleAuth = true
	token, err := security.IssueToken(h.Cfg.JWTSecret, user.ID, user.Role, h.Cfg.JWTExpiresInHours)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menerbitkan token.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusCreated, "Akun berhasil dibuat.", models.AuthPayload{
		Token: token,
		User:  user,
	})
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	if errs := validation.ValidateLogin(req.Email, req.Password); errs != nil {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi login gagal.", "VALIDATION_ERROR", errs)
		return
	}

	emailNorm := validation.NormalizeEmail(req.Email)
	var user models.User
	var passwordHash string
	var googleSub *string
	err := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, full_name, email, password_hash, phone, role, created_at, google_sub
		FROM users
		WHERE LOWER(email) = $1
	`, emailNorm).Scan(
		&user.ID, &user.FullName, &user.Email, &passwordHash, &user.Phone, &user.Role, &user.CreatedAt, &googleSub,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusUnauthorized, "Email atau password salah.", "INVALID_CREDENTIALS", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memproses login.", "INTERNAL_ERROR", nil)
		return
	}

	if googleSub != nil && strings.TrimSpace(*googleSub) != "" {
		user.HasGoogleAuth = true
		if !strings.HasPrefix(passwordHash, "$2") {
			response.Error(w, http.StatusUnauthorized, "Akun ini terhubung dengan Google. Silakan masuk menggunakan tombol Lanjutkan dengan Google.", "GOOGLE_AUTH_ONLY", nil)
			return
		}
	}

	if !security.VerifyPassword(passwordHash, req.Password) {
		response.Error(w, http.StatusUnauthorized, "Email atau password salah.", "INVALID_CREDENTIALS", nil)
		return
	}

	user.HasGoogleAuth = true
	token, err := security.IssueToken(h.Cfg.JWTSecret, user.ID, user.Role, h.Cfg.JWTExpiresInHours)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menerbitkan token.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Login berhasil.", models.AuthPayload{
		Token: token,
		User:  user,
	})
}

func (h *AuthHandler) ForgotPassword(w http.ResponseWriter, r *http.Request) {
	var req forgotPasswordRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	emailNorm := validation.NormalizeEmail(req.Email)
	if !validation.IsValidEmail(emailNorm) {
		response.Error(w, http.StatusUnprocessableEntity, "Format email tidak valid.", "VALIDATION_ERROR", map[string]string{
			"email": "Format email tidak valid (maksimal 120 karakter).",
		})
		return
	}

	genericMsg := "Jika email terdaftar di sistem kami, tautan atur ulang kata sandi telah dikirim."
	var userID, fullName string
	err := h.Pool.QueryRow(r.Context(), `
		SELECT id::text, full_name FROM users WHERE email = $1
	`, emailNorm).Scan(&userID, &fullName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Success(w, http.StatusOK, genericMsg, map[string]any{})
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memproses permintaan lupa kata sandi.", "INTERNAL_ERROR", nil)
		return
	}

	rawBytes := make([]byte, 32)
	if _, err := rand.Read(rawBytes); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal membuat token reset.", "INTERNAL_ERROR", nil)
		return
	}
	rawToken := hex.EncodeToString(rawBytes)
	hashSum := sha256.Sum256([]byte(rawToken))
	tokenHash := hex.EncodeToString(hashSum[:])

	if _, err := h.Pool.Exec(r.Context(), `
		INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
		VALUES ($1, $2, NOW() + INTERVAL '30 minutes')
	`, userID, tokenHash); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan token reset.", "INTERNAL_ERROR", nil)
		return
	}

	feBase := strings.TrimRight(h.Cfg.FrontendURL, "/")
	if feBase == "" {
		feBase = "http://localhost:3000"
	}
	resetURL := fmt.Sprintf("%s/reset-password?token=%s", feBase, url.QueryEscape(rawToken))

	if h.Mailer != nil {
		h.Mailer.SendPasswordResetEmailAsync(emailNorm, fullName, resetURL)
	}

	payload := map[string]any{}
	if strings.EqualFold(h.Cfg.AppEnv, "development") && (h.Mailer == nil || h.Mailer.IsMockMode()) {
		payload["devResetUrl"] = resetURL
	}
	response.Success(w, http.StatusOK, genericMsg, payload)
}

func (h *AuthHandler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	var req resetPasswordRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}

	rawToken := strings.TrimSpace(req.Token)
	errs := map[string]string{}
	if rawToken == "" {
		errs["token"] = "Token reset kata sandi wajib diisi."
	}
	if pwMsg := validation.ValidatePassword(req.NewPassword); pwMsg != "" {
		errs["newPassword"] = pwMsg
	}
	if len(errs) > 0 {
		response.Error(w, http.StatusUnprocessableEntity, "Validasi atur ulang kata sandi gagal.", "VALIDATION_ERROR", errs)
		return
	}

	hashSum := sha256.Sum256([]byte(rawToken))
	tokenHash := hex.EncodeToString(hashSum[:])

	tx, err := h.Pool.Begin(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memulai transaksi reset kata sandi.", "INTERNAL_ERROR", nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var tokenID, userID string
	var expiresAt time.Time
	var usedAt *time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, user_id::text, expires_at, used_at
		FROM password_reset_tokens
		WHERE token_hash = $1
		FOR UPDATE
	`, tokenHash).Scan(&tokenID, &userID, &expiresAt, &usedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusBadRequest, "Tautan atur ulang kata sandi tidak valid.", "INVALID_RESET_TOKEN", nil)
			return
		}
		response.Error(w, http.StatusInternalServerError, "Gagal memeriksa token reset.", "INTERNAL_ERROR", nil)
		return
	}

	if usedAt != nil || time.Now().UTC().After(expiresAt) {
		response.Error(w, http.StatusBadRequest, "Tautan atur ulang kata sandi sudah dipakai atau kedaluwarsa.", "EXPIRED_RESET_TOKEN", nil)
		return
	}

	newHash, err := security.HashPassword(req.NewPassword)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memproses kata sandi baru.", "INTERNAL_ERROR", nil)
		return
	}

	if _, err := tx.Exec(r.Context(), `
		UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id::text = $1
	`, userID, newHash); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memperbarui kata sandi.", "INTERNAL_ERROR", nil)
		return
	}

	if _, err := tx.Exec(r.Context(), `
		UPDATE password_reset_tokens SET used_at = NOW() WHERE id::text = $1
	`, tokenID); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menandai token telah digunakan.", "INTERNAL_ERROR", nil)
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menyimpan kata sandi baru.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.", nil)
}

func (h *AuthHandler) GoogleLogin(w http.ResponseWriter, r *http.Request) {
	if strings.TrimSpace(h.Cfg.GoogleClientID) == "" {
		response.Error(w, http.StatusNotImplemented, "Login Google belum dikonfigurasi pada server (GOOGLE_CLIENT_ID belum diisi).", "GOOGLE_OAUTH_NOT_CONFIGURED", nil)
		return
	}

	var req googleAuthRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Format JSON tidak valid.", "BAD_REQUEST", nil)
		return
	}
	idToken := strings.TrimSpace(req.IDToken)
	if idToken == "" {
		response.Error(w, http.StatusUnprocessableEntity, "Token Google (idToken) wajib diisi.", "VALIDATION_ERROR", map[string]string{
			"idToken": "Token Google wajib diisi.",
		})
		return
	}

	tokenInfoBase := strings.TrimSpace(h.GoogleTokenInfoURL)
	if tokenInfoBase == "" {
		tokenInfoBase = "https://oauth2.googleapis.com/tokeninfo"
	}
	endpoint := fmt.Sprintf("%s?id_token=%s", strings.TrimRight(tokenInfoBase, "/"), url.QueryEscape(idToken))

	client := &http.Client{Timeout: 10 * time.Second}
	httpReq, err := http.NewRequestWithContext(r.Context(), http.MethodGet, endpoint, nil)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal memvalidasi token Google.", "INTERNAL_ERROR", nil)
		return
	}
	resp, err := client.Do(httpReq)
	if err != nil {
		response.Error(w, http.StatusBadGateway, "Gagal menghubungi layanan verifikasi Google OAuth.", "GOOGLE_UPSTREAM_ERROR", nil)
		return
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if resp.StatusCode != http.StatusOK {
		response.Error(w, http.StatusUnauthorized, "Token Google tidak valid.", "INVALID_GOOGLE_TOKEN", nil)
		return
	}

	var info struct {
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified string `json:"email_verified"`
		Name          string `json:"name"`
		Aud           string `json:"aud"`
	}
	if err := json.Unmarshal(body, &info); err != nil {
		response.Error(w, http.StatusUnauthorized, "Respons verifikasi Google tidak valid.", "INVALID_GOOGLE_TOKEN", nil)
		return
	}
	if info.Aud != h.Cfg.GoogleClientID || info.EmailVerified != "true" || strings.TrimSpace(info.Sub) == "" || strings.TrimSpace(info.Email) == "" {
		response.Error(w, http.StatusUnauthorized, "Token Google tidak terverifikasi untuk aplikasi ini.", "INVALID_GOOGLE_TOKEN", nil)
		return
	}

	emailNorm := validation.NormalizeEmail(info.Email)
	fullName := strings.TrimSpace(info.Name)
	if fullName == "" {
		fullName = strings.Split(emailNorm, "@")[0]
	}

	isNewUser := false
	var user models.User
	err = h.Pool.QueryRow(r.Context(), `
		SELECT id::text, full_name, email, phone, role, created_at
		FROM users
		WHERE google_sub = $1 OR LOWER(email) = $2
		LIMIT 1
	`, info.Sub, emailNorm).Scan(&user.ID, &user.FullName, &user.Email, &user.Phone, &user.Role, &user.CreatedAt)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusInternalServerError, "Gagal memeriksa akun Google.", "INTERNAL_ERROR", nil)
			return
		}
		isNewUser = true
		err = h.Pool.QueryRow(r.Context(), `
			INSERT INTO users (full_name, email, password_hash, phone, role, google_sub)
			VALUES ($1, $2, '!google-oauth-only', '', 'CUSTOMER', $3)
			RETURNING id::text, full_name, email, phone, role, created_at
		`, fullName, emailNorm, info.Sub).Scan(
			&user.ID, &user.FullName, &user.Email, &user.Phone, &user.Role, &user.CreatedAt,
		)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "Gagal mendaftarkan akun Google.", "INTERNAL_ERROR", nil)
			return
		}
	} else {
		// Pertahankan role eksisting di database (termasuk ADMIN yang diset di Supabase)
		_, _ = h.Pool.Exec(r.Context(), `
			UPDATE users SET google_sub = COALESCE(NULLIF(google_sub, ''), $2), updated_at = NOW() WHERE id::text = $1
		`, user.ID, info.Sub)
	}

	user.HasGoogleAuth = true
	token, err := security.IssueToken(h.Cfg.JWTSecret, user.ID, user.Role, h.Cfg.JWTExpiresInHours)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "Gagal menerbitkan token.", "INTERNAL_ERROR", nil)
		return
	}

	response.Success(w, http.StatusOK, "Login Google berhasil.", models.AuthPayload{
		Token:     token,
		User:      user,
		IsNewUser: &isNewUser,
	})
}
