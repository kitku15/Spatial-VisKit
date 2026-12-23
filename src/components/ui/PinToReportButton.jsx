"use client";

import { useState } from "react";
import { Check, Loader2, Pin } from "lucide-react";
import { useReport } from "../../providers/reportContext";

/**
 * Compact toolbar action button that captures the current view snapshot +
 * structured legend & parameters into the dataset-scoped ReportContext.
 */
export default function PinToReportButton({
  onCapture,
  disabled = false,
  size = "md", // "sm" (h-7) | "md" (h-8) | "lg" (h-9)
  label = "Pin to Report",
  className = "",
}) {
  const { addPin, pinnedFigures, maxPins } = useReport();
  const [status, setStatus] = useState("idle"); // "idle" | "capturing" | "pinned" | "error"
  const atLimit = pinnedFigures.length >= maxPins;

  const heightClass =
    size === "sm"
      ? "h-7 px-2 text-[11px]"
      : size === "lg"
        ? "h-9 px-2.5 text-xs"
        : "h-8 px-3 text-xs";

  const handleClick = async () => {
    if (disabled || atLimit || status === "capturing" || !onCapture) return;
    setStatus("capturing");
    try {
      const payload = await onCapture();
      if (!payload || !payload.imageDataUrl) {
        setStatus("error");
        window.setTimeout(() => setStatus("idle"), 2000);
        return;
      }
      addPin(payload);
      setStatus("pinned");
      window.setTimeout(() => setStatus("idle"), 2200);
    } catch (err) {
      console.error("Pin to Report failed:", err);
      setStatus("error");
      window.setTimeout(() => setStatus("idle"), 2200);
    }
  };

  return (
    <button
      type="button"
      disabled={disabled || atLimit || status === "capturing"}
      onClick={handleClick}
      title={
        atLimit
          ? `Report pin limit reached (${maxPins} figures). Remove a pin in Export & Figures to add more.`
          : "Snapshot this view with its active legend & parameters into your PDF Summary Report"
      }
      className={`inline-flex items-center gap-1.5 rounded-md border font-semibold transition-colors duration-150 cursor-pointer focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed shrink-0 ${heightClass} ${
        status === "pinned"
          ? "bg-success-light border-success/40 text-success-dark"
          : status === "error"
            ? "bg-danger-light border-danger/40 text-danger-dark"
            : "bg-panel border-borderMain text-textMain shadow-xs hover:border-borderDark hover:bg-app"
      } ${className}`}
    >
      {status === "capturing" ? (
        <Loader2 size={12} className="animate-spin text-textMuted" />
      ) : status === "pinned" ? (
        <Check size={12} />
      ) : (
        <Pin size={12} />
      )}
      <span>
        {status === "capturing"
          ? "Pinning…"
          : status === "pinned"
            ? "Pinned"
            : status === "error"
              ? "Pin Failed"
              : label}
      </span>
    </button>
  );
}
