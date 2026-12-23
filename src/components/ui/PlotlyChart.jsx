"use client";

import { memo, useEffect, useRef } from "react";
import Plotly from "plotly.js-dist-min";

/**
 * React 19-native wrapper around `plotly.js-dist-min` using `Plotly.react()`.
 * Drop-in replacement for `react-plotly.js/factory` covering all props and
 * event handlers used across Spatial-VisKit.
 */
function PlotlyChart({
  data,
  layout,
  config,
  style,
  className,
  useResizeHandler = false,
  onClick,
  onHover,
  onUnhover,
  onSelected,
  onRelayout,
}) {
  const containerRef = useRef(null);
  const handlersRef = useRef({
    onClick,
    onHover,
    onUnhover,
    onSelected,
    onRelayout,
  });

  useEffect(() => {
    handlersRef.current = {
      onClick,
      onHover,
      onUnhover,
      onSelected,
      onRelayout,
    };
  }, [onClick, onHover, onUnhover, onSelected, onRelayout]);

  // Render / update chart via Plotly.react()
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    const safeData = Array.isArray(data) ? data : [];
    const safeLayout = layout ? { ...layout } : {};
    const safeConfig = config ? { ...config } : {};

    Promise.resolve(Plotly.react(el, safeData, safeLayout, safeConfig)).then(
      () => {
        if (cancelled || !containerRef.current) return;
        // Re-bind Plotly DOM events cleanly on the graph div
        if (typeof el.removeAllListeners === "function") {
          el.removeAllListeners("plotly_click");
          el.removeAllListeners("plotly_hover");
          el.removeAllListeners("plotly_unhover");
          el.removeAllListeners("plotly_selected");
          el.removeAllListeners("plotly_relayout");
        }
        if (typeof el.on === "function") {
          el.on("plotly_click", (ev) => handlersRef.current.onClick?.(ev));
          el.on("plotly_hover", (ev) => handlersRef.current.onHover?.(ev));
          el.on("plotly_unhover", (ev) => handlersRef.current.onUnhover?.(ev));
          el.on("plotly_selected", (ev) =>
            handlersRef.current.onSelected?.(ev),
          );
          el.on("plotly_relayout", (ev) =>
            handlersRef.current.onRelayout?.(ev),
          );
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [data, layout, config]);

  // ResizeObserver when useResizeHandler is enabled
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !useResizeHandler || typeof ResizeObserver === "undefined") {
      return;
    }

    let rafId = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (
          containerRef.current &&
          containerRef.current.offsetParent !== null
        ) {
          try {
            Plotly.Plots.resize(containerRef.current);
          } catch {
            // Ignore resize calls on unmounted or zero-size containers
          }
        }
      });
    });

    observer.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [useResizeHandler]);

  // Purge Plotly instance on unmount to free WebGL contexts & listeners
  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) {
        try {
          Plotly.purge(el);
        } catch {
          // Ignore purge errors during teardown
        }
      }
    };
  }, []);

  return <div ref={containerRef} className={className} style={style} />;
}

export default memo(PlotlyChart);
