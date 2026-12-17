import type { GenderType, SizeChartRow, SizeCode } from "./catalog";
import type { OrderStatus } from "./order";

export interface AdminVariantInput {
  id?: string;
  skuCode: string;
  size: SizeCode;
  colorName: string;
  priceOverride?: number | null;
  stockQty: number;
}

export interface AdminProductImageInput {
  imageUrl: string;
  altText?: string;
  isPrimary: boolean;
  sortOrder?: number;
}

export interface AdminSizeChartInput {
  name: string;
  notes: string;
  columns: string[];
  rows: string[][];
}

export interface AdminProductInput {
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  gender: GenderType;
  cuttingType?: string;
  materialInfo: string;
  basePrice: number;
  weightGram: number;
  isActive?: boolean;
  isFirstDropEligible?: boolean;
  imageUrl?: string;
  images?: AdminProductImageInput[];
  sizeChart?: SizeChartRow[];
  sizeChartTemplateId?: string | null;
  variants: AdminVariantInput[];
}

export interface AdminUserSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: "CUSTOMER" | "ADMIN";
  createdAt: string;
  orderCount: number;
  totalSpent: number;
  hasGoogleAuth: boolean;
}

export interface AdminDropInput {
  title: string;
  slug: string;
  posterUrl: string;
  bannerUrl: string;
  description: string;
  launchAt: string;
  endsAt: string;
  discountPercent: number;
  maxQuota: number;
  maxQtyPerUser: number;
  isActive: boolean;
  productIds: string[];
}

export interface AdminUpdateOrderStatusInput {
  status: OrderStatus;
  trackingNumber?: string;
  courierCompany?: string;
}

export interface AdminDashboardMetrics {
  totalActiveSkus: number;
  lowStockSkus: number;
  ordersToShip: number;
  paidOrdersToShip?: number;
  dropQuotaClaimed: number;
  dropQuotaTotal: number;
}

export interface HeroBannerConfig {
  eyebrow: string;
  title: string;
  subtitle: string;
  imageUrl: string;
}

export interface ShippingSettings {
  originLabel: string;
  originAreaId: string;
  originPostalCode: string;
  updatedAt?: string;
}

export interface UpdateShippingSettingsInput {
  originLabel: string;
  originAreaId: string;
  originPostalCode: string;
}
