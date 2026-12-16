package midtrans

import (
	"context"
	"crypto/sha512"
	"encoding/hex"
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
