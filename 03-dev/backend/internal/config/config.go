package config

import (
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	AppEnv                      string
	AppPort                     string
	AppBaseURL                  string
	FrontendURL                 string
	CORSAllowedOrigins          []string
	DatabaseURL                 string
	JWTSecret                   string
	JWTExpiresInHours           int
	GoogleClientID              string
	UploadDir                   string
	SupabaseURL                 string
	SupabaseServiceRoleKey      string
	SupabaseStorageBucket       string
	MidtransServerKey           string
	MidtransIsProduction        bool
	BiteshipAPIKey              string
	BiteshipOriginAreaID        string
	BiteshipOriginPostalCode    string
	SMTPHost                    string
	SMTPPort                    string
	SMTPUser                    string
	SMTPPass                    string
	SMTPFrom                    string
	ExpireWorkerIntervalSeconds int
}

func Load() Config {
	_ = godotenv.Load()

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = strings.TrimSpace(os.Getenv("APP_PORT"))
	}
	if port == "" {
		port = "8080"
	}

	appBaseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("APP_BASE_URL")), "/")
	if appBaseURL == "" {
		appBaseURL = "http://localhost:" + port
	}

	frontendURL := strings.TrimRight(strings.TrimSpace(os.Getenv("FRONTEND_URL")), "/")
	if frontendURL == "" {
		frontendURL = "http://localhost:3000"
	}

	uploadDir := strings.TrimSpace(os.Getenv("UPLOAD_DIR"))
	if uploadDir == "" {
		uploadDir = "uploads"
	}

	originsRaw := strings.TrimSpace(os.Getenv("CORS_ALLOWED_ORIGINS"))
	if originsRaw == "" {
		originsRaw = "http://localhost:3000"
	}
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		if trimmed := strings.TrimRight(strings.TrimSpace(o), "/"); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	supabaseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/")
	supabaseKey := strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY"))
	supabaseBucket := strings.TrimSpace(os.Getenv("SUPABASE_STORAGE_BUCKET"))
	if supabaseBucket == "" {
		supabaseBucket = "pumve-uploads"
	}

	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		dbURL = "postgres://postgres:postgres@localhost:5432/pumve_db?sslmode=disable"
	}

	jwtSecret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if jwtSecret == "" {
		jwtSecret = "pumve-dev-local-jwt-secret-key-2026-secure-64bytes"
	}

	expHours := 24
	if rawExp := strings.TrimSpace(os.Getenv("JWT_EXPIRES_IN_HOURS")); rawExp != "" {
		if parsed, err := strconv.Atoi(rawExp); err == nil && parsed > 0 {
			expHours = parsed
		}
	}

	postal := strings.TrimSpace(os.Getenv("BITESHIP_ORIGIN_POSTAL_CODE"))
	if postal == "" {
		postal = "44191"
	}

	midtransKey := strings.TrimSpace(os.Getenv("MIDTRANS_SERVER_KEY"))
	if midtransKey == "" {
		midtransKey = "SB-Mid-server-replace-me"
	}
	midtransProd := strings.EqualFold(strings.TrimSpace(os.Getenv("MIDTRANS_IS_PRODUCTION")), "true")

	smtpPort := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if smtpPort == "" {
		smtpPort = "2525"
	}
	smtpFrom := strings.TrimSpace(os.Getenv("SMTP_FROM"))
	if smtpFrom == "" {
		smtpFrom = "PUMVE Official <no-reply@pumve.id>"
	}

	expireInterval := 60
	if rawInt := strings.TrimSpace(os.Getenv("EXPIRE_WORKER_INTERVAL_SECONDS")); rawInt != "" {
		if parsed, err := strconv.Atoi(rawInt); err == nil && parsed > 0 {
			expireInterval = parsed
		}
	}

	return Config{
		AppEnv:                      strings.TrimSpace(os.Getenv("APP_ENV")),
		AppPort:                     port,
		AppBaseURL:                  appBaseURL,
		FrontendURL:                 frontendURL,
		CORSAllowedOrigins:          origins,
		DatabaseURL:                 dbURL,
		JWTSecret:                   jwtSecret,
		JWTExpiresInHours:           expHours,
		GoogleClientID:              strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID")),
		UploadDir:                   uploadDir,
		SupabaseURL:                 supabaseURL,
		SupabaseServiceRoleKey:      supabaseKey,
		SupabaseStorageBucket:       supabaseBucket,
		MidtransServerKey:           midtransKey,
		MidtransIsProduction:        midtransProd,
		BiteshipAPIKey:              strings.TrimSpace(os.Getenv("BITESHIP_API_KEY")),
		BiteshipOriginAreaID:        strings.TrimSpace(os.Getenv("BITESHIP_ORIGIN_AREA_ID")),
		BiteshipOriginPostalCode:    postal,
		SMTPHost:                    strings.TrimSpace(os.Getenv("SMTP_HOST")),
		SMTPPort:                    smtpPort,
		SMTPUser:                    strings.TrimSpace(os.Getenv("SMTP_USER")),
		SMTPPass:                    strings.TrimSpace(os.Getenv("SMTP_PASS")),
		SMTPFrom:                    smtpFrom,
		ExpireWorkerIntervalSeconds: expireInterval,
	}
}
