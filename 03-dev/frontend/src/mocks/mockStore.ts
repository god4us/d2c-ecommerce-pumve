import { readStorageJson, STORAGE_KEYS, writeStorageJson } from "@/lib/storage";
import type { UserAddress } from "@/types/address";
import type { User } from "@/types/auth";
import type { EditorialBanner, Product } from "@/types/catalog";
import type { DropCampaign } from "@/types/drop";
import type { Order, TrackingHistoryItem } from "@/types/order";
import {
  SEED_ACCOUNTS,
  SEED_ADDRESSES,
  SEED_BANNERS,
  SEED_DROPS,
  SEED_ORDERS,
  SEED_PRODUCTS,
  SEED_TRACKING_MAP,
  type SeedAccount,
} from "./seed";

export interface MockEdgeCaseFlags {
  simulateQuotaConflict: boolean;
  simulateStockConflict: boolean;
  simulateBiteship502: boolean;
}

export interface MockServerCartLine {
  productVariantId: string;
  quantity: number;
}

export interface MockDatabaseState {
  accounts: SeedAccount[];
  products: Product[];
  banners: EditorialBanner[];
  drops: DropCampaign[];
  addresses: UserAddress[];
  orders: Order[];
  trackingMap: Record<string, TrackingHistoryItem[]>;
  cartsByUserId: Record<string, MockServerCartLine[]>;
  flags: MockEdgeCaseFlags;
}

function createInitialDb(): MockDatabaseState {
  return structuredClone({
    accounts: SEED_ACCOUNTS,
    products: SEED_PRODUCTS,
    banners: SEED_BANNERS,
    drops: SEED_DROPS,
    addresses: SEED_ADDRESSES,
    orders: SEED_ORDERS,
    trackingMap: SEED_TRACKING_MAP,
    cartsByUserId: {
      "usr-cust-001": [
        { productVariantId: "var-001-m", quantity: 1 },
      ],
    },
    flags: {
      simulateQuotaConflict: false,
      simulateStockConflict: false,
      simulateBiteship502: false,
    },
  });
}

let memoryDb: MockDatabaseState | null = null;

export function getMockDb(): MockDatabaseState {
  if (typeof window === "undefined") {
    if (!memoryDb) memoryDb = createInitialDb();
    return memoryDb;
  }

  if (!memoryDb) {
    const stored = readStorageJson<MockDatabaseState | null>(STORAGE_KEYS.MOCK_DB, null);
    memoryDb = stored ? stored : createInitialDb();
    if (!stored) {
      writeStorageJson(STORAGE_KEYS.MOCK_DB, memoryDb);
    }
  }
  return memoryDb;
}

export function saveMockDb(db: MockDatabaseState): void {
  memoryDb = db;
  writeStorageJson(STORAGE_KEYS.MOCK_DB, db);
}

export function resetMockDb(): MockDatabaseState {
  const fresh = createInitialDb();
  saveMockDb(fresh);
  return fresh;
}

export function setMockEdgeCaseFlags(partial: Partial<MockEdgeCaseFlags>): MockEdgeCaseFlags {
  const db = getMockDb();
  db.flags = { ...db.flags, ...partial };
  saveMockDb(db);
  return db.flags;
}

export function getMockEdgeCaseFlags(): MockEdgeCaseFlags {
  return getMockDb().flags;
}

export function delayMock(ms = 180): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function recomputeProductSoldOut(product: Product): Product {
  const totalStock = product.variants.reduce((acc, v) => acc + Math.max(0, v.stockQty), 0);
  return {
    ...product,
    isSoldOut: totalStock <= 0,
  };
}

export function findCurrentMockUser(token: string | null): User | null {
  if (!token) return null;
  const db = getMockDb();
  // Format token mock: "mock-jwt::<userId>::<role>"
  if (token.startsWith("mock-jwt::")) {
    const userId = token.split("::")[1];
    return db.accounts.find((acc) => acc.user.id === userId)?.user ?? null;
  }
  return null;
}
