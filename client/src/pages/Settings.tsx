import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/hooks/use-settings";
import { Loader2, Eye, Sliders } from "lucide-react";
import { cn } from "@/lib/utils";
import { STYLE_CONFIGS } from "@/lib/overlay-renderer";
import type { OverlayStyle } from "@/lib/overlay-renderer";
import { GenerativeStudioCard } from "@/components/GenerativeStudioCard";
import logoImg from "@assets/logo_no_bg.png";

export default function Settings() {
  const { settings, updateSettings, isUpdating, isLoading } = useSettings();
  const [sensitivity, setSensitivity] = useState(50);
  const lastCommittedSensitivity = useRef(50);

  useEffect(() => {
    if (settings) {
      const nextSensitivity = settings.sensitivity ?? 50;
      setSensitivity(nextSensitivity);
      lastCommittedSensitivity.current = nextSensitivity;
    }
  }, [settings?.sensitivity]);

  if (isLoading || !settings) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const commitSensitivity = () => {
    if (sensitivity === lastCommittedSensitivity.current) return;
    lastCommittedSensitivity.current = sensitivity;
    updateSettings({ sensitivity });
  };

  const levels = [
    { value: 'low', label: 'Minimal', desc: 'Only blurs explicit content' },
    { value: 'medium', label: 'Balanced', desc: 'Standard modesty overlays' },
    { value: 'high', label: 'Strict', desc: 'Maximum coverage and privacy' },
  ];

  const styleEntries = Object.entries(STYLE_CONFIGS) as [OverlayStyle, typeof STYLE_CONFIGS[OverlayStyle]][];

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-20 md:pb-0">
      <header className="mb-8">
        <h1 className="text-3xl font-bold font-display text-foreground" data-testid="text-settings-title">Configuration</h1>
        <p className="text-muted-foreground mt-2">Customize your AR modesty parameters.</p>
      </header>

      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <img src={logoImg} alt="" className="w-6 h-6 object-contain" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Protection Level</h2>
            <p className="text-sm text-muted-foreground">How aggressively should the filter apply?</p>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {levels.map((level) => (
            <button
              key={level.value}
              onClick={() => updateSettings({ modestyLevel: level.value })}
              data-testid={`button-level-${level.value}`}
              className={cn(
                "glass-card relative p-4 rounded-xl text-left transition-all duration-200 hover:shadow-lg",
                settings.modestyLevel === level.value
                  ? "ring-2 ring-primary"
                  : ""
              )}
            >
              <div className="font-semibold mb-1">{level.label}</div>
              <div className="text-xs text-muted-foreground">{level.desc}</div>
              {settings.modestyLevel === level.value && (
                <div className="absolute top-3 right-3 w-2 h-2 rounded-full bg-primary" />
              )}
            </button>
          ))}
        </div>
      </section>

      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Eye className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Detection Sensitivity</h2>
            <p className="text-sm text-muted-foreground">Confidence threshold for person detection.</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex justify-between text-sm font-medium">
             <span>Relaxed</span>
             <span className="text-primary">{settings.sensitivity}%</span>
             <span>Strict</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
             value={sensitivity}
             onChange={(e) => setSensitivity(parseInt(e.target.value, 10))}
             onPointerUp={commitSensitivity}
             onKeyUp={commitSensitivity}
             onBlur={commitSensitivity}
            className="w-full h-2 bg-secondary rounded-lg appearance-none cursor-pointer accent-primary"
            data-testid="input-sensitivity"
             aria-label="Detection sensitivity"
          />
          <p className="text-xs text-muted-foreground mt-2">
            Higher values trigger overlays more easily. Lower values reduce false positives but may miss detections.
          </p>
        </div>
      </section>

      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Visual Style</h2>
            <p className="text-sm text-muted-foreground">Choose the garment overlay style. Colors auto-match to detected clothing.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {styleEntries.map(([value, config]) => (
             <button
                key={value}
                onClick={() => updateSettings({ overlayStyle: value })}
                data-testid={`button-style-${value}`}
                className={cn(
                  "glass-card group relative p-4 rounded-xl text-left transition-all overflow-hidden hover:shadow-lg",
                  settings.overlayStyle === value
                    ? "ring-2 ring-primary"
                    : ""
                )}
             >
                <div className={cn("w-10 h-10 rounded-full shadow-inner mb-3", config.color)} />
                <div className="font-semibold text-sm mb-1">{config.label}</div>
                <div className="text-[11px] text-muted-foreground leading-snug">{config.description}</div>
                {settings.overlayStyle === value && (
                  <div className="absolute top-3 right-3 w-2 h-2 rounded-full bg-primary" />
                )}
             </button>
          ))}
        </div>
      </section>

      <GenerativeStudioCard settings={settings} updateSettings={updateSettings} />

      <section className="glass-card flex items-center justify-between p-4 rounded-xl">
         <div>
            <h3 className="font-medium text-sm">Developer Debug Mode</h3>
            <p className="text-xs text-muted-foreground">Show pose skeleton, keypoints, and detection metrics.</p>
         </div>
         <button
            onClick={() => updateSettings({ showDebug: !settings.showDebug })}
            data-testid="button-toggle-debug"
            className={cn(
               "w-12 h-6 rounded-full transition-colors relative",
               settings.showDebug ? "bg-primary" : "bg-neutral-300"
            )}
         >
            <div className={cn(
               "absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-all",
               settings.showDebug ? "left-7" : "left-1"
            )} />
         </button>
      </section>

      <div className="h-4" />
    </div>
  );
}
