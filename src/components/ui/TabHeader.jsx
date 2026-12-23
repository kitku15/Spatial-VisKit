"use client";

/**
 * Canonical single-row docked header rendered once in Layout.jsx above every tab.
 * Omits the duplicate subtitle (already shown under the active sidebar link)
 * to keep vertical chrome crisp and maximize workspace height.
 */
export default function TabHeader({
  icon: Icon = null,
  title,
  right = null,
  className = "",
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 shrink-0 ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {Icon && (
          <Icon
            size={16}
            aria-hidden="true"
            className="text-textMuted shrink-0"
          />
        )}
        <h1 className="text-sm font-bold tracking-tight text-textMain leading-none truncate">
          {title}
        </h1>
      </div>
      {right && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{right}</div>
      )}
    </div>
  );
}
