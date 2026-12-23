"use client";

import SlidingPillGroup from "./SlidingPillGroup";

/**
 * Canonical segmented pill / underline tab control built on SlidingPillGroup.
 * Locks geometry, padding, radius, and active indicator across all views.
 *
 * Variants (Design System Contract, Role 3 & 5):
 * - "surface" (default): elevated white pill on neutral track (parameter/scope switches)
 * - "neutral": dark ink pill with white text (primary canvas/view mode switches)
 * - "underline": sliding 2px Berry bar (page-level sub-navigation only)
 * - "primary": legacy alias of "neutral" (Berry is reserved for primary CTAs)
 *
 * @param {object} props
 * @param {Array<{id: string, label: string, icon?: any, disabled?: boolean, title?: string, badge?: any}>} [props.options]
 * @param {string} props.value
 * @param {(next: string) => void} props.onChange
 * @param {"surface" | "neutral" | "underline" | "primary"} [props.variant]
 * @param {"sm" | "md"} [props.size]
 * @param {string} [props.role]
 * @param {string} [props.ariaLabel]
 * @param {string} [props.className]
 */
export default function SegmentedControl({
  options = [],
  value,
  onChange,
  variant = "surface",
  size = "md",
  role = "group",
  ariaLabel,
  className = "",
}) {
  const isUnderline = variant === "underline";
  const isNeutral = variant === "neutral" || variant === "primary";
  const isSm = size === "sm";

  const containerCls = isUnderline
    ? `flex flex-wrap items-center gap-1 ${className}`
    : `inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 ${
        isSm ? "h-7" : "h-8"
      } ${className}`;

  const pillCls = isUnderline
    ? "bg-primary rounded-t"
    : isNeutral
      ? "rounded bg-ink shadow-sm"
      : "rounded bg-panel shadow-sm ring-1 ring-black/[0.08]";

  return (
    <SlidingPillGroup
      value={value}
      variant={isUnderline ? "underline" : "pill"}
      className={containerCls}
      pillClassName={pillCls}
      role={role}
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        const Icon = opt.icon || null;
        const ariaProps =
          role === "tablist"
            ? { role: "tab", "aria-selected": active }
            : { "aria-pressed": active };

        const btnCls = isUnderline
          ? `relative z-10 inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
              active ? "text-ink" : "text-textMuted hover:text-textMain"
            }`
          : `relative z-10 inline-flex items-center gap-1.5 h-full rounded font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
              isSm ? "px-2.5 text-[11px]" : "px-3 text-xs"
            } ${
              active
                ? isNeutral
                  ? "text-white"
                  : "text-ink"
                : "text-textMuted hover:text-textMain"
            }`;

        return (
          <button
            key={opt.id}
            type="button"
            disabled={opt.disabled}
            onClick={() => onChange(opt.id)}
            title={opt.title}
            className={btnCls}
            {...ariaProps}
          >
            {Icon && <Icon size={isSm ? 12 : 13} aria-hidden="true" />}
            <span>{opt.label}</span>
            {opt.badge != null && opt.badge !== false && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-borderLight text-textMain text-[10px] font-bold leading-none tabular-nums">
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </SlidingPillGroup>
  );
}
