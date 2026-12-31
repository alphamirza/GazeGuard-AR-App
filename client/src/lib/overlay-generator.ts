// Client-side generative overlay manager.
//
// Implements the GazeGuard generation policy:
//   • never per frame — one request per person, per style, per pose bucket;
//   • a new person with an uncovered head gets a draft overlay straight away;
//   • a high-quality, pose-matched clip is requested only once the gaze lingers
//     on that person (or the user taps Enhance);
//   • everything is served from the shared cache afterwards.
//
// While an asset is being generated the procedural renderer keeps drawing, so
// the AR view never drops a frame waiting for the model.

import {
  buildOverlaySignature,
  normalizePalette,
  overlayCacheKey,
  type OverlayAssetDTO,
  type OverlayMetrics,
  type OverlayQuality,
  type OverlaySignature,
  type OverlayStyleId,
} from '@shared/overlay';
import { api } from '@shared/routes';
import { createHandle, type GeneratedHandle } from './generated-assets';

/** Below this exposed hair/skin ratio the head already looks covered. */
export const EXPOSURE_THRESHOLD = 0.18;
const POLL_INTERVAL_MS = 1500;
const MAX_POLLS = 24;
const TRACK_TTL_MS = 15000;

export interface GeneratorSettings {
  enabled: boolean;
  style: OverlayStyleId;
  lingerMs: number;
}

export interface GeneratorSnapshot {
  provider: 'wan' | 'studio';
  configured: boolean;
  ready: number;
  generating: number;
  hits: number;
  lastEvent: string | null;
}

interface TrackState {
  style: OverlayStyleId;
  palette: string;
  draftKey: string | null;
  hqKey: string | null;
  signature: OverlaySignature | null;
  handle: GeneratedHandle | null;
  centeredSince: number | null;
  hqRequested: boolean;
  exposure: number;
  seenAt: number;
}

export interface ObserveInput {
  trackId: number;
  metrics: OverlayMetrics;
  /** Quantised clothing palette for this person. */
  palette: string;
  /** True when the person is near the centre of the field of view (i.e. looked at). */
  gaze: boolean;
  now: number;
}

export class OverlayGenerator {
  private settings: GeneratorSettings;
  private tracks = new Map<number, TrackState>();
  private handles = new Map<string, GeneratedHandle>();
  private pending = new Set<string>();
  private pollTimers = new Map<string, number>();
  private snapshotState: GeneratorSnapshot = {
    provider: 'studio',
    configured: false,
    ready: 0,
    generating: 0,
    hits: 0,
    lastEvent: null,
  };

  constructor(settings: GeneratorSettings) {
    this.settings = settings;
    void this.refreshLibrary();
  }

  updateSettings(settings: GeneratorSettings): void {
    this.settings = settings;
  }

  snapshot(): GeneratorSnapshot {
    return { ...this.snapshotState };
  }

  /** The overlay to draw for this person, if a generated asset is ready. */
  handleFor(trackId: number): GeneratedHandle | null {
    const handle = this.tracks.get(trackId)?.handle;
    return handle?.ready ? handle : null;
  }

  /** Manual "Enhance" tap: request the pose-matched HQ clip for this person. */
  enhance(trackId: number): boolean {
    const state = this.tracks.get(trackId);
    if (!state || !state.signature) return false;
    this.requestHq(state, state.signature);
    return true;
  }

  prune(activeTrackIds: Set<number>, now: number): void {
    this.tracks.forEach((state, id) => {
      if (!activeTrackIds.has(id) && now - state.seenAt > TRACK_TTL_MS) {
        this.tracks.delete(id);
      }
    });
  }

  observe({ trackId, metrics, palette: rawPalette, gaze, now }: ObserveInput): void {
    const style = this.settings.style;
    const palette = normalizePalette(rawPalette);
    let state = this.tracks.get(trackId);

    if (!state || state.style !== style || state.palette !== palette) {
      state = {
        style,
        palette,
        draftKey: null,
        hqKey: null,
        signature: null,
        handle: null,
        centeredSince: null,
        hqRequested: false,
        exposure: metrics.exposureRatio,
        seenAt: now,
      };
      this.tracks.set(trackId, state);
    }

    state.seenAt = now;
    state.exposure = metrics.exposureRatio;
    state.centeredSince = gaze ? state.centeredSince ?? now : null;

    if (!this.settings.enabled) {
      state.draftKey = null;
      state.hqKey = null;
      state.handle = null;
      return;
    }

    const signature = buildOverlaySignature(metrics);

    // [2] New exposed head enters view → one background generation request.
    if (!state.draftKey && metrics.exposureRatio >= EXPOSURE_THRESHOLD) {
      state.signature = signature;
      state.draftKey = overlayCacheKey(style, palette, 'draft', signature);
      this.request(state.draftKey, 'draft', style, palette, signature);
    }

    // [2b] Gaze lingers → pose-matched high-quality clip.
    const lingering =
      state.centeredSince !== null && now - state.centeredSince >= this.settings.lingerMs;
    if (state.draftKey && !state.hqRequested && lingering) {
      state.signature = signature;
      this.requestHq(state, signature);
    }

    // [4] Replay from cache as soon as an asset lands.
    const hqHandle = state.hqKey ? this.handles.get(state.hqKey) : undefined;
    const draftHandle = state.draftKey ? this.handles.get(state.draftKey) : undefined;
    const next = hqHandle?.ready ? hqHandle : draftHandle?.ready ? draftHandle : null;
    if (next) state.handle = next;
  }

  private requestHq(state: TrackState, signature: OverlaySignature): void {
    const key = overlayCacheKey(state.style, state.palette, 'hq', signature);
    if (state.hqRequested && state.hqKey === key) return;
    state.hqRequested = true;
    state.hqKey = key;
    this.request(key, 'hq', state.style, state.palette, signature);
  }

  private request(
    key: string,
    quality: OverlayQuality,
    style: OverlayStyleId,
    palette: string,
    signature: OverlaySignature,
  ): void {
    if (this.handles.has(key) || this.pending.has(key)) return;
    this.pending.add(key);
    this.snapshotState.generating = this.pending.size;

    fetch(api.overlay.generate.path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ style, palette, quality, signature }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as OverlayAssetDTO;
      })
      .then((asset) => {
        if (!asset) return;
        this.apply(asset, 0);
      })
      .catch(() => undefined)
      .finally(() => {
        this.pending.delete(key);
        this.snapshotState.generating = this.pending.size;
      });
  }

  private apply(asset: OverlayAssetDTO, attempt: number): void {
    if (asset.status === 'failed') {
      this.snapshotState.lastEvent = 'generation failed';
      return;
    }

    if (asset.asset) {
      const existing = this.handles.get(asset.cacheKey);
      if (!existing || existing.version !== asset.version) {
        this.handles.set(asset.cacheKey, createHandle(asset));
      }
    }

    const stillWorking = asset.status === 'generating' || asset.upgradePending;
    if (stillWorking && attempt < MAX_POLLS && !this.pollTimers.has(asset.cacheKey)) {
      const timer = window.setTimeout(() => {
        this.pollTimers.delete(asset.cacheKey);
        void this.poll(asset.cacheKey, attempt + 1);
      }, POLL_INTERVAL_MS);
      this.pollTimers.set(asset.cacheKey, timer);
    }

    if (asset.status === 'ready' && !asset.upgradePending) {
      this.snapshotState.ready = this.handles.size;
      this.snapshotState.hits += 1;
      this.snapshotState.lastEvent =
        asset.provider === 'wan' ? 'Wan clip cached' : 'studio sprite cached';
    }
  }

  private async poll(key: string, attempt: number): Promise<void> {
    try {
      const res = await fetch(
        api.overlay.asset.path.replace(':cacheKey', encodeURIComponent(key)),
        { credentials: 'include' },
      );
      if (!res.ok) return;
      this.apply((await res.json()) as OverlayAssetDTO, attempt);
    } catch {
      // Transient network hiccup: the next poll or the next request retries.
    }
  }

  private async refreshLibrary(): Promise<void> {
    try {
      const res = await fetch(api.overlay.library.path, { credentials: 'include' });
      if (!res.ok) return;
      const library = await res.json();
      this.snapshotState.provider = library.provider.provider;
      this.snapshotState.configured = library.provider.configured;
      this.snapshotState.ready = library.totals.ready;
      this.snapshotState.hits = library.totals.hits;
    } catch {
      // Keep the studio defaults.
    }
  }
}
