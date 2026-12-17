import type { Product } from "./catalog";

export type DropCampaignStatus = "UPCOMING" | "LIVE" | "ENDED";

export interface DropSummary {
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
  status: DropCampaignStatus;
  isQuotaExhausted?: boolean;
  isEnded?: boolean;
  isAllProductsSoldOut?: boolean;
  quotaSoldOutInSeconds?: number;
  quotaSoldOutLabel?: string;
}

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
  isQuotaExhausted?: boolean;
  isEnded?: boolean;
  isAllProductsSoldOut?: boolean;
  quotaSoldOutInSeconds?: number;
  quotaSoldOutLabel?: string;
  productIds: string[];
}

export interface DropDetailPayload {
  campaign: DropCampaign;
  serverTime: string;
  userHasClaimed: boolean;
  nextUpcomingDrop?: DropSummary | null;
  products: Product[];
}
