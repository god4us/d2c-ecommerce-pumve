package handlers

import "testing"

func TestComputeSyncQuantity(t *testing.T) {
	// 1. Out of stock -> skipped with message
	d1 := ComputeSyncQuantity("Panthera Tee", "L", 0, 2, 0)
	if !d1.Skip || d1.AdjustmentNote == "" {
		t.Fatalf("expected skip with adjustment note when stock 0, got %+v", d1)
	}

	// 2. Exceeds stock -> clamped to stockQty with message
	d2 := ComputeSyncQuantity("Panthera Tee", "M", 2, 4, 3)
	if d2.Skip || d2.FinalQty != 3 || d2.AdjustmentNote == "" {
		t.Fatalf("expected clamp to 3 with adjustment note, got %+v", d2)
	}

	// 3. Within stock -> combined without adjustment note
	d3 := ComputeSyncQuantity("Panthera Tee", "S", 1, 2, 10)
	if d3.Skip || d3.FinalQty != 3 || d3.AdjustmentNote != "" {
		t.Fatalf("expected finalQty=3 without adjustment, got %+v", d3)
	}
}
