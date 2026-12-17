package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/handlers"
	"pumve-backend/internal/integrations/biteship"
	"pumve-backend/internal/integrations/mailer"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/middleware"
	"pumve-backend/internal/ordersvc"
	"pumve-backend/internal/worker"
)

func main() {
	cfg := config.Load()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	pool, err := database.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("failed to connect database: %v", err)
	}
	defer pool.Close()

	if err := ordersvc.EnsureOrderSequence(ctx, pool); err != nil {
		log.Fatalf("failed to ensure order sequence: %v", err)
	}

	biteshipClient := biteship.NewClient(cfg.BiteshipAPIKey, cfg.BiteshipOriginAreaID, cfg.BiteshipOriginPostalCode)
	midtransClient := midtrans.NewClient(cfg.MidtransServerKey, cfg.MidtransIsProduction)
	midtransClient.FrontendURL = cfg.FrontendURL
	mailerClient := mailer.NewClient(cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPUser, cfg.SMTPPass, cfg.SMTPFrom)

	if err := os.MkdirAll(cfg.UploadDir, 0o755); err != nil {
		log.Fatalf("failed to create upload dir: %v", err)
	}

	healthH := &handlers.HealthHandler{Pool: pool}
	authH := &handlers.AuthHandler{Pool: pool, Cfg: cfg, Mailer: mailerClient}
	meH := &handlers.MeHandler{Pool: pool}
	catalogH := &handlers.CatalogHandler{Pool: pool}
	categoryH := &handlers.CategoryHandler{Pool: pool}
	lookbookH := &handlers.LookbookHandler{Pool: pool}
	cartH := &handlers.CartHandler{Pool: pool}
	shippingH := &handlers.ShippingHandler{Pool: pool, Biteship: biteshipClient}
	orderH := &handlers.OrderHandler{Pool: pool, Biteship: biteshipClient, Midtrans: midtransClient}
	webhookH := &handlers.WebhookHandler{Pool: pool, Midtrans: midtransClient, Mailer: mailerClient}
	adminH := &handlers.AdminHandler{Pool: pool}
	adminSettingsH := &handlers.AdminSettingsHandler{Pool: pool, Biteship: biteshipClient}
	sizeChartH := &handlers.SizeChartHandler{Pool: pool}
	uploadH := &handlers.UploadHandler{
		UploadDir:              cfg.UploadDir,
		AppBaseURL:             cfg.AppBaseURL,
		SupabaseURL:            cfg.SupabaseURL,
		SupabaseServiceRoleKey: cfg.SupabaseServiceRoleKey,
		SupabaseStorageBucket:  cfg.SupabaseStorageBucket,
	}

	authRateLimiter := middleware.NewMemoryRateLimiter()
	loginLimiter := middleware.AuthEmailRateLimit(
		authRateLimiter,
		"login",
		10,
		60,
		time.Minute,
		"Terlalu banyak percobaan login. Silakan coba lagi dalam 1 menit.",
	)
	forgotLimiter := middleware.AuthEmailRateLimit(
		authRateLimiter,
		"forgot",
		10,
		60,
		time.Minute,
		"Terlalu banyak permintaan reset kata sandi. Silakan coba lagi dalam 1 menit.",
	)

	r := chi.NewRouter()
	r.Use(chimiddleware.Recoverer)
	r.Use(middleware.RequestLogger)
	r.Use(middleware.SecurityHeaders)
	r.Use(middleware.CORS(cfg.CORSAllowedOrigins))

	// Static uploads serving (Admin uploaded product/banner/lookbook images)
	fileServer := http.StripPrefix("/uploads/", http.FileServer(http.Dir(cfg.UploadDir)))
	r.Handle("/uploads/*", fileServer)

	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/health", healthH.Check)

		// Auth (Public)
		api.Post("/auth/register", authH.Register)
		api.With(loginLimiter).Post("/auth/login", authH.Login)
		api.With(forgotLimiter).Post("/auth/forgot-password", authH.ForgotPassword)
		api.Post("/auth/reset-password", authH.ResetPassword)
		api.Post("/auth/google", authH.GoogleLogin)

		// Webhooks (Public — SHA-512 verified)
		api.Post("/webhooks/midtrans", webhookH.HandleMidtrans)

		// Storefront, Categories, Size Charts, Lookbook, Drop & Catalog (Public + OptionalAuth)
		api.Get("/categories", categoryH.ListPublic)
		api.Get("/size-charts", sizeChartH.ListPublic)
		api.Get("/lookbook", lookbookH.ListPublic)
		api.Get("/lookbook/{slug}", lookbookH.GetBySlugPublic)

		api.Group(func(pub chi.Router) {
			pub.Use(middleware.OptionalAuth(cfg.JWTSecret))
			pub.Get("/home", catalogH.GetHome)
			pub.Get("/drops/active", catalogH.GetActiveDrop)
			pub.Get("/drops/{slug}", catalogH.GetDropBySlug)
			pub.Get("/products", catalogH.ListProducts)
			pub.Get("/products/{slug}", catalogH.GetProductBySlug)
		})

		// Authenticated Routes
		api.Group(func(auth chi.Router) {
			auth.Use(middleware.AuthRequired(cfg.JWTSecret))

			// Profile endpoint accessible by both CUSTOMER and ADMIN
			auth.Get("/me", meH.GetMe)
			auth.Patch("/me", meH.UpdateMe)

			// Customer Transaction Routes (locked against ADMIN preview accounts)
			auth.Group(func(cust chi.Router) {
				cust.Use(middleware.RequireRole("CUSTOMER"))

				cust.Get("/me/addresses", meH.ListAddresses)
				cust.Post("/me/addresses", meH.CreateAddress)
				cust.Patch("/me/addresses/{id}", meH.UpdateAddress)
				cust.Delete("/me/addresses/{id}", meH.DeleteAddress)

				cust.Get("/cart", cartH.GetCart)
				cust.Post("/cart/items", cartH.AddItem)
				cust.Patch("/cart/items/{id}", cartH.UpdateItem)
				cust.Delete("/cart/items/{id}", cartH.DeleteItem)
				cust.Post("/cart/sync", cartH.SyncGuestCart)

				cust.Get("/shipping/areas", shippingH.SearchAreas)
				cust.Post("/shipping/rates", shippingH.GetRates)

				cust.Post("/orders", orderH.CreateOrder)
				cust.Get("/orders", orderH.ListOrders)
				cust.Get("/orders/{orderCode}", orderH.GetOrderByCode)
				cust.Post("/orders/{orderCode}/cancel", orderH.CancelOrder)
				cust.Get("/orders/{orderCode}/tracking", orderH.GetTracking)
				cust.Post("/orders/{orderCode}/sync-payment", webhookH.SyncOrderPayment)

				if strings.EqualFold(cfg.AppEnv, "development") && midtransClient.IsMockMode() {
					cust.Post("/dev/midtrans/simulate-settlement", webhookH.SimulateDevSettlement)
				}
			})

			// Admin Only Routes
			auth.Group(func(adm chi.Router) {
				adm.Use(middleware.RequireRole("ADMIN"))
				adm.Post("/admin/upload", uploadH.UploadImage)
				adm.Get("/admin/metrics", adminH.GetMetrics)
				adm.Get("/admin/users", adminH.ListUsers)

				adm.Get("/admin/categories", categoryH.ListPublic)
				adm.Post("/admin/categories", categoryH.CreateAdmin)
				adm.Patch("/admin/categories/{id}", categoryH.UpdateAdmin)
				adm.Delete("/admin/categories/{id}", categoryH.DeleteAdmin)

				adm.Get("/admin/size-charts", sizeChartH.ListPublic)
				adm.Post("/admin/size-charts", sizeChartH.CreateAdmin)
				adm.Patch("/admin/size-charts/{id}", sizeChartH.UpdateAdmin)
				adm.Delete("/admin/size-charts/{id}", sizeChartH.DeleteAdmin)

				adm.Get("/admin/lookbook", lookbookH.ListAdmin)
				adm.Post("/admin/lookbook", lookbookH.CreateAdmin)
				adm.Patch("/admin/lookbook/{id}", lookbookH.UpdateAdmin)
				adm.Delete("/admin/lookbook/{id}", lookbookH.DeleteAdmin)

				adm.Get("/admin/products", adminH.ListProducts)
				adm.Post("/admin/products", adminH.CreateProduct)
				adm.Patch("/admin/products/{id}", adminH.UpdateProduct)
				adm.Delete("/admin/products/{id}", adminH.DeleteProduct)

				adm.Get("/admin/drops", adminH.ListDrops)
				adm.Post("/admin/drops", adminH.CreateDrop)
				adm.Patch("/admin/drops/{id}", adminH.UpdateDrop)
				adm.Delete("/admin/drops/{id}", adminH.DeleteDrop)

				adm.Get("/admin/hero", adminH.GetHero)
				adm.Put("/admin/hero", adminH.UpdateHero)
				adm.Patch("/admin/hero", adminH.UpdateHero)

				adm.Get("/admin/banners", adminH.ListBanners)
				adm.Post("/admin/banners", adminH.UpsertBanner)
				adm.Patch("/admin/banners/{id}", adminH.UpdateBannerByID)
				adm.Delete("/admin/banners/{id}", adminH.DeleteBanner)

				adm.Get("/admin/orders", adminH.ListOrders)
				adm.Patch("/admin/orders/{orderCode}/status", adminH.UpdateOrderStatus)

				adm.Get("/admin/settings/shipping", adminSettingsH.GetShippingSettings)
				adm.Patch("/admin/settings/shipping", adminSettingsH.UpdateShippingSettings)
				adm.Get("/admin/settings/shipping/areas", adminSettingsH.SearchShippingAreas)
			})
		})
	})

	workerCtx, workerCancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer workerCancel()

	expireWorker := &worker.ExpireWorker{
		Pool:     pool,
		Midtrans: midtransClient,
		Interval: time.Duration(cfg.ExpireWorkerIntervalSeconds) * time.Second,
	}
	go expireWorker.Start(workerCtx)

	srv := &http.Server{
		Addr:              ":" + cfg.AppPort,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("PUMVE API listening on :%s", cfg.AppPort)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-workerCtx.Done()

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	_ = srv.Shutdown(shutdownCtx)
}
