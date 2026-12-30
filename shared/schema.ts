import { pgTable, text, serial, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { users } from "./models/auth";
import { relations } from "drizzle-orm";

export * from "./models/auth";

// === TABLE DEFINITIONS ===

export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  status: text("status").notNull().default("trial"),
  plan: text("plan").default("none"),
  trialStartDate: timestamp("trial_start_date").defaultNow(),
  trialEndDate: timestamp("trial_end_date").notNull(),
  paidUntil: timestamp("paid_until"),
  isActive: boolean("is_active").default(true),
});

export const userSettings = pgTable("user_settings", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  modestyLevel: text("modesty_level").default("medium"), // low, medium, high
  overlayStyle: text("overlay_style").default("hijab"), // hijab, niqab, loose-fit
  sensitivity: integer("sensitivity").default(50), // 0-100
  showDebug: boolean("show_debug").default(false),
});

// === RELATIONS ===

export const usersRelations = relations(users, ({ one }) => ({
  subscription: one(subscriptions, {
    fields: [users.id],
    references: [subscriptions.userId],
  }),
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
}));

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
  user: one(users, {
    fields: [userSettings.userId],
    references: [users.id],
  }),
}));

// === ZOD SCHEMAS ===

export const insertSubscriptionSchema = createInsertSchema(subscriptions).omit({ id: true, userId: true, trialStartDate: true, trialEndDate: true });
export const insertUserSettingsSchema = createInsertSchema(userSettings).omit({ id: true, userId: true });

// === EXPLICIT TYPES ===

export type Subscription = typeof subscriptions.$inferSelect;
export type UserSettings = typeof userSettings.$inferSelect;

export type UpdateSettingsRequest = Partial<z.infer<typeof insertUserSettingsSchema>>;
export type SettingsResponse = UserSettings;
export type SubscriptionResponse = Subscription;

