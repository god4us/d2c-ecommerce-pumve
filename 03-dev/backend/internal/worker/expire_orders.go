package worker

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"pumve-backend/internal/integrations/midtrans"
	"pumve-backend/internal/ordersvc"
)

type ExpireWorker struct {
	Pool     *pgxpool.Pool
	Midtrans *midtrans.Client
	Interval time.Duration
}

type expiredOrderTarget struct {
	ID             string
	OrderCode      string
	DropCampaignID *string
}

// ProcessExpiredOrders membatalkan seluruh pesanan PENDING_PAYMENT yang melewati expires_at
// menggunakan FOR UPDATE SKIP LOCKED, mengembalikan stok SKU dan kuota First-Drop secara atomik.
func ProcessExpiredOrders(ctx context.Context, pool *pgxpool.Pool) (int, error) {
	return processExpiredOrdersWithMidtrans(ctx, pool, nil)
}

func processExpiredOrdersWithMidtrans(ctx context.Context, pool *pgxpool.Pool, mt *midtrans.Client) (int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT id::text, order_code, drop_campaign_id::text
		FROM orders
		WHERE status = 'PENDING_PAYMENT'
		  AND expires_at IS NOT NULL
		  AND expires_at <= NOW()
		FOR UPDATE SKIP LOCKED
	`)
	if err != nil {
		return 0, err
	}

	var targets []expiredOrderTarget
	for rows.Next() {
		var t expiredOrderTarget
		if err := rows.Scan(&t.ID, &t.OrderCode, &t.DropCampaignID); err != nil {
			rows.Close()
			return 0, err
		}
		targets = append(targets, t)
	}
	rows.Close()

	if len(targets) == 0 {
		return 0, nil
	}

	for _, t := range targets {
		if err := ordersvc.CancelAndRestorePendingOrderTx(ctx, tx, t.ID, t.DropCampaignID); err != nil {
			return 0, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}

	if mt != nil {
		for _, t := range targets {
			if err := mt.CancelTransaction(ctx, t.OrderCode); err != nil {
				log.Printf("[worker:expire_orders] warning cancel midtrans %s: %v", t.OrderCode, err)
			}
		}
	}

	log.Printf("[worker:expire_orders] %d pesanan kadaluarsa otomatis dibatalkan dan stok/kuota dikembalikan", len(targets))
	return len(targets), nil
}

func (w *ExpireWorker) ProcessExpiredOrders(ctx context.Context) (int, error) {
	return processExpiredOrdersWithMidtrans(ctx, w.Pool, w.Midtrans)
}

func (w *ExpireWorker) Start(ctx context.Context) {
	interval := w.Interval
	if interval <= 0 {
		interval = 60 * time.Second
	}

	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			log.Println("[worker:expire_orders] graceful shutdown")
			return
		case <-ticker.C:
			runCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
			if _, err := w.ProcessExpiredOrders(runCtx); err != nil && ctx.Err() == nil {
				log.Printf("[worker:expire_orders] error: %v", err)
			}
			cancel()
		}
	}
}
