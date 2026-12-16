import type { Product } from "./catalog";

export type DropCampaignStatus = "UPCOMING" | "LIVE" | "ENDED";

export interface DropCampaign {
  id: string;
  title: string;
  slug: string;
  posterUrl: string;
  bannerUrl: string;
  description: string;
  launchAt: string;
  endsAt: string;
  discountPercent: number;
  maxQuota: number;
  remainingQuota: number;
  maxQtyPerUser: number;
  status: DropCampaignStatus;
  isActive: boolean;
  productIds: string[];
}

export interface DropDetailPayload {
  campaign: DropCampaign;
  serverTime: string;
  userHasClaimed: boolean;
  products: Product[];
}
