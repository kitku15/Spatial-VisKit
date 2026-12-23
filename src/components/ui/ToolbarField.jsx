"use client";

/**
 * Canonical stacked toolbar field wrapper (11px uppercase muted label + optional
 * tooltip + consistent spacing above h-8 selects, inputs, or sliders).
 * `primary` is accepted for backwards compatibility but intentionally ignored:
 * labels never carry Berry emphasis (Design System Contract, Role 4).
 */
export default function ToolbarField({
  label,
  tooltip = null,
  className = "",
  children,
}) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <span className="text-[11px] font-semibold uppercase tracking-wide flex items-center h-4 whitespace-nowrap text-textMuted">
        {label}
        {tooltip}
      </span>
      {children}
    </div>
  );
}
