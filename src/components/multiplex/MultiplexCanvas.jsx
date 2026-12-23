"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";

const VERT_SRC = `
  attribute vec2 a_pos;
  attribute vec4 a_color;
  uniform vec2 u_center;
  uniform float u_scale;
  uniform vec2 u_viewport;
  uniform float u_pointSize;
  varying vec4 v_color;
  void main() {
    vec2 screen = vec2(
      (a_pos.x - u_center.x) * u_scale,
      -(a_pos.y - u_center.y) * u_scale
    );
    gl_Position = vec4(screen / (u_viewport * 0.5), 0.0, 1.0);
    gl_PointSize = u_pointSize;
    v_color = a_color;
  }
`;

const FRAG_SRC = `
  precision mediump float;
  varying vec4 v_color;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float alpha = smoothstep(0.5, 0.4, d) * v_color.a;
    gl_FragColor = vec4(v_color.rgb, alpha);
  }
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const err = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader error: ${err}`);
  }
  return sh;
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

/**
 * 60fps WebGL interactive spatial canvas for Multiplex Gene Overlay.
 * Supports Vitessce/3D-style drag panning, smooth cursor-anchored scroll zoom,
 * zoom HUD, and frame-locked click-to-zoom sample labels.
 */
function MultiplexCanvas({
  positions,
  colors,
  count,
  bounds,
  isLight = false,
  sampleLabels = [],
  showSampleLabels = false,
  cellCountLabel = "",
  cellCountTitle = "",
  viewKey = "",
  exportCanvasRef,
}) {
  const wrapperRef = useRef(null);
  const internalCanvasRef = useRef(null);
  const glStateRef = useRef(null);
  const labelElsRef = useRef(new Map());

  // Live camera & target camera (for silky damped wheel zoom + click-to-zoom tweens)
  const camRef = useRef({ cx: 0, cy: 0, scale: 1 });
  const targetCamRef = useRef({ cx: 0, cy: 0, scale: 1 });
  const tweenRef = useRef(null);
  const rafRef = useRef(null);
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const lastViewKeyRef = useRef("");

  const [isDragging, setIsDragging] = useState(false);
  const [focusedSample, setFocusedSample] = useState(null);

  // Estimate typical world-space center-to-center cell spacing using a fast
  // 64x64 tissue occupancy grid so empty slide margins don't inflate spacing.
  const cellSpacingWorld = useMemo(() => {
    if (!positions || !bounds || count <= 0) return 10;
    const spanX = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const spanY = Math.max(bounds.maxY - bounds.minY, 1e-6);
    const GRID = 64;
    const occ = new Uint8Array(GRID * GRID);
    const step = Math.max(1, Math.floor(count / 40000));
    let occupiedBins = 0;

    for (let i = 0; i < count; i += step) {
      const x = positions[i * 2];
      const y = positions[i * 2 + 1];
      const gx = Math.min(GRID - 1, Math.max(0, Math.floor(((x - bounds.minX) / spanX) * GRID)));
      const gy = Math.min(GRID - 1, Math.max(0, Math.floor(((y - bounds.minY) / spanY) * GRID)));
      const idx = gy * GRID + gx;
      if (occ[idx] === 0) {
        occ[idx] = 1;
        occupiedBins++;
      }
    }

    const binArea = (spanX / GRID) * (spanY / GRID);
    const tissueArea = Math.max(1, occupiedBins) * binArea;
    return Math.sqrt(tissueArea / Math.max(count, 1));
  }, [positions, bounds, count]);

  const computeFitCamera = useCallback(
    (b = bounds, padRatio = 0.86) => {
      const el = wrapperRef.current;
      if (!el || !b) return { cx: 0, cy: 0, scale: 1 };
      const w = Math.max(el.clientWidth, 100);
      const h = Math.max(el.clientHeight, 100);
      const spanX = Math.max(b.maxX - b.minX, 1);
      const spanY = Math.max(b.maxY - b.minY, 1);
      const scale = Math.min((w * padRatio) / spanX, (h * padRatio) / spanY);
      return {
        cx: (b.minX + b.maxX) * 0.5,
        cy: (b.minY + b.maxY) * 0.5,
        scale,
      };
    },
    [bounds],
  );

  // Sync floating sample label DOM elements in the exact same frame as WebGL draw
  const syncLabelPositions = useCallback(() => {
    const el = wrapperRef.current;
    if (!el || !showSampleLabels || sampleLabels.length === 0) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const { cx, cy, scale } = camRef.current;

    for (const s of sampleLabels) {
      const node = labelElsRef.current.get(s.sample);
      if (!node) continue;
      const px = w * 0.5 + (s.x - cx) * scale;
      const py = h * 0.5 + (s.minY - cy) * scale;
      const inBounds = px >= 12 && px <= w - 12 && py >= 28 && py <= h - 8;
      if (!inBounds) {
        node.style.opacity = "0";
        node.style.pointerEvents = "none";
      } else {
        node.style.opacity = "1";
        node.style.pointerEvents = "auto";
        node.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, calc(-100% - 10px))`;
      }
    }
  }, [showSampleLabels, sampleLabels]);

  const drawFrame = useCallback(() => {
    const state = glStateRef.current;
    const canvas = internalCanvasRef.current;
    const wrapper = wrapperRef.current;
    if (!state || !canvas || !wrapper) return;

    const { gl, prog, locs, posBuf, colBuf } = state;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(wrapper.clientWidth, 1);
    const cssH = Math.max(wrapper.clientHeight, 1);
    const needW = Math.round(cssW * dpr);
    const needH = Math.round(cssH * dpr);
    if (canvas.width !== needW || canvas.height !== needH) {
      canvas.width = needW;
      canvas.height = needH;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);
    if (isLight) {
      gl.clearColor(1, 1, 1, 1);
    } else {
      gl.clearColor(0.03, 0.04, 0.06, 1);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (count > 0 && positions && colors) {
      // Auto-size dots from local cell spacing and current zoom so cells stay
      // distinct without overlapping at any zoom level.
      const autoCssPx = Math.max(
        1.4,
        Math.min(18, cellSpacingWorld * camRef.current.scale * 0.85),
      );
      gl.useProgram(prog);
      gl.uniform2f(locs.u_center, camRef.current.cx, camRef.current.cy);
      gl.uniform1f(locs.u_scale, camRef.current.scale);
      gl.uniform2f(locs.u_viewport, cssW, cssH);
      gl.uniform1f(locs.u_pointSize, Math.max(1.5, autoCssPx * dpr));

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(locs.a_pos);
      gl.vertexAttribPointer(locs.a_pos, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
      gl.enableVertexAttribArray(locs.a_color);
      gl.vertexAttribPointer(locs.a_color, 4, gl.UNSIGNED_BYTE, true, 0, 0);

      gl.drawArrays(gl.POINTS, 0, count);
    }

    syncLabelPositions();
  }, [count, positions, colors, isLight, cellSpacingWorld, syncLabelPositions]);

  // Continuous animation step only while camera is easing toward targetCamRef or tweening
  const scheduleRender = useCallback(() => {
    if (rafRef.current) return;
    const tick = (now) => {
      rafRef.current = null;
      let keepGoing = false;

      const tw = tweenRef.current;
      if (tw) {
        if (tw.start === null) tw.start = now;
        const rawT = Math.min(1, (now - tw.start) / tw.duration);
        const t = 1 - Math.pow(1 - rawT, 3);
        camRef.current = {
          cx: tw.from.cx + (tw.to.cx - tw.from.cx) * t,
          cy: tw.from.cy + (tw.to.cy - tw.from.cy) * t,
          scale: tw.from.scale + (tw.to.scale - tw.from.scale) * t,
        };
        targetCamRef.current = { ...camRef.current };
        if (rawT < 1) {
          keepGoing = true;
        } else {
          tweenRef.current = null;
        }
      } else {
        const cur = camRef.current;
        const tgt = targetCamRef.current;
        const dx = tgt.cx - cur.cx;
        const dy = tgt.cy - cur.cy;
        const ds = tgt.scale - cur.scale;
        const eps = Math.max(cur.scale * 1e-4, 1e-7);
        if (
          Math.abs(dx) * cur.scale > 0.15 ||
          Math.abs(dy) * cur.scale > 0.15 ||
          Math.abs(ds) > eps
        ) {
          const k = 0.28;
          camRef.current = {
            cx: cur.cx + dx * k,
            cy: cur.cy + dy * k,
            scale: cur.scale + ds * k,
          };
          keepGoing = true;
        } else {
          camRef.current = { ...tgt };
        }
      }

      drawFrame();
      if (keepGoing) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [drawFrame]);

  // Initialize WebGL once
  useEffect(() => {
    const canvas = internalCanvasRef.current;
    if (!canvas) return undefined;
    if (exportCanvasRef) exportCanvasRef.current = canvas;

    const gl = canvas.getContext("webgl", {
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (!gl) return undefined;

    const prog = createProgram(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const state = {
      gl,
      prog,
      posBuf: gl.createBuffer(),
      colBuf: gl.createBuffer(),
      locs: {
        a_pos: gl.getAttribLocation(prog, "a_pos"),
        a_color: gl.getAttribLocation(prog, "a_color"),
        u_center: gl.getUniformLocation(prog, "u_center"),
        u_scale: gl.getUniformLocation(prog, "u_scale"),
        u_viewport: gl.getUniformLocation(prog, "u_viewport"),
        u_pointSize: gl.getUniformLocation(prog, "u_pointSize"),
      },
    };
    glStateRef.current = state;

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      gl.deleteBuffer(state.posBuf);
      gl.deleteBuffer(state.colBuf);
      gl.deleteProgram(prog);
      glStateRef.current = null;
      if (exportCanvasRef) exportCanvasRef.current = null;
    };
  }, [exportCanvasRef]);

  // Upload GPU buffers whenever positions/colors change
  useEffect(() => {
    const state = glStateRef.current;
    if (!state || !positions || !colors) return;
    const { gl, posBuf, colBuf } = state;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);

    if (lastViewKeyRef.current !== viewKey && bounds) {
      lastViewKeyRef.current = viewKey;
      const fit = computeFitCamera(bounds, 0.88);
      camRef.current = fit;
      targetCamRef.current = { ...fit };
      tweenRef.current = null;
      setFocusedSample(null);
    }
    drawFrame();
  }, [positions, colors, count, bounds, viewKey, computeFitCamera, drawFrame]);

  // Redraw when theme / spacing / labels change
  useEffect(() => {
    drawFrame();
  }, [isLight, cellSpacingWorld, sampleLabels, showSampleLabels, drawFrame]);

  // ResizeObserver keeps canvas sharp & labels aligned
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => drawFrame());
    ro.observe(wrapper);
    return () => ro.disconnect();
  }, [drawFrame]);

  // Cursor-centered smooth scroll-wheel zoom (non-passive so page doesn't scroll)
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return undefined;

    const onWheel = (e) => {
      e.preventDefault();
      tweenRef.current = null;
      const rect = wrapper.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width * 0.5;
      const my = e.clientY - rect.top - rect.height * 0.5;

      const tgt = targetCamRef.current;
      const factor = Math.exp(-e.deltaY * 0.0016);
      const fit = computeFitCamera(bounds, 0.88);
      const minScale = fit.scale * 0.35;
      const maxScale = fit.scale * 45;
      const nextScale = Math.max(minScale, Math.min(maxScale, tgt.scale * factor));

      // Keep world point under cursor fixed
      const worldX = tgt.cx + mx / tgt.scale;
      const worldY = tgt.cy + my / tgt.scale;
      targetCamRef.current = {
        cx: worldX - mx / nextScale,
        cy: worldY - my / nextScale,
        scale: nextScale,
      };
      scheduleRender();
    };

    wrapper.addEventListener("wheel", onWheel, { passive: false });
    return () => wrapper.removeEventListener("wheel", onWheel);
  }, [bounds, computeFitCamera, scheduleRender]);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest("button")) return;
    tweenRef.current = null;
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    const cur = camRef.current;
    const next = {
      cx: cur.cx - dx / cur.scale,
      cy: cur.cy - dy / cur.scale,
      scale: cur.scale,
    };
    camRef.current = next;
    targetCamRef.current = { ...next };
    drawFrame();
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const tweenTo = (toCam, duration = 320) => {
    tweenRef.current = {
      from: { ...camRef.current },
      to: toCam,
      start: null,
      duration,
    };
    scheduleRender();
  };

  const handleResetView = () => {
    setFocusedSample(null);
    tweenTo(computeFitCamera(bounds, 0.88), 320);
  };

  const handleZoomStep = (mult) => {
    tweenRef.current = null;
    const tgt = targetCamRef.current;
    const fit = computeFitCamera(bounds, 0.88);
    const nextScale = Math.max(
      fit.scale * 0.35,
      Math.min(fit.scale * 45, tgt.scale * mult),
    );
    targetCamRef.current = { ...tgt, scale: nextScale };
    scheduleRender();
  };

  const handleFocusSample = (s) => {
    const el = wrapperRef.current;
    if (!el) return;
    const w = Math.max(el.clientWidth, 100);
    const h = Math.max(el.clientHeight, 100);
    const spanX = Math.max(s.spanX || 400, 1);
    const spanY = Math.max(s.spanY || 400, 1);
    const scale = Math.min((w * 0.74) / spanX, (h * 0.74) / spanY);
    setFocusedSample(s.sample);
    tweenTo({ cx: s.x, cy: s.y, scale }, 340);
  };

  return (
    <div
      ref={wrapperRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleResetView}
      className={`relative w-full h-full select-none overflow-hidden ${
        isDragging ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      <canvas ref={internalCanvasRef} className="block w-full h-full" />

      {/* Top-left Reset View pill when focused on a sample */}
      {focusedSample && (
        <div className="absolute top-3 left-3 z-30">
          <button
            type="button"
            onClick={handleResetView}
            className={`inline-flex items-center gap-1.5 rounded-lg backdrop-blur-md border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              isLight
                ? "bg-white/95 hover:bg-white border-borderMain hover:border-primary text-textMain shadow-md"
                : "bg-header/90 hover:bg-header border-white/20 hover:border-pink-400/70 text-white shadow-lg"
            }`}
          >
            <span>← All Samples</span>
            <span
              className={`text-[10px] font-normal ${
                isLight ? "text-textMuted" : "text-zinc-300"
              }`}
            >
              ({focusedSample})
            </span>
          </button>
        </div>
      )}

      {/* Frame-locked floating sample labels (anchored above each biopsy) */}
      {showSampleLabels && sampleLabels.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {sampleLabels.map((s) => {
            const isFocused = focusedSample === s.sample;
            return (
              <div
                key={s.sample}
                ref={(node) => {
                  if (node) labelElsRef.current.set(s.sample, node);
                  else labelElsRef.current.delete(s.sample);
                }}
                style={{ opacity: 0, willChange: "transform" }}
                className="absolute top-0 left-0 transition-opacity duration-150"
              >
                <button
                  type="button"
                  onClick={() => handleFocusSample(s)}
                  title={`Zoom to ${s.sample} (${s.nCells.toLocaleString()} cells)`}
                  className={`rounded-lg backdrop-blur-md border px-2.5 py-1 text-[11px] flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    isFocused
                      ? "bg-primary/95 border-primary text-white shadow-lg"
                      : isLight
                        ? "bg-white/95 hover:bg-white border-borderMain hover:border-primary text-textMain shadow-md"
                        : "bg-header/90 hover:bg-header border-white/15 hover:border-pink-400/70 text-zinc-100 shadow-lg"
                  }`}
                >
                  <strong
                    className={`font-semibold ${
                      isFocused || !isLight ? "text-white" : "text-textMain"
                    }`}
                  >
                    {s.sample}
                  </strong>
                  {s.condition && (
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                        isFocused
                          ? "bg-white/20 border-white/30 text-white"
                          : isLight
                            ? "bg-primary-light border-primary/25 text-primary-dark"
                            : "bg-pink-500/20 border-pink-400/30 text-pink-200"
                      }`}
                    >
                      {s.condition}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom-left Cell Count HUD */}
      {cellCountLabel && (
        <div
          className={`absolute bottom-3 left-3 z-30 rounded-lg backdrop-blur-md border px-2.5 py-1.5 text-[11px] font-semibold tabular-nums whitespace-nowrap pointer-events-auto ${
            isLight
              ? "bg-white/95 border-borderMain text-textMain shadow-md"
              : "bg-header/90 border-white/15 text-zinc-100 shadow-lg"
          }`}
          title={cellCountTitle}
        >
          {cellCountLabel}
        </div>
      )}

      {/* Bottom-right Zoom & Reset HUD */}
      <div
        className={`absolute bottom-3 right-3 z-30 flex items-center gap-1 rounded-lg backdrop-blur-md border p-1 ${
          isLight
            ? "bg-white/95 border-borderMain text-textMain shadow-md"
            : "bg-header/90 border-white/15 text-zinc-100 shadow-lg"
        }`}
      >
        <button
          type="button"
          onClick={() => handleZoomStep(1.45)}
          title="Zoom in"
          aria-label="Zoom in"
          className={`w-8 h-8 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
            isLight ? "hover:bg-hover" : "hover:bg-white/15"
          }`}
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(1 / 1.45)}
          title="Zoom out"
          aria-label="Zoom out"
          className={`w-8 h-8 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
            isLight ? "hover:bg-hover" : "hover:bg-white/15"
          }`}
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          title="Reset view (or double-click)"
          aria-label="Reset view"
          className={`w-8 h-8 inline-flex items-center justify-center rounded transition-colors cursor-pointer ${
            isLight ? "hover:bg-hover" : "hover:bg-white/15"
          }`}
        >
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
}

export default memo(MultiplexCanvas);
