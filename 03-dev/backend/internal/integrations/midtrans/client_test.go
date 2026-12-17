package midtrans

import (
	"context"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestVerifySignature(t *testing.T) {
	client := NewClient("SB-Mid-server-test-secret", false)
	orderID := "PMV-20261216-0001"
	statusCode := "200"
	grossAmount := "159500.00"

	sum := sha512.Sum512([]byte(orderID + statusCode + grossAmount + client.ServerKey))
	validSig := hex.EncodeToString(sum[:])

	if !client.VerifySignature(orderID, statusCode, grossAmount, validSig) {
		t.Fatal("expected valid SHA-512 signature to verify")
	}
	if client.VerifySignature(orderID, statusCode, grossAmount, "0000deadbeef") {
		t.Fatal("expected fake signature to be rejected")
	}
	if client.VerifySignature(orderID, statusCode, "1000.00", validSig) {
		t.Fatal("expected tampered gross_amount to fail verification")
	}
	if client.VerifySignature("", statusCode, grossAmount, validSig) {
		t.Fatal("expected empty order_id to fail verification")
	}
}

func TestCreateSnapTransactionUpstreamFailure(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error_messages":["midtrans down"]}`))
	}))
	defer srv.Close()

	client := NewClient("SB-Mid-server-live-key", false)
	client.SnapBaseURL = srv.URL

	_, err := client.CreateSnapTransaction(context.Background(), SnapTransactionRequest{
		OrderCode:   "PMV-20261216-9999",
		GrossAmount: 289000,
	})
	if err == nil {
		t.Fatal("expected error when upstream Midtrans returns 500")
	}
}

func TestCreateSnapTransactionIncludesCallbacksFinish(t *testing.T) {
	var sentBody map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &sentBody)
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"token":"snap-tok-123","redirect_url":"https://app.sandbox.midtrans.com/snap/v4/redirection/snap-tok-123"}`))
	}))
	defer srv.Close()

	client := NewClient("SB-Mid-server-live-key", false)
	client.SnapBaseURL = srv.URL
	client.FrontendURL = "https://pumve.id///"

	resp, err := client.CreateSnapTransaction(context.Background(), SnapTransactionRequest{
		OrderCode:   "PMV-20261217-0001",
		GrossAmount: 289000,
	})
	if err != nil {
		t.Fatalf("CreateSnapTransaction failed: %v", err)
	}
	if resp.SnapToken != "snap-tok-123" {
		t.Fatalf("unexpected snap token: %s", resp.SnapToken)
	}
	callbacks, ok := sentBody["callbacks"].(map[string]any)
	if !ok {
		t.Fatalf("expected callbacks object in Snap payload, got %+v", sentBody)
	}
	if callbacks["finish"] != "https://pumve.id/orders/PMV-20261217-0001/success" {
		t.Fatalf("unexpected callbacks.finish: %v", callbacks["finish"])
	}
}


func TestGetTransactionStatusBaseURLAndJSONStatusCodes(t *testing.T) {
	sb := NewClient("  SB-Mid-server-trim-me\n", false)
	if sb.CoreBaseURL != "https://api.sandbox.midtrans.com/v2" {
		t.Fatalf("expected sandbox CoreBaseURL, got %s", sb.CoreBaseURL)
	}
	prod := NewClient("Mid-server-prod", true)
	if prod.CoreBaseURL != "https://api.midtrans.com/v2" {
		t.Fatalf("expected production CoreBaseURL, got %s", prod.CoreBaseURL)
	}

	var mode string
	var gotAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		w.WriteHeader(http.StatusOK)
		switch mode {
		case "404":
			_, _ = w.Write([]byte(`{"status_code":"404","status_message":"Transaction doesn't exist."}`))
		case "401":
			_, _ = w.Write([]byte(`{"status_code":"401","status_message":"Access denied."}`))
		default:
			_, _ = w.Write([]byte(`{"order_id":"ORD-1","status_code":"200","transaction_status":"settlement","fraud_status":"","gross_amount":"248500.00"}`))
		}
	}))
	defer srv.Close()

	sb.CoreBaseURL = srv.URL

	mode = "404"
	if _, _, err := sb.GetTransactionStatus(context.Background(), "ORD-1"); err == nil || err.Error() == "" {
		t.Fatal("expected error for JSON status_code 404")
	}

	mode = "401"
	if _, _, err := sb.GetTransactionStatus(context.Background(), "ORD-1"); err == nil {
		t.Fatal("expected error for JSON status_code 401")
	}

	mode = "200"
	st, _, err := sb.GetTransactionStatus(context.Background(), "ORD-1")
	if err != nil {
		t.Fatalf("unexpected error for settlement status: %v", err)
	}
	if gotAuth != "Basic U0ItTWlkLXNlcnZlci10cmltLW1lOg==" {
		t.Fatalf("unexpected Basic auth header: %s", gotAuth)
	}
	if st.TransactionStatus != "settlement" || st.GrossAmount != "248500.00" {
		t.Fatalf("unexpected parsed status: %+v", st)
	}
}
