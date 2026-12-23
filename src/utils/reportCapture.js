"use client";

/**
 * Unified, chrome-free figure capture helpers for "Pin to Report" snapshots.
 * Always preserves natural aspect ratios and uses synchronous WebGL render hooks
 * (__capturePng) so preserveDrawingBuffer:false Three.js canvases never capture blank.
 */

export function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

export async function measureDataUrl(dataUrl) {
  const img = await loadImageFromDataUrl(dataUrl);
  return {
    width: img.naturalWidth || img.width || 1200,
    height: img.naturalHeight || img.height || 800,
  };
}

/**
 * Capture one or more native GPU spatial/3D canvases inside `containerEl`.
 * - Single canvas: returns its exact crisp PNG directly.
 * - Multiple canvases (e.g., SpatialCCC 3-panel or Condition Tissue split grid):
 *   composites all panels onto one high-DPI canvas preserving their relative layout & aspect ratios.
 */
export async function captureSpatialContainer(
  containerEl,
  { bgColor = "#0b0e14" } = {},
) {
  if (!containerEl) {
    throw new Error("No container element available to capture.");
  }

  const hosts = Array.from(
    containerEl.querySelectorAll('[data-spatial-canvas="true"]'),
  ).filter((el) => typeof el.__capturePng === "function");

  if (hosts.length === 0) {
    // Fallback to raw <canvas> if present
    const rawCanvas = containerEl.querySelector("canvas");
    if (rawCanvas) {
      return captureCanvasElement(rawCanvas, { bgColor });
    }
    throw new Error("No active WebGL canvas found to capture.");
  }

  if (hosts.length === 1) {
    const dataUrl = hosts[0].__capturePng();
    if (!dataUrl) throw new Error("Canvas snapshot returned empty data.");
    const { width, height } = await measureDataUrl(dataUrl);
    return { dataUrl, width, height };
  }

  // Multi-panel composite preserving exact on-screen relative geometry
  const parentRect = containerEl.getBoundingClientRect();
  const baseW = Math.max(1, parentRect.width);
  const baseH = Math.max(1, parentRect.height);
  const scale = Math.min(2, 2000 / Math.max(baseW, baseH));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = Math.round(baseW * scale);
  outCanvas.height = Math.round(baseH * scale);
  const ctx = outCanvas.getContext("2d");
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

  for (const host of hosts) {
    const png = host.__capturePng();
    if (!png) continue;
    const img = await loadImageFromDataUrl(png);
    const rect = host.getBoundingClientRect();
    const dx = Math.round((rect.left - parentRect.left) * scale);
    const dy = Math.round((rect.top - parentRect.top) * scale);
    const dw = Math.max(1, Math.round(rect.width * scale));
    const dh = Math.max(1, Math.round(rect.height * scale));

    ctx.drawImage(img, dx, dy, dw, dh);

    // Subtle divider border around each sub-panel
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = Math.max(1, Math.round(scale));
    ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);

    // Optional clean panel label badge if ancestor sets data-report-panel-label
    const labelHost = host.closest("[data-report-panel-label]");
    const panelLabel = labelHost?.getAttribute("data-report-panel-label");
    if (panelLabel) {
      const fontSize = Math.max(11, Math.round(11 * scale));
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      const textW = ctx.measureText(panelLabel).width;
      const padX = Math.round(8 * scale);
      const padY = Math.round(4 * scale);
      const boxH = fontSize + padY * 2;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(dx + 8 * scale, dy + 8 * scale, textW + padX * 2, boxH);
      ctx.fillStyle = "#f8fafc";
      ctx.textBaseline = "middle";
      ctx.fillText(
        panelLabel,
        dx + 8 * scale + padX,
        dy + 8 * scale + boxH / 2,
      );
    }
  }

  return {
    dataUrl: outCanvas.toDataURL("image/png"),
    width: outCanvas.width,
    height: outCanvas.height,
  };
}

/**
 * Snapshot a live 2D/WebGL <canvas> element onto a clean background.
 */
export async function captureCanvasElement(
  canvasEl,
  { bgColor = "#0b0e14" } = {},
) {
  if (!canvasEl) throw new Error("No canvas element available.");
  const w = canvasEl.width || canvasEl.clientWidth || 1200;
  const h = canvasEl.height || canvasEl.clientHeight || 800;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvasEl, 0, 0, w, h);
  return {
    dataUrl: out.toDataURL("image/png"),
    width: w,
    height: h,
  };
}

/**
 * Rasterize an inline SVG (e.g. PathwayDiagram2D or D3 Chord) at crisp 2x scale.
 */
export async function captureSvgElement(
  svgEl,
  { bgColor = "#ffffff", scale = 2 } = {},
) {
  if (!svgEl) throw new Error("No SVG element available.");
  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox?.baseVal;
  const w = Math.max(1, Math.round(rect.width || vb?.width || 960));
  const h = Math.max(1, Math.round(rect.height || vb?.height || 540));

  const clone = svgEl.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));

  const serialized = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([serialized], {
    type: "image/svg+xml;charset=utf-8",
  });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = await loadImageFromDataUrl(blobUrl);
    const out = document.createElement("canvas");
    out.width = Math.round(w * scale);
    out.height = Math.round(h * scale);
    const ctx = out.getContext("2d");
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(img, 0, 0, out.width, out.height);
    return {
      dataUrl: out.toDataURL("image/png"),
      width: out.width,
      height: out.height,
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
