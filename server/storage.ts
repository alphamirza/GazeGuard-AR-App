import { db } from "./db";
import {
  userSettings,
  subscriptions,
  overlayAssets,
  type UserSettings,
  type Subscription,
  type UpdateSettingsRequest,
  type OverlayAsset,
  type InsertOverlayAsset,
} from "@shared/schema";
import { eq, desc, sql } from "drizzle-orm";

export interface IStorage {
  getUserSettings(userId: string): Promise<UserSettings | undefined>;
  updateUserSettings(userId: string, settings: UpdateSettingsRequest): Promise<UserSettings>;
  createDefaultSettings(userId: string): Promise<UserSettings>;
  getSubscription(userId: string): Promise<Subscription | undefined>;
  createTrialSubscription(userId: string): Promise<Subscription>;
  activateSubscription(userId: string, plan: "monthly" | "yearly"): Promise<Subscription>;
  cancelSubscription(userId: string): Promise<Subscription>;
  getOverlayAsset(cacheKey: string): Promise<OverlayAsset | undefined>;
  createOverlayAsset(values: InsertOverlayAsset): Promise<OverlayAsset>;
  updateOverlayAsset(cacheKey: string, updates: Partial<InsertOverlayAsset>): Promise<OverlayAsset | undefined>;
  incrementOverlayHits(cacheKey: string): Promise<void>;
  listOverlayAssets(limit: number): Promise<OverlayAsset[]>;
  overlayAssetTotals(): Promise<{ ready: number; hits: number }>;
}

export class DatabaseStorage implements IStorage {
  async getUserSettings(userId: string): Promise<UserSettings | undefined> {
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    return settings;
  }

  async createDefaultSettings(userId: string): Promise<UserSettings> {
    const [settings] = await db.insert(userSettings).values({ userId }).returning();
    return settings;
  }

  async updateUserSettings(userId: string, updates: UpdateSettingsRequest): Promise<UserSettings> {
    const existing = await this.getUserSettings(userId);
    if (!existing) {
      const [created] = await db.insert(userSettings).values({ ...updates, userId }).returning();
      return created;
    }

    const [updated] = await db
      .update(userSettings)
      .set(updates)
      .where(eq(userSettings.userId, userId))
      .returning();
    return updated;
  }

  async getSubscription(userId: string): Promise<Subscription | undefined> {
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
    if (!sub) return undefined;

    const now = new Date();
    if (sub.status === "trial" && sub.isActive && now > sub.trialEndDate) {
      const [expired] = await db
        .update(subscriptions)
        .set({ isActive: false, status: "expired" })
        .where(eq(subscriptions.userId, userId))
        .returning();
      return expired;
    }

    if (sub.status === "active" && sub.paidUntil && now > sub.paidUntil) {
      const [expired] = await db
        .update(subscriptions)
        .set({ isActive: false, status: "expired" })
        .where(eq(subscriptions.userId, userId))
        .returning();
      return expired;
    }

    return sub;
  }

  async createTrialSubscription(userId: string): Promise<Subscription> {
    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(startDate.getDate() + 7);

    const [sub] = await db
      .insert(subscriptions)
      .values({
        userId,
        status: "trial",
        plan: "none",
        trialStartDate: startDate,
        trialEndDate: endDate,
        isActive: true,
      })
      .returning();
    return sub;
  }

  async activateSubscription(userId: string, plan: "monthly" | "yearly"): Promise<Subscription> {
    let existing = await this.getSubscription(userId);
    if (!existing) {
      existing = await this.createTrialSubscription(userId);
    }

    const now = new Date();
    const paidUntil = new Date();
    if (plan === "monthly") {
      paidUntil.setMonth(now.getMonth() + 1);
    } else {
      paidUntil.setFullYear(now.getFullYear() + 1);
    }

    const [sub] = await db
      .update(subscriptions)
      .set({
        status: "active",
        plan,
        isActive: true,
        paidUntil,
      })
      .where(eq(subscriptions.userId, userId))
      .returning();
    return sub;
  }

  async cancelSubscription(userId: string): Promise<Subscription> {
    const existing = await this.getSubscription(userId);
    if (!existing) {
      throw new Error("No subscription found");
    }

    const [sub] = await db
      .update(subscriptions)
      .set({
        status: "expired",
        plan: "none",
        isActive: false,
        paidUntil: null,
      })
      .where(eq(subscriptions.userId, userId))
      .returning();
    return sub;
  }

  async getOverlayAsset(cacheKey: string): Promise<OverlayAsset | undefined> {
    const [asset] = await db.select().from(overlayAssets).where(eq(overlayAssets.cacheKey, cacheKey));
    return asset;
  }

  async createOverlayAsset(values: InsertOverlayAsset): Promise<OverlayAsset> {
    const [created] = await db
      .insert(overlayAssets)
      .values(values)
      .onConflictDoNothing({ target: overlayAssets.cacheKey })
      .returning();
    if (created) return created;
    const existing = await this.getOverlayAsset(values.cacheKey);
    return existing!;
  }

  async updateOverlayAsset(
    cacheKey: string,
    updates: Partial<InsertOverlayAsset>,
  ): Promise<OverlayAsset | undefined> {
    const [updated] = await db
      .update(overlayAssets)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(overlayAssets.cacheKey, cacheKey))
      .returning();
    return updated;
  }

  async incrementOverlayHits(cacheKey: string): Promise<void> {
    await db
      .update(overlayAssets)
      .set({ hits: sql`${overlayAssets.hits} + 1` })
      .where(eq(overlayAssets.cacheKey, cacheKey));
  }

  async listOverlayAssets(limit: number): Promise<OverlayAsset[]> {
    return db
      .select()
      .from(overlayAssets)
      .orderBy(desc(overlayAssets.updatedAt))
      .limit(limit);
  }

  async overlayAssetTotals(): Promise<{ ready: number; hits: number }> {
    const [totals] = await db
      .select({
        ready: sql<number>`count(*) filter (where ${overlayAssets.status} = 'ready')`,
        hits: sql<number>`coalesce(sum(${overlayAssets.hits}), 0)`,
      })
      .from(overlayAssets);
    return {
      ready: Number(totals?.ready ?? 0),
      hits: Number(totals?.hits ?? 0),
    };
  }
}

export const storage = new DatabaseStorage();
