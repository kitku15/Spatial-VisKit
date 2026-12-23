"use client";

/**
 * Full-bleed docked toolbar strip that attaches flush beneath Layout's TabHeader.
 * Eliminates floating filter boxes on bg-app and optionally docks an underline
 * sub-tab strip cleanly along its bottom border.
 */
export default function DockedToolbar({
  children,
  subRow = null,
  subtabs = null,
  className = "",
}) {
  return (
    <div
      className={`bg-panel border-b border-borderLight shrink-0 z-10 ${className}`}
    >
      {children && (
        <div className="px-5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {children}
        </div>
      )}
      {subRow && (
        <div className="px-5 py-2 border-t border-borderLight/70 bg-app/35 flex flex-wrap items-center gap-x-4 gap-y-2">
          {subRow}
        </div>
      )}
      {subtabs && (
        <div className="px-5 border-t border-borderLight/70">{subtabs}</div>
      )}
    </div>
  );
}
