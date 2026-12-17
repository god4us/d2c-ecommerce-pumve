import type { SizeCode } from "./catalog";
import type { UserAddress } from "./address";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "PACKED"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

export interface ShippingRate {
  courierCompany: string;
  courierName: string;
  courierService: string;
  serviceName: string;
  duration: string;
  price: number;
}

export interface OrderItemSnapshot {
  id: string;
  productId: string;
  productVariantId: string;
  productName: string;
  productSlug: string;
  imageUrl: string;
  cuttingType?: string;
  size: SizeCode;
  colorName: string;
  skuCode: string;
  unitPrice: number;
  discountAmount: number;
  quantity: number;
  weightGram: number;
}

export interface OrderPaymentInfo {
  snapToken: string;
  redirectUrl: string;
}

export interface Order {
  id: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  dropCampaignId: string | null;
  status: OrderStatus;
  promoApplied: boolean;
  subtotalAmount: number;
  discountAmount: number;
  shippingCost: number;
  totalAmount: number;
  courierCompany: string;
  courierService: string;
  trackingNumber: string | null;
  shippingAddress: Pick<
    UserAddress,
    | "recipientName"
    | "phone"
    | "provinceName"
    | "cityName"
    | "districtName"
    | "postalCode"
    | "biteshipAreaId"
    | "addressDetail"
  >;
  payment: OrderPaymentInfo | null;
  items: OrderItemSnapshot[];
  expiresAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  restoredToCart?: boolean;
  createdAt: string;
}

export interface CreateOrderInput {
  addressId: string;
  courierCompany: string;
  courierService: string;
  dropCampaignId?: string | null;
  continueNormalPrice?: boolean;
}

export interface CreateOrderResponse {
  order: Order;
  message: string;
}

export interface TrackingHistoryItem {
  note: string;
  status: string;
  updatedAt: string;
  location?: string;
}

export interface OrderTracking {
  orderCode: string;
  courierCompany: string;
  courierService: string;
  trackingNumber: string;
  status: OrderStatus;
  history: TrackingHistoryItem[];
}
