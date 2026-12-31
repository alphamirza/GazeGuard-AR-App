import { z } from 'zod';
import { insertUserSettingsSchema, userSettings, subscriptions } from './schema';
import { OVERLAY_QUALITIES, OVERLAY_STYLE_IDS, PALETTE_PATTERN } from './overlay';

// ============================================
// GENERATIVE OVERLAY CONTRACT
// ============================================
export const overlaySignatureSchema = z.object({
  tilt: z.number().min(-45).max(45),
  yaw: z.number().min(-2).max(2),
  pitch: z.number().min(-2).max(2),
  width: z.number().min(0).max(600),
  shoulder: z.number().min(-90).max(90),
  exposure: z.number().min(0).max(1),
});

export const overlayRequestSchema = z.object({
  style: z.enum(OVERLAY_STYLE_IDS),
  palette: z.string().regex(PALETTE_PATTERN),
  quality: z.enum(OVERLAY_QUALITIES),
  signature: overlaySignatureSchema,
});

export type OverlayRequestInput = z.infer<typeof overlayRequestSchema>;

export const overlayAssetSchema = z.object({
  cacheKey: z.string(),
  style: z.enum(OVERLAY_STYLE_IDS),
  palette: z.string(),
  quality: z.enum(OVERLAY_QUALITIES),
  status: z.enum(['generating', 'ready', 'failed']),
  provider: z.string(),
  kind: z.enum(['sprite', 'video']),
  asset: z.string(),
  matte: z.enum(['chroma']).nullable(),
  upgradePending: z.boolean(),
  hits: z.number(),
  version: z.number(),
});

export const overlayLibrarySchema = z.object({
  provider: z.object({
    provider: z.enum(['wan', 'studio']),
    model: z.string(),
    configured: z.boolean(),
    privacy: z.string(),
  }),
  totals: z.object({ ready: z.number(), hits: z.number() }),
  assets: z.array(overlayAssetSchema),
});

export type OverlayLibrary = z.infer<typeof overlayLibrarySchema>;

// ============================================
// SHARED ERROR SCHEMAS
// ============================================
export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  notFound: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
  unauthorized: z.object({
    message: z.string(),
  }),
};

// ============================================
// API CONTRACT
// ============================================
export const api = {
  settings: {
    get: {
      method: 'GET' as const,
      path: '/api/settings',
      responses: {
        200: z.custom<typeof userSettings.$inferSelect>(),
        404: errorSchemas.notFound,
        401: errorSchemas.unauthorized,
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/settings',
      input: insertUserSettingsSchema.partial(),
      responses: {
        200: z.custom<typeof userSettings.$inferSelect>(),
        401: errorSchemas.unauthorized,
      },
    },
  },
  subscription: {
    get: {
      method: 'GET' as const,
      path: '/api/subscription',
      responses: {
        200: z.custom<typeof subscriptions.$inferSelect>(),
        401: errorSchemas.unauthorized,
      },
    },
  },
  overlay: {
    generate: {
      method: 'POST' as const,
      path: '/api/overlay/generate',
      input: overlayRequestSchema,
      responses: {
        200: overlayAssetSchema,
        401: errorSchemas.unauthorized,
      },
    },
    asset: {
      method: 'GET' as const,
      path: '/api/overlay/assets/:cacheKey',
      responses: {
        200: overlayAssetSchema,
        404: errorSchemas.notFound,
        401: errorSchemas.unauthorized,
      },
    },
    library: {
      method: 'GET' as const,
      path: '/api/overlay/library',
      responses: {
        200: overlayLibrarySchema,
        401: errorSchemas.unauthorized,
      },
    },
  },
};

// ============================================
// HELPERS
// ============================================
export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}

// ============================================
// TYPES
// ============================================
export type UpdateSettingsInput = z.infer<typeof api.settings.update.input>;
