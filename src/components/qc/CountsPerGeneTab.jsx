"use client";

import { useState, useMemo } from "react";
import QcPlot from "./QcPlot";
import QcInfoTooltip from "./QcInfoTooltip";
import { QC_TOOLTIPS } from "../../constants/qcTooltips";

const CATEGORY_COLORS = {
  "Pre-designed Genes": "#2563eb",
  "Custom Panel": "#0891b2",
  "Negative Control": "#dc2626",
  "System Control": "#d97706",
  "Falsecode / Blank": "#7c3aed",
};

const getCatColor = (cat) => CATEGORY_COLORS[cat] || "#475569";

export default function CountsPerGeneTab({ qcGenes, isLoading, isError }) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [sortBy, setSortBy] = useState("rank"); // "rank" | "gene" | "total_counts"
  const [sortDir, setSortDir] = useState("asc"); // "asc" | "desc"
  const [selectedGene, setSelectedGene] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(250);

  const genes = useMemo(() => qcGenes?.genes || [], [qcGenes]);
  const categories = useMemo(() => qcGenes?.categories || [], [qcGenes]);
  const metricLabel = qcGenes?.metric_label || "Transcript Counts";
  const metricSource = qcGenes?.metric_source || "";

  // Map gene -> ascending Y index (0 = lowest count at bottom, N-1 = Rank #1 at top)
  const { yIndexMap, plotData, yTickVals, yTickText } = useMemo(() => {
    const n = genes.length;
    const idxMap = new Map();
    if (!n) {
      return { yIndexMap: idxMap, plotData: [], yTickVals: [], yTickText: [] };
    }

    // genes is sorted descending (rank 1 = index 0). Ascending yPos = n - 1 - i
    const byCat = new Map();
    for (let i = 0; i < n; i++) {
      const g = genes[i];
      const yPos = n - 1 - i;
      idxMap.set(g.gene, { ...g, yPos });
      if (!byCat.has(g.category)) {
        byCat.set(g.category, { x: [], y: [], text: [], customdata: [] });
      }
      const b = byCat.get(g.category);
      // Guard log10 axis against 0 values (display at 0.5 while hover shows exact 0)
      b.x.push(g.total_counts > 0 ? g.total_counts : 0.5);
      b.y.push(yPos);
      b.text.push(
        `<b>${g.gene}</b><br>Rank: #${g.rank.toLocaleString()}<br>${metricLabel}: ${g.total_counts.toLocaleString()}<br>Category: ${g.category}`,
      );
      b.customdata.push(g.gene);
    }

    const traces = [];
    for (const [catName, b] of byCat.entries()) {
      traces.push({
        type: "scattergl",
        mode: "markers",
        name: `${catName} (${b.x.length.toLocaleString()})`,
        x: b.x,
        y: b.y,
        text: b.text,
        customdata: b.customdata,
        hovertemplate: "%{text}<extra></extra>",
        marker: {
          size: catName === "Pre-designed Genes" ? 4.5 : 6,
          color: getCatColor(catName),
          opacity: catName === "Pre-designed Genes" ? 0.72 : 0.9,
        },
      });
    }

    // Add highlighted gene marker on top if selected
    if (selectedGene && idxMap.has(selectedGene)) {
      const sel = idxMap.get(selectedGene);
      traces.push({
        type: "scattergl",
        mode: "markers",
        name: `Selected: ${sel.gene}`,
        x: [sel.total_counts > 0 ? sel.total_counts : 0.5],
        y: [sel.yPos],
        text: [
          `<b>${sel.gene}</b><br>Rank: #${sel.rank.toLocaleString()}<br>${metricLabel}: ${sel.total_counts.toLocaleString()}<br>Category: ${sel.category}`,
        ],
        hovertemplate: "%{text}<extra></extra>",
        marker: {
          size: 13,
          symbol: "diamond",
          color: "#f59e0b",
          line: { color: "#0f172a", width: 2 },
        },
        showlegend: false,
      });
    }

    // Pick ~22 evenly spaced gene tick labels along the Y-axis
    const targetTicks = Math.min(22, n);
    const tickVals = [];
    const tickText = [];
    if (targetTicks === 1) {
      tickVals.push(0);
      tickText.push(genes[0].gene);
    } else {
      for (let t = 0; t < targetTicks; t++) {
        const yPos = Math.round((t * (n - 1)) / (targetTicks - 1));
        const g = genes[n - 1 - yPos];
        tickVals.push(yPos);
        tickText.push(g.gene.length > 16 ? `${g.gene.slice(0, 15)}…` : g.gene);
      }
    }

    return {
      yIndexMap: idxMap,
      plotData: traces,
      yTickVals: tickVals,
      yTickText: tickText,
    };
  }, [genes, metricLabel, selectedGene]);

  const selectedEntry = selectedGene ? yIndexMap.get(selectedGene) : null;

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = genes;
    if (categoryFilter !== "All") {
      list = list.filter((g) => g.category === categoryFilter);
    }
    if (q) {
      list = list.filter((g) => g.gene.toLowerCase().includes(q));
    }

    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortBy === "gene") return dir * a.gene.localeCompare(b.gene);
      if (sortBy === "total_counts")
        return dir * (a.total_counts - b.total_counts);
      return dir * (a.rank - b.rank);
    });
  }, [genes, search, categoryFilter, sortBy, sortDir]);

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "total_counts" ? "desc" : "asc");
    }
  };

  const sortIndicator = (col) => {
    if (sortBy !== col) return " ↕";
    return sortDir === "asc" ? " ▲" : " ▼";
  };

  if (isLoading) {
    return (
      <div className="bg-panel p-8 border border-borderLight rounded shadow-sm text-center text-textMuted">
        Computing per-gene counts and ranks...
      </div>
    );
  }

  if (isError || !genes.length) {
    return (
      <div className="bg-panel p-6 border border-borderLight rounded shadow-sm text-textMuted">
        Per-gene count data is unavailable for this dataset.
      </div>
    );
  }

  const displayedRows = filteredAndSorted.slice(0, visibleLimit);

  return (
    <div className="flex flex-col gap-5">
      {/* Category Summary Strip */}
      <div className="bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-textMuted mr-1 flex items-center">
            Gene Categories
            <QcInfoTooltip {...QC_TOOLTIPS.genes_categories} />
          </span>

          <button
            type="button"
            onClick={() => {
              setCategoryFilter("All");
              setVisibleLimit(250);
            }}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
              categoryFilter === "All"
                ? "bg-primary text-textInverse border-primary"
                : "bg-app text-textMain border-borderLight hover:bg-hover"
            }`}
          >
            All ({genes.length.toLocaleString()})
          </button>

          {categories.map((cat) => {
            const active = categoryFilter === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat.name);
                  setVisibleLimit(250);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                  active
                    ? "bg-primary text-textInverse border-primary"
                    : "bg-app text-textMain border-borderLight hover:bg-hover"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: active ? "#ffffff" : getCatColor(cat.name),
                  }}
                />
                <span>
                  {cat.name} ({cat.count.toLocaleString()})
                </span>
                <span
                  className={`text-[10px] ${
                    active ? "text-textInverse/80" : "text-textMuted"
                  }`}
                >
                  med {cat.median_counts.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>

        {metricSource === "csc_indptr" && (
          <span className="text-[11px] bg-app border border-borderLight text-textMuted px-2.5 py-1 rounded">
            Showing non-zero expressing cells per gene (raw{" "}
            <code>var.total_counts</code> not present in Zarr)
          </span>
        )}
      </div>

      {/* Main 7/12 + 5/12 Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Log10 S-Curve (7/12) */}
        <div className="lg:col-span-7 bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center">
              <h3 className="text-sm font-bold text-textMain">
                Counts per Gene (Log₁₀ Rank S-Curve)
              </h3>
              <QcInfoTooltip {...QC_TOOLTIPS.genes_scurve} />
            </div>

            {selectedEntry && (
              <div className="flex items-center gap-2 text-xs bg-amber-50 border border-amber-300 text-amber-900 px-2.5 py-1 rounded-full">
                <span className="font-bold">{selectedEntry.gene}</span>
                <span>
                  Rank #{selectedEntry.rank.toLocaleString()} ·{" "}
                  {selectedEntry.total_counts.toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedGene(null)}
                  className="text-amber-700 hover:text-amber-950 font-bold ml-1"
                  title="Clear selection"
                >
                  ×
                </button>
              </div>
            )}
          </div>

          <div className="w-full h-[540px]">
            <QcPlot
              data={plotData}
              layout={{
                margin: { l: 120, r: 24, t: 16, b: 52 },
                paper_bgcolor: "#ffffff",
                plot_bgcolor: "#ffffff",
                hovermode: "closest",
                legend: {
                  orientation: "h",
                  y: 1.07,
                  x: 0,
                  font: { size: 11, color: "#334155" },
                },
                xaxis: {
                  type: "log",
                  title: {
                    text: `${metricLabel} (Log₁₀)`,
                    font: { size: 12, color: "#334155" },
                  },
                  gridcolor: "#e2e8f0",
                  zeroline: false,
                  tickfont: { size: 11, color: "#475569" },
                },
                yaxis: {
                  title: {
                    text: "Genes (Ascending Rank)",
                    font: { size: 12, color: "#334155" },
                  },
                  tickmode: "array",
                  tickvals: yTickVals,
                  ticktext: yTickText,
                  gridcolor: "#f1f5f9",
                  zeroline: false,
                  tickfont: { size: 10, color: "#475569" },
                },
                annotations: selectedEntry
                  ? [
                      {
                        x: Math.log10(
                          selectedEntry.total_counts > 0
                            ? selectedEntry.total_counts
                            : 0.5,
                        ),
                        y: selectedEntry.yPos,
                        xref: "x",
                        yref: "y",
                        text: `<b>${selectedEntry.gene}</b> (#${selectedEntry.rank.toLocaleString()} · ${selectedEntry.total_counts.toLocaleString()})`,
                        showarrow: true,
                        arrowhead: 2,
                        arrowcolor: "#0f172a",
                        ax: -55,
                        ay: -30,
                        bgcolor: "#fffbeb",
                        bordercolor: "#f59e0b",
                        borderwidth: 1.5,
                        borderpad: 4,
                        font: { size: 11, color: "#0f172a" },
                      },
                    ]
                  : [],
              }}
              onClick={(ev) => {
                const clicked = ev?.points?.[0]?.customdata;
                if (clicked) {
                  setSelectedGene((prev) =>
                    prev === clicked ? null : clicked,
                  );
                }
              }}
              style={{ width: "100%", height: "100%" }}
            />
          </div>
        </div>

        {/* Right: Live Search + Sortable Rank Table (5/12) */}
        <div className="lg:col-span-5 bg-panel p-4 border border-borderLight rounded shadow-sm flex flex-col h-[600px]">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center">
              <h3 className="text-sm font-bold text-textMain">
                Gene Rank Table
              </h3>
              <QcInfoTooltip {...QC_TOOLTIPS.genes_rank_table} />
            </div>
            <span className="text-xs text-textMuted">
              {filteredAndSorted.length.toLocaleString()} genes
            </span>
          </div>

          <div className="relative mb-3">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleLimit(250);
              }}
              placeholder="Type to search for a gene..."
              aria-label="Search for a gene"
              className="w-full border border-borderMain rounded px-3 py-1.5 text-sm bg-panel text-textMain outline-none focus:border-primary pr-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-textMuted hover:text-textMain text-sm font-bold"
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto border border-borderLight rounded">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-app text-textMuted uppercase tracking-wider border-b border-borderLight z-10">
                <tr>
                  <th
                    onClick={() => handleSort("gene")}
                    className="py-2 px-3 cursor-pointer select-none hover:text-textMain"
                  >
                    Gene Name{sortIndicator("gene")}
                  </th>
                  <th
                    onClick={() => handleSort("total_counts")}
                    className="py-2 px-3 text-right cursor-pointer select-none hover:text-textMain"
                  >
                    {metricLabel === "Transcript Counts" ? "Counts" : "Cells"}
                    {sortIndicator("total_counts")}
                  </th>
                  <th
                    onClick={() => handleSort("rank")}
                    className="py-2 px-3 text-right cursor-pointer select-none hover:text-textMain"
                  >
                    Rank{sortIndicator("rank")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderLight">
                {displayedRows.map((row) => {
                  const isSelected = selectedGene === row.gene;
                  return (
                    <tr
                      key={row.gene}
                      onClick={() =>
                        setSelectedGene((prev) =>
                          prev === row.gene ? null : row.gene,
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-amber-50 font-semibold text-textMain"
                          : "hover:bg-hover text-textMain"
                      }`}
                    >
                      <td className="py-1.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: getCatColor(row.category),
                            }}
                            title={row.category}
                          />
                          <span
                            className="truncate max-w-[165px]"
                            title={row.gene}
                          >
                            {row.gene}
                          </span>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        {row.total_counts.toLocaleString()}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-textMuted">
                        #{row.rank.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
                {displayedRows.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-textMuted">
                      No genes match &ldquo;{search}&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {filteredAndSorted.length > visibleLimit && (
              <div className="p-2 text-center border-t border-borderLight bg-app">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + 250)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Show more (
                  {(filteredAndSorted.length - visibleLimit).toLocaleString()}{" "}
                  remaining)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
