"use client";

import { useState, useEffect, useMemo, useDeferredValue } from "react";
import Link from "next/link";
import Plot from "../components/ui/PlotlyChart";
import InfoTooltip from "../components/ui/InfoTooltip";
import ComparisonSelector from "../components/ui/ComparisonSelector";
import DockedToolbar from "../components/ui/DockedToolbar";
import PanelCard from "../components/ui/PanelCard";
import RangeSliderField from "../components/ui/RangeSliderField";
import SearchableSelect from "../components/ui/SearchableSelect";
import SearchInput from "../components/ui/SearchInput";
import SegmentedControl from "../components/ui/SegmentedControl";
import ToolbarField from "../components/ui/ToolbarField";
import ToolbarActionButton from "../components/ui/ToolbarActionButton";
import TabLoadingScreen from "../components/ui/TabLoadingScreen";
import { CONDITIONS_DE_TOOLTIPS } from "../constants/analysisTooltips";
import { themeColors } from "../config/config";
import { buildGseaHref, buildMultiplexHref } from "../utils/deepLinks";
import { useDataset } from "../providers/viewerContext";
import {
  useAuxJsonQuery,
  useAuxCsvQuery,
  useGenesQuery,
  useObsQuery,
  useGeneExpressionsQueries,
} from "../hooks/useDatasetQueries";

const COND_PLOT_CONFIG = { displayModeBar: true, responsive: true };
const COND_PLOT_STYLE = { width: "100%", height: "100%" };

export default function ConditionsDE() {
  const { dataUrl, configB64 } = useDataset();

  const [selectedCellType, setSelectedCellType] = useState("");
  const [selectedComparison, setSelectedComparison] = useState("");
  const [panelGenes, setPanelGenes] = useState([null, null, null]);

  // Interactive controls
  const [fcThreshold, setFcThreshold] = useState(0.5);
  const [padjThreshold, setPadjThreshold] = useState(0.05);
  const deferredFcThreshold = useDeferredValue(fcThreshold);
  const deferredPadjThreshold = useDeferredValue(padjThreshold);
  const [filterZeros, setFilterZeros] = useState(false);
  const [plotType, setPlotType] = useState("volcano"); // "volcano" | "ma"
  const [rightTab, setRightTab] = useState("chips"); // "chips" | "table"
  const [tableSearch, setTableSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState("ALL");
  const [sortConfig, setSortConfig] = useState({ key: "pvals", dir: "asc" });
  const [upColor, setUpColor] = useState("#dc2626"); // Red (up in test condition)
  const [downColor, setDownColor] = useState("#2563eb"); // Blue (up in reference condition)

  // Cached queries
  const { data: condMeta, isLoading: loadingCondMeta } = useAuxJsonQuery(
    dataUrl,
    "aux_data/conditions_de_analysis/conditions_de_metadata.json",
  );
  const { data: genesData } = useGenesQuery(dataUrl);
  const { data: cellClusters = null } = useObsQuery(dataUrl, configB64);

  const availableGenes = useMemo(() => genesData || [], [genesData]);
  const config = condMeta?.config || null;
  const comparisonsMap = useMemo(() => condMeta?.comparisons || {}, [condMeta]);

  useEffect(() => {
    const cellTypes = Object.keys(comparisonsMap);
    if (cellTypes.length > 0 && !selectedCellType) {
      setSelectedCellType(cellTypes[0]);
      if (comparisonsMap[cellTypes[0]]?.length > 0) {
        setSelectedComparison(comparisonsMap[cellTypes[0]][0]);
      }
    }
  }, [comparisonsMap, selectedCellType]);

  const { data: volcanoData = null, isLoading: loadingVolcano } =
    useAuxJsonQuery(
      dataUrl,
      selectedCellType && selectedComparison
        ? `aux_data/conditions_de_analysis/${selectedCellType}_comparison_${selectedComparison}.json`
        : "",
      {
        enabled: Boolean(selectedCellType && selectedComparison),
        retry: false,
      },
    );

  const { data: summaryCsv = [] } = useAuxCsvQuery(
    dataUrl,
    selectedCellType
      ? `aux_data/conditions_de_analysis/summary_${selectedCellType}.csv`
      : "",
    { enabled: Boolean(selectedCellType), retry: false },
  );

  const compRow = useMemo(
    () => summaryCsv.find((d) => d.Comparison === selectedComparison) || null,
    [summaryCsv, selectedComparison],
  );

  const upChipGenes = useMemo(() => {
    if (!compRow?.["Top Upregulated"]) return [];
    return compRow["Top Upregulated"]
      .replace(/[[\]']/g, "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [compRow]);

  const downChipGenes = useMemo(() => {
    if (!compRow?.["Top Downregulated"]) return [];
    return compRow["Top Downregulated"]
      .replace(/[[\]']/g, "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [compRow]);

  // Auto-populate the 3 split-violin panels when comparison changes
  useEffect(() => {
    if (!availableGenes.length) return;
    if (!panelGenes.every((g) => g === null)) return;

    const byName = new Map(availableGenes.map((g) => [g.original, g]));
    const defaults = [...upChipGenes.slice(0, 2), ...downChipGenes.slice(0, 1)]
      .map((name) => byName.get(name))
      .filter(Boolean);

    // Fallback to top genes from volcanoData if summary CSV had empty arrays
    if (defaults.length < 3 && volcanoData?.names?.length) {
      const ranked = volcanoData.names
        .map((name, i) => ({
          name,
          score:
            Math.abs(volcanoData.logfc[i] || 0) *
            -Math.log10(Math.max(volcanoData.pvals[i] || 1, 1e-300)),
        }))
        .sort((a, b) => b.score - a.score);
      for (const item of ranked) {
        if (defaults.length >= 3) break;
        const gObj = byName.get(item.name);
        if (gObj && !defaults.some((d) => d.safe === gObj.safe)) {
          defaults.push(gObj);
        }
      }
    }

    if (defaults.length > 0) {
      setPanelGenes([
        defaults[0] || null,
        defaults[1] || null,
        defaults[2] || null,
      ]);
    }
  }, [availableGenes, upChipGenes, downChipGenes, volcanoData, panelGenes]);

  // Cached expression queries for the 3 panel genes
  const activeSafes = useMemo(
    () => Array.from(new Set(panelGenes.map((g) => g?.safe).filter(Boolean))),
    [panelGenes],
  );
  const exprQueries = useGeneExpressionsQueries(dataUrl, activeSafes);
  const geneExpressions = useMemo(() => {
    const merged = {};
    exprQueries.forEach((q) => {
      if (q.data) Object.assign(merged, q.data);
    });
    return merged;
  }, [exprQueries]);

  const handleGeneChange = (index, newGene) => {
    setPanelGenes((prev) => {
      const next = [...prev];
      next[index] = newGene;
      return next;
    });
  };

  const loadGeneIntoPanel = (geneName) => {
    const clean = String(geneName || "").trim();
    const found = availableGenes.find(
      (g) => g.original.toLowerCase() === clean.toLowerCase(),
    );
    if (!found) return;
    setPanelGenes((prev) => {
      if (prev.some((g) => g?.safe === found.safe)) return prev;
      const emptyIdx = prev.findIndex((g) => g === null);
      if (emptyIdx !== -1) {
        const next = [...prev];
        next[emptyIdx] = found;
        return next;
      }
      return [found, prev[0], prev[1]];
    });
  };

  const [testCond, refCond] = selectedComparison
    ? selectedComparison.split("_vs_")
    : ["Test", "Ref"];

  // Parse all DEG rows dynamically (deferred so threshold sliders stay 60fps)
  const degRows = useMemo(() => {
    if (!volcanoData?.names) return [];
    const rows = [];
    for (let i = 0; i < volcanoData.names.length; i++) {
      const name = volcanoData.names[i];
      const logfc = Number(volcanoData.logfc[i]);
      const pval = Math.max(Number(volcanoData.pvals[i]), 1e-300);
      const baseMean = volcanoData.baseMean
        ? Number(volcanoData.baseMean[i])
        : 0;
      let status = "NS";
      if (pval <= deferredPadjThreshold && logfc >= deferredFcThreshold)
        status = "UP";
      else if (pval <= deferredPadjThreshold && logfc <= -deferredFcThreshold)
        status = "DOWN";
      rows.push({
        name,
        logfc,
        pval,
        baseMean,
        negLog10P: -Math.log10(pval),
        status,
      });
    }
    return rows;
  }, [volcanoData, deferredFcThreshold, deferredPadjThreshold]);

  const hasBaseMean = useMemo(
    () => degRows.some((r) => Number.isFinite(r.baseMean) && r.baseMean > 0),
    [degRows],
  );
  const effectivePlotType = plotType === "ma" && hasBaseMean ? "ma" : "volcano";

  const degCounts = useMemo(() => {
    let up = 0;
    let down = 0;
    for (const r of degRows) {
      if (r.status === "UP") up++;
      else if (r.status === "DOWN") down++;
    }
    return { up, down, ns: degRows.length - up - down };
  }, [degRows]);

  // Dynamically derive Top DE Chips from the live filtered degRows so sliders stay in sync
  const dynamicUpChips = useMemo(() => {
    if (!degRows.length) return upChipGenes;
    return degRows
      .filter((r) => r.status === "UP")
      .sort((a, b) => b.logfc * b.negLog10P - a.logfc * a.negLog10P)
      .slice(0, 20)
      .map((r) => r.name);
  }, [degRows, upChipGenes]);

  const dynamicDownChips = useMemo(() => {
    if (!degRows.length) return downChipGenes;
    return degRows
      .filter((r) => r.status === "DOWN")
      .sort(
        (a, b) =>
          Math.abs(b.logfc) * b.negLog10P - Math.abs(a.logfc) * a.negLog10P,
      )
      .slice(0, 20)
      .map((r) => r.name);
  }, [degRows, downChipGenes]);

  const filteredSortedTable = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const filtered = degRows.filter((r) => {
      if (directionFilter !== "ALL" && r.status !== directionFilter) {
        return false;
      }
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });
    const mult = sortConfig.dir === "asc" ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortConfig.key === "name") return a.name.localeCompare(b.name) * mult;
      if (sortConfig.key === "logfc") return (a.logfc - b.logfc) * mult;
      if (sortConfig.key === "baseMean")
        return (a.baseMean - b.baseMean) * mult;
      return (a.pval - b.pval) * mult;
    });
    return filtered;
  }, [degRows, tableSearch, directionFilter, sortConfig]);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "logfc" || key === "baseMean" ? "desc" : "asc" },
    );
  };

  const downloadCsv = (filteredOnly = false) => {
    const rows = filteredOnly ? filteredSortedTable : degRows;
    if (!rows.length) return;
    let csv = "Gene,baseMean,Log2FC,Adj_PVal,Direction\n";
    for (const r of rows) {
      csv += `${r.name},${r.baseMean},${r.logfc},${r.pval},${r.status}\n`;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Conditions_DE_${selectedCellType}_${selectedComparison}${filteredOnly ? "_filtered" : ""}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const plotConfig = useMemo(() => {
    if (!degRows.length) return null;

    const colors = degRows.map((r) =>
      r.status === "UP"
        ? upColor
        : r.status === "DOWN"
          ? downColor
          : themeColors.neutral,
    );
    const hover = degRows.map(
      (r) =>
        `<b>${r.name}</b>${hasBaseMean ? `<br>Base Mean: ${r.baseMean.toFixed(2)}` : ""}<br>Log2FC: ${r.logfc.toFixed(3)}<br>Adj P: ${r.pval.toExponential(2)}<br><i>Click to load in violin</i>`,
    );

    const xVals = degRows.map((r) =>
      effectivePlotType === "volcano" ? r.logfc : Math.max(r.baseMean, 1e-3),
    );
    const yVals = degRows.map((r) =>
      effectivePlotType === "volcano" ? r.negLog10P : r.logfc,
    );

    // Annotate top 6 Up & top 4 Down
    const topUp = degRows
      .filter((r) => r.status === "UP")
      .sort((a, b) => b.logfc * b.negLog10P - a.logfc * a.negLog10P)
      .slice(0, 6);
    const topDown = degRows
      .filter((r) => r.status === "DOWN")
      .sort(
        (a, b) =>
          Math.abs(b.logfc) * b.negLog10P - Math.abs(a.logfc) * a.negLog10P,
      )
      .slice(0, 4);

    const annotations = [...topUp, ...topDown].map((r) => ({
      x:
        effectivePlotType === "volcano"
          ? r.logfc
          : Math.log10(Math.max(r.baseMean, 1e-3)),
      y: effectivePlotType === "volcano" ? r.negLog10P : r.logfc,
      text: r.name,
      showarrow: true,
      arrowhead: 0,
      ax: 16,
      ay: -14,
      font: { size: 10, color: themeColors.label },
      bgcolor: "rgba(255,255,255,0.75)",
    }));

    const negLog10Cutoff = -Math.log10(Math.max(deferredPadjThreshold, 1e-300));
    const layout = {
      autosize: true,
      showlegend: false,
      annotations,
      margin: { l: 55, r: 15, t: 10, b: 42 },
      paper_bgcolor: themeColors.paper,
      plot_bgcolor: themeColors.paper,
      font: { color: themeColors.label },
    };

    if (effectivePlotType === "volcano") {
      layout.xaxis = {
        title: "Log2 Fold Change",
        zeroline: true,
        zerolinecolor: themeColors.border,
      };
      layout.yaxis = {
        title: "-Log10(Adj. P-Value)",
        zeroline: true,
        zerolinecolor: themeColors.border,
      };
      layout.shapes = [
        {
          type: "line",
          xref: "paper",
          x0: 0,
          x1: 1,
          yref: "y",
          y0: negLog10Cutoff,
          y1: negLog10Cutoff,
          line: { color: "#64748b", width: 1, dash: "dot" },
        },
        ...(deferredFcThreshold > 0
          ? [
              {
                type: "line",
                x0: deferredFcThreshold,
                x1: deferredFcThreshold,
                yref: "paper",
                y0: 0,
                y1: 1,
                line: { color: "#64748b", width: 1, dash: "dot" },
              },
              {
                type: "line",
                x0: -deferredFcThreshold,
                x1: -deferredFcThreshold,
                yref: "paper",
                y0: 0,
                y1: 1,
                line: { color: "#64748b", width: 1, dash: "dot" },
              },
            ]
          : []),
      ];
    } else {
      layout.xaxis = {
        title: "Mean Expression (baseMean)",
        type: "log",
        zeroline: false,
      };
      layout.yaxis = {
        title: "Log2 Fold Change",
        zeroline: true,
        zerolinecolor: themeColors.border,
      };
      layout.shapes = [
        {
          type: "line",
          xref: "paper",
          x0: 0,
          x1: 1,
          yref: "y",
          y0: deferredFcThreshold,
          y1: deferredFcThreshold,
          line: { color: "#64748b", width: 1, dash: "dot" },
        },
        {
          type: "line",
          xref: "paper",
          x0: 0,
          x1: 1,
          yref: "y",
          y0: -deferredFcThreshold,
          y1: -deferredFcThreshold,
          line: { color: "#64748b", width: 1, dash: "dot" },
        },
      ];
    }

    return {
      traces: [
        {
          x: xVals,
          y: yVals,
          customdata: degRows.map((r) => r.name),
          text: hover,
          mode: "markers",
          type: "scattergl",
          hoverinfo: "text",
          marker: { color: colors, size: 6, opacity: 0.78 },
        },
      ],
      layout,
    };
  }, [
    degRows,
    effectivePlotType,
    hasBaseMean,
    deferredFcThreshold,
    deferredPadjThreshold,
    upColor,
    downColor,
  ]);

  const createSingleSplitViolin = (gene) => {
    if (!config || !cellClusters || !gene || !geneExpressions[gene.safe]) {
      return null;
    }

    const cellTypeArr = cellClusters[config.celltype_col];
    const treatArr = cellClusters[config.treatment_col];
    const exprData = geneExpressions[gene.safe];

    if (!cellTypeArr || !treatArr || !exprData || !exprData.i) return null;

    const norm = (s) =>
      String(s || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    const normTargetCT = norm(selectedCellType);
    const normTest = norm(testCond);
    const normRef = norm(refCond);

    const dense = new Float32Array(cellTypeArr.length);
    exprData.i.forEach((idx, k) => (dense[idx] = exprData.v[k]));

    const testVals = [];
    const refVals = [];
    let testTotal = 0;
    let refTotal = 0;
    let testPos = 0;
    let refPos = 0;

    for (let i = 0; i < cellTypeArr.length; i++) {
      if (norm(cellTypeArr[i]) === normTargetCT) {
        const treat = norm(treatArr[i]);
        const val = dense[i];

        if (treat === normTest) {
          testTotal++;
          if (val > 0) testPos++;
          if (!filterZeros || val !== 0) testVals.push(val);
        } else if (treat === normRef) {
          refTotal++;
          if (val > 0) refPos++;
          if (!filterZeros || val !== 0) refVals.push(val);
        }
      }
    }

    const testMean =
      testVals.length > 0
        ? testVals.reduce((a, b) => a + b, 0) / testVals.length
        : 0;
    const refMean =
      refVals.length > 0
        ? refVals.reduce((a, b) => a + b, 0) / refVals.length
        : 0;

    const meanShapes = [
      {
        type: "line",
        xref: "paper",
        x0: 0,
        x1: 1,
        yref: "y",
        y0: testMean,
        y1: testMean,
        line: { color: themeColors.danger, dash: "dot", width: 2 },
        opacity: 0.85,
      },
      {
        type: "line",
        xref: "paper",
        x0: 0,
        x1: 1,
        yref: "y",
        y0: refMean,
        y1: refMean,
        line: { color: themeColors.primary, dash: "dot", width: 2 },
        opacity: 0.85,
      },
    ];

    return {
      stats: {
        testN: testTotal,
        testPct: testTotal ? ((testPos / testTotal) * 100).toFixed(1) : "0.0",
        refN: refTotal,
        refPct: refTotal ? ((refPos / refTotal) * 100).toFixed(1) : "0.0",
      },
      traces: [
        {
          type: "violin",
          name: testCond,
          y: testVals,
          x: Array(testVals.length).fill(gene.original),
          legendgroup: testCond,
          scalegroup: "group",
          side: "positive",
          line: { color: upColor },
          meanline: { visible: false },
          points: false,
          spanmode: "hard",
          box: { visible: false },
        },
        {
          type: "violin",
          name: refCond,
          y: refVals,
          x: Array(refVals.length).fill(gene.original),
          legendgroup: refCond,
          scalegroup: "group",
          side: "negative",
          line: { color: downColor },
          meanline: { visible: false },
          points: false,
          spanmode: "hard",
          box: { visible: false },
        },
      ],
      shapes: meanShapes,
    };
  };

  if (loadingCondMeta && !condMeta) {
    return (
      <TabLoadingScreen
        title="Loading Conditions DE Analysis"
        subtitle="Fetching condition comparisons and pseudobulk differential expression…"
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-app overflow-hidden">
      {/* Docked Top Toolbar */}
      <DockedToolbar>
        <ToolbarField
          label="Cell Type"
          tooltip={<InfoTooltip {...CONDITIONS_DE_TOOLTIPS.comparison} />}
        >
          <select
            disabled={Object.keys(comparisonsMap).length <= 1}
            className="border border-borderMain px-2.5 h-8 rounded-md outline-none w-48 bg-panel text-textMain focus:border-borderDark text-xs font-medium disabled:opacity-60 disabled:bg-app disabled:cursor-not-allowed"
            value={selectedCellType}
            onChange={(e) => {
              const newCellType = e.target.value;
              setSelectedCellType(newCellType);
              setPanelGenes([null, null, null]);
              const availableComparisons = comparisonsMap[newCellType] || [];
              setSelectedComparison(availableComparisons[0] || "");
            }}
          >
            {Object.keys(comparisonsMap).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </ToolbarField>

        <ToolbarField label="Comparison">
          <ComparisonSelector
            comparisons={comparisonsMap[selectedCellType] || []}
            value={selectedComparison}
            onChange={(nextComp) => {
              setSelectedComparison(nextComp);
              setPanelGenes([null, null, null]);
            }}
            ariaLabel="Pairwise comparison"
          />
        </ToolbarField>

        {/* Threshold Sliders */}
        <div className="flex flex-wrap items-end gap-4 border-l border-borderMain pl-4">
          <RangeSliderField
            layout="stacked"
            label="Min |Log2FC|"
            value={fcThreshold}
            onChange={setFcThreshold}
            min={0}
            max={3}
            step={0.1}
            format={(v) => v.toFixed(1)}
            trackClassName="w-24"
          />
          <ToolbarField label="Max Adj. P">
            <select
              value={padjThreshold}
              onChange={(e) => setPadjThreshold(Number(e.target.value))}
              className="border border-borderMain bg-panel text-textMain px-2.5 h-8 rounded-md text-xs font-semibold outline-none focus:border-borderDark tabular-nums"
            >
              <option value={0.1}>0.10</option>
              <option value={0.05}>0.05</option>
              <option value={0.01}>0.01</option>
              <option value={0.001}>0.001</option>
            </select>
          </ToolbarField>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2.5 min-h-[32px] self-end">
          <label className="flex items-center gap-1.5 text-xs text-textMuted cursor-pointer font-semibold hover:text-textMain h-8">
            <input
              type="checkbox"
              checked={filterZeros}
              onChange={(e) => setFilterZeros(e.target.checked)}
              className="cursor-pointer w-3.5 h-3.5"
            />
            Hide Zeros
            <InfoTooltip {...CONDITIONS_DE_TOOLTIPS.hideZeros} />
          </label>

          <ToolbarActionButton
            onClick={() => downloadCsv(false)}
            disabled={!degRows.length}
          >
            Export CSV
          </ToolbarActionButton>

          {selectedCellType && selectedComparison && (
            <Link
              href={buildGseaHref(selectedCellType, selectedComparison)}
              className="px-3 h-8 flex items-center text-xs font-semibold rounded-md bg-primary text-textInverse hover:bg-primary-dark transition-colors shadow-sm whitespace-nowrap"
              title="Run GSEA for this cell type and comparison"
            >
              Run GSEA →
            </Link>
          )}
        </div>
      </DockedToolbar>

      {/* Scrollable Analytical Dashboard */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 pb-16 flex flex-col gap-4">
      {/* Middle Row: Volcano/MA + Top Chips / Full Table */}
      <div className="flex flex-col lg:flex-row gap-4 h-[380px] shrink-0">
        {/* Left: Volcano / MA Plot */}
        <PanelCard
          className="w-full lg:w-1/2"
          title="Differential Expression"
          tooltip={<InfoTooltip {...CONDITIONS_DE_TOOLTIPS.volcanoMa} />}
          headerRight={
            <div className="flex items-center gap-2.5">
              {/* Customizable Up/Down Comparison Colors (defaults: Red / Blue) */}
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-textMuted">
                <label
                  className="inline-flex items-center gap-1 cursor-pointer"
                  title={`Color for genes upregulated in ${testCond}`}
                >
                  <span
                    className="relative w-3.5 h-3.5 rounded-sm border border-black/15 overflow-hidden shrink-0"
                    style={{ backgroundColor: upColor }}
                  >
                    <input
                      type="color"
                      aria-label={`Color for ${testCond}`}
                      value={upColor}
                      onChange={(e) => setUpColor(e.target.value)}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </span>
                  <span className="max-w-[72px] truncate">{testCond}</span>
                </label>
                <label
                  className="inline-flex items-center gap-1 cursor-pointer"
                  title={`Color for genes upregulated in ${refCond}`}
                >
                  <span
                    className="relative w-3.5 h-3.5 rounded-sm border border-black/15 overflow-hidden shrink-0"
                    style={{ backgroundColor: downColor }}
                  >
                    <input
                      type="color"
                      aria-label={`Color for ${refCond}`}
                      value={downColor}
                      onChange={(e) => setDownColor(e.target.value)}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </span>
                  <span className="max-w-[72px] truncate">{refCond}</span>
                </label>
              </div>

              {hasBaseMean ? (
                <SegmentedControl
                  size="sm"
                  value={effectivePlotType}
                  onChange={setPlotType}
                  ariaLabel="DE plot type"
                  options={[
                    { id: "volcano", label: "Volcano" },
                    { id: "ma", label: "MA Plot" },
                  ]}
                />
              ) : (
                <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-panel border border-borderLight text-textMuted select-none">
                  Volcano
                </span>
              )}
            </div>
          }
          bodyClassName="flex-1 min-h-0 p-3"
        >
            {plotConfig ? (
              <Plot
                data={plotConfig.traces}
                layout={plotConfig.layout}
                useResizeHandler
                style={COND_PLOT_STYLE}
                config={COND_PLOT_CONFIG}
                onClick={(ev) => {
                  const pt = ev?.points?.[0];
                  if (pt?.customdata) loadGeneIntoPanel(pt.customdata);
                }}
              />
            ) : (
              <div className="flex justify-center items-center h-full text-textMuted text-sm">
                {loadingVolcano
                  ? "Loading Data..."
                  : "No DE data found for this comparison."}
              </div>
            )}
        </PanelCard>

        {/* Right: Top Chips vs Full Searchable Table */}
        <PanelCard
          className="w-full lg:w-1/2"
          headerLeft={
            <SegmentedControl
              variant="neutral"
              size="sm"
              role="tablist"
              value={rightTab}
              onChange={setRightTab}
              ariaLabel="Condition DE results view"
              options={[
                { id: "chips", label: "Top DE Chips" },
                {
                  id: "table",
                  label: `Full Table (${filteredSortedTable.length})`,
                },
              ]}
            />
          }
          headerRight={
            rightTab === "table" ? (
              <>
                <SearchInput
                  value={tableSearch}
                  onChange={setTableSearch}
                  placeholder="Search gene…"
                  size="sm"
                  className="w-32"
                />
                <SegmentedControl
                  size="sm"
                  value={directionFilter}
                  onChange={setDirectionFilter}
                  ariaLabel="Condition DE direction filter"
                  options={[
                    { id: "ALL", label: "All" },
                    { id: "UP", label: `Up (${testCond})` },
                    { id: "DOWN", label: `Up (${refCond})` },
                  ]}
                />
                <ToolbarActionButton
                  size="sm"
                  onClick={() => downloadCsv(true)}
                  disabled={!filteredSortedTable.length}
                >
                  Filtered CSV
                </ToolbarActionButton>
              </>
            ) : null
          }
          bodyClassName="flex-1 overflow-auto p-4"
        >
            {rightTab === "chips" ? (
              <div className="flex flex-col gap-5">
                <p className="text-[11px] text-textMuted">
                  Click any gene chip below to load it into the split violin
                  panels.
                </p>
                <div>
                  <h4
                    className="text-xs font-bold uppercase mb-2 border-b border-borderLight pb-1 flex items-center gap-1.5"
                    style={{ color: upColor }}
                  >
                    <span
                      className="w-2 h-2 rounded-full inline-block shrink-0"
                      style={{ backgroundColor: upColor }}
                    />
                    Upregulated in {testCond} ({dynamicUpChips.length}
                    {degCounts.up > dynamicUpChips.length
                      ? ` of ${degCounts.up}`
                      : ""}
                    )
                  </h4>
                  {dynamicUpChips.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {dynamicUpChips.map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => loadGeneIntoPanel(g)}
                          style={{
                            color: upColor,
                            borderColor: `${upColor}55`,
                            backgroundColor: `${upColor}14`,
                          }}
                          className="border hover:brightness-95 px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer"
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs italic text-textMuted">
                      None meet current |Log2FC| ≥ {fcThreshold} &amp; Adj. P ≤{" "}
                      {padjThreshold}.
                    </span>
                  )}
                </div>

                <div>
                  <h4
                    className="text-xs font-bold uppercase mb-2 border-b border-borderLight pb-1 flex items-center gap-1.5"
                    style={{ color: downColor }}
                  >
                    <span
                      className="w-2 h-2 rounded-full inline-block shrink-0"
                      style={{ backgroundColor: downColor }}
                    />
                    Upregulated in {refCond} ({dynamicDownChips.length}
                    {degCounts.down > dynamicDownChips.length
                      ? ` of ${degCounts.down}`
                      : ""}
                    )
                  </h4>
                  {dynamicDownChips.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {dynamicDownChips.map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => loadGeneIntoPanel(g)}
                          style={{
                            color: downColor,
                            borderColor: `${downColor}55`,
                            backgroundColor: `${downColor}14`,
                          }}
                          className="border hover:brightness-95 px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer"
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs italic text-textMuted">
                      None meet current |Log2FC| ≥ {fcThreshold} &amp; Adj. P ≤{" "}
                      {padjThreshold}.
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="bg-app sticky top-0 border-b border-borderMain z-10">
                  <tr>
                    <th
                      className="px-2 py-1.5 cursor-pointer hover:text-primary"
                      onClick={() => toggleSort("name")}
                    >
                      Gene
                    </th>
                    {hasBaseMean && (
                      <th
                        className="px-2 py-1.5 cursor-pointer hover:text-primary text-right"
                        onClick={() => toggleSort("baseMean")}
                      >
                        baseMean
                      </th>
                    )}
                    <th
                      className="px-2 py-1.5 cursor-pointer hover:text-primary text-right"
                      onClick={() => toggleSort("logfc")}
                    >
                      Log2FC
                    </th>
                    <th
                      className="px-2 py-1.5 cursor-pointer hover:text-primary text-right"
                      onClick={() => toggleSort("pvals")}
                    >
                      Adj. P
                    </th>
                    <th className="px-2 py-1.5 text-right">Multiplex</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSortedTable.slice(0, 250).map((row) => (
                    <tr
                      key={row.name}
                      onClick={() => loadGeneIntoPanel(row.name)}
                      className="border-b border-borderLight cursor-pointer hover:bg-app"
                    >
                      <td className="px-2 py-1.5 font-mono text-textMain font-semibold">
                        {row.name}
                      </td>
                      {hasBaseMean && (
                        <td className="px-2 py-1.5 text-right font-mono text-textMuted tabular-nums">
                          {row.baseMean.toFixed(1)}
                        </td>
                      )}
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums ${
                          row.logfc >= 0
                            ? "text-danger-dark"
                            : "text-primary-dark"
                        }`}
                      >
                        {row.logfc.toFixed(3)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-textMuted tabular-nums">
                        {row.pval.toExponential(2)}
                      </td>
                      <td
                        className="px-2 py-1.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={buildMultiplexHref([row.name])}
                          className="text-[11px] font-semibold text-textMuted hover:text-textMain hover:underline"
                        >
                          View →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {rightTab === "table" && filteredSortedTable.length > 250 && (
              <div className="mt-2 px-2 py-1.5 rounded bg-app border border-borderLight text-[11px] text-textMuted text-center">
                Showing top <b>250</b> of{" "}
                <b>{filteredSortedTable.length.toLocaleString()}</b> genes — use
                Search or <b>Filtered CSV</b> to inspect all rows.
              </div>
            )}
        </PanelCard>
      </div>

      {/* Bottom Row: 3 Split Violins */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 flex-1">
        {panelGenes.map((gene, index) => {
          const plotData = createSingleSplitViolin(gene);

          return (
            <div
              key={index}
              className="bg-panel border border-borderLight shadow-sm rounded-lg p-3 flex flex-col min-h-[290px]"
            >
              <div className="flex items-center gap-2 mb-1 z-10">
                <span className="font-bold text-xs text-textMuted uppercase flex items-center shrink-0">
                  Panel {index + 1}
                  {index === 0 && (
                    <InfoTooltip {...CONDITIONS_DE_TOOLTIPS.splitViolin} />
                  )}
                </span>
                <SearchableSelect
                  options={availableGenes}
                  value={gene}
                  onChange={(newGene) => handleGeneChange(index, newGene)}
                  placeholder="Select a gene..."
                />
                {gene && (
                  <Link
                    href={buildMultiplexHref([gene.original])}
                    className="ml-auto text-[11px] font-bold text-primary hover:underline shrink-0"
                    title="Inspect gene in Multiplex Overlay"
                  >
                    Multiplex →
                  </Link>
                )}
              </div>

              {plotData?.stats && (
                <div className="flex justify-between text-[11px] text-textMuted mb-1 px-1">
                  <span className="text-primary-dark font-semibold">
                    {refCond}: {plotData.stats.refPct}% (n=
                    {plotData.stats.refN.toLocaleString()})
                  </span>
                  <span className="text-danger-dark font-semibold">
                    {testCond}: {plotData.stats.testPct}% (n=
                    {plotData.stats.testN.toLocaleString()})
                  </span>
                </div>
              )}

              <div className="flex-1 relative">
                {!gene ? (
                  <div className="flex justify-center items-center h-full text-textMuted text-xs">
                    Select a gene above or click any Volcano dot / chip
                  </div>
                ) : plotData ? (
                  <Plot
                    data={plotData.traces}
                    layout={{
                      autosize: true,
                      violinmode: "overlay",
                      shapes: plotData.shapes,
                      xaxis: {
                        showticklabels: false,
                        title: {
                          text: `${refCond} (blue) | ${testCond} (red)`,
                          standoff: 8,
                        },
                        automargin: true,
                      },
                      yaxis: {
                        title:
                          index === 0
                            ? {
                                text: "Log Normalized Expression",
                                standoff: 8,
                              }
                            : "",
                        automargin: true,
                        zeroline: false,
                      },
                      showlegend: false,
                      margin: {
                        l: index === 0 ? 50 : 30,
                        r: 15,
                        t: 8,
                        b: 30,
                      },
                      paper_bgcolor: themeColors.paper,
                      plot_bgcolor: themeColors.paper,
                      font: { color: themeColors.label, size: 11 },
                    }}
                    useResizeHandler
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <div className="flex justify-center items-center h-full text-textMuted text-xs">
                    Loading {gene.original}...
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}
