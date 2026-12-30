import type { Keypoint, Pose } from './pose-detector';

export type OverlayStyle =
  | 'hijab'
  | 'shayla'
  | 'khimar'
  | 'niqab'
  | 'al-amira'
  | 'turban'
  | 'privacy-mask'
  | 'loose-fit';

interface Point {
  x: number;
  y: number;
}

function kp(keypoints: Keypoint[], name: string): Keypoint | undefined {
  return keypoints.find((k) => k.name === name && (k.score ?? 0) > 0.3);
}

function mid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angle(a: Point, b: Point): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function extractClothingColor(
  video: HTMLVideoElement,
  keypoints: Keypoint[],
  offscreenCanvas?: HTMLCanvasElement
): [number, number, number] {
  const ls = kp(keypoints, 'left_shoulder');
  const rs = kp(keypoints, 'right_shoulder');
  const lh = kp(keypoints, 'left_hip');
  const rh = kp(keypoints, 'right_hip');

  if (!ls || !rs) return [80, 130, 115];

  const canvas = offscreenCanvas || document.createElement('canvas');
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return [80, 130, 115];

  ctx.drawImage(video, 0, 0);

  const x1 = Math.max(0, Math.min(ls.x, rs.x));
  const x2 = Math.min(canvas.width, Math.max(ls.x, rs.x));
  const y1 = Math.max(0, Math.min(ls.y, rs.y));
  const bottomY = lh && rh ? Math.max(lh.y, rh.y) : y1 + (x2 - x1) * 1.5;
  const y2 = Math.min(canvas.height, bottomY);

  const w = Math.max(1, Math.round(x2 - x1));
  const h = Math.max(1, Math.round(y2 - y1));

  try {
    const imageData = ctx.getImageData(Math.round(x1), Math.round(y1), w, h);
    let r = 0, g = 0, b = 0, count = 0;
    const step = 4;
    for (let i = 0; i < imageData.data.length; i += 4 * step) {
      r += imageData.data[i];
      g += imageData.data[i + 1];
      b += imageData.data[i + 2];
      count++;
    }
    if (count === 0) return [80, 130, 115];
    return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
  } catch {
    return [80, 130, 115];
  }
}

function makeColor(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function darken(rgb: [number, number, number], amount: number): [number, number, number] {
  return [
    Math.max(0, Math.round(rgb[0] * (1 - amount))),
    Math.max(0, Math.round(rgb[1] * (1 - amount))),
    Math.max(0, Math.round(rgb[2] * (1 - amount))),
  ];
}

function drawHeadCover(
  ctx: CanvasRenderingContext2D,
  keypoints: Keypoint[],
  color: [number, number, number],
  extendFactor: number,
  includeNeck: boolean
) {
  const nose = kp(keypoints, 'nose');
  const le = kp(keypoints, 'left_ear');
  const re = kp(keypoints, 'right_ear');
  const ley = kp(keypoints, 'left_eye');
  const rey = kp(keypoints, 'right_eye');
  const ls = kp(keypoints, 'left_shoulder');
  const rs = kp(keypoints, 'right_shoulder');

  if (!nose) return;

  const headRef = le && re ? dist(le, re) : ley && rey ? dist(ley, rey) * 2.8 : 60;
  const headCenter = le && re ? mid(le, re) : nose;
  const headW = headRef * extendFactor;
  const headH = headW * 1.3;
  const topY = headCenter.y - headH * 0.6;

  const grad = ctx.createRadialGradient(
    nose.x, topY + headH * 0.3, headW * 0.1,
    nose.x, topY + headH * 0.3, headW * 0.8
  );
  grad.addColorStop(0, makeColor(color, 0.75));
  grad.addColorStop(0.7, makeColor(color, 0.65));
  grad.addColorStop(1, makeColor(darken(color, 0.15), 0.55));

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(nose.x, topY + headH * 0.35, headW * 0.7, headH * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  if (includeNeck && ls && rs) {
    const neckBottom = mid(ls, rs);
    ctx.fillStyle = makeColor(color, 0.6);
    ctx.beginPath();
    const leftEdge = le || { x: nose.x - headW * 0.5, y: nose.y };
    const rightEdge = re || { x: nose.x + headW * 0.5, y: nose.y };
    ctx.moveTo(leftEdge.x - headW * 0.15, leftEdge.y + headH * 0.1);
    ctx.quadraticCurveTo(
      leftEdge.x - headW * 0.3, neckBottom.y - 10,
      ls.x - 5, ls.y + 10
    );
    ctx.lineTo(rs.x + 5, rs.y + 10);
    ctx.quadraticCurveTo(
      rightEdge.x + headW * 0.3, neckBottom.y - 10,
      rightEdge.x + headW * 0.15, rightEdge.y + headH * 0.1
    );
    ctx.closePath();
    ctx.fill();
  }
}

function drawFaceVeil(
  ctx: CanvasRenderingContext2D,
  keypoints: Keypoint[],
  color: [number, number, number],
  fullCover: boolean
) {
  const nose = kp(keypoints, 'nose');
  const ley = kp(keypoints, 'left_eye');
  const rey = kp(keypoints, 'right_eye');
  const le = kp(keypoints, 'left_ear');
  const re = kp(keypoints, 'right_ear');

  if (!nose) return;

  const eyeMid = ley && rey ? mid(ley, rey) : { x: nose.x, y: nose.y - 15 };
  const headW = le && re ? dist(le, re) : ley && rey ? dist(ley, rey) * 2.8 : 60;
  const topLine = fullCover ? eyeMid.y - headW * 0.3 : eyeMid.y + headW * 0.08;
  const chinY = nose.y + (nose.y - eyeMid.y) * 1.2;
  const leftX = (le?.x ?? nose.x - headW * 0.55) - 5;
  const rightX = (re?.x ?? nose.x + headW * 0.55) + 5;

  ctx.fillStyle = makeColor(darken(color, 0.2), fullCover ? 0.8 : 0.75);
  ctx.beginPath();
  ctx.moveTo(leftX, topLine);
  ctx.lineTo(rightX, topLine);
  ctx.quadraticCurveTo(rightX + 5, chinY, nose.x, chinY + 10);
  ctx.quadraticCurveTo(leftX - 5, chinY, leftX, topLine);
  ctx.closePath();
  ctx.fill();

  if (!fullCover) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const eyeW = ley && rey ? dist(ley, rey) * 0.45 : headW * 0.15;
    const eyeH = eyeW * 0.35;
    if (ley) {
      ctx.beginPath();
      ctx.ellipse(ley.x, ley.y, eyeW, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (rey) {
      ctx.beginPath();
      ctx.ellipse(rey.x, rey.y, eyeW, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawDrapeTorso(
  ctx: CanvasRenderingContext2D,
  keypoints: Keypoint[],
  color: [number, number, number],
  length: 'shoulders' | 'chest' | 'waist' | 'full'
) {
  const ls = kp(keypoints, 'left_shoulder');
  const rs = kp(keypoints, 'right_shoulder');
  const lh = kp(keypoints, 'left_hip');
  const rh = kp(keypoints, 'right_hip');
  const le = kp(keypoints, 'left_elbow');
  const re = kp(keypoints, 'right_elbow');
  const lk = kp(keypoints, 'left_knee');
  const rk = kp(keypoints, 'right_knee');

  if (!ls || !rs) return;

  const shoulderW = dist(ls, rs);
  let bottomY: number;
  let widthFactor: number;

  switch (length) {
    case 'shoulders':
      bottomY = ls.y + shoulderW * 0.3;
      widthFactor = 1.2;
      break;
    case 'chest':
      bottomY = ls.y + shoulderW * 0.8;
      widthFactor = 1.3;
      break;
    case 'waist':
      bottomY = lh && rh ? Math.max(lh.y, rh.y) : ls.y + shoulderW * 1.5;
      widthFactor = 1.4;
      break;
    case 'full':
      bottomY = lk && rk ? Math.max(lk.y, rk.y) + 30 : ls.y + shoulderW * 3;
      widthFactor = 1.3;
      break;
  }

  const topCenter = mid(ls, rs);

  const grad = ctx.createLinearGradient(topCenter.x, ls.y, topCenter.x, bottomY);
  grad.addColorStop(0, makeColor(color, 0.65));
  grad.addColorStop(1, makeColor(darken(color, 0.1), 0.5));
  ctx.fillStyle = grad;

  const spread = shoulderW * widthFactor * 0.5;
  ctx.beginPath();
  ctx.moveTo(ls.x - shoulderW * 0.15, ls.y);
  ctx.quadraticCurveTo(
    ls.x - spread, (ls.y + bottomY) / 2,
    topCenter.x - spread * 0.8, bottomY
  );
  ctx.lineTo(topCenter.x + spread * 0.8, bottomY);
  ctx.quadraticCurveTo(
    rs.x + spread, (rs.y + bottomY) / 2,
    rs.x + shoulderW * 0.15, rs.y
  );
  ctx.closePath();
  ctx.fill();
}

function drawBodyCover(
  ctx: CanvasRenderingContext2D,
  keypoints: Keypoint[],
  color: [number, number, number]
) {
  const ls = kp(keypoints, 'left_shoulder');
  const rs = kp(keypoints, 'right_shoulder');
  const lh = kp(keypoints, 'left_hip');
  const rh = kp(keypoints, 'right_hip');
  const lk = kp(keypoints, 'left_knee');
  const rk = kp(keypoints, 'right_knee');
  const la = kp(keypoints, 'left_ankle');
  const ra = kp(keypoints, 'right_ankle');

  if (!ls || !rs) return;

  const shoulderW = dist(ls, rs);
  const topCenter = mid(ls, rs);
  const bottomY = la && ra
    ? Math.max(la.y, ra.y) + 10
    : lk && rk
      ? Math.max(lk.y, rk.y) + shoulderW
      : lh && rh
        ? Math.max(lh.y, rh.y) + shoulderW * 1.5
        : ls.y + shoulderW * 3.5;

  const grad = ctx.createLinearGradient(topCenter.x, ls.y - 10, topCenter.x, bottomY);
  grad.addColorStop(0, makeColor(color, 0.6));
  grad.addColorStop(0.5, makeColor(color, 0.55));
  grad.addColorStop(1, makeColor(darken(color, 0.1), 0.45));
  ctx.fillStyle = grad;

  const topSpread = shoulderW * 0.65;
  const midSpread = shoulderW * 0.7;
  const bottomSpread = shoulderW * 0.55;
  const hipY = lh && rh ? Math.max(lh.y, rh.y) : ls.y + shoulderW * 1.5;

  ctx.beginPath();
  ctx.moveTo(ls.x - topSpread * 0.2, ls.y - 5);
  ctx.lineTo(ls.x - topSpread, ls.y + 15);
  ctx.quadraticCurveTo(
    topCenter.x - midSpread * 1.1, hipY,
    topCenter.x - bottomSpread, bottomY
  );
  ctx.lineTo(topCenter.x + bottomSpread, bottomY);
  ctx.quadraticCurveTo(
    topCenter.x + midSpread * 1.1, hipY,
    rs.x + topSpread, rs.y + 15
  );
  ctx.lineTo(rs.x + topSpread * 0.2, rs.y - 5);
  ctx.closePath();
  ctx.fill();

  const leK = kp(keypoints, 'left_elbow');
  const reK = kp(keypoints, 'right_elbow');
  const lw = kp(keypoints, 'left_wrist');
  const rw = kp(keypoints, 'right_wrist');

  ctx.fillStyle = makeColor(color, 0.55);
  if (leK && lw) {
    const armW = shoulderW * 0.2;
    ctx.beginPath();
    ctx.moveTo(ls.x - 5, ls.y + 5);
    ctx.quadraticCurveTo(leK.x - armW, leK.y, lw.x - armW * 0.8, lw.y);
    ctx.lineTo(lw.x + armW * 0.8, lw.y);
    ctx.quadraticCurveTo(leK.x + armW, leK.y, ls.x + 5, ls.y + 5);
    ctx.closePath();
    ctx.fill();
  }
  if (reK && rw) {
    const armW = shoulderW * 0.2;
    ctx.beginPath();
    ctx.moveTo(rs.x + 5, rs.y + 5);
    ctx.quadraticCurveTo(reK.x + armW, reK.y, rw.x + armW * 0.8, rw.y);
    ctx.lineTo(rw.x - armW * 0.8, rw.y);
    ctx.quadraticCurveTo(reK.x - armW, reK.y, rs.x - 5, rs.y + 5);
    ctx.closePath();
    ctx.fill();
  }
}

// --- Generated overlay compositing -------------------------------------------
// Generated assets are authored on a 240x260 canvas whose anchor (the head
// centre between the ears) sits at (120, 100) for a 116 px reference ear span.
// See server/overlay/studio.ts for the matching generator contract.

export interface GeneratedHeadOverlay {
  source: CanvasImageSource;
  alpha: number;
}

const GENERATED_SPRITE_WIDTH = 240;
const GENERATED_SPRITE_HEIGHT = 260;
const GENERATED_ANCHOR_X = 120;
const GENERATED_ANCHOR_Y = 100;
const GENERATED_HEAD_REFERENCE = 116;

export function renderGeneratedHead(
  ctx: CanvasRenderingContext2D,
  keypoints: Keypoint[],
  source: CanvasImageSource,
  alpha = 1
): boolean {
  const nose = kp(keypoints, 'nose');
  const le = kp(keypoints, 'left_ear');
  const re = kp(keypoints, 'right_ear');
  const ley = kp(keypoints, 'left_eye');
  const rey = kp(keypoints, 'right_eye');

  const headWidth = le && re ? dist(le, re) : ley && rey ? dist(ley, rey) * 2.8 : 0;
  if (!nose || headWidth < 8) return false;

  const center = le && re ? mid(le, re) : { x: nose.x, y: nose.y };
  const rotation = ley && rey ? angle(ley, rey) : 0;
  const scale = headWidth / GENERATED_HEAD_REFERENCE;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(center.x, center.y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.drawImage(
    source,
    -GENERATED_ANCHOR_X,
    -GENERATED_ANCHOR_Y,
    GENERATED_SPRITE_WIDTH,
    GENERATED_SPRITE_HEIGHT
  );
  ctx.restore();
  return true;
}

export function renderOverlay(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  style: OverlayStyle,
  color: [number, number, number],
  modestyLevel: string,
  generatedHead?: GeneratedHeadOverlay | null
) {
  const kps = pose.keypoints;

  ctx.save();
  ctx.shadowColor = makeColor(darken(color, 0.3), 0.3);
  ctx.shadowBlur = 12;

  const generated = Boolean(
    generatedHead?.source &&
      renderGeneratedHead(ctx, kps, generatedHead.source, generatedHead.alpha)
  );

  switch (style) {
    case 'hijab':
      if (!generated) drawHeadCover(ctx, kps, color, 1.25, true);
      drawDrapeTorso(ctx, kps, color, 'shoulders');
      break;

    case 'shayla':
      if (!generated) drawHeadCover(ctx, kps, color, 1.2, true);
      drawDrapeTorso(ctx, kps, color, 'chest');
      break;

    case 'khimar':
      if (!generated) drawHeadCover(ctx, kps, color, 1.35, true);
      drawDrapeTorso(ctx, kps, color, 'waist');
      break;

    case 'niqab':
      if (!generated) {
        drawHeadCover(ctx, kps, color, 1.3, true);
        drawFaceVeil(ctx, kps, color, false);
      }
      drawDrapeTorso(ctx, kps, color, 'shoulders');
      break;

    case 'al-amira':
      if (!generated) drawHeadCover(ctx, kps, color, 1.1, true);
      break;

    case 'turban':
      if (!generated) drawHeadCover(ctx, kps, color, 1.05, false);
      break;

    case 'privacy-mask':
      if (!generated) {
        drawHeadCover(ctx, kps, color, 1.3, true);
        drawFaceVeil(ctx, kps, color, true);
      }
      drawDrapeTorso(ctx, kps, color, 'shoulders');
      break;

    case 'loose-fit':
      drawBodyCover(ctx, kps, color);
      if (!generated && modestyLevel === 'high') {
        drawHeadCover(ctx, kps, color, 1.25, true);
      }
      break;
  }

  ctx.restore();
}

export function renderDebugInfo(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  index: number,
  latency: number
) {
  const kps = pose.keypoints;
  const nose = kp(kps, 'nose');
  if (!nose) return;

  kps.forEach((k) => {
    if ((k.score ?? 0) > 0.3) {
      ctx.fillStyle = 'rgba(0, 220, 150, 0.8)';
      ctx.beginPath();
      ctx.arc(k.x, k.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const connections: [string, string][] = [
    ['nose', 'left_eye'], ['nose', 'right_eye'],
    ['left_eye', 'left_ear'], ['right_eye', 'right_ear'],
    ['left_shoulder', 'right_shoulder'],
    ['left_shoulder', 'left_elbow'], ['left_elbow', 'left_wrist'],
    ['right_shoulder', 'right_elbow'], ['right_elbow', 'right_wrist'],
    ['left_shoulder', 'left_hip'], ['right_shoulder', 'right_hip'],
    ['left_hip', 'right_hip'],
    ['left_hip', 'left_knee'], ['left_knee', 'left_ankle'],
    ['right_hip', 'right_knee'], ['right_knee', 'right_ankle'],
  ];

  ctx.strokeStyle = 'rgba(0, 220, 150, 0.4)';
  ctx.lineWidth = 1.5;
  connections.forEach(([a, b]) => {
    const pa = kp(kps, a);
    const pb = kp(kps, b);
    if (pa && pb) {
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
  });

  ctx.fillStyle = 'white';
  ctx.font = '11px monospace';
  ctx.fillText(
    `PERSON #${index + 1} | CONF: ${Math.round((pose.score ?? 0) * 100)}%`,
    nose.x - 60,
    nose.y - 50
  );
}

export const STYLE_CONFIGS: Record<
  OverlayStyle,
  { label: string; description: string; color: string }
> = {
  hijab: {
    label: 'Soft Veil',
    description: 'Lightweight draping headscarf, non-structured',
    color: 'bg-teal-100',
  },
  shayla: {
    label: 'Shayla',
    description: 'Long rectangular scarf, covers hair and neck',
    color: 'bg-emerald-100',
  },
  khimar: {
    label: 'Khimar',
    description: 'Cape-like, covers hair, neck, and shoulders to waist',
    color: 'bg-green-100',
  },
  niqab: {
    label: 'Niqab',
    description: 'Face veil with eyes visible, plus head covering',
    color: 'bg-slate-200',
  },
  'al-amira': {
    label: 'Al Amira',
    description: 'Close-fitting two-piece cap and tube scarf',
    color: 'bg-cyan-100',
  },
  turban: {
    label: 'Turban',
    description: 'Head wrap style, primarily covers hair',
    color: 'bg-amber-100',
  },
  'privacy-mask': {
    label: 'Privacy Mask',
    description: 'Full face and head coverage for maximum privacy',
    color: 'bg-zinc-300',
  },
  'loose-fit': {
    label: 'Loose Fit',
    description: 'Full body covering like abaya or jilbab',
    color: 'bg-stone-200',
  },
};
