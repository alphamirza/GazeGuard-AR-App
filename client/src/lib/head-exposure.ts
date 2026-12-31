// Lightweight on-device "segmentation" of the head band.
//
// We never try to infer gender, religion or identity. We only estimate whether
// the band between the eyebrows and the crown looks like exposed hair/skin
// rather than fabric, so the expensive generative step is spent on the people
// who actually need an overlay. Everything runs on pixels already in the page;
// nothing is uploaded.

import type { Keypoint } from './pose-detector';

const MIN_SCORE = 0.3;
const SAMPLE_W = 64;
const SAMPLE_H = 48;
const EXPOSURE_GAIN = 1.6;

function kp(keypoints: Keypoint[], name: string): Keypoint | undefined {
  return keypoints.find((k) => k.name === name && (k.score ?? 0) >= MIN_SCORE);
}

function dist(a: Keypoint, b: Keypoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Ratio (0..1) of pixels in the head band that look like hair or skin.
 * Pure so it can be unit tested without a camera.
 */
export function measureHeadExposure(data: Uint8ClampedArray, pixelCount: number): number {
  if (pixelCount <= 0) return 0;
  let exposed = 0;
  for (let i = 0; i < pixelCount * 4; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;

    const skin = r > 70 && r > g && g >= b * 0.72 && r - g > 8 && luma > 45 && saturation > 0.12 && saturation < 0.62;
    const hair = luma < 78 && saturation < 0.55 && Math.abs(r - b) < 60;

    if (skin || hair) exposed++;
  }
  return Math.min(1, (exposed / pixelCount) * EXPOSURE_GAIN);
}

/** Samples the crown/forehead band above the eyebrows. Returns 0 when no head is visible. */
export function sampleHeadExposure(
  video: HTMLVideoElement,
  keypoints: Keypoint[],
  canvas: HTMLCanvasElement,
): number {
  const nose = kp(keypoints, 'nose');
  const leftEar = kp(keypoints, 'left_ear');
  const rightEar = kp(keypoints, 'right_ear');
  const leftEye = kp(keypoints, 'left_eye');
  const rightEye = kp(keypoints, 'right_eye');
  if (!nose || (!leftEye && !rightEye && !(leftEar && rightEar))) return 0;

  const headWidth = leftEar && rightEar
    ? dist(leftEar, rightEar)
    : leftEye && rightEye
      ? dist(leftEye, rightEye) * 2.8
      : 0;
  if (headWidth < 12) return 0;

  const centerX = leftEar && rightEar ? (leftEar.x + rightEar.x) / 2 : nose.x;
  const eyeY = leftEye && rightEye
    ? (leftEye.y + rightEye.y) / 2
    : nose.y - headWidth * 0.18;

  const boxW = headWidth * 1.1;
  const boxH = headWidth * 0.95;
  const sx = Math.max(0, Math.round(centerX - boxW / 2));
  const sy = Math.max(0, Math.round(eyeY - headWidth * 1.02));
  const sw = Math.min(video.videoWidth - sx, Math.round(boxW));
  const sh = Math.min(video.videoHeight - sy, Math.round(boxH));
  if (sw < 8 || sh < 8) return 0;

  if (canvas.width !== SAMPLE_W || canvas.height !== SAMPLE_H) {
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;

  try {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, SAMPLE_W, SAMPLE_H);
    const image = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
    return measureHeadExposure(image.data, SAMPLE_W * SAMPLE_H);
  } catch {
    return 0;
  }
}
