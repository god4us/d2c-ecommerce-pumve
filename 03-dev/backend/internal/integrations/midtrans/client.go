package midtrans

import (
	"bytes"
	"context"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	ServerKey    string
	IsProduction bool
	FrontendURL  string
	SnapBaseURL  string
	CoreBaseURL  string
	HTTPClient   *http.Client
}

type SnapCustomer struct {
	FirstName string `json:"first_name"`
	Email     string `json:"email"`
	Phone     string `json:"phone"`
}

type SnapItem struct {
	ID       string `json:"id"`
	Price    int64  `json:"price"`
	Quantity int    `json:"quantity"`
	Name     string `json:"name"`
}

type SnapTransactionRequest struct {
	OrderCode       string
	GrossAmount     int64
	FinishURL       string
	CustomerDetails SnapCustomer
	Items           []SnapItem
}

type SnapTransactionResponse struct {
	SnapToken   string
	RedirectURL string
}

func NewClient(serverKey string, isProduction bool) *Client {
	snapBase := "https://app.sandbox.midtrans.com/snap/v1/transactions"
	coreBase := "https://api.sandbox.midtrans.com/v2"
	if isProduction {
		snapBase = "https://app.midtrans.com/snap/v1/transactions"
		coreBase = "https://api.midtrans.com/v2"
	}
	return &Client{
		ServerKey:    strings.TrimSpace(serverKey),
		IsProduction: isProduction,
		SnapBaseURL:  snapBase,
		CoreBaseURL:  coreBase,
		HTTPClient:   &http.Client{Timeout: 10 * time.Second},
	}
}

func (c *Client) IsMockMode() bool {
	key := strings.TrimSpace(c.ServerKey)
	return key == "" || strings.HasPrefix(key, "SB-Mid-server-replace")
}

func (c *Client) authHeader() string {
	key := strings.TrimSpace(c.ServerKey)
	encoded := base64.StdEncoding.EncodeToString([]byte(key + ":"))
	return "Basic " + encoded
}

func (c *Client) effectiveCoreBaseURL() string {
	if base := strings.TrimRight(strings.TrimSpace(c.CoreBaseURL), "/"); base != "" {
		return base
	}
	if c.IsProduction {
		return "https://api.midtrans.com/v2"
	}
	return "https://api.sandbox.midtrans.com/v2"
}

func (c *Client) CreateSnapTransaction(ctx context.Context, req SnapTransactionRequest) (SnapTransactionResponse, error) {
	if c.IsMockMode() {
		sum := sha512.Sum512([]byte(req.OrderCode + "|" + c.ServerKey))
		short := hex.EncodeToString(sum[:])[:12]
		token := fmt.Sprintf("snap-dev-%s-%s", strings.ToLower(req.OrderCode), short)
		return SnapTransactionResponse{
			SnapToken:   token,
			RedirectURL: fmt.Sprintf("https://app.sandbox.midtrans.com/snap/v4/redirection/%s", token),
		}, nil
	}

	payload := map[string]any{
		"transaction_details": map[string]any{
			"order_id":     req.OrderCode,
			"gross_amount": req.GrossAmount,
		},
		"customer_details": req.CustomerDetails,
		"item_details":     req.Items,
	}
	finishURL := strings.TrimSpace(req.FinishURL)
	if finishURL == "" && strings.TrimSpace(c.FrontendURL) != "" {
		feBase := strings.TrimRight(strings.TrimSpace(c.FrontendURL), "/")
		finishURL = fmt.Sprintf("%s/orders/%s/success", feBase, url.PathEscape(req.OrderCode))
	}
	if finishURL != "" {
		payload["callbacks"] = map[string]string{
			"finish": finishURL,
		}
	}
	rawBody, err := json.Marshal(payload)
	if err != nil {
		return SnapTransactionResponse{}, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.SnapBaseURL, bytes.NewReader(rawBody))
	if err != nil {
		return SnapTransactionResponse{}, err
	}
	httpReq.Header.Set("Authorization", c.authHeader())
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")

	resp, err := c.HTTPClient.Do(httpReq)
	if err != nil {
		return SnapTransactionResponse{}, fmt.Errorf("midtrans snap request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return SnapTransactionResponse{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return SnapTransactionResponse{}, fmt.Errorf("midtrans snap status %d: %s", resp.StatusCode, string(body))
	}

	var parsed struct {
		Token       string `json:"token"`
		RedirectURL string `json:"redirect_url"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return SnapTransactionResponse{}, fmt.Errorf("midtrans snap decode failed: %w", err)
	}
	if parsed.Token == "" {
		return SnapTransactionResponse{}, fmt.Errorf("midtrans snap returned empty token")
	}

	return SnapTransactionResponse{
		SnapToken:   parsed.Token,
		RedirectURL: parsed.RedirectURL,
	}, nil
}

var (
	ErrAlreadyPaid         = errors.New("transaction already settled in midtrans")
	ErrTransactionNotFound = errors.New("transaction not found in midtrans")
	ErrUnauthorized        = errors.New("midtrans authentication failed")
)

func (c *Client) CancelTransaction(ctx context.Context, orderCode string) error {
	if c.IsMockMode() {
		return nil
	}

	endpoint := fmt.Sprintf("%s/%s/cancel", c.effectiveCoreBaseURL(), url.PathEscape(orderCode))
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, nil)
	if err != nil {
		return err
	}
	httpReq.Header.Set("Authorization", c.authHeader())
	httpReq.Header.Set("Accept", "application/json")

	resp, err := c.HTTPClient.Do(httpReq)
	if err != nil {
		return fmt.Errorf("midtrans cancel request failed: %w", err)
	}
	defer resp.Body.Close()
	_, _ = io.ReadAll(resp.Body)

	if resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode == http.StatusPreconditionFailed {
		st, _, stErr := c.GetTransactionStatus(ctx, orderCode)
		if stErr == nil {
			txStatus := strings.ToLower(strings.TrimSpace(st.TransactionStatus))
			fraudStatus := strings.ToLower(strings.TrimSpace(st.FraudStatus))
			if txStatus == "settlement" || (txStatus == "capture" && fraudStatus == "accept") {
				return ErrAlreadyPaid
			}
		}
		return nil
	}
	return fmt.Errorf("midtrans cancel status %d", resp.StatusCode)
}

type TransactionStatusResponse struct {
	OrderID           string `json:"order_id"`
	StatusCode        string `json:"status_code"`
	StatusMessage     string `json:"status_message"`
	GrossAmount       string `json:"gross_amount"`
	TransactionID     string `json:"transaction_id"`
	PaymentType       string `json:"payment_type"`
	TransactionStatus string `json:"transaction_status"`
	FraudStatus       string `json:"fraud_status"`
	SignatureKey      string `json:"signature_key"`
}

func (c *Client) GetTransactionStatus(ctx context.Context, orderCode string) (TransactionStatusResponse, []byte, error) {
	if c.IsMockMode() {
		return TransactionStatusResponse{}, nil, nil
	}

	endpoint := fmt.Sprintf("%s/%s/status", c.effectiveCoreBaseURL(), url.PathEscape(orderCode))
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return TransactionStatusResponse{}, nil, err
	}
	httpReq.Header.Set("Authorization", c.authHeader())
	httpReq.Header.Set("Accept", "application/json")

	resp, err := c.HTTPClient.Do(httpReq)
	if err != nil {
		log.Printf("[midtrans-client] GetTransactionStatus order=%q endpoint=%q transport_err=%v", orderCode, endpoint, err)
		return TransactionStatusResponse{}, nil, fmt.Errorf("midtrans status request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return TransactionStatusResponse{}, nil, err
	}

	var parsed TransactionStatusResponse
	if len(body) > 0 {
		_ = json.Unmarshal(body, &parsed)
	}

	log.Printf(
		"[midtrans-client] GetTransactionStatus order=%q http_status=%d status_code=%q transaction_status=%q fraud_status=%q payment_type=%q status_message=%q",
		orderCode, resp.StatusCode, parsed.StatusCode, parsed.TransactionStatus, parsed.FraudStatus, parsed.PaymentType, parsed.StatusMessage,
	)

	if resp.StatusCode == http.StatusUnauthorized || strings.TrimSpace(parsed.StatusCode) == "401" {
		return parsed, body, fmt.Errorf("%w: http=%d status_code=%s message=%s", ErrUnauthorized, resp.StatusCode, parsed.StatusCode, parsed.StatusMessage)
	}
	if resp.StatusCode == http.StatusNotFound || strings.TrimSpace(parsed.StatusCode) == "404" {
		return parsed, body, fmt.Errorf("%w: http=%d status_code=%s message=%s", ErrTransactionNotFound, resp.StatusCode, parsed.StatusCode, parsed.StatusMessage)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return parsed, body, fmt.Errorf("midtrans status HTTP %d: %s", resp.StatusCode, string(body))
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return TransactionStatusResponse{}, body, fmt.Errorf("midtrans status decode failed: %w", err)
	}
	if code := strings.TrimSpace(parsed.StatusCode); strings.HasPrefix(code, "5") {
		return parsed, body, fmt.Errorf("midtrans upstream status_code %s: %s", code, parsed.StatusMessage)
	}
	return parsed, body, nil
}

// ComputeSignature menghitung digest SHA-512 hex lowercase dari order_id + status_code + gross_amount + server_key.
func (c *Client) ComputeSignature(orderID, statusCode, grossAmount string) string {
	raw := orderID + statusCode + grossAmount + strings.TrimSpace(c.ServerKey)
	sum := sha512.Sum512([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// VerifySignature selalu aktif (bukan mock) dan memverifikasi SHA-512(order_id + status_code + gross_amount + server_key)
// dengan constant-time compare.
func (c *Client) VerifySignature(orderID, statusCode, grossAmount, signatureKey string) bool {
	if strings.TrimSpace(orderID) == "" || strings.TrimSpace(statusCode) == "" || strings.TrimSpace(grossAmount) == "" || strings.TrimSpace(signatureKey) == "" {
		return false
	}
	expected := c.ComputeSignature(orderID, statusCode, grossAmount)
	provided := strings.ToLower(strings.TrimSpace(signatureKey))
	return subtle.ConstantTimeCompare([]byte(expected), []byte(provided)) == 1
}
