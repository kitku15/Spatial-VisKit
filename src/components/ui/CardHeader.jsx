"use client";

/**
 * Canonical workspace panel/card header (Design System Contract, Role 9).
 * Fixed min-h-10, px-3.5, quiet bg-app/70 surface, 12px bold title left,
 * compact h-7 controls/actions right. Pairs with PanelCard.
 */
export default function CardHeader({
  title,
  badge = null,
  tooltip = null,
  left = null,
  right = null,
  className = "",
}) {
  return (
    <div
      className={`bg-app/70 border-b border-borderLight px-3.5 py-1.5 min-h-10 flex flex-wrap items-center justify-between gap-2 shrink-0 ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {left}
        {title && (
          <h3 className="text-xs font-bold text-textMain truncate flex items-center gap-1">
            <span className="truncate">{title}</span>
            {tooltip}
          </h3>
        )}
        {badge}
      </div>
      {right && (
        <div className="flex flex-wrap items-center gap-2 ml-auto shrink-0">
          {right}
        </div>
      )}
    </div>
  );
}
