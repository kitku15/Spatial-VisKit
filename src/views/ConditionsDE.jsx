"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Plotly from "plotly.js-dist-min";
import factory from "react-plotly.js/factory";
import InfoModal from "../components/ui/InfoModal";
import InfoTooltip from "../components/ui/InfoTooltip";
import { tabInfo } from "../constants/infoHelper";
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

const createPlotlyComponent =
  typeof factory === "function" ? factory : factory.default;
const Plot = createPlotlyComponent(Plotly);

function SearchableSelect({ options, value, onChange, placeholder }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const query = search.toLowerCase();
    return options.filter((opt) => opt.original.toLowerCase().includes(query));
  }, [options, search]);

  return (
    <div ref={wrapperRef} className="relative flex-1 max-w-[200px]">
      <div
        className="border border-borderMain bg-panel px-2 h-8 rounded flex items-center justify-between cursor-text"
        onClick={() => setIsOpen(true)}
      >
        <input
          type="text"
          className="outline-none w-full text-xs px-1 bg-transparent text-textMain"
          placeholder={value ? value.original : placeholder}
          value={isOpen ? search : value ? value.original : ""}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
          }}
        />
        <button
          type="button"
          className="text-textMuted px-1 text-xs cursor-pointer hover:text-textMain"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
        >
          ▼
        </button>
      </div>
      {isOpen && (
        <div className="absolute z-20 w-full mt-1 bg-panel border border-borderMain rounded shadow-lg max-h-48 overflow-y-auto">
          {filteredOptions.length > 0 ? (
            filteredOptions.slice(0, 200).map((opt) => (
              <div
                key={opt.safe}
                className="p-2 text-xs text-textMain hover:bg-primary-light cursor-pointer"
                onClick={() => {
                  onChange(opt);
                  setSearch("");
                  setIsOpen(false);
                }}
              >
                {opt.original}
              </div>
            ))
          ) : (
            <div className="p-2 text-xs text-textMuted italic">
              No genes found
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ConditionsDE() {
  const { dataUrl, configB64 } = useDataset();

  const [selectedCellType, setSelectedCellType] = useState("");
  const [selectedComparison, setSelectedComparison] = useState("");
  const [panelGenes, setPanelGenes] = useState([null, null, null]);

  // Interactive controls
  const [fcThreshold, setFcThreshold] = useState(0.5);
  const [padjThreshold, setPadjThreshold] = useState(0.05);
  const [filterZeros, setFilterZeros] = useState(false);
  const [plotType, setPlotType] = useState("volcano"); // "volcano" | "ma"
  const [rightTab, setRightTab] = useState("chips"); // "chips" | "table"
  const [tableSearch, setTableSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState("ALL");
  const [sortConfig, setSortConfig] = useState({ key: "pvals", dir: "asc" });

  // Cached queries
  const { data: condMeta } = useAuxJsonQuery(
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

  // Parse all DEG rows dynamically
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
      if (pval <= padjThreshold && logfc >= fcThreshold) status = "UP";
      else if (pval <= padjThreshold && logfc <= -fcThreshold) status = "DOWN";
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
  }, [volcanoData, fcThreshold, padjThreshold]);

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
        ? themeColors.danger
        : r.status === "DOWN"
          ? themeColors.primary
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

    const negLog10Cutoff = -Math.log10(Math.max(padjThreshold, 1e-300));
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
        ...(fcThreshold > 0
          ? [
              {
                type: "line",
                x0: fcThreshold,
                x1: fcThreshold,
                yref: "paper",
                y0: 0,
                y1: 1,
                line: { color: "#64748b", width: 1, dash: "dot" },
              },
              {
                type: "line",
                x0: -fcThreshold,
                x1: -fcThreshold,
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
          y0: fcThreshold,
          y1: fcThreshold,
          line: { color: "#64748b", width: 1, dash: "dot" },
        },
        {
          type: "line",
          xref: "paper",
          x0: 0,
          x1: 1,
          yref: "y",
          y0: -fcThreshold,
          y1: -fcThreshold,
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
  }, [degRows, effectivePlotType, hasBaseMean, fcThreshold, padjThreshold]);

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
          line: { color: themeColors.danger },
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
          line: { color: themeColors.primary },
          meanline: { visible: false },
          points: false,
          spanmode: "hard",
          box: { visible: false },
        },
      ],
      shapes: meanShapes,
    };
  };

  return (
    <div className="p-6 pb-16 flex flex-col gap-4 h-full bg-app overflow-y-auto">
      {/* Top Toolbar */}
      <div className="bg-panel p-4 border border-borderLight shadow-sm rounded-lg flex flex-wrap gap-x-4 gap-y-3 items-end">
        <label className="text-sm font-semibold flex flex-col gap-1">
          <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            Cell Type
            <InfoTooltip {...CONDITIONS_DE_TOOLTIPS.comparison} />
          </span>
          <select
            className="border border-borderMain px-3 h-9 rounded outline-none w-48 bg-panel text-textMain focus:border-primary text-sm"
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
        </label>

        <label className="text-sm font-semibold flex flex-col gap-1">
          <span className="text-primary-dark uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
            Pairwise Comparison
          </span>
          <select
            className="border border-primary bg-primary-light text-primary-dark px-3 h-9 rounded outline-none w-52 focus:ring-1 focus:ring-primary text-sm"
            value={selectedComparison}
            onChange={(e) => {
              setSelectedComparison(e.target.value);
              setPanelGenes([null, null, null]);
            }}
          >
            {(comparisonsMap[selectedCellType] || []).map((c) => (
              <option key={c} value={c}>
                {c.replace("_vs_", " vs ")}
              </option>
            ))}
          </select>
        </label>

        {/* Threshold Sliders */}
        <div className="flex flex-wrap items-end gap-4 border-l border-borderMain pl-4">
          <label className="flex flex-col gap-1">
            <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
              Min |Log2FC|:{" "}
              <b className="text-textMain ml-1">{fcThreshold.toFixed(1)}</b>
            </span>
            <div className="h-9 flex items-center">
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={fcThreshold}
                onChange={(e) => setFcThreshold(Number(e.target.value))}
                className="w-24 accent-primary cursor-pointer"
              />
            </div>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-textMuted uppercase tracking-wide text-[11px] font-bold flex items-center h-4">
              Max Adj. P
            </span>
            <select
              value={padjThreshold}
              onChange={(e) => setPadjThreshold(Number(e.target.value))}
              className="border border-borderMain bg-panel text-textMain px-2.5 h-9 rounded text-xs font-semibold outline-none focus:border-primary"
            >
              <option value={0.1}>0.10</option>
              <option value={0.05}>0.05</option>
              <option value={0.01}>0.01</option>
              <option value={0.001}>0.001</option>
            </select>
          </label>
        </div>

        {/* Live KPI pills */}
        <div className="flex items-center gap-1.5 text-xs font-bold h-9">
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-danger-light text-danger-dark">
            Up ({testCond}): {degCounts.up}
          </span>
          <span className="px-2.5 h-8 inline-flex items-center rounded bg-primary-light text-primary-dark">
            Up ({refCond}): {degCounts.down}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2.5 min-h-[36px]">
          <label className="flex items-center gap-1.5 text-xs text-textMuted cursor-pointer font-semibold hover:text-textMain h-9">
            <input
              type="checkbox"
              checked={filterZeros}
              onChange={(e) => setFilterZeros(e.target.checked)}
              className="cursor-pointer w-3.5 h-3.5 accent-primary"
            />
            Hide Zeros
            <InfoTooltip {...CONDITIONS_DE_TOOLTIPS.hideZeros} />
          </label>

          {selectedCellType && selectedComparison && (
            <Link
              href={buildGseaHref(selectedCellType, selectedComparison)}
              className="px-3 h-9 flex items-center text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark transition shadow-sm"
              title="Run GSEA for this cell type and comparison"
            >
              Run GSEA →
            </Link>
          )}

          <button
            type="button"
            onClick={() => downloadCsv(false)}
            disabled={!degRows.length}
            className="px-3 h-9 text-xs font-bold text-textMain bg-panel border border-borderMain rounded hover:border-primary hover:text-primary transition-colors shadow-sm disabled:opacity-50"
          >
            Export CSV
          </button>

          <InfoModal
            title={tabInfo.conditionsDe.title}
            content={tabInfo.conditionsDe.content}
          />
        </div>
      </div>

      {/* Middle Row: Volcano/MA + Top Chips / Full Table */}
      <div className="flex flex-col lg:flex-row gap-4 h-[380px] shrink-0">
        {/* Left: Volcano / MA Plot */}
        <div className="w-full lg:w-1/2 bg-panel border border-borderLight shadow-sm rounded-lg p-4 flex flex-col relative">
          <div className="flex justify-between items-center mb-1">
            <h3 className="font-bold text-textMain text-sm flex items-center">
              Differential Expression
              <InfoTooltip {...CONDITIONS_DE_TOOLTIPS.volcanoMa} />
            </h3>
            <div className="flex bg-app border border-borderMain rounded overflow-hidden shadow-sm">
              <button
                type="button"
                onClick={() => setPlotType("volcano")}
                className={`px-3 py-1 text-xs font-bold transition-colors ${
                  effectivePlotType === "volcano"
                    ? "bg-primary text-textInverse"
                    : "text-textMain hover:bg-borderLight"
                }`}
              >
                Volcano
              </button>
              {hasBaseMean && (
                <button
                  type="button"
                  onClick={() => setPlotType("ma")}
                  className={`px-3 py-1 text-xs font-bold transition-colors ${
                    effectivePlotType === "ma"
                      ? "bg-primary text-textInverse"
                      : "text-textMain hover:bg-borderLight"
                  }`}
                >
                  MA Plot
                </button>
              )}
            </div>
          </div>
          <div className="flex-1 min-h-0 mt-1">
            {plotConfig ? (
              <Plot
                data={plotConfig.traces}
                layout={plotConfig.layout}
                useResizeHandler
                style={{ width: "100%", height: "100%" }}
                config={{ displayModeBar: true, responsive: true }}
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
          </div>
        </div>

        {/* Right: Top Chips vs Full Searchable Table */}
        <div className="w-full lg:w-1/2 bg-panel border border-borderLight shadow-sm rounded-lg flex flex-col overflow-hidden">
          <div className="bg-app border-b border-borderLight px-3 py-2 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded border border-borderMain overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setRightTab("chips")}
                className={`px-3 py-1 transition ${
                  rightTab === "chips"
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMuted hover:bg-borderLight"
                }`}
              >
                Top DE Chips
              </button>
              <button
                type="button"
                onClick={() => setRightTab("table")}
                className={`px-3 py-1 transition ${
                  rightTab === "table"
                    ? "bg-primary text-textInverse"
                    : "bg-panel text-textMuted hover:bg-borderLight"
                }`}
              >
                Full Table ({filteredSortedTable.length})
              </button>
            </div>

            {rightTab === "table" && (
              <>
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search gene..."
                  className="border border-borderMain bg-panel px-2 h-7 rounded text-xs w-32 outline-none focus:border-primary"
                />
                <div className="inline-flex rounded border border-borderMain overflow-hidden text-[11px] font-bold">
                  {[
                    { id: "ALL", label: "All" },
                    { id: "UP", label: `Up (${testCond})` },
                    { id: "DOWN", label: `Up (${refCond})` },
                  ].map((dir) => (
                    <button
                      key={dir.id}
                      type="button"
                      onClick={() => setDirectionFilter(dir.id)}
                      className={`px-2 py-0.5 transition ${
                        directionFilter === dir.id
                          ? "bg-primary text-textInverse"
                          : "bg-panel text-textMuted hover:bg-borderLight"
                      }`}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsv(true)}
                  disabled={!filteredSortedTable.length}
                  className="ml-auto text-xs font-bold text-primary hover:underline"
                >
                  Filtered CSV
                </button>
              </>
            )}
          </div>

          <div className="flex-1 overflow-auto p-4">
            {rightTab === "chips" ? (
              <div className="flex flex-col gap-5">
                <p className="text-[11px] text-textMuted">
                  Click any gene chip below to load it into the split violin
                  panels.
                </p>
                <div>
                  <h4 className="text-xs font-bold text-danger-dark uppercase mb-2 border-b border-borderLight pb-1">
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
                          className="bg-danger-light text-danger-dark border border-danger/30 hover:bg-danger hover:text-textInverse px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer"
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
                  <h4 className="text-xs font-bold text-primary-dark uppercase mb-2 border-b border-borderLight pb-1">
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
                          className="bg-primary-light text-primary-dark border border-primary/30 hover:bg-primary hover:text-textInverse px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer"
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
                      className="border-b border-borderLight cursor-pointer hover:bg-primary-light/50"
                    >
                      <td className="px-2 py-1.5 font-mono text-textMain font-semibold">
                        {row.name}
                      </td>
                      {hasBaseMean && (
                        <td className="px-2 py-1.5 text-right font-mono text-textMuted">
                          {row.baseMean.toFixed(1)}
                        </td>
                      )}
                      <td
                        className={`px-2 py-1.5 text-right font-mono ${
                          row.logfc >= 0
                            ? "text-danger-dark"
                            : "text-primary-dark"
                        }`}
                      >
                        {row.logfc.toFixed(3)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-textMuted">
                        {row.pval.toExponential(2)}
                      </td>
                      <td
                        className="px-2 py-1.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={buildMultiplexHref([row.name])}
                          className="text-[11px] font-bold text-primary hover:underline"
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
          </div>
        </div>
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
  );
}
