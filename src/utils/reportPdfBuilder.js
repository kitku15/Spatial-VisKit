"use client";

/**
 * Pure frontend scientific PDF report generator using lazy-loaded jsPDF + jspdf-autotable.
 * Safeguards baked in:
 * 1. Always renders structured legends (categorical swatches, Plasma/Viridis/Magma colorbars,
 *    or Multiplex RGB channels) alongside pinned figures.
 * 2. Sanitizes Unicode scientific symbols to WinAnsi-safe ASCII so Helvetica never garbles.
 * 3. Preserves natural PNG aspect ratios, caps max height so figure + legend + caption stay
 *    together on one page, and draws a crisp 0.5pt neutral border around every figure.
 */

const PAGE_W = 210; // A4 mm
const PAGE_H = 297;
const MARGIN = 15;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = PAGE_H - 18;

const COLOR_PRIMARY = [216, 27, 96]; // Berry Primary #d81b60
const COLOR_INK = [15, 23, 42]; // Slate 900
const COLOR_MUTED = [100, 116, 139]; // Slate 500
const COLOR_BORDER = [203, 213, 225]; // Slate 300
const COLOR_SURFACE = [248, 250, 252]; // Slate 50

const COLORMAP_STOPS = {
  plasma: [
    [36, 41, 61],
    [140, 31, 143],
    [232, 87, 112],
    [252, 227, 97],
  ],
  viridis: [
    [36, 41, 61],
    [54, 97, 140],
    [41, 173, 133],
    [245, 230, 56],
  ],
  magma: [
    [31, 36, 51],
    [128, 36, 117],
    [235, 92, 71],
    [252, 240, 184],
  ],
  diverging: [
    [86, 168, 245], // #56a8f5 (Ref / negative log2FC)
    [100, 116, 139], // #64748b (0)
    [255, 138, 61], // #ff8a3d (Test / positive log2FC)
  ],
};

/** Format integers with consistent en-US commas. */
function fmtInt(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  return Math.round(n).toLocaleString("en-US");
}

/** Uppercase only ASCII a-z so scientific symbols like µm² never get mangled. */
function upperAsciiOnly(str) {
  return String(str || "").replace(/[a-z]/g, (c) => c.toUpperCase());
}

/** Build a clean single-line scientific subtitle for a pinned figure. */
function buildFigureSubtitle(pin) {
  const p = pin?.parameters || {};
  const parts = [];
  if (p.Sample && p.Sample !== "All") parts.push(p.Sample);
  else if (p.Slide && p.Slide !== "All") parts.push(p.Slide);
  if (p.Condition) parts.push(String(p.Condition).replace(/\s*[·|]\s*/g, " "));
  if (p.Comparison) parts.push(p.Comparison);
  if (p.Sender && p.Receiver) parts.push(`${p.Sender} -> ${p.Receiver}`);
  if (p.Layout) {
    const cellStat = (pin.stats || []).find((s) => s.label === "Cells");
    const depth =
      p.Depth && p.Depth !== "Flat 2D" && p.Layout !== "UMAP"
        ? `, ${p.Depth}`
        : "";
    parts.push(
      `${p.Layout}${depth}${cellStat ? ` (n = ${cellStat.value})` : ""}`,
    );
  } else if (p.View) {
    parts.push(p.View);
  }
  const colorBy = p["Color By"] || p.ColorBy;
  if (colorBy) parts.push(`Color: ${colorBy}`);
  if (p.Metric) parts.push(`Metric: ${p.Metric}`);
  if (p.Interaction) parts.push(`LR: ${p.Interaction}`);
  return parts.filter(Boolean).join("  |  ");
}

function drawTableFootnote(doc, y, text) {
  if (!text) return y;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.2);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(pdfText(text), MARGIN, y);
  return y + 4.2;
}

/** Sanitize Unicode scientific characters to clean WinAnsi-safe text for jsPDF Helvetica. */
export function pdfText(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/\u2194/g, "<->")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/\u03bc/g, "\u00b5") // Greek mu -> WinAnsi micro sign µ
    .replace(/\u2082/g, "2")
    .replace(/\u00d7/g, "x")
    .replace(/\u00b7/g, "|")
    .replace(/\s*[\u2014\u2013]\s*/g, " - ")
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00b1/g, "+/-")
    .replace(/\u03b1/g, "alpha")
    .replace(/\u03b2/g, "beta")
    .replace(/\u03b3/g, "gamma")
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/[^\x20-\x7E\u00b2\u00b5\n\r\t]/g, "");
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== "string") return [148, 163, 184];
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 148,
      parseInt(clean[1] + clean[1], 16) || 163,
      parseInt(clean[2] + clean[2], 16) || 184,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 148,
      parseInt(clean.slice(2, 4), 16) || 163,
      parseInt(clean.slice(4, 6), 16) || 184,
    ];
  }
  return [148, 163, 184];
}

function lerpColor(c0, c1, t) {
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * t),
    Math.round(c0[1] + (c1[1] - c0[1]) * t),
    Math.round(c0[2] + (c1[2] - c0[2]) * t),
  ];
}

function sampleColormap(name, t) {
  const stops = COLORMAP_STOPS[name] || COLORMAP_STOPS.plasma;
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  return lerpColor(stops[idx], stops[idx + 1], scaled - idx);
}

function ensureSpace(doc, y, neededMm) {
  if (y + neededMm > BOTTOM_LIMIT) {
    doc.addPage();
    return MARGIN + 8;
  }
  return y;
}

function drawSectionHeading(doc, y, title, minFollowSpace = 48) {
  y = ensureSpace(doc, y, minFollowSpace);
  // Subtle accent bar
  doc.setFillColor(...COLOR_PRIMARY);
  doc.rect(MARGIN, y, 2.2, 6.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.2);
  doc.setTextColor(...COLOR_INK);
  doc.text(pdfText(title), MARGIN + 5, y + 5);

  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.25);
  doc.line(MARGIN, y + 8.5, PAGE_W - MARGIN, y + 8.5);
  return y + 11.5;
}

function drawKpiRow(doc, y, kpis) {
  if (!kpis || kpis.length === 0) return y;
  const count = Math.min(4, kpis.length);
  const gap = 3;
  const cardW = (CONTENT_W - gap * (count - 1)) / count;

  // Pre-measure wrapped value lines so long labels (e.g. Largest Group) never clip
  const prepared = kpis.slice(0, count).map((item) => {
    const valStr = pdfText(item.value);
    const fontSize = valStr.length > 15 ? 8.8 : 10.2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(valStr, cardW - 6).slice(0, 2);
    return { item, fontSize, lines };
  });
  const maxLines = Math.max(1, ...prepared.map((p) => p.lines.length));
  const cardH = maxLines > 1 ? 18 : 14;

  y = ensureSpace(doc, y, cardH + 4);

  for (let i = 0; i < prepared.length; i++) {
    const { item, fontSize, lines } = prepared[i];
    const x = MARGIN + i * (cardW + gap);
    doc.setFillColor(...COLOR_SURFACE);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, cardW, cardH, 1.8, 1.8, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(upperAsciiOnly(pdfText(item.label)), x + 3, y + 4.6, {
      maxWidth: cardW - 6,
    });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(fontSize);
    doc.setTextColor(...COLOR_INK);
    doc.text(lines, x + 3, y + 10.4);
  }
  return y + cardH + 4;
}

const MAX_LEGEND_ITEMS = 36;

function estimateLegendHeight(legend) {
  if (!legend) return 0;
  if (legend.type === "colorbar") return 13;
  if (legend.type === "multi" && Array.isArray(legend.subLegends)) {
    return legend.subLegends.reduce((acc, sub) => acc + estimateLegendHeight(sub), 3);
  }
  if (
    (legend.type === "categorical" || legend.type === "channels") &&
    Array.isArray(legend.items)
  ) {
    const shown = Math.min(legend.items.length, MAX_LEGEND_ITEMS);
    const cols = legend.type === "channels" ? 2 : 3;
    const rows = Math.ceil(shown / cols);
    return 7 + rows * 4.3 + (legend.items.length > MAX_LEGEND_ITEMS ? 4 : 0);
  }
  return 0;
}

function drawLegendBlock(doc, y, legend) {
  if (!legend) return y;

  if (legend.type === "multi" && Array.isArray(legend.subLegends)) {
    let curY = y;
    for (const sub of legend.subLegends) {
      curY = drawLegendBlock(doc, curY, sub);
    }
    return curY;
  }

  if (legend.type === "colorbar") {
    doc.setFillColor(...COLOR_SURFACE);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.18);
    doc.roundedRect(MARGIN, y, CONTENT_W, 11.5, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_INK);
    doc.text(pdfText(legend.title || "Color Scale"), MARGIN + 3, y + 4.3);

    const barX = MARGIN + 3;
    const barY = y + 6.2;
    const barW = 58;
    const barH = 3.2;
    const steps = 28;
    const stepW = barW / steps;
    for (let i = 0; i < steps; i++) {
      const rgb = sampleColormap(legend.colormap || "plasma", i / (steps - 1));
      doc.setFillColor(...rgb);
      doc.rect(barX + i * stepW, barY, stepW + 0.15, barH, "F");
    }
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.15);
    doc.rect(barX, barY, barW, barH, "S");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...COLOR_MUTED);
    const scaleText =
      legend.mid != null
        ? `${legend.min ?? "-1.5"}   |   ${legend.mid}   |   ${legend.max ?? "+1.5"}`
        : `Min: ${legend.min ?? "0"}   |   Max: ${legend.max ?? "High"}`;
    doc.text(pdfText(scaleText), barX + barW + 4, barY + 2.5);
    return y + 13.5;
  }

  if (
    (legend.type === "categorical" || legend.type === "channels") &&
    Array.isArray(legend.items) &&
    legend.items.length > 0
  ) {
    const items = legend.items.slice(0, MAX_LEGEND_ITEMS);
    const cols = legend.type === "channels" ? 2 : 3;
    const rows = Math.ceil(items.length / cols);
    const extraLine = legend.items.length > MAX_LEGEND_ITEMS ? 4 : 0;
    const rowStep = 4.2;
    const boxH = 6.5 + rows * rowStep + extraLine + 1.5;

    doc.setFillColor(...COLOR_SURFACE);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.18);
    doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_INK);
    doc.text(pdfText(legend.title || "Legend"), MARGIN + 3, y + 4.3);

    const colW = (CONTENT_W - 6) / cols;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);

    items.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ix = MARGIN + 3 + col * colW;
      const iy = y + 8.3 + row * rowStep;
      const rgb = hexToRgb(item.color);
      doc.setFillColor(...rgb);
      doc.circle(ix + 1.3, iy - 0.85, 1.15, "F");
      doc.setTextColor(...COLOR_INK);
      const lbl = item.detail ? `${item.label} ${item.detail}` : item.label;
      doc.text(pdfText(lbl), ix + 3.8, iy, { maxWidth: colW - 5.2 });
    });

    if (legend.items.length > MAX_LEGEND_ITEMS) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(
        pdfText(`+${legend.items.length - MAX_LEGEND_ITEMS} additional categories`),
        MARGIN + 3,
        y + boxH - 2,
      );
    }

    return y + boxH + 2.5;
  }

  return y;
}

function drawSectionFootnote(doc, y, text) {
  const clean = pdfText(text || "").trim();
  if (!clean) return y;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.6);
  const lines = doc.splitTextToSize(clean, CONTENT_W - 2);
  y = ensureSpace(doc, y, lines.length * 3.6 + 3);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(lines, MARGIN, y + 1.5);
  return y + lines.length * 3.6 + 3;
}

function drawNoteBox(doc, y, label, text) {
  const clean = pdfText(text || "").trim();
  if (!clean) return y;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const lines = doc.splitTextToSize(clean, CONTENT_W - 8);
  const boxH = 7 + lines.length * 4.1;
  y = ensureSpace(doc, y, boxH + 3);

  doc.setFillColor(253, 242, 248);
  doc.setDrawColor(244, 114, 182);
  doc.setLineWidth(0.2);
  doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 1.5, 1.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text(pdfText(label).toUpperCase(), MARGIN + 4, y + 4.6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_INK);
  doc.text(lines, MARGIN + 4, y + 9);
  return y + boxH + 4;
}

/**
 * Generate and download a complete scientific PDF summary report.
 */
export async function generateSummaryPdfReport({
  reportMeta,
  datasetInfo,
  reproInfo,
  cohorts = [],
  studyDesignSection = null,
  diffAbundanceSection = null,
  provenance = null,
  methodsSummaryText = "",
  sectionFootnotes = {},
  qcSection,
  compositionSection,
  markersSection,
  conditionsDeSection,
  gseaSection,
  cccSection,
  pinnedFigures = [],
}) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const enabled = reportMeta?.enabledSections || {};
  const notes = reportMeta?.sectionNotes || {};
  const generatedAt = new Date().toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  // ── 1. COVER & STUDY OVERVIEW (Always On) ─────────────────────────────────
  doc.setFillColor(...COLOR_INK);
  doc.rect(0, 0, PAGE_W, 28, "F");
  doc.setFillColor(...COLOR_PRIMARY);
  doc.rect(0, 28, PAGE_W, 1.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(244, 114, 182);
  doc.text("SPATIAL-VISKIT  |  SCIENTIFIC ANALYSIS REPORT", MARGIN, 9.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(
    pdfText(reportMeta?.reportTitle || "Spatial-VisKit Analysis Summary Report"),
    MARGIN,
    18,
    { maxWidth: CONTENT_W },
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const subParts = [
    `Generated: ${generatedAt}`,
    reportMeta?.author ? `Author: ${reportMeta.author}` : null,
    reproInfo?.primaryAnnotation ? `Annotation: ${reproInfo.primaryAnnotation}` : null,
    reproInfo?.n && reproInfo?.r ? `Clustering: n=${reproInfo.n}, r=${reproInfo.r}` : null,
  ].filter(Boolean);
  doc.text(pdfText(subParts.join("   |   ")), MARGIN, 24.5);

  let y = 35;

  // 4 Biological Overview KPIs (Total Cells, Slides, Samples, Genes or QC Retention %)
  const fourthKpi = datasetInfo?.totalGenes
    ? { label: "Genes", value: fmtInt(datasetInfo.totalGenes) }
    : provenance?.attrition?.retainedPct != null
      ? {
          label: "QC Retention",
          value: `${provenance.attrition.retainedPct.toFixed(1)}%`,
        }
      : {
          label: "Cell Types",
          value: compositionSection?.rows?.length
            ? String(compositionSection.rows.length)
            : "-",
        };

  y = drawKpiRow(doc, y, [
    {
      label: "Total Cells",
      value: datasetInfo?.totalCells ? fmtInt(datasetInfo.totalCells) : "-",
    },
    { label: "Slides", value: String(datasetInfo?.slideCount ?? "-") },
    { label: "Samples", value: String(datasetInfo?.sampleCount ?? "-") },
    fourthKpi,
  ]);

  if (reportMeta?.executiveNote?.trim()) {
    y = drawNoteBox(doc, y, "Executive Summary", reportMeta.executiveNote);
  }

  // ── 1a. STUDY DESIGN / CONDITION BREAKDOWN ────────────────────────────────
  if (studyDesignSection?.available && studyDesignSection.rows?.length > 0) {
    y = drawSectionHeading(doc, y, `Study Design (${studyDesignSection.col})`, 36);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN },
      head: [["Condition", "Samples", "Cells", "% of Total"]],
      body: studyDesignSection.rows.slice(0, 8).map((r) => [
        pdfText(r.condition),
        r.samples != null ? fmtInt(r.samples) : "-",
        fmtInt(r.cells),
        `${r.pct.toFixed(1)}%`,
      ]),
      styles: { fontSize: 8, cellPadding: 2, textColor: COLOR_INK },
      headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: COLOR_SURFACE },
    });
    y = (doc.lastAutoTable?.finalY || y + 20) + 5;
  }

  // ── 1b. METHODS SUMMARY & QC ATTRITION ────────────────────────────────────
  if (enabled.methods !== false && provenance) {
    y = drawSectionHeading(doc, y, "Methods Summary", 36);
    const attr = provenance.attrition;
    if (attr?.rawCells && attr?.filteredCells) {
      const prefix = attr.isApprox ? "~" : "";
      const retStr =
        attr.retainedPct != null ? ` (${attr.retainedPct.toFixed(1)}% retained)` : "";
      const attrLine = pdfText(
        `QC Attrition: ${prefix}${fmtInt(attr.rawCells)} raw cells -> ${fmtInt(attr.filteredCells)} filtered cells${retStr}`,
      );
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(...COLOR_BORDER);
      doc.setLineWidth(0.18);
      doc.roundedRect(MARGIN, y, CONTENT_W, 6.2, 1.2, 1.2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(...COLOR_INK);
      doc.text(attrLine, MARGIN + 3, y + 4.1, { maxWidth: CONTENT_W - 6 });
      y += 8;
    }
    if (methodsSummaryText?.trim()) {
      const cleanMethods = pdfText(methodsSummaryText.trim());
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.3);
      const mLines = doc.splitTextToSize(cleanMethods, CONTENT_W - 6);
      const boxH = mLines.length * 3.9 + 5;
      y = ensureSpace(doc, y, boxH + 3);
      doc.setFillColor(...COLOR_SURFACE);
      doc.setDrawColor(...COLOR_BORDER);
      doc.setLineWidth(0.2);
      doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 1.5, 1.5, "FD");
      doc.setTextColor(...COLOR_INK);
      doc.text(mLines, MARGIN + 3, y + 4.6);
      y += boxH + 4.5;
    }
  }

  // Saved Cohorts table (opt-in only!)
  if (enabled.cohorts && cohorts.length > 0) {
    y = drawSectionHeading(doc, y, "Defined Cohorts & Lasso ROIs", 34);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN },
      head: [["Cohort Name", "Type", "Cells"]],
      body: cohorts.slice(0, 8).map((c) => [
        pdfText(c.name),
        pdfText(c.type || "Filter / Lasso"),
        c.count != null ? fmtInt(c.count) : "-",
      ]),
      styles: { fontSize: 8, cellPadding: 2, textColor: COLOR_INK },
      headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: COLOR_SURFACE },
    });
    y = (doc.lastAutoTable?.finalY || y + 18) + 5;
  }

  // ── 2. QUALITY CONTROL SUMMARY ────────────────────────────────────────────
  if (enabled.qc && qcSection?.available) {
    y = drawSectionHeading(doc, y, "Quality Control Summary", 54);
    y = drawSectionFootnote(doc, y, sectionFootnotes.qc);
    y = drawKpiRow(doc, y, qcSection.kpis || []);
    if (qcSection.rows?.length > 0) {
      y = ensureSpace(doc, y, 28);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["QC Parameter", "Configured Cutoff / Value"]],
        body: qcSection.rows.map((r) => [pdfText(r[0]), pdfText(r[1])]),
        styles: { fontSize: 8, cellPadding: 2, textColor: COLOR_INK },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 20) + 5;
    }
    y = drawNoteBox(doc, y, "QC Analyst Note", notes.qc);
  }

  // ── 3. CELL COMPOSITION & DIFFERENTIAL ABUNDANCE ──────────────────────────
  if (enabled.composition && compositionSection?.available) {
    y = drawSectionHeading(doc, y, "Cell Composition Summary", 56);
    y = drawKpiRow(doc, y, compositionSection.kpis || []);
    if (compositionSection.rows?.length > 0) {
      y = ensureSpace(doc, y, 32);
      const totalGroups = compositionSection.rows.length;
      const shownGroups = Math.min(10, totalGroups);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Cell Type / Cluster", "Cell Count", "Proportion (%)"]],
        body: compositionSection.rows
          .slice(0, shownGroups)
          .map((r) => [pdfText(r.name), fmtInt(r.count), `${r.pct.toFixed(1)}%`]),
        styles: { fontSize: 8, cellPadding: 2, textColor: COLOR_INK },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 24) + 3.5;
      if (totalGroups > shownGroups) {
        y = drawTableFootnote(
          doc,
          y,
          `Showing top ${shownGroups} of ${totalGroups} cell types by abundance.`,
        );
      } else {
        y += 1.5;
      }
    }

    if (diffAbundanceSection?.available && diffAbundanceSection.rows?.length > 0) {
      y = ensureSpace(doc, y, 36);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...COLOR_INK);
      doc.text(
        pdfText(`Top Differential Abundance Shifts (${diffAbundanceSection.comparison})`),
        MARGIN,
        y + 2.5,
      );
      autoTable(doc, {
        startY: y + 4.5,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Cell Type", "Comparison", "log2FC", "adj. p-val"]],
        body: diffAbundanceSection.rows.map((r) => [
          pdfText(r.cluster),
          pdfText(r.comparison),
          `${r.log2fc >= 0 ? "+" : ""}${r.log2fc.toFixed(2)}`,
          r.padj < 0.001 ? r.padj.toExponential(2) : r.padj.toFixed(3),
        ]),
        styles: { fontSize: 7.8, cellPadding: 1.9, textColor: COLOR_INK },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 22) + 3.5;
      if (diffAbundanceSection.totalCount > diffAbundanceSection.rows.length) {
        y = drawTableFootnote(
          doc,
          y,
          `Showing top ${diffAbundanceSection.rows.length} of ${diffAbundanceSection.totalCount} cell types by |log2FC|.`,
        );
      } else {
        y += 1.5;
      }
    }

    y = drawNoteBox(doc, y, "Composition Analyst Note", notes.composition);
  }

  // ── 4. MARKER GENES (CELL TYPE DE) ────────────────────────────────────────
  if (enabled.markers && markersSection?.available) {
    y = drawSectionHeading(doc, y, "Marker Genes (Cell Type DE)", 52);
    y = drawSectionFootnote(doc, y, sectionFootnotes.markers);
    if (markersSection.annotation && !markersSection.matchesPrimary) {
      y = drawTableFootnote(
        doc,
        y + 1,
        `Computed on ${markersSection.annotation} (primary annotation markers not exported in bundle).`,
      );
    }
    if (markersSection.rows?.length > 0) {
      y = ensureSpace(doc, y, 30);
      const totalClusters = markersSection.totalCount || markersSection.rows.length;
      const shownClusters = Math.min(10, markersSection.rows.length);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Cluster / Cell Type", "Top Marker Genes"]],
        body: markersSection.rows
          .slice(0, shownClusters)
          .map((r) => [pdfText(r.cluster), pdfText(r.genes)]),
        styles: { fontSize: 8, cellPadding: 2, textColor: COLOR_INK },
        columnStyles: { 0: { cellWidth: 46, fontStyle: "bold" } },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 24) + 3.5;
      if (totalClusters > shownClusters) {
        y = drawTableFootnote(
          doc,
          y,
          `Showing top ${shownClusters} of ${totalClusters} clusters.`,
        );
      } else {
        y += 1.5;
      }
    }
    y = drawNoteBox(doc, y, "Marker Genes Analyst Note", notes.markers);
  }

  // ── 5. CONDITIONS DE & GSEA HIGHLIGHTS ────────────────────────────────────
  if (
    (enabled.conditionsDe && conditionsDeSection?.available) ||
    (enabled.gsea && gseaSection?.available)
  ) {
    y = drawSectionHeading(
      doc,
      y,
      "Condition Comparisons & Pathway Enrichment",
      56,
    );
    y = drawSectionFootnote(
      doc,
      y,
      sectionFootnotes.gsea || sectionFootnotes.conditionsDe,
    );
    const kpis = [
      ...(conditionsDeSection?.available ? conditionsDeSection.kpis || [] : []),
      ...(gseaSection?.available ? gseaSection.kpis || [] : []),
    ].slice(0, 4);
    y = drawKpiRow(doc, y, kpis);

    if (enabled.conditionsDe && conditionsDeSection?.degRows?.length > 0) {
      y = ensureSpace(doc, y, 30);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Comparison", "Cell Type", "Up", "Down", "Top Significant DEGs"]],
        body: conditionsDeSection.degRows.map((r) => [
          pdfText(r.comparison),
          pdfText(r.cellType),
          fmtInt(r.up),
          fmtInt(r.down),
          pdfText(r.topGenes || "-"),
        ]),
        styles: { fontSize: 7.7, cellPadding: 1.9, textColor: COLOR_INK },
        columnStyles: {
          0: { cellWidth: 38 },
          1: { cellWidth: 38, fontStyle: "bold" },
          2: { cellWidth: 14, halign: "right" },
          3: { cellWidth: 14, halign: "right" },
        },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 22) + 3.5;
      y = drawTableFootnote(
        doc,
        y,
        "Significant DEGs counted at padj < 0.05 (ranked by total DEGs across sampled cell types).",
      );
    } else if (enabled.conditionsDe && conditionsDeSection?.rows?.length > 0) {
      y = ensureSpace(doc, y, 28);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Condition Comparison", "Cell Types Analyzed"]],
        body: conditionsDeSection.rows
          .slice(0, 10)
          .map((r) => [pdfText(r.comparison), fmtInt(r.cellTypeCount)]),
        styles: { fontSize: 8, cellPadding: 2, textColor: COLOR_INK },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 20) + 5;
    }

    if (enabled.gsea && gseaSection?.rows?.length > 0) {
      y = ensureSpace(doc, y, 32);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Comparison", "Cell Type", "Enriched Pathway", "NES", "FDR"]],
        body: gseaSection.rows
          .slice(0, 8)
          .map((r) => [
            pdfText(r.comparison || "-"),
            pdfText(r.cellType || "-"),
            pdfText(r.term),
            typeof r.nes === "number"
              ? `${r.nes >= 0 ? "+" : ""}${r.nes.toFixed(2)}`
              : pdfText(r.nes),
            typeof r.fdr === "number" ? r.fdr.toExponential(2) : pdfText(r.fdr),
          ]),
        styles: { fontSize: 7.5, cellPadding: 1.8, textColor: COLOR_INK },
        columnStyles: {
          0: { cellWidth: 32 },
          1: { cellWidth: 32 },
          2: { cellWidth: 82 },
          3: { cellWidth: 16, halign: "right" },
          4: { cellWidth: 18, halign: "right" },
        },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 24) + 5;
    }
    y = drawNoteBox(
      doc,
      y,
      "Conditions & GSEA Analyst Note",
      notes.conditionsDe || notes.gsea,
    );
  }

  // ── 6. CELL-CELL COMMUNICATION SUMMARY ────────────────────────────────────
  if (enabled.ccc && cccSection?.available) {
    y = drawSectionHeading(doc, y, "Cell-Cell Communication Summary", 54);
    y = drawSectionFootnote(doc, y, sectionFootnotes.ccc);
    y = drawKpiRow(doc, y, cccSection.kpis || []);

    if (cccSection.spatialRows?.length > 0) {
      y = ensureSpace(doc, y, 30);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["Top Spatial LR / Factor (LIANA)", "Type", "Mean Score", "% Active"]],
        body: cccSection.spatialRows
          .slice(0, 6)
          .map((r) => [
            pdfText(r.label),
            pdfText(r.type),
            r.mean_score.toFixed(3),
            `${r.pct_positive.toFixed(1)}%`,
          ]),
        styles: { fontSize: 7.9, cellPadding: 1.9, textColor: COLOR_INK },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 22) + 5;
    }

    if (cccSection.cpdbRows?.length > 0) {
      y = ensureSpace(doc, y, 30);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN, right: MARGIN },
        head: [["CellPhoneDB Sender -> Receiver", "Ligand-Receptor Pair", "Mean Score"]],
        body: cccSection.cpdbRows
          .slice(0, 6)
          .map((r) => [
            pdfText(`${r.source} -> ${r.target}`),
            pdfText(r.interaction),
            typeof r.value === "number" ? r.value.toFixed(2) : pdfText(r.value),
          ]),
        styles: { fontSize: 7.9, cellPadding: 1.9, textColor: COLOR_INK },
        headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
        alternateRowStyles: { fillColor: COLOR_SURFACE },
      });
      y = (doc.lastAutoTable?.finalY || y + 22) + 5;
    }
    y = drawNoteBox(doc, y, "Signaling Analyst Note", notes.ccc);
  }

  // ── 7. PINNED FIGURES (Aspect-Preserved, Framed, With Mandatory Legends) ──
  if (enabled.pinned && pinnedFigures.length > 0) {
    y = drawSectionHeading(
      doc,
      y,
      `Pinned Analysis Figures (${pinnedFigures.length})`,
      135,
    );

    for (let i = 0; i < pinnedFigures.length; i++) {
      const pin = pinnedFigures[i];
      const aspect =
        pin.width && pin.height && pin.height > 0
          ? pin.width / pin.height
          : 1.5;

      const maxImgW = CONTENT_W;
      const maxImgH = 108;
      let drawW = maxImgW;
      let drawH = drawW / aspect;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * aspect;
      }

      const legendH = estimateLegendHeight(pin.legend);
      const captionLines = pin.caption?.trim()
        ? doc.splitTextToSize(pdfText(pin.caption.trim()), CONTENT_W - 4)
        : [];
      const captionH = captionLines.length > 0 ? captionLines.length * 4 + 4 : 0;
      const totalBlockH = 16 + drawH + legendH + captionH + 8;

      y = ensureSpace(doc, y, Math.min(totalBlockH, PAGE_H - MARGIN * 2 - 14));

      // Figure Header
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...COLOR_INK);
      doc.text(pdfText(`Figure ${i + 1}: ${pin.title}`), MARGIN, y + 4);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...COLOR_PRIMARY);
      const tabTag = pdfText(pin.sourceTab || "View");
      doc.text(tabTag, PAGE_W - MARGIN - doc.getTextWidth(tabTag), y + 4);
      y += 6.2;

      // Single clean compact metadata subtitle
      const subtitle = buildFigureSubtitle(pin);
      if (subtitle) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.6);
        doc.setTextColor(...COLOR_MUTED);
        const subLines = doc.splitTextToSize(pdfText(subtitle), CONTENT_W);
        doc.text(subLines, MARGIN, y + 2);
        y += subLines.length * 3.6 + 2.5;
      } else {
        y += 1.5;
      }

      // Centered aspect-preserved PNG + crisp 0.5pt neutral frame
      const imgX = MARGIN + (CONTENT_W - drawW) / 2;
      doc.addImage(
        pin.imageDataUrl,
        "PNG",
        imgX,
        y,
        drawW,
        drawH,
        undefined,
        "FAST",
      );
      doc.setDrawColor(...COLOR_BORDER);
      doc.setLineWidth(0.18); // ~0.5pt crisp neutral frame
      doc.rect(imgX, y, drawW, drawH, "S");
      y += drawH + 3;

      // Structured Legend (never missing!)
      y = drawLegendBlock(doc, y, pin.legend);

      // Optional user caption
      if (captionLines.length > 0) {
        doc.setFont("helvetica", "italic");
        doc.setFontSize(8);
        doc.setTextColor(...COLOR_MUTED);
        doc.text(captionLines, MARGIN + 1, y + 2.5);
        y += captionLines.length * 3.8 + 4;
      }

      y += 4;
    }
  }

  // ── 8. REPRODUCIBILITY APPENDIX (Only when manifest or .toml adds Tier 2) ─
  if (
    enabled.reproAppendix !== false &&
    provenance?.hasExternalProvenance &&
    provenance?.reproAppendixRows?.length > 0
  ) {
    y = drawSectionHeading(
      doc,
      y,
      "Appendix: Pipeline Reproducibility Parameters",
      48,
    );
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN },
      head: [["Pipeline Stage", "Parameter", "Value"]],
      body: provenance.reproAppendixRows.map((row) => [
        pdfText(row[0]),
        pdfText(row[1]),
        pdfText(row[2]),
      ]),
      styles: { fontSize: 7.6, cellPadding: 1.8, textColor: COLOR_INK },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: "bold" },
        1: { cellWidth: 58 },
      },
      headStyles: { fillColor: COLOR_INK, textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: COLOR_SURFACE },
    });
  }

  // ── RUNNING FOOTERS (Page X of Y) ─────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, PAGE_H - 12, PAGE_W - MARGIN, PAGE_H - 12);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      pdfText(
        `Spatial-VisKit Report  |  ${datasetInfo?.title || "Dataset"}  |  ${generatedAt}`,
      ),
      MARGIN,
      PAGE_H - 7.5,
    );
    const pageLabel = `Page ${p} of ${totalPages}`;
    doc.text(
      pageLabel,
      PAGE_W - MARGIN - doc.getTextWidth(pageLabel),
      PAGE_H - 7.5,
    );
  }

  const safeSlug = pdfText(datasetInfo?.title || "SpatialVisKit")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`SpatialVisKit_Report_${safeSlug || "Summary"}_${dateStamp}.pdf`);
}
