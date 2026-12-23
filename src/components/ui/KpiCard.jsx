"use client";

const TONE_CLS = {
  muted: "text-textMuted",
  success: "text-success-dark",
  danger: "text-danger-dark",
  warning: "text-warning-dark",
};

/**
 * Canonical KPI / summary metric card (Design System Contract, Role 8).
 * 11px uppercase label -> 20px tabular value -> 11px tabular subtext.
 * `accentColor` adds a 3px left bar strictly for cohort/group identity (A vs B).
 */
export default function KpiCard({
  label,
  value,
  unit = null,
  subtext = null,
  subtextTone = "muted",
  tooltip = null,
  accentColor = null,
  className = "",
}) {
  return (
    <div
      className={`bg-panel border border-borderLight rounded-lg px-3.5 py-3 shadow-xs min-w-0 ${className}`}
      style={
        accentColor
          ? { borderLeftWidth: 3, borderLeftColor: accentColor }
          : undefined
      }
    >
      <div className="text-[11px] font-semibold uppercase tracking-wider text-textMuted flex items-center min-w-0">
        <span className="truncate">{label}</span>
        {tooltip}
      </div>
      <div className="text-xl font-bold tracking-tight text-textMain tabular-nums mt-0.5 truncate">
        {value ?? "—"}
        {unit && (
          <span className="ml-1 text-xs font-normal text-textMuted">
            {unit}
          </span>
        )}
      </div>
      {subtext && (
        <div
          className={`text-[11px] tabular-nums mt-0.5 truncate ${
            TONE_CLS[subtextTone] || TONE_CLS.muted
          }`}
        >
          {subtext}
        </div>
      )}
    </div>
  );
}

const COLS_CLS = {
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-6",
};

/** Responsive KPI grid placed directly beneath DockedToolbar (Zone 4a). */
export function KpiStrip({ columns = 4, className = "", children }) {
  return (
    <div
      className={`grid grid-cols-2 ${COLS_CLS[columns] || COLS_CLS[4]} gap-3 ${className}`}
    >
      {children}
    </div>
  );
}

