import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, Loader2, Cloud, Cpu } from "lucide-react";
import { api, overlayLibrarySchema, type UpdateSettingsInput } from "@shared/routes";
import type { UserSettings } from "@shared/schema";
import { STYLE_CONFIGS } from "@/lib/overlay-renderer";
import type { OverlayStyle } from "@/lib/overlay-renderer";
import { cn } from "@/lib/utils";

interface GenerativeStudioCardProps {
  settings: UserSettings;
  updateSettings: (updates: UpdateSettingsInput) => void;
}

export function GenerativeStudioCard({ settings, updateSettings }: GenerativeStudioCardProps) {
  const [linger, setLinger] = useState(settings.gazeLingerMs ?? 800);
  const committed = settings.gazeLingerMs ?? 800;

  useEffect(() => {
    setLinger(settings.gazeLingerMs ?? 800);
  }, [settings.gazeLingerMs]);

  const library = useQuery({
    queryKey: [api.overlay.library.path],
    queryFn: async () => {
      const res = await fetch(api.overlay.library.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load overlay library");
      return overlayLibrarySchema.parse(await res.json());
    },
    refetchInterval: 10000,
  });

  const provider = library.data?.provider;
  const assets = library.data?.assets ?? [];
  const enabled = settings.generativeEnabled !== false;

  const commitLinger = () => {
    if (linger === committed) return;
    updateSettings({ gazeLingerMs: linger });
  };

  return (
    <section className="glass-card rounded-2xl p-6">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Generative Studio</h2>
            <p className="text-sm text-muted-foreground">
              Pose-matched overlays, generated once per pose and replayed from cache.
            </p>
          </div>
        </div>

        <button
          onClick={() => updateSettings({ generativeEnabled: !enabled })}
          data-testid="button-toggle-generative"
          aria-label="Toggle generative overlays"
          className={cn(
            "w-12 h-6 shrink-0 rounded-full transition-colors relative",
            enabled ? "bg-primary" : "bg-neutral-300"
          )}
        >
          <div
            className={cn(
              "absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-all",
              enabled ? "left-7" : "left-1"
            )}
          />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-6">
        <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary">
          {provider?.configured ? <Cloud className="w-3.5 h-3.5" /> : <Cpu className="w-3.5 h-3.5" />}
          {provider
            ? provider.configured
              ? `Wan cloud · ${provider.model}`
              : "On-device studio renderer"
            : "Checking renderer…"}
        </span>
        {library.data && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground" data-testid="text-overlay-totals">
            {library.data.totals.ready} cached · {library.data.totals.hits} instant replays
          </span>
        )}
      </div>

      <div className="space-y-3 mb-6">
        <div className="flex justify-between text-sm font-medium">
          <span>Gaze trigger</span>
          <span className="text-primary">{(linger / 1000).toFixed(1)}s</span>
        </div>
        <input
          type="range"
          min="100"
          max="2000"
          step="100"
          value={linger}
          onChange={(e) => setLinger(parseInt(e.target.value, 10))}
          onPointerUp={commitLinger}
          onKeyUp={commitLinger}
          onBlur={commitLinger}
          className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
          aria-label="Gaze linger before generating a high-quality overlay"
          data-testid="input-gaze-linger"
        />
        <p className="text-xs text-muted-foreground">
          How long your gaze must rest on a person before a pose-matched high-quality overlay is
          generated. A lightweight draft still appears as soon as an uncovered head enters view.
        </p>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Cached overlays</h3>
          {library.isFetching && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        </div>

        {assets.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-testid="text-overlay-library-empty">
            Nothing generated yet. Open the AR view and look at someone — the first overlay for each
            pose is generated once, then replayed instantly.
          </p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {assets.map((asset) => (
              <div
                key={asset.cacheKey}
                className="rounded-lg border border-border/60 bg-background/40 p-2"
                data-testid={`overlay-asset-${asset.style}`}
              >
                <div className="h-16 flex items-center justify-center bg-black/5 rounded-md overflow-hidden mb-2">
                  {asset.kind === "video" ? (
                    <video
                      src={asset.asset}
                      muted
                      loop
                      autoPlay
                      playsInline
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <img src={asset.asset} alt="" className="h-full w-full object-contain" />
                  )}
                </div>
                <div className="text-[11px] font-medium truncate">
                  {STYLE_CONFIGS[asset.style as OverlayStyle]?.label ?? asset.style}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {asset.quality === "hq" ? "HQ" : "Draft"} · {asset.hits}×
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
