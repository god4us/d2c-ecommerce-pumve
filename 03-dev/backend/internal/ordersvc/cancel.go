package ordersvc

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// EnsureOrderSequence menjamin sequence nomor urut order_code tersedia secara idempoten.
func EnsureOrderSequence(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `CREATE SEQUENCE IF NOT EXISTS order_code_seq START WITH 1 INCREMENT BY 1`)
	return err
}

// NextOrderCode menghasilkan kode pesanan format PMV-YYYYMMDD-XXXX yang aman terhadap konkurensi.
func NextOrderCode(ctx context.Context, tx pgx.Tx) (string, error) {
	if _, err := tx.Exec(ctx, `CREATE SEQUENCE IF NOT EXISTS order_code_seq START WITH 1 INCREMENT BY 1`); err != nil {
		return "", err
	}
	var seq int64
	if err := tx.QueryRow(ctx, `SELECT nextval('order_code_seq')`).Scan(&seq); err != nil {
		return "", err
	}
	return fmt.Sprintf("PMV-%s-%04d", time.Now().UTC().Format("20060102"), seq), nil
}

// RandomIdempotencyKey membuat kunci fallback unik jika klien tidak menyertakan header Idempotency-Key.
func RandomIdempotencyKey() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return "auto-" + hex.EncodeToString(b)
}

// CancelAndRestorePendingOrderTx membatalkan pesanan PENDING_PAYMENT, mengembalikan stok SKU (terurut),
// serta mengembalikan kuota promo First-Drop secara atomik dalam satu transaksi.
func CancelAndRestorePendingOrderTx(ctx context.Context, tx pgx.Tx, orderID string, dropCampaignID *string) error {
	res, err := tx.Exec(ctx, `
		UPDATE orders
		SET status = 'CANCELLED',
		    cancelled_at = NOW(),
		    expires_at = NULL,
		    updated_at = NOW()
		WHERE id::text = $1 AND status = 'PENDING_PAYMENT'
	`, orderID)
	if err != nil {
		return fmt.Errorf("update order to CANCELLED: %w", err)
	}
	if res.RowsAffected() == 0 {
		return nil
	}

	// Ambil seluruh item pesanan terurut berdasarkan product_variant_id untuk menjaga urutan lock anti-deadlock.
	rows, err := tx.Query(ctx, `
		SELECT product_variant_id::text, SUM(quantity)::int
		FROM order_items
		WHERE order_id::text = $1
		GROUP BY product_variant_id
		ORDER BY product_variant_id ASC
	`, orderID)
	if err != nil {
		return fmt.Errorf("query order_items for restore: %w", err)
	}

	type restoreLine struct {
		VariantID string
		Qty       int
	}
	var lines []restoreLine
	var variantIDs []string
	for rows.Next() {
		var l restoreLine
		if err := rows.Scan(&l.VariantID, &l.Qty); err != nil {
			rows.Close()
			return fmt.Errorf("scan order_item for restore: %w", err)
		}
		lines = append(lines, l)
		variantIDs = append(variantIDs, l.VariantID)
	}
	rows.Close()

	if len(variantIDs) > 0 {
		lockRows, err := tx.Query(ctx, `
			SELECT id::text FROM product_variants WHERE id::text = ANY($1) ORDER BY id ASC FOR UPDATE
		`, variantIDs)
		if err != nil {
			return fmt.Errorf("lock product_variants for restore: %w", err)
		}
		lockRows.Close()

		for _, l := range lines {
			if _, err := tx.Exec(ctx, `
				UPDATE product_variants
				SET stock_qty = stock_qty + $2, updated_at = NOW()
				WHERE id::text = $1
			`, l.VariantID, l.Qty); err != nil {
				return fmt.Errorf("restore stock variant %s: %w", l.VariantID, err)
			}
		}
	}

	if dropCampaignID != nil && *dropCampaignID != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE drop_campaigns
			SET remaining_quota = LEAST(max_quota, remaining_quota + 1), updated_at = NOW()
			WHERE id::text = $1
		`, *dropCampaignID); err != nil {
			return fmt.Errorf("restore drop quota: %w", err)
		}
	}

	return nil
}
