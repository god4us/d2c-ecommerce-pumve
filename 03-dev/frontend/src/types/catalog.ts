export type GenderType = "UNISEX" | "MEN" | "WOMEN";

export type CuttingType = "BOXY" | "OVERSIZED" | "REGULAR" | "BAGGY";

export type SizeCode = string;

export interface Category {
  id: string;
  name: string;
  slug: string;
  imageUrl?: string;
  sortOrder: number;
}

export interface ProductImage {
  id: string;
  imageUrl: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  productId: string;
  skuCode: string;
  size: SizeCode;
  colorName: string;
  priceOverride?: number | null;
  stockQty: number;
}

export interface SizeChartRow {
  size: SizeCode;
  chestWidthCm: number;
  bodyLengthCm: number;
  sleeveOrInseamCm: number;
}

export interface SizeChartTemplate {
  id: string;
  name: string;
  notes: string;
  columns: string[];
  rows: string[][];
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  name: string;
  slug: string;
  description: string;
  gender: GenderType;
  cuttingType?: string;
  materialInfo: string;
  sizeChart: SizeChartRow[];
  sizeChartTemplateId?: string | null;
  sizeChartTemplate?: SizeChartTemplate | null;
  basePrice: number;
  weightGram: number;
  isActive: boolean;
  isSoldOut: boolean;
  isFirstDropEligible: boolean;
  images: ProductImage[];
  variants: ProductVariant[];
  createdAt: string;
}

export interface ProductFilterQuery {
  q?: string;
  category?: string;
  gender?: GenderType | "ALL";
  cutting?: CuttingType | "ALL";
  size?: SizeCode | "ALL";
  sort?: "newest" | "price_asc" | "price_desc";
  page?: number;
  limit?: number;
}

export type BannerType = "HERO" | "PROMO" | "UPCOMING";

export interface EditorialBanner {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  imageUrl?: string;
  imageDesktopUrl: string;
  imageMobileUrl: string;
  ctaLabel: string;
  ctaUrl: string;
  bannerType: BannerType;
  sortOrder: number;
  isActive: boolean;
}

export interface HomePayload {
  heroBanner?: EditorialBanner | null;
  banners: EditorialBanner[];
  activeDropSummary: {
    id: string;
    slug: string;
    title: string;
    posterUrl?: string;
    launchAt: string;
    endsAt: string;
    discountPercent: number;
    maxQuota: number;
    remainingQuota: number;
    serverTime: string;
    status: "UPCOMING" | "LIVE" | "ENDED";
  } | null;
  featuredProducts: Product[];
}
