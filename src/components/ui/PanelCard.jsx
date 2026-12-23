"use client";

import { forwardRef } from "react";
import CardHeader from "./CardHeader";

/**
 * Canonical data / plot / table container (Design System Contract, Role 9).
 * Cards wrap only charts, canvases, tables, or inspectors — never filter strips.
 * Pass `title` / `headerRight` / `tooltip` to render a standard CardHeader, or
 * omit them and render your own header inside `children`.
 */
const PanelCard = forwardRef(function PanelCard(
  {
    title = null,
    tooltip = null,
    badge = null,
    headerLeft = null,
    headerRight = null,
    bodyClassName = "flex-1 min-h-0 relative",
    className = "",
    children,
  },
  ref,
) {
  const hasHeader = title || headerLeft || headerRight || badge;
  return (
    <section
      ref={ref}
      className={`bg-panel border border-borderLight rounded-lg shadow-xs flex flex-col overflow-hidden min-w-0 ${className}`}
    >
      {hasHeader && (
        <CardHeader
          title={title}
          tooltip={tooltip}
          badge={badge}
          left={headerLeft}
          right={headerRight}
        />
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
});

export default PanelCard;

