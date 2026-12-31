// Loads generated overlay assets (sprite data URLs or cloud video clips) and
// keeps them ready to blit onto the AR canvas.

import type { OverlayAssetDTO } from '@shared/overlay';

export interface GeneratedHandle {
  key: string;
  kind: 'sprite' | 'video';
  version: number;
  matte: 'chroma' | null;
  source: CanvasImageSource | null;
  ready: boolean;
  keyed: HTMLCanvasElement | null;
  keyedAt: number;
}

const KEY_W = 240;
const KEY_H = 260;

function createSpriteHandle(asset: OverlayAssetDTO): GeneratedHandle {
  const handle: GeneratedHandle = {
    key: asset.cacheKey,
    kind: 'sprite',
    version: asset.version,
    matte: null,
    source: null,
    ready: false,
    keyed: null,
    keyedAt: 0,
  };
  const image = new Image();
  image.decoding = 'async';
  image.onload = () => {
    handle.source = image;
    handle.ready = true;
  };
  image.src = asset.asset;
  return handle;
}

function createVideoHandle(asset: OverlayAssetDTO): GeneratedHandle {
  const handle: GeneratedHandle = {
    key: asset.cacheKey,
    kind: 'video',
    version: asset.version,
    matte: asset.matte,
    source: null,
    ready: false,
    keyed: null,
    keyedAt: 0,
  };
  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  video.addEventListener('loadeddata', () => {
    handle.source = video;
    handle.ready = true;
    void video.play().catch(() => undefined);
  });
  video.src = asset.asset;
  return handle;
}

export function createHandle(asset: OverlayAssetDTO): GeneratedHandle {
  return asset.kind === 'video' ? createVideoHandle(asset) : createSpriteHandle(asset);
}

/**
 * Chroma-keys a video frame onto a transparent canvas so the garment can be
 * composited over the camera feed. Re-keyed at most 20x/second.
 */
export function keyedVideoFrame(handle: GeneratedHandle, now: number): CanvasImageSource | null {
  if (handle.kind !== 'video' || !handle.ready || !handle.source) return null;
  const video = handle.source as HTMLVideoElement;
  if (video.readyState < 2) return null;
  if (handle.keyed && now - handle.keyedAt < 50) return handle.keyed;

  const canvas = handle.keyed ?? document.createElement('canvas');
  canvas.width = KEY_W;
  canvas.height = KEY_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, KEY_W, KEY_H);
  ctx.drawImage(video, 0, 0, KEY_W, KEY_H);
  const frame = ctx.getImageData(0, 0, KEY_W, KEY_H);
  const data = frame.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const greenish = g - Math.max(r, b);
    if (greenish > 28) {
      data[i + 3] = 0;
    } else if (greenish > 10) {
      data[i + 3] = Math.round(data[i + 3] * (1 - (greenish - 10) / 18));
    }
  }
  ctx.putImageData(frame, 0, 0);

  handle.keyed = canvas;
  handle.keyedAt = now;
  return canvas;
}
