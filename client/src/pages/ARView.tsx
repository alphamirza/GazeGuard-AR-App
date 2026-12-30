import { useRef, useEffect, useState } from "react";
import Webcam from "react-webcam";
import { useSettings } from "@/hooks/use-settings";
import { Sliders, RefreshCw, AlertTriangle, VideoOff, Loader2, Sparkles } from "lucide-react";
import logoImg from "@assets/logo_no_bg.png";
import { useSubscription } from "@/hooks/use-subscription";
import { Link } from "wouter";
import { initDetector, detectPoses, disposeDetector } from "@/lib/pose-detector";
import { renderOverlay, renderDebugInfo, extractClothingColor } from "@/lib/overlay-renderer";
import type { OverlayStyle } from "@/lib/overlay-renderer";
import type { Pose } from "@/lib/pose-detector";
import { OverlayGenerator, type GeneratorSnapshot } from "@/lib/overlay-generator";
import { sampleHeadExposure } from "@/lib/head-exposure";
import { keyedVideoFrame } from "@/lib/generated-assets";
import {
  overlayMetricsFromKeypoints,
  quantizePalette,
  type OverlayStyleId,
} from "@shared/overlay";

type PoseTrack = {
  id: number;
  pose: Pose;
  center: { x: number; y: number };
};

function getPoseCenter(pose: Pose): { x: number; y: number } | null {
  const valid = (name: string) =>
    pose.keypoints.find((keypoint) => keypoint.name === name && (keypoint.score ?? 0) > 0.3);
  const leftShoulder = valid("left_shoulder");
  const rightShoulder = valid("right_shoulder");
  const nose = valid("nose");

  if (leftShoulder && rightShoulder) {
    return {
      x: (leftShoulder.x + rightShoulder.x) / 2,
      y: (leftShoulder.y + rightShoulder.y) / 2,
    };
  }
  return nose ? { x: nose.x, y: nose.y } : null;
}

export default function ARView() {
  const webcamRef = useRef<Webcam>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { settings } = useSettings();
  const {
    data: subscription,
    isLoading: subscriptionLoading,
    isError: subscriptionError,
  } = useSubscription();
  const [cameraError, setCameraError] = useState(false);
  const [modelStatus, setModelStatus] = useState<"loading" | "ready" | "error">("loading");
  const [fps, setFps] = useState(0);
  const [personCount, setPersonCount] = useState(0);
  const [studio, setStudio] = useState<GeneratorSnapshot | null>(null);

  const posesRef = useRef<Pose[]>([]);
  const poseIdsRef = useRef<number[]>([]);
  const tracksRef = useRef<PoseTrack[]>([]);
  const nextTrackIdRef = useRef(1);
  const colorsRef = useRef<Map<number, [number, number, number]>>(new Map());
  const settingsRef = useRef(settings);
  const colorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const generatorRef = useRef<OverlayGenerator | null>(null);
  const exposureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exposureRef = useRef<Map<number, number>>(new Map());
  const fadeRef = useRef<Map<number, { key: string; since: number }>>(new Map());
  const focusTrackRef = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!settings) return;
    const config = {
      enabled: settings.generativeEnabled !== false,
      style: (settings.overlayStyle || "hijab") as OverlayStyleId,
      lingerMs: settings.gazeLingerMs ?? 800,
    };
    if (!generatorRef.current) {
      generatorRef.current = new OverlayGenerator(config);
    } else {
      generatorRef.current.updateSettings(config);
    }
  }, [settings?.generativeEnabled, settings?.overlayStyle, settings?.gazeLingerMs, settings]);

  useEffect(() => {
    const timer = setInterval(() => {
      const snapshot = generatorRef.current?.snapshot();
      if (!snapshot) return;
      setStudio((prev) =>
        prev &&
        prev.ready === snapshot.ready &&
        prev.generating === snapshot.generating &&
        prev.hits === snapshot.hits &&
        prev.provider === snapshot.provider &&
        prev.lastEvent === snapshot.lastEvent
          ? prev
          : snapshot
      );
    }, 1500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (subscriptionLoading || subscriptionError || !subscription?.isActive) return;

    let mounted = true;
    initDetector()
      .then(() => {
        if (mounted) setModelStatus("ready");
      })
      .catch((err) => {
        console.error("Failed to load pose model:", err);
        if (mounted) setModelStatus("error");
      });

    return () => {
      mounted = false;
      disposeDetector();
    };
  }, [subscriptionLoading, subscriptionError, subscription?.isActive]);

  useEffect(() => {
    if (modelStatus !== "ready" || subscriptionLoading || subscriptionError || !subscription?.isActive) return;

    let active = true;
    let rafId: number;
    let detectionTimer: ReturnType<typeof setTimeout>;
    let frameCount = 0;
    let lastFpsTime = Date.now();
    let detectionCycle = 0;

    if (!colorCanvasRef.current) {
      colorCanvasRef.current = document.createElement("canvas");
    }
    if (!exposureCanvasRef.current) {
      exposureCanvasRef.current = document.createElement("canvas");
    }

    const getVideo = (): HTMLVideoElement | null => {
      const v = webcamRef.current?.video;
      return v && v.readyState >= 2 ? v : null;
    };

    const sensitivityToThreshold = (sens: number): number => {
      return 0.1 + (1 - sens / 100) * 0.5;
    };

    const runDetection = async () => {
      while (active) {
        const video = getVideo();
        if (video) {
          try {
            const rawPoses = await detectPoses(video);
            const threshold = sensitivityToThreshold(settingsRef.current?.sensitivity ?? 50);
            const filtered = rawPoses.filter((p) => (p.score ?? 0) >= threshold);
            posesRef.current = filtered;
            const unmatchedTracks = new Set(tracksRef.current.map((track) => track.id));
            const currentTracks: PoseTrack[] = filtered.map((pose) => {
              const center = getPoseCenter(pose);
              let bestTrack: PoseTrack | undefined;
              let bestDistance = Number.POSITIVE_INFINITY;

              if (center) {
                for (const track of tracksRef.current) {
                  if (!unmatchedTracks.has(track.id)) continue;
                  const distance = Math.hypot(
                    center.x - track.center.x,
                    center.y - track.center.y,
                  );
                  if (distance < bestDistance) {
                    bestDistance = distance;
                    bestTrack = track;
                  }
                }
              }

              const id = bestTrack && bestDistance < 220
                ? bestTrack.id
                : nextTrackIdRef.current++;
              unmatchedTracks.delete(id);
              return { id, pose, center: center ?? bestTrack?.center ?? { x: 0, y: 0 } };
            });
            tracksRef.current = currentTracks;
            poseIdsRef.current = currentTracks.map((track) => track.id);
            setPersonCount(filtered.length);

            filtered.forEach((pose, i) => {
              const trackId = poseIdsRef.current[i];
              if (!colorsRef.current.has(trackId) || frameCount % 30 === 0) {
                colorsRef.current.set(
                  trackId,
                  extractClothingColor(video, pose.keypoints, colorCanvasRef.current!)
                );
              }
            });

            const activeTrackIds = new Set(poseIdsRef.current);
            colorsRef.current.forEach((_, key) => {
              if (!activeTrackIds.has(key)) colorsRef.current.delete(key);
            });

            // --- Generative overlay triggers (never per frame) ---------------
            detectionCycle++;
            const now = performance.now();
            const frameCenterX = video.videoWidth / 2;
            const frameCenterY = video.videoHeight / 2;
            const generator = generatorRef.current;
            const focus: { id: number | null; distance: number } = {
              id: null,
              distance: Number.POSITIVE_INFINITY,
            };

            currentTracks.forEach((track) => {
              if (detectionCycle % 5 === 1 || !exposureRef.current.has(track.id)) {
                exposureRef.current.set(
                  track.id,
                  sampleHeadExposure(video, track.pose.keypoints, exposureCanvasRef.current!)
                );
              }

              const center = getPoseCenter(track.pose);
              const distance = center
                ? Math.hypot(center.x - frameCenterX, center.y - frameCenterY)
                : Number.POSITIVE_INFINITY;
              const gaze = distance < video.videoWidth * 0.22;
              if (gaze && distance < focus.distance) {
                focus.id = track.id;
                focus.distance = distance;
              }

              generator?.observe({
                trackId: track.id,
                metrics: overlayMetricsFromKeypoints(
                  track.pose.keypoints,
                  video.videoWidth,
                  exposureRef.current.get(track.id) ?? 0
                ),
                palette: quantizePalette(colorsRef.current.get(track.id) ?? [80, 130, 115]),
                gaze,
                now,
              });
            });

            focusTrackRef.current = focus.id;
            generator?.prune(activeTrackIds, now);
            exposureRef.current.forEach((_, key) => {
              if (!activeTrackIds.has(key)) exposureRef.current.delete(key);
            });
          } catch {}
        } else {
          await new Promise((r) => { detectionTimer = setTimeout(r, 100); });
        }
      }
    };

    const render = () => {
      if (!active) return;

      const canvas = canvasRef.current;
      const video = getVideo();

      if (canvas && video) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const s = settingsRef.current;
          const style = (s?.overlayStyle || "hijab") as OverlayStyle;
          const modestyLevel = s?.modestyLevel || "medium";
          const poses = posesRef.current;

          const generator = generatorRef.current;
          const renderTime = performance.now();

          poses.forEach((pose, i) => {
            const trackId = poseIdsRef.current[i];
            const color = colorsRef.current.get(trackId) || [80, 130, 115];

            let generated: { source: CanvasImageSource; alpha: number } | null = null;
            const handle = generator?.handleFor(trackId) ?? null;
            if (handle) {
              const source =
                handle.matte === "chroma" ? keyedVideoFrame(handle, renderTime) : handle.source;
              if (source) {
                const fade = fadeRef.current.get(trackId);
                const since = fade && fade.key === handle.key ? fade.since : renderTime;
                if (!fade || fade.key !== handle.key) {
                  fadeRef.current.set(trackId, { key: handle.key, since: renderTime });
                }
                generated = { source, alpha: Math.min(1, (renderTime - since) / 300) };
              }
            }

            renderOverlay(ctx, pose, style, color, modestyLevel, generated);
            if (s?.showDebug) {
              renderDebugInfo(ctx, pose, i, 0);
            }
          });

          frameCount++;
          const now = Date.now();
          if (now - lastFpsTime >= 1000) {
            setFps(frameCount);
            frameCount = 0;
            lastFpsTime = now;

          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    const waitAndStart = () => {
      if (!active) return;
      if (getVideo()) {
        runDetection();
        rafId = requestAnimationFrame(render);
      } else {
        detectionTimer = setTimeout(waitAndStart, 200);
      }
    };

    waitAndStart();

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      clearTimeout(detectionTimer);
    };
  }, [
    modelStatus,
    cameraError,
    subscriptionLoading,
    subscriptionError,
    subscription?.isActive,
  ]);

  if (subscriptionLoading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-black p-6 text-center text-white">
        <Loader2 className="w-8 h-8 animate-spin text-primary mb-4" />
        <p className="font-medium">Checking subscription access</p>
      </div>
    );
  }

  if (subscriptionError || !subscription) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-black p-6 text-center text-white">
        <AlertTriangle className="w-10 h-10 text-destructive mb-4" />
        <h2 className="text-xl font-bold mb-2">Access could not be verified</h2>
        <p className="text-white/60 mb-6 max-w-md">
          We could not verify your subscription right now. Refresh and try again.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="px-5 py-2.5 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const isExpired = !subscription.isActive;

  if (isExpired) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-background p-6 text-center">
        <div className="w-16 h-16 bg-destructive/10 text-destructive rounded-full flex items-center justify-center mb-6">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold font-display mb-2" data-testid="text-trial-expired">Subscription Expired</h2>
        <p className="text-muted-foreground mb-8 max-w-md">
          Your access has ended. Subscribe to continue using the AR shield — plans start at just $1/month.
        </p>
        <Link href="/profile" className="bg-primary text-primary-foreground px-8 py-3 rounded-xl font-semibold hover:opacity-90 transition-all" data-testid="link-upgrade">
          Upgrade Now
        </Link>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-black overflow-hidden">
      {modelStatus === "loading" && (
        <div className="absolute inset-0 z-30 bg-black/80 flex flex-col items-center justify-center gap-4">
          <Loader2 className="w-10 h-10 animate-spin text-primary" />
          <div className="text-center">
            <p className="text-white font-medium text-sm">Loading AI Model</p>
            <p className="text-white/50 text-xs mt-1">Initializing on-device pose detection...</p>
          </div>
        </div>
      )}

      {modelStatus === "error" && (
        <div className="absolute inset-0 z-30 bg-black/80 flex flex-col items-center justify-center gap-4">
          <AlertTriangle className="w-10 h-10 text-destructive" />
          <div className="text-center">
            <p className="text-white font-medium text-sm">AI Model Failed to Load</p>
            <p className="text-white/50 text-xs mt-1">Try refreshing the page.</p>
          </div>
          <button
            onClick={() => window.location.reload()}
            className="mt-2 px-4 py-2 bg-white/10 text-white rounded-lg hover:bg-white/20 transition-colors text-sm"
            data-testid="button-retry-model"
          >
            Retry
          </button>
        </div>
      )}

      <div className="absolute top-0 left-0 right-0 z-20 p-4 sm:p-6 flex justify-between items-start bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex flex-col">
          <div className="flex items-center gap-2 text-white/90">
            <div className={`w-2 h-2 rounded-full ${modelStatus === "ready" ? "bg-green-500 animate-pulse" : "bg-yellow-500"}`}></div>
            <span className="font-mono text-xs tracking-widest uppercase" data-testid="text-model-status">
              {modelStatus === "ready" ? "AI Active" : "Loading"}
            </span>
          </div>
          <div className="flex gap-3 mt-1">
            <span className="text-white/50 text-[10px] font-mono" data-testid="text-fps">{fps} FPS</span>
            <span className="text-white/50 text-[10px] font-mono" data-testid="text-person-count">
              {personCount} {personCount === 1 ? "PERSON" : "PEOPLE"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {settings?.generativeEnabled !== false && (
            <div className="bg-black/40 backdrop-blur-md border border-white/10 rounded-full px-3 py-1 flex items-center gap-2">
              <Sparkles
                className={`w-3.5 h-3.5 ${studio?.generating ? "text-amber-300 animate-pulse" : "text-emerald-300"}`}
              />
              <span className="text-white text-[10px] font-mono tracking-wider" data-testid="text-generative-status">
                {studio?.generating
                  ? "GENERATING"
                  : studio?.provider === "wan"
                    ? "WAN 2.2"
                    : "STUDIO"}
              </span>
              {studio && studio.ready > 0 && (
                <span className="text-white/40 text-[10px] font-mono" data-testid="text-generative-cached">
                  {studio.ready} CACHED
                </span>
              )}
            </div>
          )}
          <div className="bg-black/40 backdrop-blur-md border border-white/10 rounded-full px-3 py-1 flex items-center gap-2">
            <img src={logoImg} alt="" className="w-4 h-4 object-contain" />
            <span className="text-white text-xs font-medium" data-testid="text-modesty-level">
              {settings?.modestyLevel === "high" ? "MAX" : settings?.modestyLevel?.toUpperCase()}
            </span>
          </div>
        </div>
      </div>

      <div className="absolute inset-0 flex items-center justify-center bg-neutral-900">
        {!cameraError ? (
          <>
            <Webcam
              ref={webcamRef}
              className="absolute inset-0 w-full h-full object-cover"
              onUserMediaError={() => setCameraError(true)}
              videoConstraints={{ facingMode: "environment", width: 640, height: 480 }}
            />
            <canvas
              ref={canvasRef}
              className="absolute inset-0 w-full h-full object-cover z-10 pointer-events-none"
            />
          </>
        ) : (
          <div className="text-center text-white/60 p-8">
            <VideoOff className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Camera access denied or unavailable.</p>
            <button onClick={() => window.location.reload()} className="mt-4 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors">
              Retry
            </button>
          </div>
        )}
      </div>

      {modelStatus === "ready" && (
        <div className="absolute inset-0 pointer-events-none z-10 opacity-20">
          <div className="scan-line"></div>
        </div>
      )}

      <div className="absolute bottom-0 left-0 right-0 z-20 p-6 bg-gradient-to-t from-black/90 via-black/50 to-transparent">
        <div className="flex items-center justify-center gap-6">
          <Link href="/settings" className="flex flex-col items-center gap-2 group" data-testid="link-tune">
            <div className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:bg-primary group-hover:border-primary transition-all">
              <Sliders className="w-5 h-5" />
            </div>
            <span className="text-[10px] text-white/60 font-mono tracking-wider">TUNE</span>
          </Link>

          <button
            className="flex flex-col items-center gap-2 group disabled:opacity-40"
            disabled={settings?.generativeEnabled === false}
            onClick={() => {
              const trackId = focusTrackRef.current;
              if (trackId !== null) generatorRef.current?.enhance(trackId);
            }}
            data-testid="button-enhance"
          >
            <div className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:bg-primary group-hover:border-primary transition-all">
              <Sparkles className="w-5 h-5" />
            </div>
            <span className="text-[10px] text-white/60 font-mono tracking-wider">ENHANCE</span>
          </button>

          <button
            className="flex flex-col items-center gap-2 group"
            onClick={() => window.location.reload()}
            data-testid="button-reset"
          >
            <div className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:bg-primary group-hover:border-primary transition-all">
              <RefreshCw className="w-5 h-5" />
            </div>
            <span className="text-[10px] text-white/60 font-mono tracking-wider">RESET</span>
          </button>
        </div>
      </div>
    </div>
  );
}
