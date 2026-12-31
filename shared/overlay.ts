// Shared contract for generative modest-styling overlays.
//
// The device only ever sends a *pose signature*: a handful of quantised numbers
// derived from on-device keypoints (head tilt, yaw, pitch, scale, shoulder slope
// and a coarse exposed-hair/skin ratio). No pixels, frames, images or identities
// leave the device, which keeps the pipeline privacy-preserving even when a
// cloud video model is used.

export const OVERLAY_STYLE_IDS = [
  'hijab',
  'shayla',
  'khimar',
  'niqab',
  'al-amira',
  'turban',
  'privacy-mask',
  'loose-fit',
] as const;

export type OverlayStyleId = (typeof OVERLAY_STYLE_IDS)[number];

export const OVERLAY_QUALITIES = ['draft', 'hq'] as const;
export type OverlayQuality = (typeof OVERLAY_QUALITIES)[number];

export const OVERLAY_ASSET_KINDS = ['sprite', 'video'] as const;
export type OverlayAssetKind = (typeof OVERLAY_ASSET_KINDS)[number];

export const OVERLAY_ASSET_STATUSES = ['generating', 'ready', 'failed'] as const;
export type OverlayAssetStatus = (typeof OVERLAY_ASSET_STATUSES)[number];

/** Quantised description of a head pose. Identical signatures share one cached overlay. */
export interface OverlaySignature {
  tilt: number;
  yaw: number;
  pitch: number;
  width: number;
  shoulder: number;
  exposure: number;
}

export interface OverlayMetrics {
  /** Head roll in degrees, from the eye line. */
  tiltDeg: number;
  /** Nose offset from the ear midpoint, normalised by head width. */
  yawRatio: number;
  /** Nose height above the eye midpoint, normalised by head width. */
  pitchRatio: number;
  /** Ear-to-ear distance in source pixels. */
  headWidthPx: number;
  /** Shoulder line slope in degrees. */
  shoulderSlopeDeg: number;
  /** Coarse 0..1 estimate of exposed hair/skin in the head band. */
  exposureRatio: number;
}

export interface PosePoint {
  name?: string;
  x: number;
  y: number;
  score?: number;
}

export interface OverlayAssetDTO {
  cacheKey: string;
  style: OverlayStyleId;
  palette: string;
  quality: OverlayQuality;
  status: OverlayAssetStatus;
  provider: string;
  kind: OverlayAssetKind;
  /** Sprite: a self-contained data URL. Video: a remote media URL. */
  asset: string;
  matte: 'chroma' | null;
  upgradePending: boolean;
  hits: number;
  version: number;
}

const MIN_KEYPOINT_SCORE = 0.3;

function kp(points: ReadonlyArray<PosePoint>, name: string): PosePoint | undefined {
  return points.find((p) => p.name === name && (p.score ?? 0) >= MIN_KEYPOINT_SCORE);
}

function dist(a: PosePoint, b: PosePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Derives the raw pose metrics the signature is built from. */
export function overlayMetricsFromKeypoints(
  points: ReadonlyArray<PosePoint>,
  frameWidth: number,
  exposureRatio = 0,
): OverlayMetrics {
  const nose = kp(points, 'nose');
  const le = kp(points, 'left_ear');
  const re = kp(points, 'right_ear');
  const lEye = kp(points, 'left_eye');
  const rEye = kp(points, 'right_eye');
  const lShoulder = kp(points, 'left_shoulder');
  const rShoulder = kp(points, 'right_shoulder');

  let headWidthPx = 0;
  if (le && re) headWidthPx = dist(le, re);
  else if (lEye && rEye) headWidthPx = dist(lEye, rEye) * 2.8;
  if (headWidthPx < 1) headWidthPx = Math.max(1, frameWidth * 0.06);

  const eyeMid = lEye && rEye
    ? { x: (lEye.x + rEye.x) / 2, y: (lEye.y + rEye.y) / 2 }
    : nose
      ? { x: nose.x, y: nose.y - headWidthPx * 0.18 }
      : { x: 0, y: 0 };
  const earMid = le && re
    ? { x: (le.x + re.x) / 2, y: (le.y + re.y) / 2 }
    : eyeMid;

  const tiltDeg = lEye && rEye
    ? (Math.atan2(rEye.y - lEye.y, rEye.x - lEye.x) * 180) / Math.PI
    : 0;

  const shoulderSlopeDeg = lShoulder && rShoulder
    ? (Math.atan2(rShoulder.y - lShoulder.y, rShoulder.x - lShoulder.x) * 180) / Math.PI
    : 0;

  return {
    tiltDeg,
    yawRatio: nose ? (nose.x - earMid.x) / headWidthPx : 0,
    pitchRatio: nose ? (nose.y - eyeMid.y) / headWidthPx : 0,
    headWidthPx,
    shoulderSlopeDeg,
    exposureRatio,
  };
}

function bucket(value: number, step: number, min: number, max: number): number {
  const snapped = Math.round(value / step) * step;
  return Math.min(max, Math.max(min, snapped));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Collapses continuous metrics into a small, shared cache space. */
export function buildOverlaySignature(metrics: OverlayMetrics): OverlaySignature {
  return {
    tilt: round2(bucket(metrics.tiltDeg, 6, -18, 18)),
    yaw: round2(bucket(metrics.yawRatio, 0.12, -0.36, 0.36)),
    pitch: round2(bucket(metrics.pitchRatio, 0.1, -0.1, 0.4)),
    width: bucket(metrics.headWidthPx, 8, 24, 200),
    shoulder: round2(bucket(metrics.shoulderSlopeDeg, 10, -30, 30)),
    exposure: round2(bucket(metrics.exposureRatio, 0.25, 0, 1)),
  };
}

export const PALETTE_PATTERN = /^#[0-9a-f]{6}$/i;

export function normalizePalette(input: string | null | undefined): string {
  return input && PALETTE_PATTERN.test(input) ? input.toLowerCase() : '#508271';
}

export function rgbToHex(rgb: [number, number, number]): string {
  const part = (n: number) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, '0');
  return `#${part(rgb[0])}${part(rgb[1])}${part(rgb[2])}`;
}

/**
 * Collapses a sampled clothing colour into a coarse palette bucket, so tiny
 * frame-to-frame colour drift does not invalidate the overlay cache.
 */
export function quantizePalette(rgb: [number, number, number], step = 24): string {
  const snap = (n: number) => Math.min(240, Math.max(step, Math.round(n / step) * step));
  return rgbToHex([snap(rgb[0]), snap(rgb[1]), snap(rgb[2])]);
}

/** Stable key for the overlay cache. Same key ⇒ same generated asset. */
export function overlayCacheKey(
  style: string,
  palette: string,
  quality: OverlayQuality,
  signature: OverlaySignature,
): string {
  return [
    style,
    normalizePalette(palette),
    quality,
    signature.tilt.toFixed(2),
    signature.yaw.toFixed(2),
    signature.pitch.toFixed(2),
    signature.width,
    signature.shoulder.toFixed(2),
    signature.exposure.toFixed(2),
  ].join('|');
}

/** Cheap deterministic hash used to vary generated fabric details per key. */
export function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
