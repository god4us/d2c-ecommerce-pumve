package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"pumve-backend/internal/config"
	"pumve-backend/internal/database"
	"pumve-backend/internal/database/seed"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: go run ./cmd/migrate [up|down|seed]")
		os.Exit(1)
	}

	cfg := config.Load()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := database.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintf(os.Stderr, "database connection failed: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	switch os.Args[1] {
	case "up":
		if err := database.MigrateUp(ctx, pool); err != nil {
			fmt.Fprintf(os.Stderr, "migrate up failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("migrations up completed.")
	case "down":
		if err := database.MigrateDown(ctx, pool); err != nil {
			fmt.Fprintf(os.Stderr, "migrate down failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("migrations down completed.")
	case "seed":
		if err := seed.Run(ctx, pool); err != nil {
			fmt.Fprintf(os.Stderr, "seed failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("seed completed idempotently.")
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q (expected up|down|seed)\n", os.Args[1])
		os.Exit(1)
	}
}
