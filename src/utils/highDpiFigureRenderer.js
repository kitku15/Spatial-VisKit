import { API_BASE_URL } from "../config/config";

// Accurate 9-stop scientific colormaps matching Vitessce / matplotlib
const COLORMAP_STOPS = {
  plasma: [
    [13, 8, 135],
    [70, 3, 159],
    [114, 1, 168],
    [156, 23, 158],
    [189, 55, 134],
    [216, 87, 107],
    [237, 121, 83],
    [251, 159, 58],
    [240, 249, 33],
  ],
  viridis: [
    [68, 1, 84],
    [72, 40, 120],
    [62, 73, 137],
    [49, 104, 142],
    [38, 130, 142],
    [31, 158, 137],
    [53, 183, 121],
    [110, 206, 88],
    [253, 231, 37],
  ],
  magma: [
    [0, 0, 4],
    [28, 16, 68],
    [79, 18, 123],
    [129, 37, 129],
    [181, 54, 122],
    [229, 80, 100],
    [251, 135, 97],
    [254, 194, 135],
    [252, 253, 191],
  ],
  inferno: [
    [0, 0, 4],
    [31, 12, 72],
    [85, 15, 109],
    [136, 34, 106],
    [186, 54, 85],
    [227, 89, 51],
    [249, 140, 10],
    [249, 201, 50],
    [252, 255, 164],
  ],
  greys: [
    [247, 247, 247],
    [217, 217, 217],
    [189, 189, 189],
    [150, 150, 150],
    [115, 115, 115],
    [82, 82, 82],
    [55, 55, 55],
    [37, 37, 37],
    [0, 0, 0],
  ],
  blues: [
    [247, 251, 255],
    [222, 235, 247],
    [198, 219, 239],
    [158, 202, 225],
    [107, 174, 214],
    [66, 146, 198],
    [33, 113, 181],
    [8, 81, 156],
    [8, 48, 107],
  ],
  reds: [
    [255, 245, 240],
    [254, 224, 210],
    [252, 187, 161],
    [252, 146, 114],
    [251, 106, 74],
    [239, 59, 44],
    [203, 24, 29],
    [165, 15, 21],
    [103, 0, 13],
  ],
};

function buildColormapLut(name = "plasma") {
  const key = String(name || "plasma").toLowerCase();
  const stops = COLORMAP_STOPS[key] || COLORMAP_STOPS.plasma;
  const lut = new Array(256);
  const segs = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * segs;
    const idx = Math.min(segs - 1, Math.floor(t));
    const f = t - idx;
    const a = stops[idx];
    const b = stops[idx + 1];
    const r = Math.round(a[0] + (b[0] - a[0]) * f);
    const g = Math.round(a[1] + (b[1] - a[1]) * f);
    const bl = Math.round(a[2] + (b[2] - a[2]) * f);
    lut[i] = `rgb(${r},${g},${bl})`;
  }
  return lut;
}

/**
 * Compute an OrthographicView camera that fits all points inside (cssW × cssH)
 * with 4% padding on each side.
 * Deck.gl OrthographicView uses flipY=true (screenY increases downward):
 *   screenX = cssW/2 + (wx - targetX) * 2^zoom
 *   screenY = cssH/2 + (wy - targetY) * 2^zoom
 * Vitessce's EmbeddingScatterplotSubscriber negates Y for UMAP so +UMAP_2 points
 * upward (targetY = -midY, wy = -y); Spatial coordinates are not negated.
 */
function computeAutoCamera(xs, ys, cssW, cssH, negateY = false) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = ys[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    return { targetX: 0, targetY: 0, zoom: 0 };
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const scaleFactor = Math.min((cssW * 0.92) / spanX, (cssH * 0.92) / spanY);
  const midY = (minY + maxY) / 2;
  return {
    targetX: (minX + maxX) / 2,
    targetY: negateY ? -midY : midY,
    zoom: Math.log2(Math.max(scaleFactor, 1e-8)),
  };
}

/**
 * Draw crisp native Canvas2D scatter dots (used for UMAP and centroid Spatial views).
 * Batches by color string and culls off-screen points for 85k+ cell performance.
 */
function drawHighDpiScatter({
  ctx,
  xs,
  ys,
  colors,
  selectedMask,
  originX,
  originY,
  cssW,
  cssH,
  scale,
  camera,
  baseRadiusCss = 2.0,
  dimColor = "rgba(180,188,200,0.22)",
  sortOrder = null,
  negateY = false,
}) {
  const pw = cssW * scale;
  const ph = cssH * scale;
  const pxPerWorld = Math.pow(2, camera.zoom) * scale;
  const halfW = pw / 2;
  const halfH = ph / 2;
  const tx = camera.targetX;
  const ty = camera.targetY;
  const r = Math.max(1.1 * scale, baseRadiusCss * scale);
  const margin = r + 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(originX, originY, pw, ph);
  ctx.clip();

  // Pass 1: dimmed unselected cells (if a subset is selected)
  if (selectedMask) {
    ctx.fillStyle = dimColor;
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      if (selectedMask[i]) continue;
      const wy = negateY ? -ys[i] : ys[i];
      const sx = halfW + (xs[i] - tx) * pxPerWorld;
      const sy = halfH + (wy - ty) * pxPerWorld;
      if (sx < -margin || sx > pw + margin || sy < -margin || sy > ph + margin)
        continue;
      const gx = originX + sx;
      const gy = originY + sy;
      ctx.moveTo(gx + r, gy);
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Pass 2: active cells (batched by color or drawn in expression order)
  if (sortOrder) {
    for (let k = 0; k < sortOrder.length; k++) {
      const i = sortOrder[k];
      if (selectedMask && !selectedMask[i]) continue;
      const wy = negateY ? -ys[i] : ys[i];
      const sx = halfW + (xs[i] - tx) * pxPerWorld;
      const sy = halfH + (wy - ty) * pxPerWorld;
      if (sx < -margin || sx > pw + margin || sy < -margin || sy > ph + margin)
        continue;
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(originX + sx, originY + sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const byColor = new Map();
    for (let i = 0; i < xs.length; i++) {
      if (selectedMask && !selectedMask[i]) continue;
      const wy = negateY ? -ys[i] : ys[i];
      const sx = halfW + (xs[i] - tx) * pxPerWorld;
      const sy = halfH + (wy - ty) * pxPerWorld;
      if (sx < -margin || sx > pw + margin || sy < -margin || sy > ph + margin)
        continue;
      const col = colors[i];
      let bucket = byColor.get(col);
      if (!bucket) {
        bucket = [];
        byColor.set(col, bucket);
      }
      bucket.push(originX + sx, originY + sy);
    }
    byColor.forEach((coords, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let j = 0; j < coords.length; j += 2) {
        const gx = coords[j];
        const gy = coords[j + 1];
        ctx.moveTo(gx + r, gy);
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    });
  }

  ctx.restore();
}

/**
 * Draw crisp native Canvas2D cell polygons (from segmentations_${sample}.json).
 * Culls off-screen polygons and batches fills by color for blazing speed.
 */
function drawHighDpiPolygons({
  ctx,
  cellIds,
  polygonsDict,
  colors,
  selectedMask,
  originX,
  originY,
  cssW,
  cssH,
  scale,
  camera,
  opacity = 0.9,
  stroked = false,
  dimColor = "rgba(180,188,200,0.22)",
  sortOrder = null,
}) {
  const pw = cssW * scale;
  const ph = cssH * scale;
  const pxPerWorld = Math.pow(2, camera.zoom) * scale;
  const halfW = pw / 2;
  const halfH = ph / 2;
  const tx = camera.targetX;
  const ty = camera.targetY;
  const margin = 40 * scale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(originX, originY, pw, ph);
  ctx.clip();
  ctx.globalAlpha = opacity;

  const tracePoly = (poly) => {
    if (!Array.isArray(poly) || poly.length < 3) return false;
    // Quick centroid/first-vertex cull
    const x0 = halfW + (poly[0][0] - tx) * pxPerWorld;
    const y0 = halfH + (poly[0][1] - ty) * pxPerWorld;
    if (x0 < -margin || x0 > pw + margin || y0 < -margin || y0 > ph + margin) {
      return false;
    }
    ctx.moveTo(originX + x0, originY + y0);
    for (let k = 1; k < poly.length; k++) {
      ctx.lineTo(
        originX + halfW + (poly[k][0] - tx) * pxPerWorld,
        originY + halfH + (poly[k][1] - ty) * pxPerWorld,
      );
    }
    ctx.closePath();
    return true;
  };

  // Pass 1: dimmed unselected polygons
  if (selectedMask) {
    ctx.fillStyle = dimColor;
    ctx.beginPath();
    for (let i = 0; i < cellIds.length; i++) {
      if (selectedMask[i]) continue;
      const poly = polygonsDict[cellIds[i]];
      if (poly) tracePoly(poly);
    }
    ctx.fill();
  }

  // Pass 2: active polygons
  if (sortOrder) {
    for (let k = 0; k < sortOrder.length; k++) {
      const i = sortOrder[k];
      if (selectedMask && !selectedMask[i]) continue;
      const poly = polygonsDict[cellIds[i]];
      if (!poly) continue;
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      if (tracePoly(poly)) {
        ctx.fill();
        if (stroked) {
          ctx.strokeStyle = "rgba(15,23,42,0.35)";
          ctx.lineWidth = 0.6 * scale;
          ctx.stroke();
        }
      }
    }
  } else {
    const byColor = new Map();
    for (let i = 0; i < cellIds.length; i++) {
      if (selectedMask && !selectedMask[i]) continue;
      const poly = polygonsDict[cellIds[i]];
      if (!poly) continue;
      const col = colors[i];
      let list = byColor.get(col);
      if (!list) {
        list = [];
        byColor.set(col, list);
      }
      list.push(poly);
    }
    byColor.forEach((polys, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let p = 0; p < polys.length; p++) {
        tracePoly(polys[p]);
      }
      ctx.fill();
      if (stroked) {
        ctx.strokeStyle = "rgba(15,23,42,0.35)";
        ctx.lineWidth = 0.6 * scale;
        ctx.stroke();
      }
    });
  }

  ctx.restore();
}

function drawColorbarGradient(ctx, x, y, w, h, lut) {
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  for (let i = 0; i <= 16; i++) {
    const idx = Math.min(255, Math.round((i / 16) * 255));
    grad.addColorStop(i / 16, lut[idx]);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

/**
 * Dedicated High-DPI Canvas2D Figure Renderer.
 * Vitessce 3.9.11 locks WebGL framebuffers to 1x CSS pixels (useDevicePixels = false
 * in AbstractSpatialOrScatterplot.js), so stretching WebGL canvases blurs cells at 2x/3x.
 * This renderer draws native anti-aliased polygons & scatter points directly from
 * backend/R2 coordinates + Vitessce's live OrthographicView camera state.
 * Returns true if rendered & downloaded successfully, or false to fall back to WebGL capture.
 */
export async function renderHighDpiCanvas2DFigure({
  dataUrl,
  configB64 = "",
  slide = "All",
  sample = "All",
  embedding = "X_umap",
  labelCol = "",
  categoryName = "",
  colorMap = {},
  layoutMode = "side-by-side",
  panelRects = {}, // { umap?: { width, height }, spatial?: { width, height } }
  liveState = {},
  filename = "spatial_figure.png",
  bgColor = "#ffffff",
  scaleMultiplier = 2,
  includeHeader = true,
  figureTitle = "",
  figureSubtitle = "",
  includeLegend = true,
  includeScaleBar = false,
  scaleBarMicrons = 200,
  micronsPerUnit = 0.12028,
  dotSize = 2,
}) {
  if (!dataUrl) return false;

  const isGeneMode =
    liveState.obsColorEncoding === "geneSelection" &&
    Boolean(liveState.activeGene);
  const activeGene = isGeneMode ? liveState.activeGene : "";

  const params = new URLSearchParams({
    data_url: dataUrl,
    slide: slide || "All",
    sample: sample || "All",
    embedding: embedding || "X_umap",
    label_col: labelCol || "",
  });
  if (activeGene) params.set("gene", activeGene);
  if (configB64) params.set("config_b64", configB64);

  const figRes = await fetch(
    `${API_BASE_URL}/api/vitessce/figure_data?${params.toString()}`,
  );
  if (!figRes.ok) return false;
  const figData = await figRes.json();
  const nCells = figData.cell_ids?.length || 0;
  if (nCells === 0) return false;

  const wantUmap =
    (layoutMode === "umap" || layoutMode === "side-by-side") &&
    figData.umap_x?.length === nCells;
  const wantSpatial =
    (layoutMode === "spatial" || layoutMode === "side-by-side") &&
    figData.x?.length === nCells;
  if (!wantUmap && !wantSpatial) return false;

  // Fetch sample polygons from R2 (already in browser HTTP cache from Vitessce)
  let polygonsDict = null;
  if (wantSpatial && sample && sample !== "All") {
    try {
      const segRes = await fetch(
        `${dataUrl.replace(/\/$/, "")}/aux_data/segmentations/segmentations_${sample}.json`,
      );
      if (segRes.ok) {
        polygonsDict = await segRes.json();
      }
    } catch {
      polygonsDict = null;
    }
  }

  // Resolve per-cell colors, selection mask, and sort order
  const colors = new Array(nCells);
  let sortOrder = null;
  let selectedMask = null;
  let colormapLut = null;
  let displayMin = figData.expr_min ?? 0;
  let displayMax = figData.expr_max ?? 1;

  // Check if user filtered obsSetSelection (subset of clusters or My Selections)
  const rawSelection = liveState.obsSetSelection;
  if (Array.isArray(rawSelection) && rawSelection.length > 0) {
    const selectedClusterLabels = new Set();
    const selectedLassoIds = new Set();
    const additionalTree = liveState.additionalObsSets?.tree || [];

    for (const path of rawSelection) {
      if (!Array.isArray(path) || path.length < 2) continue;
      if (path[0] === "My Selections") {
        for (const root of additionalTree) {
          for (const child of root?.children || []) {
            if (child?.name === path[1] && Array.isArray(child.set)) {
              child.set.forEach((entry) =>
                selectedLassoIds.add(
                  Array.isArray(entry) ? String(entry[0]) : String(entry),
                ),
              );
            }
          }
        }
      } else {
        selectedClusterLabels.add(String(path[path.length - 1]));
      }
    }

    const totalClusters = Object.keys(colorMap || {}).length;
    const isSubset =
      selectedLassoIds.size > 0 ||
      (selectedClusterLabels.size > 0 &&
        totalClusters > 0 &&
        selectedClusterLabels.size < totalClusters);

    if (isSubset && figData.labels) {
      selectedMask = new Uint8Array(nCells);
      for (let i = 0; i < nCells; i++) {
        if (
          selectedLassoIds.has(figData.cell_ids[i]) ||
          selectedClusterLabels.has(figData.labels[i])
        ) {
          selectedMask[i] = 1;
        }
      }
    }
  }

  if (isGeneMode && Array.isArray(figData.expr)) {
    colormapLut = buildColormapLut(liveState.featureValueColormap || "plasma");
    const range = Array.isArray(liveState.featureValueColormapRange)
      ? liveState.featureValueColormapRange
      : [0, 1];
    const span = Math.max(
      1e-6,
      (figData.expr_max ?? 1) - (figData.expr_min ?? 0),
    );
    displayMin = (figData.expr_min ?? 0) + range[0] * span;
    displayMax = (figData.expr_min ?? 0) + range[1] * span;
    const effSpan = Math.max(1e-6, displayMax - displayMin);

    sortOrder = new Uint32Array(nCells);
    for (let i = 0; i < nCells; i++) {
      sortOrder[i] = i;
      const norm = Math.max(
        0,
        Math.min(1, (figData.expr[i] - displayMin) / effSpan),
      );
      colors[i] = colormapLut[Math.round(norm * 255)];
    }
    // Draw higher-expressing cells on top of background zeros
    sortOrder.sort((a, b) => figData.expr[a] - figData.expr[b]);
  } else {
    const labels = figData.labels || [];
    for (let i = 0; i < nCells; i++) {
      colors[i] = colorMap[labels[i]] || "#64748b";
    }
  }

  // Build panel layout using actual on-screen panel aspect ratios
  const scale = Math.max(1, Math.min(3, Number(scaleMultiplier) || 2));
  const isDark = bgColor === "#0f172a" || bgColor === "#000000";
  const textColor = isDark ? "#f8fafc" : "#0f172a";
  const mutedColor = isDark ? "#94a3b8" : "#475569";
  const borderColor = isDark ? "#334155" : "#cbd5e1";

  const panels = [];
  if (wantUmap) {
    const cssW = Math.max(320, Math.round(panelRects.umap?.width || 460));
    const cssH = Math.max(320, Math.round(panelRects.umap?.height || 540));
    const cam =
      typeof liveState.embeddingZoom === "number" &&
      typeof liveState.embeddingTargetX === "number" &&
      typeof liveState.embeddingTargetY === "number"
        ? {
            zoom: liveState.embeddingZoom,
            targetX: liveState.embeddingTargetX,
            targetY: liveState.embeddingTargetY,
          }
        : computeAutoCamera(figData.umap_x, figData.umap_y, cssW, cssH, true);
    panels.push({ kind: "umap", label: "UMAP", cssW, cssH, camera: cam });
  }
  if (wantSpatial) {
    const cssW = Math.max(320, Math.round(panelRects.spatial?.width || 460));
    const cssH = Math.max(320, Math.round(panelRects.spatial?.height || 540));
    const cam =
      typeof liveState.spatialZoom === "number" &&
      typeof liveState.spatialTargetX === "number" &&
      typeof liveState.spatialTargetY === "number"
        ? {
            zoom: liveState.spatialZoom,
            targetX: liveState.spatialTargetX,
            targetY: liveState.spatialTargetY,
          }
        : computeAutoCamera(figData.x, figData.y, cssW, cssH);
    panels.push({ kind: "spatial", label: "Spatial", cssW, cssH, camera: cam });
  }

  const pad = 24 * scale;
  const gap = 20 * scale;
  const headerH =
    includeHeader && (figureTitle || figureSubtitle) ? 68 * scale : 0;
  const panelTitleH = panels.length > 1 ? 26 * scale : 0;

  const maxPanelH = Math.max(...panels.map((p) => p.cssH)) * scale;
  const totalPanelsW =
    panels.reduce((sum, p) => sum + p.cssW * scale, 0) +
    Math.max(0, panels.length - 1) * gap;

  const lineSpacing = 24 * scale;
  const legendEntries = Object.entries(colorMap || {});
  const showLegend = includeLegend && (isGeneMode || legendEntries.length > 0);
  const legendW = showLegend ? 260 * scale : 0;
  const requiredLegendH = showLegend
    ? (isGeneMode ? 120 : 48 + legendEntries.length * 24) * scale
    : 0;

  const contentH = Math.max(maxPanelH + panelTitleH, requiredLegendH);
  const outCanvas = document.createElement("canvas");
  outCanvas.width = Math.round(
    pad * 2 + totalPanelsW + (legendW ? gap + legendW : 0),
  );
  outCanvas.height = Math.round(pad * 2 + headerH + contentH);

  const ctx = outCanvas.getContext("2d");
  if (bgColor === "transparent") {
    ctx.clearRect(0, 0, outCanvas.width, outCanvas.height);
  } else {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  }

  // 1. Crisp Vector Header
  if (headerH > 0) {
    ctx.textBaseline = "top";
    ctx.fillStyle = textColor;
    ctx.font = `bold ${20 * scale}px sans-serif`;
    if (figureTitle) ctx.fillText(figureTitle, pad, pad);
    if (figureSubtitle) {
      ctx.fillStyle = mutedColor;
      ctx.font = `normal ${13 * scale}px sans-serif`;
      ctx.fillText(figureSubtitle, pad, pad + 28 * scale);
    }
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1 * scale;
    ctx.beginPath();
    ctx.moveTo(pad, pad + headerH - 10 * scale);
    ctx.lineTo(outCanvas.width - pad, pad + headerH - 10 * scale);
    ctx.stroke();
  }

  // 2. Render Each Panel Natively at Full High-DPI Resolution
  let xCursor = pad;
  const panelsTopY = pad + headerH;

  for (let idx = 0; idx < panels.length; idx++) {
    const p = panels[idx];
    const pw = p.cssW * scale;
    const ph = p.cssH * scale;

    if (panelTitleH > 0) {
      ctx.textBaseline = "top";
      ctx.fillStyle = textColor;
      ctx.font = `bold ${14 * scale}px sans-serif`;
      ctx.fillText(
        `${String.fromCharCode(65 + idx)}. ${p.label}`,
        xCursor,
        panelsTopY,
      );
    }

    const drawY = panelsTopY + panelTitleH;

    if (p.kind === "umap") {
      const umapRadius = Math.max(1.2, Math.min(3.5, dotSize * 0.9));
      drawHighDpiScatter({
        ctx,
        xs: figData.umap_x,
        ys: figData.umap_y,
        colors,
        selectedMask,
        originX: xCursor,
        originY: drawY,
        cssW: p.cssW,
        cssH: p.cssH,
        scale,
        camera: p.camera,
        baseRadiusCss: umapRadius,
        sortOrder,
        negateY: true,
      });
    } else if (polygonsDict) {
      drawHighDpiPolygons({
        ctx,
        cellIds: figData.cell_ids,
        polygonsDict,
        colors,
        selectedMask,
        originX: xCursor,
        originY: drawY,
        cssW: p.cssW,
        cssH: p.cssH,
        scale,
        camera: p.camera,
        opacity: liveState.segOpacity ?? 0.9,
        stroked: Boolean(liveState.segStroked),
        sortOrder,
      });
    } else {
      const spRadius = Math.max(
        1.1,
        Math.min(4.0, Math.pow(2, p.camera.zoom) * 18),
      );
      drawHighDpiScatter({
        ctx,
        xs: figData.x,
        ys: figData.y,
        colors,
        selectedMask,
        originX: xCursor,
        originY: drawY,
        cssW: p.cssW,
        cssH: p.cssH,
        scale,
        camera: p.camera,
        baseRadiusCss: spRadius,
        sortOrder,
      });
    }

    // Panel border
    if (bgColor !== "transparent") {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1 * scale;
      ctx.strokeRect(xCursor, drawY, pw, ph);
    }

    // Optional Physical Scale Bar on Spatial Panel
    if (
      p.kind === "spatial" &&
      includeScaleBar &&
      scaleBarMicrons > 0 &&
      micronsPerUnit > 0
    ) {
      const pxPerWorldUnit = Math.pow(2, p.camera.zoom);
      const worldUnits = scaleBarMicrons / micronsPerUnit;
      const rawBarPx = worldUnits * pxPerWorldUnit * scale;
      const barPx = Math.max(40 * scale, Math.min(pw * 0.45, rawBarPx));

      const sbPad = 14 * scale;
      const boxW = barPx + 24 * scale;
      const boxH = 34 * scale;
      const bx = xCursor + pw - boxW - sbPad;
      const by = drawY + ph - boxH - sbPad;

      ctx.fillStyle = isDark
        ? "rgba(15, 23, 42, 0.85)"
        : "rgba(255, 255, 255, 0.90)";
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1 * scale;
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = textColor;
      ctx.fillRect(bx + 12 * scale, by + 22 * scale, barPx, 4 * scale);
      ctx.font = `bold ${11 * scale}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${scaleBarMicrons} µm`, bx + boxW / 2, by + 19 * scale);
      ctx.textAlign = "left";
    }

    xCursor += pw + gap;
  }

  // 3. Vector Legend or Native Gene Colorbar
  if (showLegend) {
    const legX = pad + totalPanelsW + gap;
    let legY = panelsTopY + 12 * scale;
    const boxSize = 14 * scale;
    const fontSize = 13 * scale;

    if (isGeneMode && colormapLut) {
      ctx.font = `bold ${14 * scale}px sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillStyle = textColor;
      ctx.fillText(activeGene, legX, legY);
      legY += 26 * scale;

      const barW = 210 * scale;
      const barH = 20 * scale;
      drawColorbarGradient(ctx, legX, legY, barW, barH, colormapLut);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1 * scale;
      ctx.strokeRect(legX, legY, barW, barH);

      legY += barH + 14 * scale;
      ctx.font = `bold ${12 * scale}px sans-serif`;
      ctx.fillStyle = textColor;
      const minStr = displayMin.toFixed(2);
      const maxStr = displayMax.toFixed(2);
      ctx.fillText(minStr, legX, legY);
      const maxW = ctx.measureText(maxStr).width;
      ctx.fillText(maxStr, legX + barW - maxW, legY);
    } else {
      ctx.font = `bold ${14 * scale}px sans-serif`;
      ctx.textBaseline = "middle";
      ctx.fillStyle = textColor;
      ctx.fillText(categoryName || "Legend", legX, legY);
      legY += lineSpacing * 1.3;

      ctx.font = `normal ${fontSize}px sans-serif`;
      legendEntries.forEach(([lbl, col]) => {
        ctx.fillStyle = col;
        ctx.fillRect(legX, legY - boxSize / 2, boxSize, boxSize);
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1 * scale;
        ctx.strokeRect(legX, legY - boxSize / 2, boxSize, boxSize);
        ctx.fillStyle = textColor;
        ctx.fillText(lbl, legX + boxSize + 10 * scale, legY);
        legY += lineSpacing;
      });
    }
  }

  // Trigger PNG download
  const link = document.createElement("a");
  link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
  link.href = outCanvas.toDataURL("image/png", 1.0);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}
