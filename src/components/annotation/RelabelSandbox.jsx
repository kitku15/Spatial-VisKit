"use client";

import { useState, useMemo } from "react";
import { API_BASE_URL } from "../../config/config";
import InfoTooltip from "../ui/InfoTooltip";
import { ANNOTATION_TOOLTIPS } from "../../constants/annotationTooltips";

export default function RelabelSandbox({
  dataUrl,
  mergedObs,
  selectedCols,
  colLabelMap,
  relabelState,
  onChangeRelabelState,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [newColName, setNewColName] = useState("cell_type_relabeled");
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const sourceCol = useMemo(() => {
    if (relabelState.sourceCol && mergedObs?.[relabelState.sourceCol]) {
      return relabelState.sourceCol;
    }
    return selectedCols[0] || "";
  }, [relabelState.sourceCol, mergedObs, selectedCols]);

  // Count cells per original label in sourceCol
  const clusterCounts = useMemo(() => {
    if (!mergedObs || !sourceCol || !mergedObs[sourceCol]) return [];
    const arr = mergedObs[sourceCol];
    const map = new Map();
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (!v || v === "nan" || v === "None") continue;
      map.set(v, (map.get(v) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
      .map(([label, count]) => ({ label, count }));
  }, [mergedObs, sourceCol]);

  const mapping = useMemo(
    () => relabelState.mapping || {},
    [relabelState.mapping],
  );

  const effectiveMapping = useMemo(() => {
    const out = {};
    clusterCounts.forEach(({ label }) => {
      const custom = (mapping[label] || "").trim();
      out[label] = custom || label;
    });
    return out;
  }, [clusterCounts, mapping]);

  const uniqueNewCount = useMemo(
    () => new Set(Object.values(effectiveMapping)).size,
    [effectiveMapping],
  );

  const changedCount = useMemo(
    () => Object.entries(effectiveMapping).filter(([k, v]) => k !== v).length,
    [effectiveMapping],
  );

  const pythonSnippet = useMemo(() => {
    const entries = Object.entries(effectiveMapping)
      .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
      .join("\n");
    return (
      `# Reproducible cluster relabeling / merging in Scanpy (AnnData)\n` +
      `label_map = {\n${entries}\n}\n` +
      `adata.obs[${JSON.stringify(newColName || "cell_type_relabeled")}] = (\n` +
      `    adata.obs[${JSON.stringify(sourceCol)}].astype(str).map(label_map)\n` +
      `)`
    );
  }, [effectiveMapping, sourceCol, newColName]);

  const handleLabelChange = (origLabel, newVal) => {
    onChangeRelabelState({
      ...relabelState,
      sourceCol,
      mapping: { ...mapping, [origLabel]: newVal },
    });
  };

  const handleSourceColChange = (col) => {
    onChangeRelabelState({
      sourceCol: col,
      applyToSankey: false,
      mapping: {},
    });
  };

  const handleReset = () => {
    onChangeRelabelState({
      sourceCol,
      applyToSankey: false,
      mapping: {},
    });
  };

  const handleDownloadCsv = async () => {
    if (!dataUrl || !sourceCol) return;
    setExporting(true);
    try {
      const resp = await fetch(
        `${API_BASE_URL}/api/annotation/export_relabel?data_url=${encodeURIComponent(dataUrl)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source_col: sourceCol,
            new_col_name: newColName || "cell_type_relabeled",
            mapping: effectiveMapping,
          }),
        },
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cell_annotations.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to export cell_annotations.csv:", err);
    } finally {
      setExporting(false);
    }
  };

  const handleCopyPython = async () => {
    try {
      await navigator.clipboard.writeText(pythonSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in headless environments
    }
  };

  return (
    <div className="bg-panel border border-borderLight shadow-sm rounded">
      {/* Collapsible Header */}
      <div
        onClick={() => setIsOpen((v) => !v)}
        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-app/60 transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-textMuted">
            {isOpen ? "▼" : "▶"}
          </span>
          <h3 className="font-bold text-sm text-textMain flex items-center">
            <span>Interactive Cluster Relabel &amp; Merge Sandbox</span>
            <InfoTooltip {...ANNOTATION_TOOLTIPS.relabel_sandbox} />
          </h3>
          {changedCount > 0 && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary-light text-primary-dark font-semibold">
              {changedCount} renamed · {clusterCounts.length} → {uniqueNewCount}{" "}
              groups
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-3 text-xs"
          onClick={(e) => e.stopPropagation()}
        >
          <label className="flex items-center gap-1.5 font-semibold text-textMain cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(relabelState.applyToSankey)}
              onChange={(e) =>
                onChangeRelabelState({
                  ...relabelState,
                  sourceCol,
                  applyToSankey: e.target.checked,
                })
              }
              className="accent-primary"
            />
            Preview in Sankey
          </label>
        </div>
      </div>

      {isOpen && (
        <div className="p-4 pt-2 border-t border-borderLight flex flex-col gap-4">
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 font-semibold text-textMuted">
                Source Step:
                <select
                  value={sourceCol}
                  onChange={(e) => handleSourceColChange(e.target.value)}
                  className="border border-borderMain rounded px-2 h-8 bg-panel text-textMain font-medium outline-none focus:border-primary"
                >
                  {Array.from(new Set(selectedCols.filter(Boolean))).map(
                    (c) => (
                      <option key={c} value={c}>
                        {colLabelMap[c] || c}
                      </option>
                    ),
                  )}
                </select>
              </label>

              <label className="flex items-center gap-1.5 font-semibold text-textMuted">
                Output Column:
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  className="border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain font-mono text-xs outline-none focus:border-primary w-44"
                />
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="px-3 h-8 rounded border border-borderMain bg-app text-textMain hover:bg-hover font-semibold"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={exporting || !clusterCounts.length}
                className="px-3 h-8 rounded bg-primary text-textInverse hover:bg-primary-dark font-semibold disabled:opacity-50"
              >
                {exporting ? "Exporting..." : "Download cell_annotations.csv"}
              </button>
            </div>
          </div>

          {/* 2-Column Split: Editable Mapping Table (Left) + Reproducible Python Snippet (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 overflow-y-auto max-h-[300px] border border-borderLight rounded">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 bg-app text-textMuted uppercase tracking-wider border-b border-borderLight">
                  <tr>
                    <th className="py-2 px-3">Original Cluster</th>
                    <th className="py-2 px-3 text-right">Cells</th>
                    <th className="py-2 px-3">
                      New Biological Label (same name = merge)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderLight">
                  {clusterCounts.map(({ label, count }) => (
                    <tr key={label} className="hover:bg-hover">
                      <td className="py-1.5 px-3 font-semibold text-textMain">
                        {label}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-textMuted">
                        {count.toLocaleString()}
                      </td>
                      <td className="py-1 px-3">
                        <input
                          type="text"
                          value={mapping[label] ?? ""}
                          placeholder={label}
                          aria-label={`Relabel ${label}`}
                          onChange={(e) =>
                            handleLabelChange(label, e.target.value)
                          }
                          className="w-full border border-borderMain rounded px-2 py-1 text-xs bg-panel text-textMain outline-none focus:border-primary"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-textMain">
                  Python / Scanpy Mapping Snippet
                </span>
                <button
                  type="button"
                  onClick={handleCopyPython}
                  className="px-2.5 py-1 rounded text-[11px] font-semibold border border-borderMain bg-app text-textMain hover:bg-hover"
                >
                  {copied ? "Copied ✓" : "Copy Python"}
                </button>
              </div>
              <pre className="flex-1 bg-slate-900 text-slate-100 p-3 rounded text-[11px] font-mono overflow-auto max-h-[268px] leading-relaxed">
                {pythonSnippet}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
