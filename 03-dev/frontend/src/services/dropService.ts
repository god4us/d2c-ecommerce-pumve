import { httpRequest } from "@/lib/httpClient";
import { tokenStorage } from "@/lib/storage";
import { delayMock, findCurrentMockUser, getMockDb } from "@/mocks/mockStore";
import { ApiError } from "@/types/api";
import type { DropDetailPayload } from "@/types/drop";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

export const dropService = {
  async getActiveDrop(): Promise<DropDetailPayload | null> {
    if (!USE_MOCK) {
      const res = await httpRequest<DropDetailPayload | null>("/drops/active", {
        method: "GET",
      });
      return res.data ?? null;
    }

    await delayMock(100);
    const db = getMockDb();
    const campaign =
      db.drops.find((d) => d.isActive && d.status === "LIVE") ??
      db.drops.find((d) => d.isActive && d.status === "UPCOMING") ??
      null;
    if (!campaign) return null;

    const user = findCurrentMockUser(tokenStorage.get());
    const userHasClaimed = user
      ? db.orders.some(
          (o) =>
            o.userId === user.id &&
            o.dropCampaignId === campaign.id &&
            o.status !== "CANCELLED"
        )
      : false;
    const products = db.products.filter(
      (p) => campaign.productIds.includes(p.id) || p.isFirstDropEligible
    );
    return {
      campaign,
      serverTime: new Date().toISOString(),
      userHasClaimed,
      products,
    };
  },

  async getDropBySlug(slug: string): Promise<DropDetailPayload> {
    if (!USE_MOCK) {
      const res = await httpRequest<DropDetailPayload>(`/drops/${encodeURIComponent(slug)}`, {
        method: "GET",
      });
      return res.data;
    }

    await delayMock(100);
    const db = getMockDb();
    const campaign = db.drops.find((d) => d.slug === slug);
    if (!campaign) {
      throw new ApiError({
        status: 404,
        message: "Kampanye First-Drop tidak ditemukan.",
        errorCode: "DROP_NOT_FOUND",
      });
    }

    const user = findCurrentMockUser(tokenStorage.get());
    const userHasClaimed = user
      ? db.orders.some(
          (o) =>
            o.userId === user.id &&
            o.dropCampaignId === campaign.id &&
            o.status !== "CANCELLED"
        )
      : false;

    const products = db.products.filter(
      (p) => campaign.productIds.includes(p.id) || p.isFirstDropEligible
    );

    return {
      campaign,
      serverTime: new Date().toISOString(),
      userHasClaimed,
      products,
    };
  },
};
