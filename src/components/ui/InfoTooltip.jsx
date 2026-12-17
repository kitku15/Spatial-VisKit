"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ExternalLink } from "lucide-react";

/**
 * Shared, lightweight, accessible inline `?` help badge.
 * Renders its popover into document.body via a portal so it is never clipped
 * by overflow-hidden cards or scrollable tables.
 */
export default function InfoTooltip({
  title,
  what,
  lookFor,
  docsUrl,
  docsLabel = "Read full parameter guide",
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, placement: "top" });
  const btnRef = useRef(null);
  const popoverRef = useRef(null);
  const closeTimerRef = useRef(null);

  const updatePosition = useCallback(() => {
    const el = btnRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const POPOVER_W = 288;
    const POPOVER_H_EST = 150;
    const MARGIN = 10;

    // Prefer above; flip below if too close to top of viewport
    const placement = rect.top > POPOVER_H_EST + MARGIN ? "top" : "bottom";
    let left = rect.left + rect.width / 2 - POPOVER_W / 2;
    left = Math.max(
      MARGIN,
      Math.min(left, window.innerWidth - POPOVER_W - MARGIN),
    );
    const top = placement === "top" ? rect.top - 8 : rect.bottom + 8;

    setCoords({ top, left, placement });
  }, []);

  const handleOpen = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    updatePosition();
    setOpen(true);
  }, [updatePosition]);

  const handleScheduleClose = useCallback(() => {
    if (pinned) return;
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
    }, 120);
  }, [pinned]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (
        btnRef.current?.contains(e.target) ||
        popoverRef.current?.contains(e.target)
      ) {
        return;
      }
      setPinned(false);
      setOpen(false);
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") {
        setPinned(false);
        setOpen(false);
      }
    };
    const handleScrollOrResize = () => updatePosition();

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (!what && !lookFor && !docsUrl) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={title ? `Help: ${title}` : "Metric help"}
        aria-expanded={open}
        onMouseEnter={handleOpen}
        onMouseLeave={handleScheduleClose}
        onFocus={handleOpen}
        onBlur={handleScheduleClose}
        onClick={(e) => {
          e.stopPropagation();
          if (open && pinned) {
            setPinned(false);
            setOpen(false);
          } else {
            updatePosition();
            setPinned(true);
            setOpen(true);
          }
        }}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold leading-none border transition-colors align-middle ml-1 shrink-0 cursor-help select-none ${
          open
            ? "bg-primary text-textInverse border-primary"
            : "bg-app text-textMuted border-borderMain hover:bg-primary-light hover:text-primary hover:border-primary/40"
        } ${className}`}
      >
        ?
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            onMouseEnter={handleOpen}
            onMouseLeave={handleScheduleClose}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: 288,
              transform:
                coords.placement === "top" ? "translateY(-100%)" : "none",
              zIndex: 9999,
            }}
            className="bg-panel text-textMain border border-borderMain rounded-lg shadow-xl p-3 text-left pointer-events-auto"
          >
            {title && (
              <div className="text-xs font-bold text-textMain mb-1.5 pb-1 border-b border-borderLight">
                {title}
              </div>
            )}
            {what && (
              <p className="text-[11px] leading-relaxed text-textMain mb-1.5">
                <span className="font-semibold text-primary">What it is: </span>
                {what}
              </p>
            )}
            {lookFor && (
              <p className="text-[11px] leading-relaxed text-textMuted">
                <span className="font-semibold text-textMain">
                  What to look for:{" "}
                </span>
                {lookFor}
              </p>
            )}
            {docsUrl && (
              <div className="mt-2 pt-2 border-t border-borderLight">
                <a
                  href={docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                >
                  {docsLabel}
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
