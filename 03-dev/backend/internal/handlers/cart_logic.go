package handlers

import "fmt"

type SyncQtyDecision struct {
	FinalQty       int
	Skip           bool
	AdjustmentNote string
}

// ComputeSyncQuantity caps combined guest + server cart quantity to actual stock_qty.
func ComputeSyncQuantity(productName, size string, existingQty, guestQty, stockQty int) SyncQtyDecision {
	if guestQty <= 0 {
		return SyncQtyDecision{FinalQty: existingQty, Skip: true}
	}
	if stockQty <= 0 {
		return SyncQtyDecision{
			FinalQty:       0,
			Skip:           true,
			AdjustmentNote: fmt.Sprintf("%s ukuran %s dilewati karena stok habis.", productName, size),
		}
	}
	combined := existingQty + guestQty
	if combined > stockQty {
		return SyncQtyDecision{
			FinalQty:       stockQty,
			Skip:           false,
			AdjustmentNote: fmt.Sprintf("Jumlah %s (%s) disesuaikan menjadi %d sesuai sisa stok.", productName, size, stockQty),
		}
	}
	return SyncQtyDecision{FinalQty: combined, Skip: false}
}
