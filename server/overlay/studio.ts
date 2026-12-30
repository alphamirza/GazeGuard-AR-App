// Local overlay "studio".
//
// Produces a transparent, pose-matched garment sprite for a style + palette +
// pose signature, entirely from numbers — no camera frames are involved. It is
// the fallback generator when no cloud video model is configured, and the
// instant first frame for the cloud model, so the AR view always has something
// to draw while (or instead of) a Wan video is rendering.
//
// Sprite geometry contract (must match client/src/lib/overlay-renderer.ts):
//   viewBox 240x260, head centre (between the ears) at (120, 100),
//   reference ear-to-ear distance 116 px, garment hem at the shoulders.

import {
  hashString,
  normalizePalette,
  type OverlayQuality,
  type OverlaySignature,
  type OverlayStyleId,
} from "@shared/overlay";

export const SPRITE_WIDTH = 240;
export const SPRITE_HEIGHT = 260;
export const SPRITE_HEAD_X = 120;
export const SPRITE_HEAD_Y = 100;
export const SPRITE_HEAD_REFERENCE = 116;

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex([r, g, b]: Rgb): string {
  const part = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function mix(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return toHex([
    ca[0] + (cb[0] - ca[0]) * t,
    ca[1] + (cb[1] - ca[1]) * t,
    ca[2] + (cb[2] - ca[2]) * t,
  ]);
}

/** amount < 0 darkens, > 0 lightens. */
function shade(hex: string, amount: number): string {
  return amount < 0
    ? mix(hex, '#0b1512', -amount)
    : mix(hex, '#ffffff', amount);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Garment {
  /** Outer silhouette of the fabric. */
  body: string;
  /** Elliptical face opening cut out of the fabric, if the style leaves the face visible. */
  faceHole: { cx: number; cy: number; rx: number; ry: number } | null;
  /** Eye slit cut out of the fabric (niqab). */
  eyeSlit: { x: number; y: number; w: number; h: number; r: number } | null;
  /** Extra fabric drawn behind the silhouette (shayla tail, khimar flare). */
  overlay?: { d: string; opacity: number }[];
  /** Hem accent drawn on top of the fabric. */
  hem?: { d: string; opacity: number };
  foldCount: number;
}

const HIJAB_BODY =
  'M 56 236 C 40 196 36 148 50 112 C 60 70 88 42 120 42 C 152 42 180 70 190 112 C 204 148 200 196 184 236 C 164 246 140 240 120 244 C 100 248 76 246 56 236 Z';

const LONG_BODY =
  'M 52 258 C 34 210 32 150 48 112 C 58 70 88 40 120 40 C 152 40 182 70 192 112 C 208 150 206 210 188 258 C 172 266 148 258 132 250 C 112 240 92 246 74 254 C 66 258 58 260 52 258 Z';

const WIDE_BODY =
  'M 44 258 C 26 206 30 144 48 106 C 58 66 88 38 120 38 C 152 38 182 66 192 106 C 210 144 214 206 196 258 C 176 268 64 268 44 258 Z';

const FITTED_BODY =
  'M 64 214 C 50 180 46 140 58 110 C 68 70 92 44 120 44 C 148 44 172 70 182 110 C 194 140 190 180 176 214 C 158 224 82 224 64 214 Z';

const TURBAN_BODY =
  'M 66 118 C 56 90 62 60 84 45 C 104 31 138 31 158 45 C 180 60 184 90 176 118 C 158 127 84 127 66 118 Z';

function garmentFor(
  style: OverlayStyleId,
  signature: OverlaySignature,
  rand: () => number,
): Garment {
  // Yaw shifts the face opening sideways; pitch raises or lowers it slightly.
  const faceDx = signature.yaw * 20;
  const faceDy = signature.pitch * 8;
  const baseHole = { cx: 120 + faceDx, cy: 112 + faceDy, rx: 42, ry: 54 };

  switch (style) {
    case 'shayla':
      return {
        body: LONG_BODY,
        faceHole: baseHole,
        eyeSlit: null,
        overlay: [
          {
            d: 'M 54 196 C 40 220 42 244 56 258 L 84 246 C 66 232 58 214 62 192 Z',
            opacity: 0.55,
          },
        ],
        hem: {
          d: 'M 60 244 C 90 254 150 254 182 244',
          opacity: 0.22,
        },
        foldCount: 5,
      };
    case 'khimar':
      return {
        body: WIDE_BODY,
        faceHole: { ...baseHole, rx: 44, ry: 56 },
        eyeSlit: null,
        overlay: [
          {
            d: 'M 40 250 C 60 268 180 268 200 250 L 196 262 C 172 274 68 274 44 262 Z',
            opacity: 0.35,
          },
        ],
        hem: { d: 'M 48 252 C 90 266 150 266 192 252', opacity: 0.2 },
        foldCount: 6,
      };
    case 'al-amira':
      return {
        body: FITTED_BODY,
        faceHole: { ...baseHole, rx: 45, ry: 58 },
        eyeSlit: null,
        hem: { d: 'M 66 208 C 96 218 144 218 174 208', opacity: 0.18 },
        foldCount: 3,
      };
    case 'turban':
      return {
        body: TURBAN_BODY,
        faceHole: null,
        eyeSlit: null,
        overlay: [
          {
            d: 'M 66 104 C 100 119 140 119 176 104 L 175 116 C 140 131 100 131 67 116 Z',
            opacity: 0.5,
          },
        ],
        hem: { d: 'M 70 112 C 100 124 140 124 172 112', opacity: 0.3 },
        foldCount: 4,
      };
    case 'niqab':
      return {
        body: HIJAB_BODY,
        faceHole: null,
        eyeSlit: {
          x: 88 + faceDx,
          y: 96 + faceDy,
          w: 64,
          h: 18,
          r: 8,
        },
        hem: { d: 'M 58 240 C 92 250 150 250 182 240', opacity: 0.2 },
        foldCount: 4,
      };
    case 'privacy-mask':
      return {
        body: HIJAB_BODY,
        faceHole: null,
        eyeSlit: null,
        hem: { d: 'M 58 240 C 92 250 150 250 182 240', opacity: 0.2 },
        foldCount: 3,
      };
    case 'loose-fit':
      return {
        body: LONG_BODY,
        faceHole: baseHole,
        eyeSlit: null,
        hem: { d: 'M 58 246 C 92 258 150 258 184 246', opacity: 0.2 },
        foldCount: 4,
      };
    case 'hijab':
    default:
      return {
        body: HIJAB_BODY,
        faceHole: baseHole,
        eyeSlit: null,
        hem: { d: 'M 58 236 C 92 246 150 246 182 236', opacity: 0.22 },
        foldCount: 5,
      };
  }
}

function folds(garment: Garment, rand: () => number, count: number): string {
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const spread = 24 + i * (96 / Math.max(1, count));
    const x = 46 + spread + (rand() - 0.5) * 14;
    const topY = 96 + rand() * 40;
    const bottomY = 190 + rand() * 50;
    const bend = (rand() - 0.5) * 26;
    lines.push(
      `<path d="M ${x.toFixed(1)} ${topY.toFixed(1)} C ${(x + bend).toFixed(1)} ${(topY + (bottomY - topY) / 2).toFixed(1)} ${(x - bend * 0.6).toFixed(1)} ${(bottomY - 26).toFixed(1)} ${(x + bend * 0.4).toFixed(1)} ${bottomY.toFixed(1)}" fill="none" stroke-width="${i % 2 === 0 ? 7 : 4}" stroke-linecap="round"/>`,
    );
  }
  return lines.join('');
}

/**
 * Renders the garment sprite as a self-contained SVG data URL.
 * Deterministic: the same style, palette, signature and quality always yield
 * the same sprite, so it can be cached and replayed.
 */
export function generateStudioSprite(input: {
  style: OverlayStyleId;
  palette: string;
  quality: OverlayQuality;
  signature: OverlaySignature;
  seed?: number;
}): string {
  const palette = normalizePalette(input.palette);
  const rand = mulberry32(
    input.seed ?? hashString(`${input.style}|${palette}|${JSON.stringify(input.signature)}`),
  );
  const garment = garmentFor(input.style, input.signature, rand);

  const light = shade(palette, 0.34);
  const mid = palette;
  const deep = shade(palette, -0.3);
  const deeper = shade(palette, -0.46);
  const hemLine = shade(palette, 0.5);

  const isHq = input.quality === 'hq';
  const foldCount = garment.foldCount + (isHq ? 3 : 0);

  const maskParts: string[] = [];
  if (garment.faceHole) {
    const { cx, cy, rx, ry } = garment.faceHole;
    maskParts.push(`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx}" ry="${ry}" fill="#000"/>`);
  }
  if (garment.eyeSlit) {
    const { x, y, w, h, r } = garment.eyeSlit;
    maskParts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${h}" rx="${r}" fill="#000"/>`);
  }
  const mask = maskParts.length
    ? `<mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="${SPRITE_WIDTH}" height="${SPRITE_HEIGHT}"><rect x="0" y="0" width="${SPRITE_WIDTH}" height="${SPRITE_HEIGHT}" fill="#fff"/>${maskParts.join('')}</mask>`
    : '';

  const holeShadow = garment.faceHole
    ? `<ellipse cx="${garment.faceHole.cx.toFixed(1)}" cy="${garment.faceHole.cy.toFixed(1)}" rx="${(garment.faceHole.rx + 3).toFixed(1)}" ry="${(garment.faceHole.ry + 3).toFixed(1)}" fill="none" stroke="${deeper}" stroke-width="9" opacity="0.5" filter="url(#soft)"/>`
    : '';

  const extraFabric = (garment.overlay ?? [])
    .map((layer) => `<path d="${layer.d}" fill="url(#fabricDeep)" opacity="${layer.opacity}"/>`)
    .join('');

  const sheen = isHq
    ? `<ellipse cx="${SPRITE_HEAD_X - 14}" cy="66" rx="40" ry="22" fill="#ffffff" opacity="0.22" filter="url(#soft)" transform="rotate(-18 ${SPRITE_HEAD_X - 14} 66)"/>`
    : `<ellipse cx="${SPRITE_HEAD_X - 16}" cy="68" rx="34" ry="18" fill="#ffffff" opacity="0.14" filter="url(#soft)" transform="rotate(-18 ${SPRITE_HEAD_X - 16} 68)"/>`;

  const hem = garment.hem
    ? `<path d="${garment.hem.d}" fill="none" stroke="${hemLine}" stroke-width="${isHq ? 2.4 : 1.8}" opacity="${garment.hem.opacity}" stroke-linecap="round"/>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SPRITE_WIDTH}" height="${SPRITE_HEIGHT}" viewBox="0 0 ${SPRITE_WIDTH} ${SPRITE_HEIGHT}">
<defs>
<linearGradient id="fabric" x1="0" y1="0.05" x2="0.35" y2="1">
<stop offset="0" stop-color="${light}"/>
<stop offset="0.42" stop-color="${mid}"/>
<stop offset="0.78" stop-color="${shade(palette, -0.14)}"/>
<stop offset="1" stop-color="${deep}"/>
</linearGradient>
<linearGradient id="fabricDeep" x1="0" y1="0" x2="0.2" y2="1">
<stop offset="0" stop-color="${mid}"/>
<stop offset="1" stop-color="${deeper}"/>
</linearGradient>
<linearGradient id="foldLight" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#ffffff" stop-opacity="0.34"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0.04"/>
</linearGradient>
<linearGradient id="foldDark" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="${deeper}" stop-opacity="0.32"/>
<stop offset="1" stop-color="${deeper}" stop-opacity="0.08"/>
</linearGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
${mask}
</defs>
<ellipse cx="${SPRITE_HEAD_X}" cy="238" rx="72" ry="12" fill="${deeper}" opacity="0.2" filter="url(#soft)"/>
<g mask="${maskParts.length ? 'url(#hole)' : 'none'}">
<path d="${garment.body}" fill="url(#fabric)"/>
${extraFabric}
<g opacity="0.55" stroke="url(#foldLight)">${folds(garment, rand, Math.ceil(foldCount / 2))}</g>
<g opacity="0.5" stroke="url(#foldDark)">${folds(garment, rand, Math.floor(foldCount / 2))}</g>
${sheen}
${hem}
<path d="${garment.body}" fill="none" stroke="${light}" stroke-width="2" opacity="0.4"/>
</g>
${holeShadow}
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}
