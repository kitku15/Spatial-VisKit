"use client";

import { Loader2 } from "lucide-react";

const VARIANT_CLS = {
  // Tier 1: solid Berry — max one per screen (Export Figure, Run GSEA, Compare…)
  primary:
    "bg-primary text-textInverse border-primary hover:bg-primary-dark hover:border-primary-dark shadow-sm",
  // Tier 3: quiet outlined secondary action (Export CSV, Pin, Copy…)
  secondary:
    "bg-panel text-textMain border-borderMain hover:border-borderDark hover:bg-app shadow-xs",
  // Ghost utility (Fit, Panel, Reset Zoom…)
  ghost:
    "bg-transparent text-textMuted border-transparent hover:bg-borderLight hover:text-textMain",
  // Destructive (Reset All, Clear Rules…)
  danger:
    "bg-danger-light/60 text-danger-dark border-danger/30 hover:bg-danger hover:text-textInverse hover:border-danger",
};

/**
 * Canonical toolbar action button (Design System Contract, Role 7).
 * Uniform h-8 (or h-7 when size="sm"), single-line label, crisp disabled/busy
 * states, width preserved while loading.
 *
 * Variants: "primary" | "secondary" (default; "outline" alias) | "ghost" | "danger".
 * `active` latches a toggle button into the Tier 2 dark-ink state.
 */
export default function ToolbarActionButton({
  children,
  onClick,
  disabled = false,
  loading = false,
  active = undefined,
  icon: Icon = null,
  variant = "secondary",
  size = "md",
  title,
  ariaLabel,
  className = "",
}) {
  const isSm = size === "sm";
  const iconOnly = !children;
  const heightCls = iconOnly
    ? isSm
      ? "h-7 w-7"
      : "h-8 w-8"
    : isSm
      ? "h-7 px-2.5 text-[11px]"
      : "h-8 px-3 text-xs";
  const resolvedVariant = variant === "outline" ? "secondary" : variant;
  const variantCls = active
    ? "bg-ink text-white border-ink shadow-sm"
    : VARIANT_CLS[resolvedVariant] || VARIANT_CLS.secondary;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={active === undefined ? undefined : active}
      aria-label={ariaLabel || (iconOnly ? title : undefined)}
      title={title}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed aria-busy:cursor-not-allowed ${heightCls} ${variantCls} ${className}`}
    >
      {loading ? (
        <Loader2
          size={isSm ? 12 : 13}
          aria-hidden="true"
          className="animate-spin shrink-0"
        />
      ) : Icon ? (
        <Icon size={isSm ? 12 : 13} aria-hidden="true" className="shrink-0" />
      ) : null}
      {!iconOnly && <span>{children}</span>}
    </button>
  );
}
