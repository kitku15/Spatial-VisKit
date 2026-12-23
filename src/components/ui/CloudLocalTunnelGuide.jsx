"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  Globe,
  ShieldAlert,
  Terminal,
} from "lucide-react";

/**
 * Shown in the Local Folder tab when Spatial-VisKit is running in a cloud
 * deployment (e.g. Vercel + remote FastAPI where LOCAL_DATASETS_DIR is not
 * mounted). Lets users open a local dataset with a 1-command HTTPS tunnel
 * without cloning the repo or uploading gigabytes to R2.
 */
export default function CloudLocalTunnelGuide({
  compact = false,
  onSwitchToRemote = null,
}) {
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://spatial-viskit.vercel.app";

  const oneLiner = `curl -fsSL ${origin}/serve_local.py -o serve_local.py && python serve_local.py /path/to/run_xxxxxx --app-url ${origin}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(oneLiner);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      className={`rounded-xl border border-borderMain bg-app ${
        compact ? "p-4 space-y-3 overflow-y-auto flex-1" : "p-5 space-y-4"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-textMain">
            <Terminal
              size={14}
              className="text-primary shrink-0"
              aria-hidden="true"
            />
            Open a Local Dataset via Temporary Tunnel
          </div>
          <p className="text-xs text-textMuted leading-relaxed max-w-2xl">
            Cloud deployments cannot read files directly from your computer. Run
            this lightweight helper to stream any local{" "}
            <code className="px-1 py-0.5 rounded bg-panel border border-borderMain text-textMain">
              run_*/
            </code>{" "}
            folder over a temporary HTTPS tunnel — zero upload wait.
          </p>
        </div>

        <a
          href="/serve_local.py"
          download="serve_local.py"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel hover:bg-borderLight border border-borderMain text-xs font-semibold text-textMain shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Download size={13} aria-hidden="true" />
          Download serve_local.py
        </a>
      </div>

      {/* Copyable 1-liner */}
      <div className="rounded-lg border border-borderMain bg-header text-zinc-100 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            1-Command Quick Tunnel (requires Python 3 &amp; cloudflared)
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
          >
            {copied ? (
              <>
                <Check size={12} className="text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy size={12} />
                Copy
              </>
            )}
          </button>
        </div>
        <pre className="text-[11px] font-mono text-pink-200 whitespace-pre-wrap break-all leading-relaxed select-all">
          {oneLiner}
        </pre>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] text-textMuted">
        <div className="rounded-lg border border-borderLight bg-panel px-3 py-2">
          <span className="font-bold text-textMain">1. Launch:</span> Replace{" "}
          <code className="text-textMain">/path/to/run_xxxxxx</code> with your
          local bundle folder and click the printed{" "}
          <span className="font-semibold text-textMain">Open in App</span> link.
        </div>
        <div className="rounded-lg border border-borderLight bg-panel px-3 py-2">
          <span className="font-bold text-textMain">
            2. Missing cloudflared?
          </span>{" "}
          Install once via{" "}
          <code className="text-textMain">brew install cloudflared</code>{" "}
          (macOS) or{" "}
          <code className="text-textMain">
            winget install Cloudflare.cloudflared
          </code>{" "}
          (Windows).
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-borderLight">
        <p className="inline-flex items-center gap-1.5 text-[11px] text-textMuted leading-snug">
          <ShieldAlert
            size={13}
            className="text-amber-600 shrink-0"
            aria-hidden="true"
          />
          <span>
            Creates an unlisted temporary HTTPS link that closes on{" "}
            <kbd className="px-1 py-0.5 rounded bg-panel border border-borderMain text-[10px] font-mono text-textMain">
              Ctrl+C
            </kbd>
            . For sensitive or offline data, run Spatial-VisKit locally via
            Docker (<code className="text-textMain">docker compose up</code>).
          </span>
        </p>
        {onSwitchToRemote && (
          <button
            type="button"
            onClick={onSwitchToRemote}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-dark text-textInverse text-xs font-bold shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Globe size={12} aria-hidden="true" />
            Paste Tunnel URL
          </button>
        )}
      </div>
    </div>
  );
}
