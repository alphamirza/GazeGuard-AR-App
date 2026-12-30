import { db } from "./db";
import {
  userSettings,
  subscriptions,
  type UserSettings,
  type Subscription,
  type UpdateSettingsRequest,
} from "@shared/schema";
import { eq } from "drizzle-orm";

export interface IStorage {
  getUserSettings(userId: string): Promise<UserSettings | undefined>;
  updateUserSettings(userId: string, settings: UpdateSettingsRequest): Promise<UserSettings>;
  createDefaultSettings(userId: string): Promise<UserSettings>;
  getSubscription(userId: string): Promise<Subscription | undefined>;
  createTrialSubscription(userId: string): Promise<Subscription>;
  activateSubscription(userId: string, plan: "monthly" | "yearly"): Promise<Subscription>;
  cancelSubscription(userId: string): Promise<Subscription>;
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
}

export const storage = new DatabaseStorage();
