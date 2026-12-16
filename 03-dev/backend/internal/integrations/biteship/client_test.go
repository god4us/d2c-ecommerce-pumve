package biteship

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSimulatorAreasAndRates(t *testing.T) {
	client := NewClient("biteship_test_replace-me", "IDNP6JBR44191", "44191")
	if !client.IsMockMode() {
		t.Fatal("expected placeholder key to activate deterministic simulator mode")
	}

	areas, err := client.SearchAreas(context.Background(), "44191")
	if err != nil {
		t.Fatalf("SearchAreas failed: %v", err)
	}
	if len(areas) == 0 || areas[0].PostalCode != "44191" {
		t.Fatalf("expected Garut 44191 area, got %+v", areas)
	}

	rates, err := client.GetRates(context.Background(), RatesRequest{
		DestinationAreaID:     "IDNP6DKI12190",
		DestinationPostalCode: "12190",
		DestinationCity:       "Jakarta Selatan",
		TotalWeightGram:       1200, // ceil(1.2kg) = 2kg
	})
	if err != nil {
		t.Fatalf("GetRates failed: %v", err)
	}
	if len(rates) != 4 {
		t.Fatalf("expected 4 couriers, got %d", len(rates))
	}
	if rates[0].Price != 30000 { // 15000 * 2kg * 1.0
		t.Fatalf("expected JNE 2kg rate 30000, got %d", rates[0].Price)
	}

	trk, err := client.TrackShipment(context.Background(), "PMV-TEST-001", "jne", "reg", "RESI123", "SHIPPED", "Jakarta Selatan", time.Now())
	if err != nil {
		t.Fatalf("TrackShipment failed: %v", err)
	}
	for _, h := range trk.History {
		combined := strings.ToLower(h.Note + " " + h.Location)
		if strings.Contains(combined, "44191") || strings.Contains(combined, "garut") || strings.Contains(combined, "tarogong") {
			t.Fatalf("TrackShipment leaked sender privacy info: %+v", h)
		}
	}
}

func TestLiveUpstreamFailureReturnsError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer srv.Close()

	client := NewClient("biteship_live_real_key_123", "IDNP6JBR44191", "44191")
	client.BaseURL = srv.URL

	_, err := client.GetRates(context.Background(), RatesRequest{
		DestinationPostalCode: "12190",
		TotalWeightGram:       500,
	})
	if err == nil {
		t.Fatal("expected error when upstream Biteship returns 502")
	}
}
