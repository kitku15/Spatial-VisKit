"use client";

import { Inbox } from "lucide-react";

/**
 * Uniform full-tab empty / missing-module state matching TabLoadingScreen's
 * centered card aesthetic so optional or empty pipeline outputs feel intentional.
 */
export default function TabEmptyState({
  icon: Icon = Inbox,
  title = "No data available",
  description = "This analysis output was not found in the current dataset.",
  moduleHint = "",
  action = null,
}) {
  return (
    <div
      className="flex-1 w-full h-full min-h-[380px] flex items-center justify-center bg-app p-6"
      role="status"
    >
      <div className="flex flex-col items-center text-center gap-3.5 max-w-md rounded-2xl bg-panel border border-borderLight shadow-sm px-8 py-7">
        <div className="w-11 h-11 rounded-xl bg-app border border-borderMain flex items-center justify-center">
          <Icon size={20} className="text-textMuted" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-sm font-bold text-textMain tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-textMuted leading-relaxed">
            {description}
          </p>
        </div>
        {moduleHint && (
          <span className="px-2.5 py-1 rounded-md bg-app border border-borderLight text-[11px] font-medium text-textMuted">
            {moduleHint}
          </span>
        )}
        {action && <div className="pt-1">{action}</div>}
      </div>
    </div>
  );
}
