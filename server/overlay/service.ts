// Generative overlay service.
//
// Cache-first pipeline:
//   1. key = style | palette | quality | pose signature
//   2. cache hit  → return the stored asset (no generation at all)
//   3. cache miss → render the local studio sprite immediately, store it, then
//                   (for high-quality requests, when a key is configured) hand
//                   the pose signature to Wan 2.2 in the background and swap
//                   the row to the generated clip when it lands.

import {
  normalizePalette,
  overlayCacheKey,
  type OverlayAssetDTO,
  type OverlayAssetStatus,
  type OverlayAssetKind,
  type OverlayQuality,
  type OverlaySignature,
  type OverlayStyleId,
} from "@shared/overlay";
import type { OverlayAsset } from "@shared/schema";
import { storage } from "../storage";
import { generateStudioSprite } from "./studio";
import { generateWanOverlay, wanConfigured, wanModel } from "./wan";

const STALE_GENERATING_MS = 4 * 60 * 1000;
const inFlight = new Set<string>();

export interface OverlayRequest {
  style: OverlayStyleId;
  palette: string;
  quality: OverlayQuality;
  signature: OverlaySignature;
}

export function overlayProviderInfo(): {
  provider: "wan" | "studio";
  model: string;
  configured: boolean;
  privacy: string;
} {
  return {
    provider: wanConfigured() ? "wan" : "studio",
    model: wanConfigured() ? wanModel() : "gaze-studio-local",
    configured: wanConfigured(),
    privacy: "Only quantised pose numbers leave the device — never camera frames.",
  };
}

function toDTO(row: OverlayAsset): OverlayAssetDTO {
  return {
    cacheKey: row.cacheKey,
    style: row.style as OverlayStyleId,
    palette: row.palette,
    quality: row.quality as OverlayQuality,
    status: row.status as OverlayAssetStatus,
    provider: row.provider,
    kind: row.kind as OverlayAssetKind,
    asset: row.asset,
    matte: (row.matte as "chroma" | null) ?? null,
    upgradePending: row.upgradePending,
    hits: row.hits,
    version: (row.updatedAt ?? row.createdAt ?? new Date()).getTime(),
  };
}

async function runJob(key: string, request: OverlayRequest): Promise<void> {
  try {
    const sprite = generateStudioSprite({
      style: request.style,
      palette: request.palette,
      quality: request.quality,
      signature: request.signature,
    });

    await storage.updateOverlayAsset(key, {
      status: "ready",
      provider: "studio",
      kind: "sprite",
      asset: sprite,
      matte: null,
      upgradePending: request.quality === "hq" && wanConfigured(),
    });

    if (request.quality !== "hq" || !wanConfigured()) return;

    const video = await generateWanOverlay(request);
    if (video) {
      await storage.updateOverlayAsset(key, {
        provider: "wan",
        kind: "video",
        asset: video.videoUrl,
        matte: "chroma",
        upgradePending: false,
      });
    } else {
      await storage.updateOverlayAsset(key, { upgradePending: false });
    }
  } catch (err) {
    console.error("[overlay] generation failed for", key, err instanceof Error ? err.message : err);
    await storage.updateOverlayAsset(key, { status: "failed", upgradePending: false }).catch(() => undefined);
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Returns the cached overlay for this pose, or starts generating it.
 * Never blocks on the cloud model: the caller polls `readOverlay` (or re-requests)
 * while `status === "generating"` or `upgradePending` is true.
 */
export async function requestOverlay(request: OverlayRequest): Promise<OverlayAssetDTO> {
  const palette = normalizePalette(request.palette);
  const key = overlayCacheKey(request.style, palette, request.quality, request.signature);
  const existing = await storage.getOverlayAsset(key);
  const now = Date.now();

  if (existing) {
    const isStale =
      existing.status === "generating" &&
      now - (existing.updatedAt ?? existing.createdAt ?? new Date(0)).getTime() > STALE_GENERATING_MS;

    if (existing.status === "ready") {
      if (existing.upgradePending) return toDTO(existing);
      await storage.incrementOverlayHits(key);
      return { ...toDTO(existing), hits: existing.hits + 1 };
    }
    if (existing.status === "generating" && !isStale) return toDTO(existing);
  }

  const row = existing
    ? (await storage.updateOverlayAsset(key, {
        status: "generating",
        upgradePending: false,
        palette,
      }))!
    : await storage.createOverlayAsset({
        cacheKey: key,
        style: request.style,
        palette,
        quality: request.quality,
        signature: request.signature,
        status: "generating",
        provider: "studio",
        kind: "sprite",
        asset: "",
      });

  if (!inFlight.has(key)) {
    inFlight.add(key);
    void runJob(key, { ...request, palette });
  }

  return toDTO({ ...row, status: "generating", asset: row.asset ?? "" });
}

export async function readOverlay(cacheKey: string): Promise<OverlayAssetDTO | null> {
  const row = await storage.getOverlayAsset(cacheKey);
  return row ? toDTO(row) : null;
}

export async function listOverlays(limit = 24): Promise<{
  provider: ReturnType<typeof overlayProviderInfo>;
  totals: { ready: number; hits: number };
  assets: OverlayAssetDTO[];
}> {
  const [assets, totals] = await Promise.all([
    storage.listOverlayAssets(limit),
    storage.overlayAssetTotals(),
  ]);
  return {
    provider: overlayProviderInfo(),
    totals,
    assets: assets.filter((row) => row.status === "ready").map(toDTO),
  };
}
