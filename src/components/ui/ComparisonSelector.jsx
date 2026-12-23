"use client";

import SlidingPillGroup from "./SlidingPillGroup";

function formatComparison(comp) {
  const parts = String(comp || "").split(/_vs_/i);
  if (parts.length === 2) {
    return (
      <span className="inline-flex items-center gap-1">
        <span>{parts[0].replace(/_/g, " ")}</span>
        <span className="opacity-60 font-normal">vs</span>
        <span>{parts[1].replace(/_/g, " ")}</span>
      </span>
    );
  }
  return String(comp || "").replace(/_/g, " ");
}

/**
 * Canonical pairwise comparison selector shared across Condition DE,
 * Causal Signaling, and GSEA:
 * - <= 1 option: non-interactive static badge
 * - 2..6 options: fluid SlidingPillGroup
 * - > 6 options: neutral <select>
 */
export default function ComparisonSelector({
  comparisons = [],
  value,
  onChange,
  ariaLabel = "Pairwise comparison",
  className = "",
}) {
  if (comparisons.length <= 1) {
    return (
      <span
        className={`px-3 h-8 inline-flex items-center rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted select-none whitespace-nowrap ${className}`}
        title="Only one comparison available"
      >
        {comparisons[0] ? formatComparison(comparisons[0]) : "—"}
      </span>
    );
  }

  if (comparisons.length <= 6) {
    return (
      <SlidingPillGroup
        value={value}
        className={`inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-8 ${className}`}
        pillClassName="rounded bg-panel shadow-sm ring-1 ring-black/[0.08]"
        role="group"
        aria-label={ariaLabel}
      >
        {comparisons.map((c) => {
          const active = value === c;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(c)}
              className={`relative z-10 px-2.5 h-full rounded text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "text-ink"
                  : "text-textMuted hover:text-textMain"
              }`}
            >
              {formatComparison(c)}
            </button>
          );
        })}
      </SlidingPillGroup>
    );
  }

  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded-md outline-none min-w-[180px] focus:border-borderDark text-xs font-medium cursor-pointer ${className}`}
    >
      {comparisons.map((c) => (
        <option key={c} value={c}>
          {String(c).replace(/_vs_/i, " vs ").replace(/_/g, " ")}
        </option>
      ))}
    </select>
  );
}
