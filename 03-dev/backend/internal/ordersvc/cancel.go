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

// RestoreOrderItemsToCartTx mengembalikan item pesanan yang masih memiliki stok ke keranjang user
// tanpa melebihi stok varian yang tersedia saat ini.
func RestoreOrderItemsToCartTx(ctx context.Context, tx pgx.Tx, userID, orderID string) (bool, error) {
	rows, err := tx.Query(ctx, `
		SELECT oi.product_variant_id::text, SUM(oi.quantity)::int, pv.stock_qty
		FROM order_items oi
		JOIN product_variants pv ON pv.id = oi.product_variant_id
		JOIN products p ON p.id = pv.product_id
		WHERE oi.order_id::text = $1 AND p.is_active = TRUE
		GROUP BY oi.product_variant_id, pv.stock_qty
		ORDER BY oi.product_variant_id ASC
	`, orderID)
	if err != nil {
		return false, fmt.Errorf("query order items for cart restore: %w", err)
	}

	type cartRestoreLine struct {
		VariantID string
		Qty       int
		StockQty  int
	}
	var lines []cartRestoreLine
	for rows.Next() {
		var l cartRestoreLine
		if err := rows.Scan(&l.VariantID, &l.Qty, &l.StockQty); err != nil {
			rows.Close()
			return false, fmt.Errorf("scan order item for cart restore: %w", err)
		}
		if l.Qty > 0 && l.StockQty > 0 {
			lines = append(lines, l)
		}
	}
	rows.Close()

	if len(lines) == 0 {
		return false, nil
	}

	var cartID string
	err = tx.QueryRow(ctx, `
		INSERT INTO carts (user_id)
		VALUES ($1::uuid)
		ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
		RETURNING id::text
	`, userID).Scan(&cartID)
	if err != nil {
		return false, fmt.Errorf("ensure cart for restore: %w", err)
	}

	for _, l := range lines {
		if _, err := tx.Exec(ctx, `
			INSERT INTO cart_items (cart_id, product_variant_id, quantity)
			VALUES ($1::uuid, $2::uuid, LEAST($3::int, $4::int))
			ON CONFLICT (cart_id, product_variant_id) DO UPDATE
			SET quantity = LEAST($4::int, cart_items.quantity + EXCLUDED.quantity),
			    updated_at = NOW()
		`, cartID, l.VariantID, l.Qty, l.StockQty); err != nil {
			return false, fmt.Errorf("restore variant %s to cart: %w", l.VariantID, err)
		}
	}

	return true, nil
}
