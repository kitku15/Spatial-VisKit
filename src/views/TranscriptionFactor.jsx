"use client";

import { useState, useEffect, useMemo } from "react";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import VitessceTF from "../components/vitessce/VitessceTF";
import { themeColors } from "../config/config";
import { resolveCategoryColor } from "../utils/colorUtils";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import CohortFilterSelect from "../components/ui/CohortFilterSelect";
import { tabInfo } from "../constants/infoHelper";
import { TF_TOOLTIPS } from "../constants/analysisTooltips";
import { useDataset } from "../providers/viewerContext";
import { useCohorts } from "../providers/cohortContext";
import {
  useAuxJsonQuery,
  useGenesQuery,
  useObsQuery,
  useGeneExpressionsQueries,
} from "../hooks/useDatasetQueries";

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

export default function TranscriptionFactor({
  n,
  r,
  embedding,
  customColors = {},
  datasetConfig,
}) {
  const dynamicAnnotations = datasetConfig?.dynamic_annotations || [];
  const extraObsSets = datasetConfig?.extra_obs_sets || [];
  const { dataUrl, configB64 } = useDataset();
  const { activeCohortMask } = useCohorts();
  const activeRowSet = activeCohortMask?.rowSet || null;

  const [viewMode, setViewMode] = useState("UMAP");
  const [activeCategory, setActiveCategory] = useState(
    dynamicAnnotations[0]?.name || "Cell Clusters (Leiden)",
  );
  const [selectedSlide, setSelectedSlide] = useState("All");
  const [selectedSample, setSelectedSample] = useState("All");

  // Right-panel analytics controls
  const [rightTab, setRightTab] = useState("heatmap"); // "heatmap" | "bar" | "violin"
  const [tfSearch, setTfSearch] = useState("");
  const [sortByCluster, setSortByCluster] = useState("None");
  const [topN, setTopN] = useState(25);
  const [focusedTf, setFocusedTf] = useState("");
  const [clickedCluster, setClickedCluster] = useState(null);
  const [isolateCluster, setIsolateCluster] = useState(false);
  const [violinGroupCol, setViolinGroupCol] = useState("");

  const obsColumns = useMemo(() => {
    const set = new Set();
    const allObs = datasetConfig?.obs_columns || [];
    if (datasetConfig?.primary_annotation) {
      set.add(datasetConfig.primary_annotation);
    }
    for (const s of datasetConfig?.extra_obs_sets || []) {
      const col = (s?.path || "").replace(/^obs\//, "");
      if (col) set.add(col);
    }
    const prefixes = (datasetConfig?.dynamic_annotations || [])
      .map((a) => a?.prefix)
      .filter(Boolean);
    for (const c of allObs) {
      if (prefixes.some((p) => c.startsWith(`${p}_`) || c === p)) {
        set.add(c);
      }
    }
    if (datasetConfig?.slide_col) set.add(datasetConfig.slide_col);
    if (datasetConfig?.sample_col) set.add(datasetConfig.sample_col);
    return Array.from(set).sort();
  }, [datasetConfig]);

  const { data: tfHeatmap } = useAuxJsonQuery(
    dataUrl,
    "aux_data/tf_heatmap_data.json",
  );
  const { data: genesData } = useGenesQuery(dataUrl);
  const { data: obsData } = useObsQuery(dataUrl, configB64, {
    cols: violinGroupCol ? [violinGroupCol] : undefined,
    enabled: rightTab === "violin" && Boolean(violinGroupCol),
  });

  const hierarchy = useMemo(
    () => datasetConfig?.hierarchy || {},
    [datasetConfig],
  );
  const availableSlides = useMemo(() => {
    const keys = Object.keys(hierarchy);
    return keys.includes("All") ? keys : ["All", ...keys];
  }, [hierarchy]);

  const availableSamples = useMemo(() => {
    if (Object.keys(hierarchy).length === 0) return ["All"];
    if (selectedSlide === "All") {
      return ["All", ...Array.from(new Set(Object.values(hierarchy).flat()))];
    }
    return ["All", ...(hierarchy[selectedSlide] || [])];
  }, [selectedSlide, hierarchy]);

  const handleSlideChange = (e) => {
    setSelectedSlide(e.target.value);
    setSelectedSample("All");
  };

  const allCellTypes = useMemo(
    () => (tfHeatmap?.y ? Array.from(new Set(tfHeatmap.y)) : []),
    [tfHeatmap],
  );
  const [selectedCellTypes, setSelectedCellTypes] = useState([]);

  useEffect(() => {
    if (allCellTypes.length > 0 && selectedCellTypes.length === 0) {
      setSelectedCellTypes(allCellTypes);
    }
  }, [allCellTypes, selectedCellTypes.length]);

  useEffect(() => {
    if (tfHeatmap?.x?.length > 0 && !focusedTf) {
      setFocusedTf(tfHeatmap.x[0]);
    }
  }, [tfHeatmap, focusedTf]);

  useEffect(() => {
    if (!violinGroupCol && obsColumns.length > 0) {
      const preferred =
        datasetConfig?.primary_annotation ||
        obsColumns.find((c) => c.toLowerCase().includes("leiden")) ||
        obsColumns[0];
      setViolinGroupCol(
        obsColumns.includes(preferred) ? preferred : obsColumns[0],
      );
    }
  }, [obsColumns, violinGroupCol, datasetConfig]);

  // Order & filter TF columns
  const displayedTfIndices = useMemo(() => {
    if (!tfHeatmap?.x?.length) return [];
    const q = tfSearch.trim().toLowerCase();
    let indices = tfHeatmap.x
      .map((name, idx) => ({ name, idx }))
      .filter((item) => !q || item.name.toLowerCase().includes(q));

    if (sortByCluster !== "None") {
      const rowIdx = tfHeatmap.y.indexOf(sortByCluster);
      if (rowIdx !== -1 && tfHeatmap.z?.[rowIdx]) {
        indices.sort(
          (a, b) =>
            (tfHeatmap.z[rowIdx][b.idx] ?? -999) -
            (tfHeatmap.z[rowIdx][a.idx] ?? -999),
        );
      }
    }
    if (topN > 0) indices = indices.slice(0, topN);
    return indices.map((item) => item.idx);
  }, [tfHeatmap, tfSearch, sortByCluster, topN]);

  // Detect whether tf_heatmap_data.json is min-max scaled [0, 1] (standard_scale="var" from Decoupler.py)
  // vs. signed Z-scores (containing negative values).
  const isHeatmapMinMax = useMemo(() => {
    if (!tfHeatmap?.z?.length) return false;
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const row of tfHeatmap.z) {
      if (!Array.isArray(row)) continue;
      for (const v of row) {
        const num = Number(v);
        if (Number.isFinite(num)) {
          if (num < minVal) minVal = num;
          if (num > maxVal) maxVal = num;
        }
      }
    }
    return minVal >= 0 && maxVal <= 1.0001;
  }, [tfHeatmap]);

  const filteredHeatmap = useMemo(() => {
    if (!tfHeatmap || displayedTfIndices.length === 0) return null;
    const rowIndices = tfHeatmap.y
      .map((ct, idx) => (selectedCellTypes.includes(ct) ? idx : -1))
      .filter((idx) => idx !== -1);
    if (rowIndices.length === 0) return null;

    return [
      {
        type: "heatmap",
        x: displayedTfIndices.map((j) => tfHeatmap.x[j]),
        y: rowIndices.map((i) => tfHeatmap.y[i]),
        z: rowIndices.map((i) =>
          displayedTfIndices.map((j) => tfHeatmap.z[i][j]),
        ),
        ...(isHeatmapMinMax
          ? {
              colorscale: "Viridis",
              zmin: 0,
              zmax: 1,
              colorbar: { title: "Relative Activity (0–1)", thickness: 12 },
            }
          : {
              colorscale: "RdBu",
              reversescale: true,
              zmid: 0,
              colorbar: { title: "Z-Score", thickness: 12 },
            }),
      },
    ];
  }, [tfHeatmap, selectedCellTypes, displayedTfIndices, isHeatmapMinMax]);

  // Focused TF Cluster Bar
  const tfBarConfig = useMemo(() => {
    if (!tfHeatmap || !focusedTf) return null;
    const colIdx = tfHeatmap.x.indexOf(focusedTf);
    if (colIdx === -1) return null;
    const pairs = tfHeatmap.y
      .map((ct, rowIdx) => ({
        ct,
        val: Number(tfHeatmap.z[rowIdx]?.[colIdx] ?? 0),
      }))
      .sort((a, b) => b.val - a.val);

    return {
      traces: [
        {
          type: "bar",
          orientation: "h",
          x: pairs.map((p) => p.val),
          y: pairs.map((p) => p.ct),
          marker: {
            color: pairs.map((p, i) =>
              resolveCategoryColor(
                datasetConfig?.primary_annotation,
                p.ct,
                customColors,
                i,
              ),
            ),
          },
          text: pairs.map((p) => p.val.toFixed(2)),
          textposition: "auto",
        },
      ],
    };
  }, [tfHeatmap, focusedTf, customColors, datasetConfig]);

  // Match focusedTf to sibling tf_features (preferred when tf_in_separate_zarr) or /api/genes (`TF_<name>` or `<name>`)
  const matchedTfGene = useMemo(() => {
    if (!focusedTf) return null;
    const targetLower = focusedTf.toLowerCase();
    if (
      datasetConfig?.tf_in_separate_zarr &&
      Array.isArray(datasetConfig?.tf_features) &&
      datasetConfig.tf_features.length > 0
    ) {
      const sepMatch = datasetConfig.tf_features.find(
        (t) =>
          t.toLowerCase() === targetLower ||
          t.toLowerCase() === `tf_${targetLower}`,
      );
      if (sepMatch) {
        return { original: sepMatch, safe: sepMatch, source: "tf" };
      }
    }
    if (!genesData?.length) return null;
    const found =
      genesData.find(
        (g) =>
          g.original.toLowerCase() === `tf_${targetLower}` ||
          g.original.toLowerCase() === targetLower,
      ) || null;
    return found ? { ...found, source: "auto" } : null;
  }, [focusedTf, genesData, datasetConfig]);

  const tfExprQueries = useGeneExpressionsQueries(
    dataUrl,
    rightTab === "violin" && matchedTfGene ? [matchedTfGene.safe] : [],
    { source: matchedTfGene?.source || "auto" },
  );
  const tfExpr =
    rightTab === "violin" && matchedTfGene
      ? tfExprQueries[0]?.data?.[matchedTfGene.safe] || null
      : null;

  const tfViolinTraces = useMemo(() => {
    if (!tfExpr || !obsData || !violinGroupCol || !obsData[violinGroupCol]) {
      return null;
    }
    const labels = obsData[violinGroupCol];
    const dense = new Float32Array(labels.length);
    tfExpr.i.forEach((idx, k) => (dense[idx] = tfExpr.v[k]));

    const grouped = {};
    for (let i = 0; i < labels.length; i++) {
      if (activeRowSet && !activeRowSet.has(i)) continue;
      const g = labels[i];
      if (!grouped[g]) grouped[g] = [];
      grouped[g].push(dense[i]);
    }

    return Object.keys(grouped)
      .sort()
      .map((g, i) => ({
        y: grouped[g],
        name: g,
        type: "violin",
        points: false,
        box: { visible: true },
        meanline: { visible: true },
        line: {
          color: resolveCategoryColor(violinGroupCol, g, customColors, i),
        },
      }));
  }, [tfExpr, obsData, violinGroupCol, customColors, activeRowSet]);

  const toggleCellType = (ct) => {
    setSelectedCellTypes((prev) =>
      prev.includes(ct) ? prev.filter((item) => item !== ct) : [...prev, ct],
    );
  };

  const exportCsv = () => {
    if (!tfHeatmap) return;
    const header = [
      "Cluster",
      ...displayedTfIndices.map((j) => tfHeatmap.x[j]),
    ];
    let csv = header.join(",") + "\n";
    tfHeatmap.y.forEach((ct, i) => {
      if (!selectedCellTypes.includes(ct)) return;
      const vals = displayedTfIndices.map((j) => tfHeatmap.z[i][j]);
      csv += [`"${ct}"`, ...vals].join(",") + "\n";
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "TF_enrichment_matrix.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 flex flex-col gap-4 h-full bg-app">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap items-center gap-4">
        <div className="flex items-center h-9 bg-borderLight rounded p-1">
          {["UMAP", "Spatial"].map((m) => (
            <button
              key={m}
              type="button"
              className={`px-3.5 h-full rounded text-xs font-bold transition cursor-pointer ${
                viewMode === m
                  ? "bg-panel shadow text-primary"
                  : "text-textMuted hover:text-textMain"
              }`}
              onClick={() => setViewMode(m)}
            >
              {m}
            </button>
          ))}
        </div>

        {viewMode === "Spatial" && (
          <div className="flex flex-wrap gap-3 border-l border-borderMain pl-4">
            <label className="text-xs font-semibold flex items-center gap-1.5 text-textMain">
              Slide:
              <select
                className="border border-borderMain rounded px-2.5 h-9 bg-panel font-normal outline-none focus:border-primary"
                value={selectedSlide}
                onChange={handleSlideChange}
              >
                {availableSlides.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold flex items-center gap-1.5 text-textMain">
              Sample:
              <select
                className="border border-borderMain rounded px-2.5 h-9 bg-panel font-normal disabled:opacity-50 outline-none focus:border-primary"
                value={selectedSample}
                onChange={(e) => setSelectedSample(e.target.value)}
                disabled={availableSamples.length <= 1}
              >
                {availableSamples.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <label className="text-xs font-semibold flex items-center gap-2 border-l border-borderMain pl-4 text-textMain">
          Color By:
          <select
            className="border border-primary rounded px-2.5 h-9 bg-primary-light text-primary-dark font-bold outline-none cursor-pointer"
            value={activeCategory}
            onChange={(e) => setActiveCategory(e.target.value)}
          >
            {dynamicAnnotations.map((ann) => (
              <option key={ann.name} value={ann.name}>
                {ann.name}
              </option>
            ))}
            {extraObsSets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <div className="border-l border-borderMain pl-4">
          <CohortFilterSelect label="Violin Cohort" />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!tfHeatmap}
            className="px-3 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary disabled:opacity-40"
          >
            Export CSV
          </button>
          <InfoModal title={tabInfo.tf.title} content={tabInfo.tf.content} />
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0">
        {/* Left: VitessceTF */}
        <div className="flex-1 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden relative min-h-[420px]">
          <div className="bg-app border-b border-borderLight px-3 py-2 flex flex-wrap justify-between items-center gap-2 z-10 text-xs">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-textMain">
                TF Spatial / UMAP Explorer
              </h3>
              {focusedTf && (
                <span className="px-2 py-0.5 rounded bg-primary-light text-primary-dark font-bold">
                  Synced TF: {focusedTf}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {clickedCluster ? (
                <>
                  <label className="flex items-center gap-1.5 font-semibold text-textMain cursor-pointer bg-panel border border-borderMain px-2 py-0.5 rounded">
                    <input
                      type="checkbox"
                      checked={isolateCluster}
                      onChange={(e) => setIsolateCluster(e.target.checked)}
                      className="accent-primary"
                    />
                    Isolate Cluster {clickedCluster}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setClickedCluster(null);
                      setIsolateCluster(false);
                    }}
                    className="px-2 py-0.5 rounded border border-borderMain bg-panel text-[11px] font-bold text-textMuted hover:text-danger"
                  >
                    Show All
                  </button>
                </>
              ) : (
                <span className="text-textMuted text-[11px]">
                  Click any Heatmap cell to sync TF &amp; cluster
                </span>
              )}
            </div>
          </div>
          <div className="flex-1 relative">
            <VitessceTF
              viewMode={viewMode}
              selectedSlide={selectedSlide}
              selectedSample={selectedSample}
              n={n}
              r={r}
              embedding={embedding}
              activeCategory={activeCategory}
              customColors={customColors}
              datasetConfig={datasetConfig}
              syncedTf={focusedTf || null}
              syncedCluster={clickedCluster}
              isolateCluster={isolateCluster}
            />
          </div>
        </div>

        {/* Right: Tabbed TF Analytics */}
        <div className="w-full lg:w-[48%] bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden min-h-[420px]">
          <div className="bg-app border-b border-borderLight px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <div className="inline-flex h-7 rounded border border-borderMain overflow-hidden text-xs font-bold">
                {[
                  { id: "heatmap", label: "Heatmap" },
                  { id: "bar", label: `TF Bar (${focusedTf || "—"})` },
                  { id: "violin", label: "Single-Cell Violin" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRightTab(t.id)}
                    className={`px-2.5 h-full flex items-center transition ${
                      rightTab === t.id
                        ? "bg-primary text-textInverse"
                        : "bg-panel text-textMuted hover:bg-borderLight"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <InfoTooltip
                {...(rightTab === "violin"
                  ? TF_TOOLTIPS.violin
                  : TF_TOOLTIPS.heatmap)}
              />
            </div>

            {rightTab === "heatmap" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={tfSearch}
                  onChange={(e) => setTfSearch(e.target.value)}
                  placeholder="Search TF..."
                  className="border border-borderMain bg-panel px-2 h-7 rounded text-xs w-28 outline-none focus:border-primary"
                />
                <select
                  aria-label="Sort TFs by cluster"
                  value={sortByCluster}
                  onChange={(e) => setSortByCluster(e.target.value)}
                  className="border border-borderMain bg-panel px-1.5 h-7 rounded text-[11px]"
                >
                  <option value="None">Sort: Default</option>
                  {allCellTypes.map((ct) => (
                    <option key={ct} value={ct}>
                      Top in Cl {ct}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Top N TFs"
                  value={topN}
                  onChange={(e) => setTopN(Number(e.target.value))}
                  className="border border-borderMain bg-panel px-1.5 h-7 rounded text-[11px]"
                >
                  <option value={15}>Top 15</option>
                  <option value={25}>Top 25</option>
                  <option value={0}>All ({tfHeatmap?.x?.length || 0})</option>
                </select>
              </div>
            )}

            {rightTab !== "heatmap" && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Focused TF"
                  value={focusedTf}
                  onChange={(e) => setFocusedTf(e.target.value)}
                  className="border border-primary bg-primary-light text-primary-dark font-bold px-2 h-7 rounded text-xs"
                >
                  {(tfHeatmap?.x || []).map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
                {rightTab === "violin" && (
                  <select
                    aria-label="Group violin by"
                    value={violinGroupCol}
                    onChange={(e) => setViolinGroupCol(e.target.value)}
                    className="border border-borderMain bg-panel px-2 h-7 rounded text-xs"
                  >
                    {obsColumns.map((c) => (
                      <option key={c} value={c}>
                        Group: {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {rightTab === "heatmap" && (
            <div className="px-3 py-1.5 border-b border-borderLight flex gap-1.5 overflow-x-auto bg-app/50">
              {allCellTypes.map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => toggleCellType(ct)}
                  className={`flex-shrink-0 text-[11px] px-2 py-0.5 rounded border transition cursor-pointer ${
                    selectedCellTypes.includes(ct)
                      ? "bg-primary-light border-primary text-primary-dark font-semibold"
                      : "bg-panel border-borderLight text-textMuted"
                  }`}
                >
                  {ct}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 p-2 relative flex items-center justify-center min-h-0">
            {rightTab === "heatmap" &&
              (filteredHeatmap ? (
                <Plot
                  data={filteredHeatmap}
                  layout={{
                    autosize: true,
                    margin: { l: 75, r: 15, t: 15, b: 85 },
                    xaxis: { tickangle: 45, automargin: true },
                    yaxis: { automargin: true, autorange: "reversed" },
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label, size: 11 },
                  }}
                  useResizeHandler
                  style={{ width: "100%", height: "100%" }}
                  onClick={(ev) => {
                    const pt = ev?.points?.[0];
                    if (pt?.x) setFocusedTf(String(pt.x));
                    if (pt?.y !== undefined && pt?.y !== null) {
                      setClickedCluster(String(pt.y));
                    }
                  }}
                />
              ) : (
                <span className="text-textMuted text-sm">
                  {tfHeatmap
                    ? "No clusters or TFs match current filters."
                    : "Loading TF Heatmap..."}
                </span>
              ))}

            {rightTab === "bar" &&
              (tfBarConfig ? (
                <Plot
                  data={tfBarConfig.traces}
                  layout={{
                    title: {
                      text: `${focusedTf} Enrichment Across Clusters (${isHeatmapMinMax ? "Relative Activity 0–1" : "Z-Score"})`,
                      font: { size: 13 },
                    },
                    autosize: true,
                    margin: { l: 70, r: 20, t: 36, b: 45 },
                    xaxis: {
                      title: isHeatmapMinMax
                        ? "Relative Activity (0–1)"
                        : "Z-Scaled Activity",
                      zeroline: true,
                      zerolinecolor: "#334155",
                    },
                    yaxis: { autorange: "reversed", automargin: true },
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label, size: 11 },
                  }}
                  useResizeHandler
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <span className="text-textMuted text-sm">
                  Select a TF to view cluster scores.
                </span>
              ))}

            {rightTab === "violin" &&
              (tfViolinTraces ? (
                <Plot
                  data={tfViolinTraces}
                  layout={{
                    title: {
                      text: `${focusedTf} Single-Cell Activity by ${violinGroupCol}`,
                      font: { size: 13 },
                    },
                    autosize: true,
                    showlegend: false,
                    margin: { l: 55, r: 15, t: 36, b: 65 },
                    xaxis: { tickangle: 35, automargin: true },
                    yaxis: {
                      title: "ULM Activity Score",
                      zeroline: true,
                      zerolinecolor: "#334155",
                      automargin: true,
                    },
                    paper_bgcolor: themeColors.paper,
                    plot_bgcolor: themeColors.paper,
                    font: { color: themeColors.label, size: 11 },
                  }}
                  useResizeHandler
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <span className="text-textMuted text-xs text-center px-4">
                  {matchedTfGene
                    ? `Loading single-cell activity for ${focusedTf}...`
                    : `Single-cell vector for '${focusedTf}' was not found in adata.X.`}
                </span>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
