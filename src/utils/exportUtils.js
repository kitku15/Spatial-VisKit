// ./exportUtils.js
import { renderHighDpiCanvas2DFigure } from "./highDpiFigureRenderer";

// Utility to convert D3 SVGs to High-Res PNGs with Backgrounds & Legends
export function downloadSvgAsPng({
  svgNode,
  filename = "export.png",
  bgColor = "#ffffff",
  scaleMultiplier = 2,
  includeLegend = false,
  legends = [],
}) {
  if (!svgNode) return;

  const dpr = window.devicePixelRatio || 1;
  const finalScale = dpr * scaleMultiplier;

  let width, height;
  const viewBox = svgNode.getAttribute("viewBox");
  if (viewBox) {
    const coords = viewBox.split(/[ ,]+/).map(Number);
    width = coords[2];
    height = coords[3];
  } else {
    const rect = svgNode.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
  }

  const serializer = new XMLSerializer();
  let svgString = serializer.serializeToString(svgNode);

  svgString = svgString.replace(/<svg([^>]*)>/, (match, attrs) => {
    let newAttrs = attrs.replace(/\s(width|height)="[^"]*"/g, "");
    return `<svg${newAttrs} width="${width}" height="${height}">`;
  });
  if (!svgString.match(/^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)) {
    svgString = svgString.replace(
      /^<svg/,
      '<svg xmlns="http://www.w3.org/2000/svg"',
    );
  }

  const img = new Image();
  const svgBlob = new Blob([svgString], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  img.onload = () => {
    const lineSpacing = 26 * finalScale;
    const hasLegends = includeLegend && legends && legends.length > 0;
    const legendWidth = hasLegends ? 320 * finalScale : 0;

    let requiredLegendHeight = 40 * finalScale;
    if (hasLegends) {
      legends.forEach((legend) => {
        requiredLegendHeight += lineSpacing * 1.5;
        requiredLegendHeight += Object.keys(legend.map).length * lineSpacing;
        requiredLegendHeight += lineSpacing;
      });
    }

    const canvas = document.createElement("canvas");
    canvas.width = width * finalScale + legendWidth;
    canvas.height = Math.max(height * finalScale, requiredLegendHeight);
    const ctx = canvas.getContext("2d");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (bgColor === "transparent") {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.drawImage(img, 0, 0, width * finalScale, height * finalScale);

    if (hasLegends) {
      const legendX = width * finalScale + 20 * finalScale;
      let legendY = 40 * finalScale;
      const boxSize = 16 * finalScale;
      const fontSize = 14 * finalScale;
      const textColor = bgColor === "#000000" ? "#ffffff" : "#000000";

      legends.forEach((legend) => {
        ctx.font = `bold ${fontSize + 2 * finalScale}px sans-serif`;
        ctx.textBaseline = "middle";
        ctx.fillStyle = textColor;
        ctx.fillText(legend.title, legendX, legendY);

        legendY += lineSpacing * 1.5;

        ctx.font = `normal ${fontSize}px sans-serif`;
        Object.entries(legend.map).forEach(([label, color]) => {
          ctx.fillStyle = color;
          ctx.fillRect(legendX, legendY - boxSize / 2, boxSize, boxSize);
          ctx.strokeStyle = textColor;
          ctx.lineWidth = 1 * finalScale;
          ctx.strokeRect(legendX, legendY - boxSize / 2, boxSize, boxSize);
          ctx.fillStyle = textColor;
          ctx.fillText(label, legendX + boxSize + 12 * finalScale, legendY);
          legendY += lineSpacing;
        });

        legendY += lineSpacing;
      });
    }

    const link = document.createElement("a");
    link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
    link.href = canvas.toDataURL("image/png", 1.0);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

export function downloadSvg(svgNode, filename = "export.svg") {
  if (!svgNode) {
    alert("No SVG found to export.");
    return;
  }
  const serializer = new XMLSerializer();
  let source = serializer.serializeToString(svgNode);

  if (!source.match(/^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)) {
    source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// Utility to extract a specific Vitessce view by its title with advanced settings
export function downloadVitessceView({
  containerRef,
  viewTitle,
  filename = "export.png",
  bgColor = "#ffffff",
  scaleMultiplier = 2,
  includeLegend = false,
  legends = [],
}) {
  try {
    if (!containerRef.current) return;
    const container = containerRef.current;

    const allTextElements = Array.from(
      container.querySelectorAll("span, div, h1, h2, h3"),
    );
    const titleEl = allTextElements.find(
      (el) => el.textContent.trim() === viewTitle && el.children.length === 0,
    );

    if (!titleEl) {
      alert(`Could not find view with title: "${viewTitle}"`);
      return;
    }

    let panel = titleEl.parentElement;
    while (
      panel &&
      panel !== container &&
      panel.querySelectorAll("canvas").length === 0
    ) {
      panel = panel.parentElement;
    }

    if (!panel) return alert(`Could not find canvases for: "${viewTitle}"`);

    // Support our native SpatialMapCanvas WebGL2 snapshot hook
    const spatialHost = panel.querySelector('[data-spatial-canvas="true"]');
    if (spatialHost && typeof spatialHost.__capturePng === "function") {
      const dataUrl = spatialHost.__capturePng();
      const link = document.createElement("a");
      link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    const canvases = Array.from(panel.querySelectorAll("canvas"));
    if (canvases.length === 0)
      return alert("No canvas elements found to draw.");

    // --- DOM SCRAPING FOR CONTINUOUS LEGEND ---
    let scrapedLegend = null;
    if (includeLegend) {
      // Look inside this exact panel for the vitessce colormap image
      const colormapImg = panel.querySelector('img[alt="Colormap gradient"]');
      if (colormapImg) {
        const titleText = panel.querySelector(
          'svg text[dominant-baseline="hanging"]',
        );
        const minInput = panel.querySelector(
          'input[aria-label="Colormap minimum"]',
        );
        const maxInput = panel.querySelector(
          'input[aria-label="Colormap maximum"]',
        );

        scrapedLegend = {
          title: titleText ? titleText.textContent : "Expression",
          base64: colormapImg.src, // Grab exact gradient image off the screen
          min: minInput ? minInput.getAttribute("aria-valuetext") : "0.0", // Grab exact min
          max: maxInput ? maxInput.getAttribute("aria-valuetext") : "1.0", // Grab exact max
        };

        // If a continuous legend is on the screen, ignore categorical legends
        legends = [];
      }
    }

    const panelRect = panel.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const finalScale = dpr * scaleMultiplier;
    const lineSpacing = 26 * finalScale;

    const hasLegends = includeLegend && legends && legends.length > 0;
    const hasContinuous = includeLegend && scrapedLegend !== null;

    const legendWidth = hasLegends || hasContinuous ? 320 * finalScale : 0;

    let requiredLegendHeight = 40 * finalScale;
    if (hasLegends) {
      legends.forEach((legend) => {
        requiredLegendHeight += lineSpacing * 1.5;
        const mapKeys = Object.keys(legend.map || {});
        requiredLegendHeight += mapKeys.length * lineSpacing;
        requiredLegendHeight += lineSpacing;
      });
    }

    const composite = document.createElement("canvas");
    composite.width = panelRect.width * finalScale + legendWidth;
    composite.height = Math.max(
      panelRect.height * finalScale,
      requiredLegendHeight,
    );

    const ctx = composite.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (bgColor === "transparent") {
      ctx.clearRect(0, 0, composite.width, composite.height);
    } else {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, composite.width, composite.height);
    }

    canvases.forEach((canvas) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const x = (rect.left - panelRect.left) * finalScale;
      const y = (rect.top - panelRect.top) * finalScale;
      const w = rect.width * finalScale;
      const h = rect.height * finalScale;
      try {
        ctx.drawImage(canvas, x, y, w, h);
      } catch (e) {
        console.warn("Skipped unrendered canvas layer during export.", e);
      }
    });

    const finalizeExport = (gradientImage) => {
      if (hasLegends) {
        const legendX = panelRect.width * finalScale + 20 * finalScale;
        let legendY = 40 * finalScale;
        const boxSize = 16 * finalScale;
        const fontSize = 14 * finalScale;
        const textColor = bgColor === "#000000" ? "#ffffff" : "#000000";

        legends.forEach((legend) => {
          ctx.font = `bold ${fontSize + 2 * finalScale}px sans-serif`;
          ctx.textBaseline = "middle";
          ctx.fillStyle = textColor;
          ctx.fillText(legend.title || "Legend", legendX, legendY);

          legendY += lineSpacing * 1.5;

          ctx.font = `normal ${fontSize}px sans-serif`;
          Object.entries(legend.map || {}).forEach(([label, color]) => {
            ctx.fillStyle = color;
            ctx.fillRect(legendX, legendY - boxSize / 2, boxSize, boxSize);
            ctx.strokeStyle = textColor;
            ctx.lineWidth = 1 * finalScale;
            ctx.strokeRect(legendX, legendY - boxSize / 2, boxSize, boxSize);
            ctx.fillStyle = textColor;
            ctx.fillText(label, legendX + boxSize + 12 * finalScale, legendY);
            legendY += lineSpacing;
          });
          legendY += lineSpacing;
        });
      }

      if (hasContinuous && scrapedLegend && gradientImage) {
        const legendX = panelRect.width * finalScale + 20 * finalScale;
        let legendY = 40 * finalScale;
        const fontSize = 14 * finalScale;
        const textColor = bgColor === "#000000" ? "#ffffff" : "#000000";

        ctx.font = `bold ${fontSize + 2 * finalScale}px sans-serif`;
        ctx.textBaseline = "middle";
        ctx.fillStyle = textColor;
        ctx.fillText(scrapedLegend.title, legendX, legendY);

        legendY += 30 * finalScale;

        const barWidth = 220 * finalScale;
        const barHeight = 22 * finalScale;

        // Draw the exact Base64 Image gradient from the screen!
        ctx.drawImage(gradientImage, legendX, legendY, barWidth, barHeight);

        ctx.strokeStyle = textColor;
        ctx.lineWidth = 1 * finalScale;
        ctx.strokeRect(legendX, legendY, barWidth, barHeight);

        legendY += barHeight + 15 * finalScale;
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillStyle = textColor;

        ctx.fillText(scrapedLegend.min, legendX, legendY);
        const maxTextWidth = ctx.measureText(scrapedLegend.max).width;
        ctx.fillText(
          scrapedLegend.max,
          legendX + barWidth - maxTextWidth,
          legendY,
        );
      }

      const link = document.createElement("a");
      link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
      link.href = composite.toDataURL("image/png", 1.0);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };

    // If we scraped an image, wait for it to load into a JS Image object, then draw
    if (hasContinuous && scrapedLegend.base64) {
      const img = new Image();
      img.onload = () => finalizeExport(img);
      img.src = scrapedLegend.base64;
    } else {
      finalizeExport(null);
    }
  } catch (error) {
    alert("An error occurred while generating the image:\n" + error.message);
  }
}

function findVitesscePanelByTitle(container, viewTitle) {
  if (!container || !viewTitle) return null;
  const allTextElements = Array.from(
    container.querySelectorAll("span, div, h1, h2, h3"),
  );
  const titleEl = allTextElements.find(
    (el) =>
      el.textContent.trim().toLowerCase() === viewTitle.toLowerCase() &&
      el.children.length === 0,
  );
  if (!titleEl) return null;
  let panel = titleEl.parentElement;
  while (
    panel &&
    panel !== container &&
    panel.querySelectorAll("canvas").length === 0
  ) {
    panel = panel.parentElement;
  }
  return panel && panel.querySelectorAll("canvas").length > 0 ? panel : null;
}

function scrapeContinuousLegend(panel) {
  if (!panel) return null;
  const colormapImg = panel.querySelector('img[alt="Colormap gradient"]');
  if (!colormapImg) return null;
  const titleText = panel.querySelector(
    'svg text[dominant-baseline="hanging"]',
  );
  const minInput = panel.querySelector('input[aria-label="Colormap minimum"]');
  const maxInput = panel.querySelector('input[aria-label="Colormap maximum"]');
  return {
    title: titleText ? titleText.textContent : "Expression",
    base64: colormapImg.src,
    min: minInput ? minInput.getAttribute("aria-valuetext") : "0.0",
    max: maxInput ? maxInput.getAttribute("aria-valuetext") : "1.0",
  };
}

function getCanvasUnionRect(panelEl) {
  const canvases = Array.from(panelEl.querySelectorAll("canvas")).filter(
    (c) => {
      const r = c.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    },
  );
  if (canvases.length === 0) return panelEl.getBoundingClientRect();
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const c of canvases) {
    const r = c.getBoundingClientRect();
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

/**
 * Publication-ready figure exporter supporting:
 * - Dedicated High-DPI Canvas2D vector/polygon/scatter rendering at 1x/2x/3x
 *   native resolution (when highDpiConfig is provided), with automatic fallback
 *   to the WebGL canvas compositor
 * - Side-by-Side (UMAP + Spatial), Spatial Only, or UMAP Only
 * - Tight canvas framing (crops out Vitessce's title-bar chrome)
 * - White (Paper), Dark (Screen), or Transparent background
 * - Crisp vector Title + Subtitle header, Categorical Legend or Gene Colorbar
 * - Optional Physical Scale Bar on the Spatial panel
 */
export async function downloadVitessceFigure({
  containerRef,
  layoutMode = "side-by-side", // "side-by-side" | "spatial" | "umap"
  umapTitle = "UMAP",
  spatialTitle = "Spatial (Segmentations)",
  filename = "spatial_figure.png",
  bgColor = "#ffffff",
  scaleMultiplier = 2,
  includeHeader = true,
  figureTitle = "",
  figureSubtitle = "",
  includeLegend = true,
  legends = [],
  includeScaleBar = false,
  scaleBarMicrons = 200,
  micronsPerUnit = 0.12028,
  spatialZoom = null,
  highDpiConfig = null,
}) {
  const origDpr = window.devicePixelRatio || 1;
  const targetScale = Math.max(
    origDpr,
    Math.min(3, Number(scaleMultiplier) || 1),
  );

  try {
    const container = containerRef?.current;
    if (!container) return;

    const umapPanel =
      layoutMode === "umap" || layoutMode === "side-by-side"
        ? findVitesscePanelByTitle(container, umapTitle)
        : null;
    const spatialPanel =
      layoutMode === "spatial" || layoutMode === "side-by-side"
        ? findVitesscePanelByTitle(container, spatialTitle) ||
          findVitesscePanelByTitle(container, "Spatial (Coordinates)")
        : null;

    const panels = [];
    if (umapPanel) panels.push({ kind: "umap", label: "UMAP", el: umapPanel });
    if (spatialPanel)
      panels.push({ kind: "spatial", label: "Spatial", el: spatialPanel });

    if (panels.length === 0) {
      alert("Could not find rendered UMAP or Spatial canvases to export.");
      return;
    }

    // Tightly frame the actual rendered <canvas> bounds (excluding Vitessce's title bar)
    const rects = panels.map((p) => getCanvasUnionRect(p.el));

    // Scrape continuous colormap from whichever panel has one active
    // (used both as belt-and-suspenders gene detection for High-DPI Canvas2D
    // and as the colorbar source for the WebGL fallback path)
    let scrapedLegend = null;
    for (const p of panels) {
      const found = scrapeContinuousLegend(p.el);
      if (found) {
        scrapedLegend = found;
        break;
      }
    }
    if (!scrapedLegend) {
      scrapedLegend = scrapeContinuousLegend(container);
    }

    // Try Dedicated High-DPI Canvas2D Renderer first for razor-sharp native 2x/3x cells & polygons
    if (highDpiConfig) {
      const panelRects = {};
      panels.forEach((p, idx) => {
        panelRects[p.kind] = {
          width: rects[idx].width,
          height: rects[idx].height,
        };
      });
      const mergedLiveState = { ...(highDpiConfig.liveState || {}) };
      if (scrapedLegend && scrapedLegend.title) {
        mergedLiveState.obsColorEncoding = "geneSelection";
        mergedLiveState.activeGene =
          mergedLiveState.activeGene || scrapedLegend.title.trim();
      }
      try {
        const rendered = await renderHighDpiCanvas2DFigure({
          ...highDpiConfig,
          liveState: mergedLiveState,
          layoutMode,
          panelRects,
          filename,
          bgColor,
          scaleMultiplier: targetScale,
          includeHeader,
          figureTitle,
          figureSubtitle,
          includeLegend,
          includeScaleBar,
          scaleBarMicrons,
          micronsPerUnit,
        });
        if (rendered) return;
      } catch (err) {
        console.warn(
          "High-DPI Canvas2D export failed; falling back to WebGL capture:",
          err,
        );
      }
    }

    const scale = targetScale;
    const isDark = bgColor === "#0f172a" || bgColor === "#000000";
    const textColor = isDark ? "#f8fafc" : "#0f172a";
    const mutedColor = isDark ? "#94a3b8" : "#475569";
    const borderColor = isDark ? "#334155" : "#cbd5e1";

    if (!includeLegend) {
      scrapedLegend = null;
    }

    const useContinuous = includeLegend && scrapedLegend !== null;
    const useCategorical =
      includeLegend && !useContinuous && legends && legends.length > 0;

    const pad = 24 * scale;
    const gap = 20 * scale;
    const headerH =
      includeHeader && (figureTitle || figureSubtitle) ? 68 * scale : 0;
    const panelTitleH = panels.length > 1 ? 26 * scale : 0;

    const maxPanelH = Math.max(...rects.map((r) => r.height)) * scale;
    const totalPanelsW =
      rects.reduce((sum, r) => sum + r.width * scale, 0) +
      Math.max(0, panels.length - 1) * gap;

    const lineSpacing = 24 * scale;
    const legendW = useCategorical || useContinuous ? 270 * scale : 0;
    let requiredLegendH = 40 * scale;
    if (useCategorical) {
      legends.forEach((leg) => {
        requiredLegendH += lineSpacing * 1.6;
        requiredLegendH += Object.keys(leg.map || {}).length * lineSpacing;
      });
    }

    const contentH = Math.max(maxPanelH + panelTitleH, requiredLegendH);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(
      pad * 2 + totalPanelsW + (legendW ? gap + legendW : 0),
    );
    canvas.height = Math.round(pad * 2 + headerH + contentH);

    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (bgColor === "transparent") {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // 1. Crisp Vector Header
    if (headerH > 0) {
      ctx.textBaseline = "top";
      ctx.fillStyle = textColor;
      ctx.font = `bold ${20 * scale}px sans-serif`;
      if (figureTitle) {
        ctx.fillText(figureTitle, pad, pad);
      }
      if (figureSubtitle) {
        ctx.fillStyle = mutedColor;
        ctx.font = `normal ${13 * scale}px sans-serif`;
        ctx.fillText(figureSubtitle, pad, pad + 28 * scale);
      }
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1 * scale;
      ctx.beginPath();
      ctx.moveTo(pad, pad + headerH - 10 * scale);
      ctx.lineTo(canvas.width - pad, pad + headerH - 10 * scale);
      ctx.stroke();
    }

    // 2. Draw Each Panel's High-DPI WebGL Canvases + Optional Scale Bar
    let xCursor = pad;
    const panelsTopY = pad + headerH;

    panels.forEach((p, idx) => {
      const pRect = rects[idx];
      const pw = pRect.width * scale;
      const ph = pRect.height * scale;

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
      const canvases = Array.from(p.el.querySelectorAll("canvas"));
      canvases.forEach((c) => {
        const cr = c.getBoundingClientRect();
        if (cr.width === 0 || cr.height === 0) return;
        const cx = xCursor + (cr.left - pRect.left) * scale;
        const cy = drawY + (cr.top - pRect.top) * scale;
        try {
          ctx.drawImage(c, cx, cy, cr.width * scale, cr.height * scale);
        } catch (err) {
          console.warn("Skipped unrendered canvas layer:", err);
        }
      });

      // Subtle frame around each panel in paper/dark mode
      if (bgColor !== "transparent") {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1 * scale;
        ctx.strokeRect(xCursor, drawY, pw, ph);
      }

      // Optional Physical Scale Bar on Spatial panel
      if (
        p.kind === "spatial" &&
        includeScaleBar &&
        scaleBarMicrons > 0 &&
        micronsPerUnit > 0
      ) {
        const pxPerWorldUnit =
          typeof spatialZoom === "number" && Number.isFinite(spatialZoom)
            ? Math.pow(2, spatialZoom)
            : 0.04;
        const worldUnits = scaleBarMicrons / micronsPerUnit;
        const rawBarPx = worldUnits * pxPerWorldUnit * scale;
        const barPx = Math.max(40 * scale, Math.min(pw * 0.45, rawBarPx));

        const sbPad = 14 * scale;
        const boxW = barPx + 24 * scale;
        const boxH = 34 * scale;
        const bx = xCursor + pw - boxW - sbPad;
        const by = drawY + ph - boxH - sbPad;

        ctx.fillStyle = isDark
          ? "rgba(15, 23, 42, 0.82)"
          : "rgba(255, 255, 255, 0.88)";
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
    });

    // 3. Draw Vector Legend or Continuous Colorbar
    const finalize = (gradientImg) => {
      if (legendW > 0) {
        const legX = pad + totalPanelsW + gap;
        let legY = panelsTopY + 12 * scale;
        const boxSize = 14 * scale;
        const fontSize = 13 * scale;

        if (useCategorical) {
          legends.forEach((leg) => {
            ctx.font = `bold ${14 * scale}px sans-serif`;
            ctx.textBaseline = "middle";
            ctx.fillStyle = textColor;
            ctx.fillText(leg.title || "Legend", legX, legY);
            legY += lineSpacing * 1.3;

            ctx.font = `normal ${fontSize}px sans-serif`;
            Object.entries(leg.map || {}).forEach(([lbl, col]) => {
              ctx.fillStyle = col;
              ctx.fillRect(legX, legY - boxSize / 2, boxSize, boxSize);
              ctx.strokeStyle = borderColor;
              ctx.lineWidth = 1 * scale;
              ctx.strokeRect(legX, legY - boxSize / 2, boxSize, boxSize);
              ctx.fillStyle = textColor;
              ctx.fillText(lbl, legX + boxSize + 10 * scale, legY);
              legY += lineSpacing;
            });
          });
        } else if (useContinuous && scrapedLegend && gradientImg) {
          ctx.font = `bold ${14 * scale}px sans-serif`;
          ctx.textBaseline = "middle";
          ctx.fillStyle = textColor;
          ctx.fillText(scrapedLegend.title, legX, legY);
          legY += 26 * scale;

          const barW = 210 * scale;
          const barH = 20 * scale;
          ctx.drawImage(gradientImg, legX, legY, barW, barH);
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = 1 * scale;
          ctx.strokeRect(legX, legY, barW, barH);

          legY += barH + 14 * scale;
          ctx.font = `bold ${12 * scale}px sans-serif`;
          ctx.fillStyle = textColor;
          ctx.fillText(scrapedLegend.min, legX, legY);
          const maxW = ctx.measureText(scrapedLegend.max).width;
          ctx.fillText(scrapedLegend.max, legX + barW - maxW, legY);
        }
      }

      const link = document.createElement("a");
      link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
      link.href = canvas.toDataURL("image/png", 1.0);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };

    if (useContinuous && scrapedLegend?.base64) {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          finalize(img);
          resolve();
        };
        img.onerror = () => {
          finalize(null);
          resolve();
        };
        img.src = scrapedLegend.base64;
      });
    } else {
      finalize(null);
    }
  } catch (err) {
    alert("Figure export failed:\n" + err.message);
  }
}

export function parseVitessceCsv(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const text = event.target.result;
        const extractedCells = [];
        const lines = text.split(/\r?\n/);

        if (lines.length > 0) {
          const headers = lines[0].split(",").map((h) =>
            h
              .replace(/^["']|["']$/g, "")
              .trim()
              .toLowerCase(),
          );
          const obsIdIdx = headers.findIndex(
            (h) => h === "obsid" || h === "cell_id" || h === "cellid",
          );

          if (obsIdIdx !== -1) {
            for (let i = 1; i < lines.length; i++) {
              if (!lines[i].trim()) continue;
              const parts = lines[i].split(",");
              if (parts.length > obsIdIdx) {
                let cellId = parts[obsIdIdx].replace(/^["']|["']$/g, "").trim();
                if (
                  cellId &&
                  cellId !== "NA" &&
                  cellId.toLowerCase() !== "null"
                ) {
                  extractedCells.push(cellId);
                }
              }
            }
          } else {
            return reject(
              new Error(
                `Could not find 'obsId' column. Found columns: ${headers.join(", ")}`,
              ),
            );
          }
        }

        const uniqueCells = Array.from(new Set(extractedCells));
        if (uniqueCells.length === 0)
          return reject(
            new Error("No valid cell IDs found in the uploaded CSV."),
          );

        resolve(uniqueCells);
      } catch {
        reject(new Error("Failed to parse CSV due to an unexpected error."));
      }
    };

    reader.onerror = () => reject(new Error("Error reading file from disk."));
    reader.readAsText(file);
  });
}
