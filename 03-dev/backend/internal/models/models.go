package models

import "time"

type User struct {
	ID            string    `json:"id"`
	FullName      string    `json:"fullName"`
	Email         string    `json:"email"`
	Phone         string    `json:"phone"`
	Role          string    `json:"role"`
	HasGoogleAuth bool      `json:"hasGoogleAuth"`
	CreatedAt     time.Time `json:"createdAt"`
}

type AuthPayload struct {
	Token     string `json:"token"`
	User      User   `json:"user"`
	IsNewUser *bool  `json:"isNewUser,omitempty"`
}

type UserAddress struct {
	ID             string    `json:"id"`
	UserID         string    `json:"userId"`
	RecipientName  string    `json:"recipientName"`
	Phone          string    `json:"phone"`
	ProvinceName   string    `json:"provinceName"`
	CityName       string    `json:"cityName"`
	DistrictName   string    `json:"districtName"`
	PostalCode     string    `json:"postalCode"`
	BiteshipAreaID string    `json:"biteshipAreaId"`
	AddressDetail  string    `json:"addressDetail"`
	IsPrimary      bool      `json:"isPrimary"`
	CreatedAt      time.Time `json:"createdAt"`
}

type SizeChartRow struct {
	Size             string `json:"size"`
	ChestWidthCm     int    `json:"chestWidthCm"`
	BodyLengthCm     int    `json:"bodyLengthCm"`
	SleeveOrInseamCm int    `json:"sleeveOrInseamCm"`
}

type SizeChartTemplate struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Notes     string     `json:"notes"`
	Columns   []string   `json:"columns"`
	Rows      [][]string `json:"rows"`
	CreatedAt time.Time  `json:"createdAt"`
	UpdatedAt time.Time  `json:"updatedAt"`
}

type ProductImage struct {
	ID        string `json:"id"`
	ImageURL  string `json:"imageUrl"`
	AltText   string `json:"altText"`
	IsPrimary bool   `json:"isPrimary"`
	SortOrder int    `json:"sortOrder"`
}

type ProductVariant struct {
	ID            string `json:"id"`
	ProductID     string `json:"productId"`
	SKUCode       string `json:"skuCode"`
	Size          string `json:"size"`
	ColorName     string `json:"colorName"`
	PriceOverride *int64 `json:"priceOverride,omitempty"`
	StockQty      int    `json:"stockQty"`
}

type Category struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	ImageURL  string `json:"imageUrl,omitempty"`
	SortOrder int    `json:"sortOrder"`
}

type LookbookPost struct {
	ID            string    `json:"id"`
	Title         string    `json:"title"`
	Slug          string    `json:"slug"`
	Tag           string    `json:"tag"`
	CoverImageURL string    `json:"coverImageUrl"`
	Excerpt       string    `json:"excerpt"`
	Content       string    `json:"content"`
	IsPublished   bool      `json:"isPublished"`
	PublishedAt   time.Time `json:"publishedAt"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

type AdminUserSummary struct {
	ID            string    `json:"id"`
	FullName      string    `json:"fullName"`
	Email         string    `json:"email"`
	Phone         string    `json:"phone"`
	Role          string    `json:"role"`
	CreatedAt     time.Time `json:"createdAt"`
	OrderCount    int       `json:"orderCount"`
	TotalSpent    int64     `json:"totalSpent"`
	HasGoogleAuth bool      `json:"hasGoogleAuth"`
}

type Product struct {
	ID                  string           `json:"id"`
	CategoryID          string           `json:"categoryId"`
	CategoryName        string           `json:"categoryName"`
	CategorySlug        string           `json:"categorySlug"`
	Name                string           `json:"name"`
	Slug                string           `json:"slug"`
	Description         string           `json:"description"`
	Gender              string           `json:"gender"`
	CuttingType         string           `json:"cuttingType,omitempty"`
	MaterialInfo        string             `json:"materialInfo"`
	SizeChart           []SizeChartRow     `json:"sizeChart"`
	SizeChartTemplateID *string            `json:"sizeChartTemplateId,omitempty"`
	SizeChartTemplate   *SizeChartTemplate `json:"sizeChartTemplate,omitempty"`
	BasePrice           int64              `json:"basePrice"`
	WeightGram          int              `json:"weightGram"`
	IsActive            bool             `json:"isActive"`
	IsSoldOut           bool             `json:"isSoldOut"`
	IsFirstDropEligible bool             `json:"isFirstDropEligible"`
	Images              []ProductImage   `json:"images"`
	Variants            []ProductVariant `json:"variants"`
	CreatedAt           time.Time        `json:"createdAt"`
}

type EditorialBanner struct {
	ID              string `json:"id"`
	Eyebrow         string `json:"eyebrow,omitempty"`
	Title           string `json:"title"`
	Subtitle        string `json:"subtitle"`
	ImageURL        string `json:"imageUrl,omitempty"`
	ImageDesktopURL string `json:"imageDesktopUrl"`
	ImageMobileURL  string `json:"imageMobileUrl"`
	CTALabel        string `json:"ctaLabel"`
	CTAURL          string `json:"ctaUrl"`
	BannerType      string `json:"bannerType"`
	SortOrder       int    `json:"sortOrder"`
	IsActive        bool   `json:"isActive"`
}

type HeroBannerConfig struct {
	Eyebrow  string `json:"eyebrow"`
	Title    string `json:"title"`
	Subtitle string `json:"subtitle"`
	ImageURL string `json:"imageUrl"`
}

type DropSummary struct {
	ID                    string    `json:"id"`
	Slug                  string    `json:"slug"`
	Title                 string    `json:"title"`
	PosterURL             string    `json:"posterUrl"`
	LaunchAt              time.Time `json:"launchAt"`
	EndsAt                time.Time `json:"endsAt"`
	DiscountPercent       int       `json:"discountPercent"`
	MaxQuota              int       `json:"maxQuota"`
	RemainingQuota        int       `json:"remainingQuota"`
	ServerTime            time.Time `json:"serverTime"`
	Status                string    `json:"status"`
	IsQuotaExhausted      bool      `json:"isQuotaExhausted"`
	IsEnded               bool      `json:"isEnded"`
	IsAllProductsSoldOut  bool      `json:"isAllProductsSoldOut"`
	QuotaSoldOutInSeconds *int64    `json:"quotaSoldOutInSeconds,omitempty"`
	QuotaSoldOutLabel     string    `json:"quotaSoldOutLabel,omitempty"`
}

type HomePayload struct {
	HeroBanner        *EditorialBanner  `json:"heroBanner"`
	Banners           []EditorialBanner `json:"banners"`
	ActiveDropSummary *DropSummary      `json:"activeDropSummary"`
	LastEndedDrop     *DropSummary      `json:"lastEndedDrop,omitempty"`
	NextUpcomingDrop  *DropSummary      `json:"nextUpcomingDrop,omitempty"`
	FeaturedProducts  []Product         `json:"featuredProducts"`
}

type DropCampaign struct {
	ID                    string    `json:"id"`
	Title                 string    `json:"title"`
	Slug                  string    `json:"slug"`
	PosterURL             string    `json:"posterUrl"`
	BannerURL             string    `json:"bannerUrl"`
	Description           string    `json:"description"`
	LaunchAt              time.Time `json:"launchAt"`
	EndsAt                time.Time `json:"endsAt"`
	DiscountPercent       int       `json:"discountPercent"`
	MaxQuota              int       `json:"maxQuota"`
	RemainingQuota        int       `json:"remainingQuota"`
	MaxQtyPerUser         int       `json:"maxQtyPerUser"`
	Status                string    `json:"status"`
	IsActive              bool      `json:"isActive"`
	IsQuotaExhausted      bool      `json:"isQuotaExhausted"`
	IsEnded               bool      `json:"isEnded"`
	IsAllProductsSoldOut  bool      `json:"isAllProductsSoldOut"`
	QuotaSoldOutInSeconds *int64    `json:"quotaSoldOutInSeconds,omitempty"`
	QuotaSoldOutLabel     string    `json:"quotaSoldOutLabel,omitempty"`
	ProductIDs            []string  `json:"productIds"`
}

type DropDetailPayload struct {
	Campaign         DropCampaign `json:"campaign"`
	ServerTime       time.Time    `json:"serverTime"`
	UserHasClaimed   bool         `json:"userHasClaimed"`
	NextUpcomingDrop *DropSummary `json:"nextUpcomingDrop,omitempty"`
	Products         []Product    `json:"products"`
}

type CartItem struct {
	ID                  string `json:"id"`
	ProductID           string `json:"productId"`
	ProductVariantID    string `json:"productVariantId"`
	ProductName         string `json:"productName"`
	ProductSlug         string `json:"productSlug"`
	ImageURL            string `json:"imageUrl"`
	CuttingType         string `json:"cuttingType"`
	Size                string `json:"size"`
	ColorName           string `json:"colorName"`
	SKUCode             string `json:"skuCode"`
	UnitPrice           int64  `json:"unitPrice"`
	WeightGram          int    `json:"weightGram"`
	Quantity            int    `json:"quantity"`
	StockQty            int    `json:"stockQty"`
	IsFirstDropEligible bool   `json:"isFirstDropEligible"`
}

type Cart struct {
	Items                 []CartItem `json:"items"`
	TotalItems            int        `json:"totalItems"`
	TotalWeightGram       int        `json:"totalWeightGram"`
	SubtotalAmount        int64      `json:"subtotalAmount"`
	EstimatedDropDiscount int64      `json:"estimatedDropDiscount"`
	HasActiveDropPromo    bool       `json:"hasActiveDropPromo"`
}

type GuestCartItem struct {
	ProductID        string `json:"productId"`
	ProductVariantID string `json:"productVariantId"`
	Quantity         int    `json:"quantity"`
}

type CartSyncResponse struct {
	Cart        Cart     `json:"cart"`
	Adjustments []string `json:"adjustments"`
}

type BiteshipArea struct {
	ID             string `json:"id"`
	BiteshipAreaID string `json:"biteshipAreaId"`
	Name           string `json:"name"`
	Label          string `json:"label"`
	ProvinceName   string `json:"provinceName"`
	CityName       string `json:"cityName"`
	DistrictName   string `json:"districtName"`
	PostalCode     string `json:"postalCode"`
}

type ShippingRate struct {
	CourierCompany string `json:"courierCompany"`
	CourierName    string `json:"courierName"`
	CourierService string `json:"courierService"`
	ServiceName    string `json:"serviceName"`
	Duration       string `json:"duration"`
	ETD            string `json:"etd"`
	Price          int64  `json:"price"`
}

type OrderShippingAddress struct {
	RecipientName  string `json:"recipientName"`
	Phone          string `json:"phone"`
	ProvinceName   string `json:"provinceName"`
	CityName       string `json:"cityName"`
	DistrictName   string `json:"districtName"`
	PostalCode     string `json:"postalCode"`
	BiteshipAreaID string `json:"biteshipAreaId"`
	AddressDetail  string `json:"addressDetail"`
}

type OrderPaymentInfo struct {
	SnapToken   string `json:"snapToken"`
	RedirectURL string `json:"redirectUrl"`
}

type OrderItemSnapshot struct {
	ID               string `json:"id"`
	ProductID        string `json:"productId"`
	ProductVariantID string `json:"productVariantId"`
	ProductName      string `json:"productName"`
	ProductSlug      string `json:"productSlug"`
	ImageURL         string `json:"imageUrl"`
	CuttingType      string `json:"cuttingType"`
	Size             string `json:"size"`
	ColorName        string `json:"colorName"`
	SKUCode          string `json:"skuCode"`
	UnitPrice        int64  `json:"unitPrice"`
	DiscountAmount   int64  `json:"discountAmount"`
	Quantity         int    `json:"quantity"`
	WeightGram       int    `json:"weightGram"`
}

type Order struct {
	ID                      string               `json:"id"`
	OrderCode               string               `json:"orderCode"`
	UserID                  string               `json:"userId"`
	CustomerName            string               `json:"customerName"`
	CustomerEmail           string               `json:"customerEmail"`
	CustomerPhone           string               `json:"customerPhone"`
	DropCampaignID          *string              `json:"dropCampaignId"`
	Status                  string               `json:"status"`
	PromoApplied            bool                 `json:"promoApplied"`
	SubtotalAmount          int64                `json:"subtotalAmount"`
	DiscountAmount          int64                `json:"discountAmount"`
	ShippingCost            int64                `json:"shippingCost"`
	TotalAmount             int64                `json:"totalAmount"`
	CourierCompany          string               `json:"courierCompany"`
	CourierService          string               `json:"courierService"`
	TrackingNumber          *string              `json:"trackingNumber"`
	ShippingAddress         OrderShippingAddress `json:"shippingAddress"`
	ShippingAddressSnapshot OrderShippingAddress `json:"shippingAddressSnapshot"`
	Payment                 *OrderPaymentInfo    `json:"payment"`
	Items                   []OrderItemSnapshot  `json:"items"`
	ExpiresAt               *time.Time           `json:"expiresAt"`
	PaidAt                  *time.Time           `json:"paidAt"`
	CancelledAt             *time.Time           `json:"cancelledAt"`
	RestoredToCart          bool                 `json:"restoredToCart,omitempty"`
	CreatedAt               time.Time            `json:"createdAt"`
}

type TrackingHistoryItem struct {
	Note      string `json:"note"`
	Status    string `json:"status"`
	UpdatedAt string `json:"updatedAt"`
	Location  string `json:"location,omitempty"`
}

type OrderTracking struct {
	OrderCode      string                `json:"orderCode"`
	CourierCompany string                `json:"courierCompany"`
	CourierService string                `json:"courierService"`
	TrackingNumber string                `json:"trackingNumber"`
	Status         string                `json:"status"`
	History        []TrackingHistoryItem `json:"history"`
}

type AdminDashboardMetrics struct {
	TotalActiveSkus  int `json:"totalActiveSkus"`
	LowStockSkus     int `json:"lowStockSkus"`
	OrdersToShip     int `json:"ordersToShip"`
	PaidOrdersToShip int `json:"paidOrdersToShip"`
	DropQuotaClaimed int `json:"dropQuotaClaimed"`
	DropQuotaTotal   int `json:"dropQuotaTotal"`
}

type ShippingSettings struct {
	OriginLabel      string     `json:"originLabel"`
	OriginAreaID     string     `json:"originAreaId"`
	OriginPostalCode string     `json:"originPostalCode"`
	UpdatedAt        *time.Time `json:"updatedAt,omitempty"`
}
