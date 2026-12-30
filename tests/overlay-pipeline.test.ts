// Focused checks for the generative overlay pipeline's pure logic.
// Run with: node --import tsx --test tests/*.test.ts

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildOverlaySignature,
  overlayCacheKey,
  overlayMetricsFromKeypoints,
  quantizePalette,
  type OverlaySignature,
} from '../shared/overlay.ts';
import { generateStudioSprite } from '../server/overlay/studio.ts';
import { measureHeadExposure } from '../client/src/lib/head-exposure.ts';

const keypoints = [
  { name: 'nose', x: 100, y: 110, score: 0.9 },
  { name: 'left_eye', x: 84, y: 100, score: 0.9 },
  { name: 'right_eye', x: 116, y: 104, score: 0.9 },
  { name: 'left_ear', x: 70, y: 104, score: 0.9 },
  { name: 'right_ear', x: 130, y: 104, score: 0.9 },
  { name: 'left_shoulder', x: 62, y: 190, score: 0.9 },
  { name: 'right_shoulder', x: 138, y: 196, score: 0.9 },
];

const signature: OverlaySignature = {
  tilt: 6,
  yaw: 0,
  pitch: 0.2,
  width: 64,
  shoulder: 10,
  exposure: 0.5,
};

function decodeSprite(url: string): string {
  const base64 = url.split(',')[1];
  return Buffer.from(base64, 'base64').toString('utf8');
}

test('pose metrics describe tilt, yaw and scale', () => {
  const metrics = overlayMetricsFromKeypoints(keypoints, 640, 0.42);
  assert.equal(metrics.headWidthPx, 60);
  assert.ok(metrics.tiltDeg > 6 && metrics.tiltDeg < 8, `tilt ${metrics.tiltDeg}`);
  assert.ok(Math.abs(metrics.yawRatio) < 0.05);
  assert.ok(metrics.pitchRatio > 0.1);
  assert.equal(metrics.exposureRatio, 0.42);
});

test('signature quantises metrics into a small shared space', () => {
  const a = buildOverlaySignature(overlayMetricsFromKeypoints(keypoints, 640, 0.42));
  const nudged = keypoints.map((k) => ({ ...k, x: k.x + 2, y: k.y + 1 }));
  const b = buildOverlaySignature(overlayMetricsFromKeypoints(nudged, 640, 0.44));
  assert.deepEqual(a, b, 'small jitter must map to the same cache bucket');
  assert.equal(a.width, 64);
});

test('cache keys separate style, palette, quality and pose', () => {
  const base = overlayCacheKey('hijab', '#508271', 'draft', signature);
  assert.equal(base, overlayCacheKey('hijab', '#508271', 'draft', { ...signature }));
  assert.notEqual(base, overlayCacheKey('khimar', '#508271', 'draft', signature));
  assert.notEqual(base, overlayCacheKey('hijab', '#508271', 'hq', signature));
  assert.notEqual(base, overlayCacheKey('hijab', '#d05050', 'draft', signature));
  assert.notEqual(base, overlayCacheKey('hijab', '#508271', 'draft', { ...signature, tilt: 12 }));
});

test('palette is quantised so colour drift keeps the cache warm', () => {
  assert.equal(quantizePalette([80, 130, 115]), quantizePalette([82, 128, 118]));
  assert.notEqual(quantizePalette([80, 130, 115]), quantizePalette([180, 60, 60]));
  assert.match(quantizePalette([0, 0, 0]), /^#[0-9a-f]{6}$/);
});

test('studio sprite is a deterministic transparent SVG data URL', () => {
  const input = { style: 'hijab' as const, palette: '#508271', quality: 'draft' as const, signature };
  const sprite = generateStudioSprite(input);
  assert.ok(sprite.startsWith('data:image/svg+xml;base64,'));
  assert.equal(sprite, generateStudioSprite(input), 'same pose must reuse the same sprite');

  const svg = decodeSprite(sprite);
  assert.match(svg, /viewBox="0 0 240 260"/);
  assert.match(svg, /<mask id="hole"/, 'hijab leaves the face visible');
  assert.match(svg, /#508271/i, 'garment uses the requested palette');

  const other = decodeSprite(generateStudioSprite({ ...input, signature: { ...signature, tilt: -12 } }));
  assert.notEqual(svg, other, 'pose-matched variants must differ');
});

test('privacy styles fully cover the face', () => {
  const mask = decodeSprite(
    generateStudioSprite({ style: 'privacy-mask', palette: '#2f4858', quality: 'hq', signature }),
  );
  assert.doesNotMatch(mask, /<mask id="hole"/);
  assert.doesNotMatch(mask, /<rect[^>]*fill="#000"/);
});

test('invalid palette input falls back instead of reaching the SVG', () => {
  const svg = decodeSprite(
    generateStudioSprite({ style: 'shayla', palette: '"/><script>alert(1)</script>', quality: 'draft', signature }),
  );
  assert.doesNotMatch(svg, /script/i);
  assert.match(svg, /#508271/i);
});

test('exposure measurement separates exposed skin from fabric', () => {
  const skin = new Uint8ClampedArray(64 * 4).fill(0);
  for (let i = 0; i < skin.length; i += 4) {
    skin[i] = 198;
    skin[i + 1] = 146;
    skin[i + 2] = 120;
    skin[i + 3] = 255;
  }
  const fabric = new Uint8ClampedArray(64 * 4);
  for (let i = 0; i < fabric.length; i += 4) {
    fabric[i] = 34;
    fabric[i + 1] = 120;
    fabric[i + 2] = 96;
    fabric[i + 3] = 255;
  }

  assert.ok(measureHeadExposure(skin, 64) > 0.9, 'skin reads as exposed');
  assert.ok(measureHeadExposure(fabric, 64) < 0.1, 'teal fabric reads as covered');
  assert.equal(measureHeadExposure(fabric, 0), 0);
});
