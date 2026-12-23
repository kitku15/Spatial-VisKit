"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Lightweight iOS-style segmented control / sliding tab-bar container.
 * Renders a single sliding indicator behind (variant="pill") or beneath
 * (variant="underline") whichever child button has aria-selected="true",
 * aria-pressed="true", or data-active="true".
 */
export default function SlidingPillGroup({
  value,
  variant = "pill",
  className = "",
  pillClassName,
  children,
  ...rest
}) {
  const containerRef = useRef(null);
  const [pill, setPill] = useState(null);
  const [ready, setReady] = useState(false);

  const isUnderline = variant === "underline";
  const resolvedPillClass =
    pillClassName ??
    (isUnderline
      ? "bg-primary rounded-full"
      : "rounded-lg bg-panel shadow-sm ring-1 ring-black/[0.06]");

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const active = container.querySelector(
      '[aria-selected="true"], [aria-pressed="true"], [data-active="true"]',
    );
    if (!active) {
      setPill(null);
      return;
    }
    const next = {
      left: active.offsetLeft,
      top: active.offsetTop,
      width: active.offsetWidth,
      height: active.offsetHeight,
    };
    setPill((prev) =>
      prev &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.width === next.width &&
      prev.height === next.height
        ? prev
        : next,
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [value, measure]);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    Array.from(container.children).forEach((child) => {
      if (child.getAttribute("data-sliding-pill") !== "true") {
        ro.observe(child);
      }
    });
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div
      ref={containerRef}
      data-sliding-pill-group="true"
      className={`relative ${className}`}
      {...rest}
    >
      {pill && (
        <span
          aria-hidden="true"
          data-sliding-pill="true"
          className={`pointer-events-none absolute left-0 top-0 ${
            isUnderline ? "z-20" : "z-0"
          } will-change-[transform,width] ${
            ready
              ? "transition-[transform,width,height] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
              : ""
          } ${resolvedPillClass}`}
          style={
            isUnderline
              ? {
                  width: `${pill.width}px`,
                  height: "2px",
                  transform: `translate3d(${pill.left}px, ${pill.top + pill.height - 2}px, 0)`,
                }
              : {
                  width: `${pill.width}px`,
                  height: `${pill.height}px`,
                  transform: `translate3d(${pill.left}px, ${pill.top}px, 0)`,
                }
          }
        />
      )}
      {children}
    </div>
  );
}
