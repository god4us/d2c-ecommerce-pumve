package biteship

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strings"
	"time"

	"pumve-backend/internal/models"
)

type Client struct {
	APIKey           string
	OriginAreaID     string
	OriginPostalCode string
	BaseURL          string
	HTTPClient       *http.Client
}

type RateItem struct {
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Value       int64  `json:"value"`
	Weight      int    `json:"weight"`
	Quantity    int    `json:"quantity"`
}

type RatesRequest struct {
	OriginAreaID          string
	OriginPostalCode      string
	DestinationAreaID     string
	DestinationPostalCode string
	DestinationCity       string
	TotalWeightGram       int
	Items                 []RateItem
}

func NewClient(apiKey, originAreaID, originPostalCode string) *Client {
	return &Client{
		APIKey:           strings.TrimSpace(apiKey),
		OriginAreaID:     strings.TrimSpace(originAreaID),
		OriginPostalCode: strings.TrimSpace(originPostalCode),
		BaseURL:          "https://api.biteship.com/v1",
		HTTPClient:       &http.Client{Timeout: 10 * time.Second},
	}
}

func (c *Client) IsMockMode() bool {
	return c.APIKey == "" || strings.HasPrefix(c.APIKey, "biteship_test_replace")
}

func simulatorAreas() []models.BiteshipArea {
	raw := []struct {
		id, province, city, district, postal, label string
	}{
		{
			id: "IDNP6JKT12110", province: "DKI Jakarta", city: "Jakarta Selatan",
			district: "Kebayoran Baru", postal: "12110",
			label: "Kebayoran Baru, Jakarta Selatan, DKI Jakarta 12110",
		},
		{
			id: "IDNP6JBR40115", province: "Jawa Barat", city: "Bandung",
			district: "Bandung Wetan", postal: "40115",
			label: "Bandung Wetan, Kota Bandung, Jawa Barat 40115",
		},
		{
			id: "IDNP6JBR40132", province: "Jawa Barat", city: "Bandung",
			district: "Coblong", postal: "40132",
			label: "Coblong, Kota Bandung, Jawa Barat 40132",
		},
		{
			id: "IDNP6DKI12190", province: "DKI Jakarta", city: "Jakarta Selatan",
			district: "Kebayoran Baru", postal: "12190",
			label: "Kebayoran Baru, Jakarta Selatan, DKI Jakarta 12190",
		},
		{
			id: "IDNP6JTM60262", province: "Jawa Timur", city: "Surabaya",
			district: "Tegalsari", postal: "60262",
			label: "Tegalsari, Surabaya, Jawa Timur 60262",
		},
		{
			id: "IDNP6DIY55223", province: "DI Yogyakarta", city: "Yogyakarta",
			district: "Gondokusuman", postal: "55223",
			label: "Gondokusuman, Kota Yogyakarta, DI Yogyakarta 55223",
		},
	}

	out := make([]models.BiteshipArea, 0, len(raw))
	for _, r := range raw {
		out = append(out, models.BiteshipArea{
			ID:             r.id,
			BiteshipAreaID: r.id,
			Name:           r.label,
			Label:          r.label,
			ProvinceName:   r.province,
			CityName:       r.city,
			DistrictName:   r.district,
			PostalCode:     r.postal,
		})
	}
	return out
}

func (c *Client) SearchAreas(ctx context.Context, query string) ([]models.BiteshipArea, error) {
	q := strings.TrimSpace(query)
	if c.IsMockMode() {
		all := simulatorAreas()
		if q == "" {
			return all, nil
		}
		ql := strings.ToLower(q)
		filtered := make([]models.BiteshipArea, 0)
		for _, a := range all {
			if strings.Contains(strings.ToLower(a.Label), ql) ||
				strings.Contains(strings.ToLower(a.CityName), ql) ||
				strings.Contains(strings.ToLower(a.DistrictName), ql) ||
				strings.Contains(strings.ToLower(a.ProvinceName), ql) ||
				strings.Contains(strings.ToLower(a.BiteshipAreaID), ql) ||
				strings.Contains(a.PostalCode, ql) {
				filtered = append(filtered, a)
			}
		}
		return filtered, nil
	}

	endpoint := fmt.Sprintf("%s/maps/areas?countries=ID&input=%s&type=single",
		strings.TrimRight(c.BaseURL, "/"), url.QueryEscape(q))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", c.APIKey)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("biteship areas request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("biteship areas status %d: %s", resp.StatusCode, string(body))
	}

	var parsed struct {
		Areas []struct {
			ID         string `json:"id"`
			Name       string `json:"name"`
			Province   string `json:"administrative_division_level_1_name"`
			City       string `json:"administrative_division_level_2_name"`
			District   string `json:"administrative_division_level_3_name"`
			PostalCode int    `json:"postal_code"`
		} `json:"areas"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("biteship areas decode failed: %w", err)
	}

	areas := make([]models.BiteshipArea, 0, len(parsed.Areas))
	for _, a := range parsed.Areas {
		postal := ""
		if a.PostalCode > 0 {
			postal = fmt.Sprintf("%d", a.PostalCode)
		}
		areas = append(areas, models.BiteshipArea{
			ID:             a.ID,
			BiteshipAreaID: a.ID,
			Name:           a.Name,
			Label:          a.Name,
			ProvinceName:   a.Province,
			CityName:       a.City,
			DistrictName:   a.District,
			PostalCode:     postal,
		})
	}
	return areas, nil
}

func (c *Client) GetRates(ctx context.Context, req RatesRequest) ([]models.ShippingRate, error) {
	if req.TotalWeightGram <= 0 {
		req.TotalWeightGram = 350
	}
	kg := int64(math.Ceil(float64(req.TotalWeightGram) / 1000.0))
	if kg < 1 {
		kg = 1
	}

	originAreaID := strings.TrimSpace(req.OriginAreaID)
	if originAreaID == "" {
		originAreaID = c.OriginAreaID
	}
	originPostalCode := strings.TrimSpace(req.OriginPostalCode)
	if originPostalCode == "" {
		originPostalCode = c.OriginPostalCode
	}

	if c.IsMockMode() {
		return c.simulateRates(req, originPostalCode, kg), nil
	}

	payload := map[string]any{
		"couriers": "jne,sicepat,jnt,anteraja",
		"items":    req.Items,
	}
	if originAreaID != "" && !strings.HasPrefix(originAreaID, "replace-") {
		payload["origin_area_id"] = originAreaID
	}
	if originPostalCode != "" {
		payload["origin_postal_code"] = originPostalCode
	}
	if req.DestinationAreaID != "" {
		payload["destination_area_id"] = req.DestinationAreaID
	}
	if req.DestinationPostalCode != "" {
		payload["destination_postal_code"] = req.DestinationPostalCode
	}

	rawBody, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	endpoint := fmt.Sprintf("%s/rates/couriers", strings.TrimRight(c.BaseURL, "/"))
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(rawBody))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", c.APIKey)
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := c.HTTPClient.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("biteship rates request failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("biteship rates status %d: %s", resp.StatusCode, string(body))
	}

	var parsed struct {
		Pricing []struct {
			Company            string `json:"company"`
			CourierName        string `json:"courier_name"`
			CourierServiceCode string `json:"courier_service_code"`
			CourierServiceName string `json:"courier_service_name"`
			DurationRange      string `json:"shipment_duration_range"`
			DurationUnit       string `json:"shipment_duration_unit"`
			Price              int64  `json:"price"`
		} `json:"pricing"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("biteship rates decode failed: %w", err)
	}

	rates := make([]models.ShippingRate, 0, len(parsed.Pricing))
	for _, p := range parsed.Pricing {
		etd := strings.TrimSpace(p.DurationRange + " " + p.DurationUnit)
		if etd == "" {
			etd = "2-3 hari"
		}
		rates = append(rates, models.ShippingRate{
			CourierCompany: strings.ToLower(strings.TrimSpace(p.Company)),
			CourierName:    p.CourierName,
			CourierService: strings.ToLower(strings.TrimSpace(p.CourierServiceCode)),
			ServiceName:    p.CourierServiceName,
			Duration:       etd,
			ETD:            etd,
			Price:          p.Price,
		})
	}
	return rates, nil
}

func (c *Client) simulateRates(req RatesRequest, originPostalCode string, kg int64) []models.ShippingRate {
	cityLower := strings.ToLower(req.DestinationCity)
	postal := strings.TrimSpace(req.DestinationPostalCode)

	zoneFactor := 1.0
	regETD := "2-3 hari"
	switch {
	case originPostalCode != "" && postal == originPostalCode:
		zoneFactor = 0.75
		regETD = "1-2 hari"
	case strings.Contains(cityLower, "bandung"):
		zoneFactor = 0.85
		regETD = "1-2 hari"
	case strings.Contains(cityLower, "yogyakarta"):
		zoneFactor = 1.25
		regETD = "2-4 hari"
	case strings.Contains(cityLower, "surabaya"):
		zoneFactor = 1.45
		regETD = "3-4 hari"
	}

	roundToThousand := func(base int64) int64 {
		val := float64(base*kg) * zoneFactor
		return int64(math.Round(val/1000.0)) * 1000
	}

	return []models.ShippingRate{
		{
			CourierCompany: "jne",
			CourierName:    "JNE",
			CourierService: "reg",
			ServiceName:    "JNE Reguler",
			Duration:       regETD,
			ETD:            regETD,
			Price:          roundToThousand(15000),
		},
		{
			CourierCompany: "sicepat",
			CourierName:    "SiCepat",
			CourierService: "best",
			ServiceName:    "SiCepat BEST",
			Duration:       "1-2 hari",
			ETD:            "1-2 hari",
			Price:          roundToThousand(22000),
		},
		{
			CourierCompany: "jnt",
			CourierName:    "J&T Express",
			CourierService: "ez",
			ServiceName:    "J&T EZ",
			Duration:       regETD,
			ETD:            regETD,
			Price:          roundToThousand(16000),
		},
		{
			CourierCompany: "anteraja",
			CourierName:    "Anteraja",
			CourierService: "reg",
			ServiceName:    "Anteraja Reguler",
			Duration:       "2-4 hari",
			ETD:            "2-4 hari",
			Price:          roundToThousand(14000),
		},
	}
}

func (c *Client) TrackShipment(
	ctx context.Context,
	orderCode, courierCompany, courierService, trackingNumber, orderStatus, destCity string,
	createdAt time.Time,
) (models.OrderTracking, error) {
	tracking := models.OrderTracking{
		OrderCode:      orderCode,
		CourierCompany: courierCompany,
		CourierService: courierService,
		TrackingNumber: trackingNumber,
		Status:         orderStatus,
		History:        []models.TrackingHistoryItem{},
	}

	if strings.TrimSpace(trackingNumber) == "" {
		tracking.TrackingNumber = "-"
		return tracking, nil
	}

	if c.IsMockMode() {
		now := time.Now().UTC()
		if destCity == "" {
			destCity = "Kota Tujuan"
		}
		courierUpper := strings.ToUpper(courierCompany)
		if courierUpper == "" {
			courierUpper = "KURIR"
		}
		history := []models.TrackingHistoryItem{
			{
				Status:    "PICKED_UP",
				Note:      "Paket telah diserahkan ke agen kurir.",
				Location:  "Agen Kurir Asal",
				UpdatedAt: createdAt.Add(2 * time.Hour).UTC().Format(time.RFC3339),
			},
			{
				Status:    "IN_TRANSIT",
				Note:      "Paket diproses di pusat sortir asal.",
				Location:  "Pusat Sortir Asal",
				UpdatedAt: now.Add(-6 * time.Hour).Format(time.RFC3339),
			},
		}
		if orderStatus == "DELIVERED" {
			history = append([]models.TrackingHistoryItem{
				{
					Status:    "DELIVERED",
					Note:      fmt.Sprintf("Paket telah diterima oleh penerima di %s.", destCity),
					Location:  destCity,
					UpdatedAt: now.Add(-1 * time.Hour).Format(time.RFC3339),
				},
			}, history...)
		} else {
			history = append([]models.TrackingHistoryItem{
				{
					Status:    "SHIPPED",
					Note:      "Paket dalam perjalanan ke kota tujuan.",
					Location:  destCity,
					UpdatedAt: now.Add(-1 * time.Hour).Format(time.RFC3339),
				},
			}, history...)
		}
		tracking.History = history
		return tracking, nil
	}

	endpoint := fmt.Sprintf("%s/trackings/%s/couriers/%s",
		strings.TrimRight(c.BaseURL, "/"),
		url.PathEscape(trackingNumber),
		url.PathEscape(strings.ToLower(courierCompany)),
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return tracking, err
	}
	req.Header.Set("Authorization", c.APIKey)

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return tracking, fmt.Errorf("biteship tracking failed: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return tracking, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return tracking, fmt.Errorf("biteship tracking status %d: %s", resp.StatusCode, string(body))
	}

	var parsed struct {
		History []struct {
			Note      string `json:"note"`
			Status    string `json:"status"`
			UpdatedAt string `json:"updated_at"`
		} `json:"history"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return tracking, fmt.Errorf("biteship tracking decode failed: %w", err)
	}

	for _, h := range parsed.History {
		tracking.History = append(tracking.History, models.TrackingHistoryItem{
			Note:      h.Note,
			Status:    h.Status,
			UpdatedAt: h.UpdatedAt,
		})
	}
	return tracking, nil
}
