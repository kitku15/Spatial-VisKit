"use client";

import { Columns2 } from "lucide-react";
import SlidingPillGroup from "./SlidingPillGroup";

/**
 * Canonical projection/view-layout toggle: Tissue | UMAP [| Side-by-Side].
 * Always renders Tissue first visually, while allowing each view to keep its
 * own internal state value strings via tissueValue / umapValue / bothValue.
 */
export default function ProjectionToggle({
  value,
  onChange,
  showBoth = false,
  tissueValue = "Tissue",
  umapValue = "UMAP",
  bothValue = "Both",
  size = "md",
  ariaLabel = "View projection",
  className = "",
}) {
  const isSm = size === "sm";
  const options = [
    { id: tissueValue, label: "Tissue" },
    { id: umapValue, label: "UMAP" },
    ...(showBoth ? [{ id: bothValue, label: "Side-by-Side" }] : []),
  ];

  return (
    <SlidingPillGroup
      value={value}
      className={`inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 shrink-0 ${
        isSm ? "h-7" : "h-8"
      } ${className}`}
      pillClassName="rounded bg-ink shadow-sm"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`relative z-10 inline-flex items-center gap-1 h-full rounded font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              isSm ? "px-2 text-[11px]" : "px-2.5 text-xs"
            } ${
              active
                ? "text-white"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            {opt.id === bothValue && showBoth && (
              <Columns2 size={isSm ? 11 : 12} aria-hidden="true" />
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </SlidingPillGroup>
  );
}
