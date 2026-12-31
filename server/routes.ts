import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api, overlayRequestSchema } from "@shared/routes";
import { z } from "zod";
import bcrypt from "bcrypt";
import { setupAuth, registerAuthRoutes, isAuthenticated } from "./replit_integrations/auth";
import { authStorage } from "./replit_integrations/auth/storage";
import { listOverlays, readOverlay, requestOverlay } from "./overlay/service";

const SALT_ROUNDS = 12;

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  await setupAuth(app);
  registerAuthRoutes(app);

  // === SETTINGS ===
  app.get(api.settings.get.path, isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    let settings = await storage.getUserSettings(userId);
    if (!settings) {
      settings = await storage.createDefaultSettings(userId);
    }
    res.json(settings);
  });

  app.patch(api.settings.update.path, isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    try {
      const input = api.settings.update.input.parse(req.body);
      const settings = await storage.updateUserSettings(userId, input);
      res.json(settings);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      throw err;
    }
  });

  // === SUBSCRIPTION ===
  app.get(api.subscription.get.path, isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    let sub = await storage.getSubscription(userId);
    if (!sub) {
      sub = await storage.createTrialSubscription(userId);
    }
    res.json(sub);
  });

  app.post("/api/subscription/activate", isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    try {
      const { plan } = z.object({ plan: z.enum(["monthly", "yearly"]) }).parse(req.body);
      const sub = await storage.activateSubscription(userId, plan);
      res.json(sub);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("Subscription activation error:", err);
      res.status(500).json({ message: "Failed to activate subscription" });
    }
  });

  app.post("/api/subscription/cancel", isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    try {
      const sub = await storage.cancelSubscription(userId);
      res.json(sub);
    } catch (err) {
      console.error("Subscription cancel error:", err);
      res.status(500).json({ message: "Failed to cancel subscription" });
    }
  });

  // === GENERATIVE OVERLAYS ===
  // Cache-first: the same pose signature + style + palette is generated once and
  // replayed instantly afterwards. Only quantised pose numbers are accepted.
  app.post(api.overlay.generate.path, isAuthenticated, async (req: any, res) => {
    try {
      const input = overlayRequestSchema.parse(req.body);
      const asset = await requestOverlay(input);
      res.json(asset);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("Overlay generation error:", err);
      res.status(500).json({ message: "Failed to prepare overlay" });
    }
  });

  app.get(api.overlay.asset.path, isAuthenticated, async (req: any, res) => {
    const asset = await readOverlay(req.params.cacheKey);
    if (!asset) return res.status(404).json({ message: "Overlay not found" });
    res.json(asset);
  });

  app.get(api.overlay.library.path, isAuthenticated, async (_req: any, res) => {
    res.json(await listOverlays(24));
  });

  // === PROFILE ===
  app.patch("/api/auth/profile", isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    try {
      const input = z.object({
        firstName: z.string().min(1).optional(),
        lastName: z.string().optional(),
      }).parse(req.body);
      const user = await authStorage.updateProfile(userId, input);
      const { password: _, ...safeUser } = user;
      res.json(safeUser);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("Profile update error:", err);
      res.status(500).json({ message: "Failed to update profile" });
    }
  });

  app.post("/api/auth/change-password", isAuthenticated, async (req: any, res) => {
    const userId = req.userId;
    try {
      const { currentPassword, newPassword } = z.object({
        currentPassword: z.string().min(1, "Current password is required"),
        newPassword: z.string().min(6, "New password must be at least 6 characters"),
      }).parse(req.body);

      const user = await authStorage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const isValid = await bcrypt.compare(currentPassword, user.password);
      if (!isValid) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }

      const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
      await authStorage.updatePassword(userId, hashedPassword);
      res.json({ message: "Password updated successfully" });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("Password change error:", err);
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  return httpServer;
}
