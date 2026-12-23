"use client";

import { useState, useEffect } from "react";
import InfoTooltip from "./InfoTooltip";

export default function ExportImageModal({
  isOpen,
  onClose,
  onExport,
  defaultFilename,
  defaultBg = "#ffffff",
  allowLegend = true,
  enableFigureBuilder = false,
  defaultLayoutMode = "side-by-side",
  defaultTitle = "",
  defaultSubtitle = "",
  defaultMicronsPerUnit = 0.12028,
}) {
  const [filename, setFilename] = useState(defaultFilename);
  const [scale, setScale] = useState(2);
  const [bgColor, setBgColor] = useState(defaultBg);
  const [includeLegend, setIncludeLegend] = useState(true);

  // Publication Figure Builder options
  const [layoutMode, setLayoutMode] = useState(defaultLayoutMode);
  const [includeHeader, setIncludeHeader] = useState(true);
  const [figureTitle, setFigureTitle] = useState(defaultTitle);
  const [figureSubtitle, setFigureSubtitle] = useState(defaultSubtitle);
  const [includeScaleBar, setIncludeScaleBar] = useState(false);
  const [scaleBarMicrons, setScaleBarMicrons] = useState(200);
  const [micronsPerUnit, setMicronsPerUnit] = useState(defaultMicronsPerUnit);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFilename(defaultFilename);
      setBgColor(defaultBg);
      setLayoutMode(defaultLayoutMode);
      setFigureTitle(defaultTitle);
      setFigureSubtitle(defaultSubtitle);
      if (defaultMicronsPerUnit) setMicronsPerUnit(defaultMicronsPerUnit);
    }
  }, [
    isOpen,
    defaultFilename,
    defaultBg,
    defaultLayoutMode,
    defaultTitle,
    defaultSubtitle,
    defaultMicronsPerUnit,
  ]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4 svk-fade-in">
      <div className="bg-panel rounded-lg shadow-xl border border-borderMain w-full max-w-lg flex flex-col overflow-hidden svk-pop-in max-h-[90vh]">
        <div className="bg-app border-b border-borderLight px-4 py-3 flex justify-between items-center">
          <h2 className="font-bold text-base text-textMain">
            {enableFigureBuilder
              ? "Publication Figure Builder"
              : "Export Image Settings"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-textMuted hover:text-danger hover:bg-danger-light font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 flex flex-col gap-3.5 overflow-y-auto text-sm">
          {enableFigureBuilder && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted flex items-center">
                Panel Layout
                <InfoTooltip
                  title="Panel Layout"
                  what="Choose whether to export UMAP and Spatial composited side-by-side (A & B panels) or a single view."
                  lookFor="Side-by-Side creates a publication-ready multi-panel figure with a shared vector legend."
                />
              </span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "side-by-side", label: "Side-by-Side" },
                  { id: "spatial", label: "Tissue Only" },
                  { id: "umap", label: "UMAP Only" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayoutMode(opt.id)}
                    className={`py-2 px-2 rounded text-xs font-bold border transition-colors ${
                      layoutMode === opt.id
                        ? "bg-primary text-textInverse border-primary"
                        : "bg-app text-textMain border-borderMain hover:bg-hover"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-textMuted">
              Filename
            </span>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="border border-borderMain rounded p-2 text-sm outline-none focus:border-primary bg-app text-textMain"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted flex items-center">
                Resolution (DPI)
                <InfoTooltip
                  title="High-Resolution Figure Export"
                  what="Exports cells, polygons, titles, legends, and scale bars at 2× or 3× resolution matching your current view."
                  lookFor="Use 2× for crisp publication figures and 3× for large posters."
                />
              </span>
              <select
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="border border-borderMain rounded p-2 text-sm outline-none focus:border-primary bg-app text-textMain"
              >
                <option value={1}>Standard (1×)</option>
                <option value={2}>Publication (2× High-DPI)</option>
                <option value={3}>Ultra High (3× High-DPI)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wider text-textMuted">
                Background
              </span>
              <select
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="border border-borderMain rounded p-2 text-sm outline-none focus:border-primary bg-app text-textMain"
              >
                <option value="#ffffff">White (Paper)</option>
                <option value="#0f172a">Dark (Screen)</option>
                <option value="transparent">Transparent</option>
              </select>
            </label>
          </div>

          {enableFigureBuilder && (
            <div className="flex flex-col gap-2 bg-app p-3 rounded border border-borderLight">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHeader}
                  onChange={(e) => setIncludeHeader(e.target.checked)}
                  className="w-4 h-4 accent-primary"
                />
                <span className="text-xs font-bold text-textMain">
                  Include Title &amp; Metadata Subtitle
                </span>
              </label>

              {includeHeader && (
                <div className="flex flex-col gap-2 pl-6">
                  <input
                    type="text"
                    value={figureTitle}
                    onChange={(e) => setFigureTitle(e.target.value)}
                    placeholder="Figure title..."
                    className="border border-borderMain rounded px-2.5 py-1.5 text-xs bg-panel text-textMain outline-none focus:border-primary"
                  />
                  <input
                    type="text"
                    value={figureSubtitle}
                    onChange={(e) => setFigureSubtitle(e.target.value)}
                    placeholder="Subtitle (Slide / Sample / n cells)..."
                    className="border border-borderMain rounded px-2.5 py-1.5 text-xs bg-panel text-textMain outline-none focus:border-primary"
                  />
                </div>
              )}
            </div>
          )}

          {allowLegend && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeLegend}
                onChange={(e) => setIncludeLegend(e.target.checked)}
                className="w-4 h-4 accent-primary cursor-pointer"
              />
              <span className="text-xs font-bold text-textMain">
                Append Vector Color Legend / Gene Colorbar
              </span>
            </label>
          )}

          {enableFigureBuilder && layoutMode !== "umap" && (
            <div className="flex flex-col gap-2 bg-app p-3 rounded border border-borderLight">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeScaleBar}
                  onChange={(e) => setIncludeScaleBar(e.target.checked)}
                  className="w-4 h-4 accent-primary"
                />
                <span className="text-xs font-bold text-textMain flex items-center">
                  Add Physical Scale Bar (Spatial Panel)
                  <InfoTooltip
                    title="Physical Scale Bar"
                    what="Draws a calibrated micrometer scale bar on the bottom-right corner of the Spatial panel using the current viewport zoom and µm/unit conversion."
                    lookFor="CosMx global pixel coordinates use ~0.120 µm/px; Xenium coordinates are already in µm (1.0 µm/unit). Adjust if needed."
                  />
                </span>
              </label>

              {includeScaleBar && (
                <div className="grid grid-cols-2 gap-2 pl-6 text-xs">
                  <label className="flex flex-col gap-0.5 text-textMuted">
                    Bar Length (µm)
                    <input
                      type="number"
                      min={10}
                      max={5000}
                      step={50}
                      value={scaleBarMicrons}
                      onChange={(e) =>
                        setScaleBarMicrons(Number(e.target.value) || 200)
                      }
                      className="border border-borderMain rounded px-2 py-1 bg-panel text-textMain"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-textMuted">
                    µm per coord unit
                    <input
                      type="number"
                      min={0.01}
                      max={10}
                      step={0.01}
                      value={micronsPerUnit}
                      onChange={(e) =>
                        setMicronsPerUnit(Number(e.target.value) || 0.12028)
                      }
                      className="border border-borderMain rounded px-2 py-1 bg-panel text-textMain"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-app border-t border-borderLight px-4 py-3 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded text-sm font-semibold text-textMuted hover:bg-borderLight transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isExporting}
            aria-busy={isExporting}
            onClick={async () => {
              setIsExporting(true);
              try {
                await onExport({
                  filename,
                  scale,
                  bgColor,
                  includeLegend,
                  layoutMode,
                  includeHeader,
                  figureTitle,
                  figureSubtitle,
                  includeScaleBar,
                  scaleBarMicrons,
                  micronsPerUnit,
                });
              } finally {
                setIsExporting(false);
              }
            }}
            className="min-w-[144px] px-4 py-2 rounded text-sm font-bold bg-primary text-textInverse hover:bg-primary-dark shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isExporting ? "Exporting PNG..." : "Download PNG"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const CameraIcon = () => (
  <svg
    className="w-4 h-4"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
    />
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"
    />
  </svg>
);
