"use client";

import { Loader2 } from "lucide-react";

/**
 * Uniform full-tab loading screen displayed while a view's initial data
 * is still being fetched/prepared, preventing premature empty or error flashes.
 */
export default function TabLoadingScreen({
  title = "Preparing view",
  subtitle = "Fetching dataset metrics and spatial layers…",
}) {
  return (
    <div
      className="flex-1 w-full h-full min-h-[380px] flex items-center justify-center bg-app p-6"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center text-center gap-3.5 max-w-sm rounded-2xl bg-panel border border-borderLight shadow-sm px-8 py-7">
        <div className="w-11 h-11 rounded-xl bg-primary-light/70 border border-primary/20 flex items-center justify-center">
          <Loader2 size={22} className="animate-spin text-primary" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-textMain tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-textMuted leading-relaxed">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
