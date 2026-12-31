// Alibaba DashScope / Wan 2.2 video client.
//
// The AR pipeline asks for a *garment* video, never a video of the person in
// front of the camera: only the style, palette and a pose signature are sent.
// Generated clips are keyed on a flat green background so the client can matte
// them onto the wearer's head.
//
// Configure with:
//   WAN_API_KEY   — DashScope API key (secret store)
//   WAN_MODEL     — default "wan2.2-t2v-plus" (any Wan text-to-video model)
//   WAN_API_BASE  — default "https://dashscope-intl.aliyuncs.com"
//
// Without a key the service falls back to the local studio generator, so the
// app stays fully functional.

import { OVERLAY_STYLE_IDS, type OverlayQuality, type OverlaySignature, type OverlayStyleId } from "@shared/overlay";

const DEFAULT_BASE = 'https://dashscope-intl.aliyuncs.com';
const DEFAULT_MODEL = 'wan2.2-t2v-plus';
const POLL_INTERVAL_MS = 4000;
const MAX_WAIT_MS = 180_000;

const STYLE_PROMPTS: Record<OverlayStyleId, string> = {
  hijab: 'a softly draped lightweight headscarf covering hair and neck, falling over the shoulders',
  shayla: 'a long rectangular shawl wrapped around the head with one end draped across the chest',
  khimar: 'a cape-like head covering flowing from the crown down past the waist',
  niqab: 'a head covering with a narrow eye slit, fabric draped over the lower face and shoulders',
  'al-amira': 'a close-fitting two-piece cap and tube scarf hugging the head and neck',
  turban: 'a wrapped turban-style head covering with a neat band and side knot',
  'privacy-mask': 'a smooth opaque head covering that hides the whole face and hair',
  'loose-fit': 'a wide loose head covering flowing into a full-length modest outer garment',
};

export function wanApiKey(): string | undefined {
  const key = process.env.WAN_API_KEY?.trim();
  return key ? key : undefined;
}

export function wanModel(): string {
  return process.env.WAN_MODEL?.trim() || DEFAULT_MODEL;
}

export function wanApiBase(): string {
  return (process.env.WAN_API_BASE?.trim() || DEFAULT_BASE).replace(/\/+$/, '');
}

export function wanConfigured(): boolean {
  return Boolean(wanApiKey());
}

function poseDescription(signature: OverlaySignature): string {
  const tilt = Math.abs(signature.tilt) < 3 ? 'upright' : signature.tilt > 0 ? 'tilted to one side' : 'tilted to the other side';
  const facing = signature.yaw > 0.12 ? 'seen from a slight three-quarter angle' : signature.yaw < -0.12 ? 'seen from the opposite three-quarter angle' : 'seen straight on';
  return `${tilt}, ${facing}`;
}

export function buildWanPrompt(style: OverlayStyleId, palette: string, signature: OverlaySignature, quality: OverlayQuality): string {
  const label = OVERLAY_STYLE_IDS.includes(style) ? STYLE_PROMPTS[style] : STYLE_PROMPTS.hijab;
  return [
    `Product shot of ${label}, colour ${palette}, ${poseDescription(signature)}.`,
    'No person, no face, no skin, no mannequin head.',
    'Garment only, centred, full garment in frame, isolated on a perfectly flat pure green (#00b140) chroma key background.',
    'Photorealistic fabric texture with soft studio lighting, gentle natural motion as if worn in a light breeze, seamless loop.',
    quality === 'hq' ? 'High detail, crisp fabric folds.' : 'Clean simple silhouette.',
  ].join(' ');
}

interface WanTaskResponse {
  output?: {
    task_id?: string;
    task_status?: string;
    video_url?: string;
    message?: string;
    code?: string;
  };
  message?: string;
  code?: string;
}

async function postJson(url: string, body: unknown, apiKey: string): Promise<WanTaskResponse> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-DashScope-Async': 'enable',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as WanTaskResponse;
  if (!res.ok) {
    throw new Error(`Wan submit failed (${res.status}): ${json.message || json.code || 'unknown error'}`);
  }
  return json;
}

async function getJson(url: string, apiKey: string): Promise<WanTaskResponse> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as WanTaskResponse;
  if (!res.ok) {
    throw new Error(`Wan poll failed (${res.status}): ${json.message || json.code || 'unknown error'}`);
  }
  return json;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Requests one garment clip. Resolves with a remote video URL, or null when the
 * provider is not configured / the job fails (callers keep the studio sprite).
 */
export async function generateWanOverlay(input: {
  style: OverlayStyleId;
  palette: string;
  quality: OverlayQuality;
  signature: OverlaySignature;
}): Promise<{ videoUrl: string; model: string } | null> {
  const apiKey = wanApiKey();
  if (!apiKey) return null;

  const base = wanApiBase();
  const model = wanModel();

  try {
    const submitted = await postJson(
      `${base}/api/v1/services/aigc/video-generation/video-synthesis`,
      {
        model,
        input: { prompt: buildWanPrompt(input.style, input.palette, input.signature, input.quality) },
        parameters: {
          size: '720*1280',
          duration: 5,
          prompt_extend: false,
        },
      },
      apiKey,
    );

    const taskId = submitted.output?.task_id;
    if (!taskId) {
      console.error('[overlay] Wan submit returned no task id:', submitted.message ?? submitted.code);
      return null;
    }

    const deadline = Date.now() + MAX_WAIT_MS;
    while (Date.now() < deadline) {
      await sleep(POLL_INTERVAL_MS);
      const task = await getJson(`${base}/api/v1/tasks/${encodeURIComponent(taskId)}`, apiKey);
      const status = task.output?.task_status;
      if (status === 'SUCCEEDED') {
        const videoUrl = task.output?.video_url;
        if (!videoUrl) {
          console.error('[overlay] Wan task succeeded without a video URL');
          return null;
        }
        return { videoUrl, model };
      }
      if (status === 'FAILED' || status === 'CANCELED' || status === 'UNKNOWN') {
        console.error('[overlay] Wan task ended as', status, task.output?.message ?? task.output?.code);
        return null;
      }
    }

    console.error('[overlay] Wan task timed out after', MAX_WAIT_MS, 'ms');
    return null;
  } catch (err) {
    console.error('[overlay] Wan generation failed:', err instanceof Error ? err.message : err);
    return null;
  }
}
