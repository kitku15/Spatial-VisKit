"use client";

/**
 * Canonical continuous / threshold control (Design System Contract, Role 6).
 * Neutral ink thumb (via global accent-color), fixed-width tabular readout so
 * the layout never jitters while dragging.
 *
 * layout="inline"  -> [Label] [track] [value]  (single h-8 row)
 * layout="stacked" -> 11px uppercase label + value above an h-8 track row
 */
export default function RangeSliderField({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.1,
  format = (v) => String(v),
  tooltip = null,
  layout = "inline",
  disabled = false,
  ariaLabel,
  title,
  trackClassName = "w-24",
  className = "",
}) {
  const readout = (
    <span className="font-mono tabular-nums text-[11px] text-textMain min-w-[2.75rem] text-right shrink-0">
      {format(Number(value))}
    </span>
  );

  const input = (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel || (typeof label === "string" ? label : undefined)}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${trackClassName}`}
    />
  );

  if (layout === "stacked") {
    return (
      <div className={`flex flex-col gap-1 ${className}`} title={title}>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-textMuted flex items-center h-4 whitespace-nowrap">
          {label}
          {tooltip}
        </span>
        <div className="h-8 flex items-center gap-2">
          {input}
          {readout}
        </div>
      </div>
    );
  }

  return (
    <label
      className={`inline-flex items-center gap-2 h-8 text-xs font-semibold text-textMuted whitespace-nowrap ${className}`}
      title={title}
    >
      {label && (
        <span className="flex items-center">
          {label}
          {tooltip}
        </span>
      )}
      {input}
      {readout}
    </label>
  );
}

