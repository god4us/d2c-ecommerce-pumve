import type { SizeCode } from "./catalog";

export interface CartItem {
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
  weightGram: number;
  quantity: number;
  stockQty: number;
  isFirstDropEligible: boolean;
}

export interface Cart {
  items: CartItem[];
  totalItems: number;
  totalWeightGram: number;
  subtotalAmount: number;
  estimatedDropDiscount: number;
  hasActiveDropPromo: boolean;
}

export interface GuestCartItem {
  productId: string;
  productVariantId: string;
  quantity: number;
}

export interface CartSyncResponse {
  cart: Cart;
  adjustments: string[];
}
