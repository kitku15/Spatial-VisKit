"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Box,
  Download,
  ExternalLink,
  GitBranch,
  Loader2,
  Map as MapIcon,
  Maximize,
  Pause,
  Play,
  Plus,
  X,
} from "lucide-react";
import { API_BASE_URL } from "@/config/config";
import { resolveCategoryColor } from "@/utils/colorUtils";
import { buildMultiplexHref } from "@/utils/deepLinks";
import { useDataset, useViewer } from "@/providers/viewerContext";
import SegmentedControl from "@/components/ui/SegmentedControl";
import DockedToolbar from "@/components/ui/DockedToolbar";
import PinToReportButton from "@/components/ui/PinToReportButton";
import TabLoadingScreen from "@/components/ui/TabLoadingScreen";
import SpatialMapCanvas from "@/components/spatial/SpatialMapCanvas";
import {
  captureSpatialContainer,
  captureSvgElement,
  measureDataUrl,
} from "@/utils/reportCapture";
import {
  Signalling3DScene,
  type ProjectedNodeLabel,
} from "@/lib/signalling3d/Signalling3DScene";
import {
  REF_COLOR_HEX,
  TEST_COLOR_HEX,
  type MetricMode,
  type SignallingCatalog,
  type SignallingPathwayPayload,
} from "@/lib/signalling3d/types";
import NodeRnaInspector from "./NodeRnaInspector";
import PathwayDiagram2D from "./PathwayDiagram2D";

type SubView = "3d" | "diagram" | "tissue";

type Props = {
  initialSender?: string;
  initialReceiver?: string;
  initialLr?: string;
  initialSubView?: SubView;
};

export default function ConditionSignallingHub({
  initialSender = "",
  initialReceiver = "",
  initialLr = "",
  initialSubView = "3d",
}: Props) {
  const { dataUrl, configB64 } = useDataset();
  const { customColors = {} } = useViewer();

  const [subView, setSubView] = useState<SubView>(initialSubView);
  const [metricMode, setMetricMode] = useState<MetricMode>("log2fc");
  const [playing, setPlaying] = useState(true);

  // Catalog state
  const [catalog, setCatalog] = useState<SignallingCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Active filters
  const [comparison, setComparison] = useState("");
  const [sender, setSender] = useState(initialSender);
  const [receiver, setReceiver] = useState(initialReceiver);
  const [selectedLr, setSelectedLr] = useState(initialLr || "ALL");

  // Slide / Sample comparison filters (Left = Test/Diseased, Right = Reference/Control)
  const [testSampleKey, setTestSampleKey] = useState("All::All");
  const [refSampleKey, setRefSampleKey] = useState("All::All");

  // Tissue sub-view: multi-sample comparison panels per condition + selected LIANA LR score
  const [testTissuePanels, setTestTissuePanels] = useState<string[]>([]);
  const [refTissuePanels, setRefTissuePanels] = useState<string[]>([]);
  const [selectedTissueLrId, setSelectedTissueLrId] = useState<string>("");

  // Pathway payload state
  const [pathway, setPathway] = useState<SignallingPathwayPayload | null>(null);
  const [pathwayLoading, setPathwayLoading] = useState(false);
  const [pathwayError, setPathwayError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Three.js scene refs + projected labels + 2D SVG & Tissue container refs
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const diagramContainerRef = useRef<HTMLDivElement | null>(null);
  const tissueGridRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<Signalling3DScene | null>(null);
  const [projectedLabels, setProjectedLabels] = useState<ProjectedNodeLabel[]>(
    [],
  );
  const labelTickRef = useRef(0);

  // 1. Fetch catalog
  useEffect(() => {
    if (!dataUrl) return;
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);

    const params = new URLSearchParams({ data_url: dataUrl });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/signalling3d/catalog?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return (await res.json()) as SignallingCatalog;
      })
      .then((cat) => {
        if (cancelled) return;
        setCatalog(cat);
        setCatalogLoading(false);

        const defaultComp = cat.comparisons[0]?.id || "";
        setComparison((prev) => prev || defaultComp);

        if (cat.pairs.length > 0) {
          const matchInit =
            initialSender && initialReceiver
              ? cat.pairs.find(
                  (p) =>
                    p.sender.toLowerCase() === initialSender.toLowerCase() &&
                    p.receiver.toLowerCase() === initialReceiver.toLowerCase(),
                )
              : null;
          const first = matchInit || cat.pairs[0];
          setSender((prev) => prev || first.sender);
          setReceiver((prev) => prev || first.receiver);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setCatalogError(err instanceof Error ? err.message : String(err));
        setCatalogLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataUrl, configB64, initialSender, initialReceiver]);

  // Derived dropdown lists
  const availableSenders = useMemo(() => {
    if (!catalog) return [];
    return Array.from(new Set(catalog.pairs.map((p) => p.sender))).sort();
  }, [catalog]);

  const availableReceivers = useMemo(() => {
    if (!catalog || !sender) return [];
    return Array.from(
      new Set(
        catalog.pairs.filter((p) => p.sender === sender).map((p) => p.receiver),
      ),
    ).sort();
  }, [catalog, sender]);

  const activePair = useMemo(
    () =>
      catalog?.pairs.find(
        (p) => p.sender === sender && p.receiver === receiver,
      ) ?? null,
    [catalog, sender, receiver],
  );

  // Keep receiver valid when sender changes
  useEffect(() => {
    if (availableReceivers.length > 0 && !availableReceivers.includes(receiver)) {
      setReceiver(availableReceivers[0]);
      setSelectedLr("ALL");
    }
  }, [availableReceivers, receiver]);

  // Reset slide/sample filters when comparison changes
  useEffect(() => {
    setTestSampleKey("All::All");
    setRefSampleKey("All::All");
  }, [comparison]);

  const activeCompObj = useMemo(
    () => catalog?.comparisons.find((c) => c.id === comparison) ?? null,
    [catalog, comparison],
  );

  const testSamples = useMemo(
    () =>
      activeCompObj && catalog
        ? catalog.conditionSamples[activeCompObj.test] ?? []
        : [],
    [activeCompObj, catalog],
  );

  const refSamples = useMemo(
    () =>
      activeCompObj && catalog
        ? catalog.conditionSamples[activeCompObj.reference] ?? []
        : [],
    [activeCompObj, catalog],
  );

  // Initialize Tissue view sample panels whenever comparison / sample lists change
  useEffect(() => {
    const firstTest = testSamples[0]
      ? `${testSamples[0].slideId}::${testSamples[0].sampleId}`
      : "All::All";
    const firstRef = refSamples[0]
      ? `${refSamples[0].slideId}::${refSamples[0].sampleId}`
      : "All::All";
    setTestTissuePanels([firstTest]);
    setRefTissuePanels([firstRef]);
  }, [comparison, testSamples, refSamples]);

  // Keep selectedTissueLrId synced with selectedLr when it matches a LIANA obs["LR_*"] column
  useEffect(() => {
    const liana = catalog?.lianaLrs || [];
    if (liana.length === 0) {
      setSelectedTissueLrId("");
      return;
    }
    if (selectedLr && selectedLr !== "ALL") {
      const match = liana.find(
        (item) =>
          item.id.toLowerCase() === selectedLr.toLowerCase() ||
          `${item.ligand}^${item.receptor}`.toLowerCase() ===
            selectedLr.toLowerCase(),
      );
      if (match) {
        setSelectedTissueLrId(match.id);
        return;
      }
    }
    setSelectedTissueLrId((prev) =>
      prev && liana.some((i) => i.id === prev) ? prev : liana[0].id,
    );
  }, [catalog, selectedLr]);

  const activeTissueLr = useMemo(
    () =>
      (catalog?.lianaLrs || []).find((i) => i.id === selectedTissueLrId) ||
      catalog?.lianaLrs?.[0] ||
      null,
    [catalog, selectedTissueLrId],
  );

  // 2. Fetch pathway when filters change
  useEffect(() => {
    if (!dataUrl || !comparison || !sender || !receiver) {
      return;
    }
    let cancelled = false;
    setPathwayLoading(true);
    setPathwayError(null);
    setSelectedNodeId(null);

    const [testSlide, testSample] = testSampleKey.split("::");
    const [refSlide, refSample] = refSampleKey.split("::");

    const params = new URLSearchParams({
      data_url: dataUrl,
      comparison,
      sender,
      receiver,
      lr: selectedLr || "ALL",
      test_slide: testSlide || "All",
      test_sample: testSample || "All",
      ref_slide: refSlide || "All",
      ref_sample: refSample || "All",
    });
    if (configB64) params.set("config_b64", configB64);

    fetch(`${API_BASE_URL}/api/signalling3d/pathway?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return (await res.json()) as SignallingPathwayPayload;
      })
      .then((res) => {
        if (cancelled) return;
        setPathway(res);
        setPathwayLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setPathwayError(err instanceof Error ? err.message : String(err));
        setPathwayLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    subView,
    dataUrl,
    configB64,
    comparison,
    sender,
    receiver,
    selectedLr,
    testSampleKey,
    refSampleKey,
  ]);

  const senderColor = useMemo(
    () =>
      resolveCategoryColor(
        catalog?.celltypeCol || "Manual_annotation",
        sender,
        customColors,
        0,
      ),
    [catalog, sender, customColors],
  );

  const receiverColor = useMemo(
    () =>
      resolveCategoryColor(
        catalog?.celltypeCol || "Manual_annotation",
        receiver,
        customColors,
        3,
      ),
    [catalog, receiver, customColors],
  );

  // 3. Mount / unmount Three.js Signalling3DScene whenever the 3D host div is actually rendered
  const readyFor3d =
    subView === "3d" &&
    !catalogLoading &&
    !catalogError &&
    Boolean(catalog && catalog.comparisons.length > 0);

  useEffect(() => {
    if (!readyFor3d) return;
    const host = canvasHostRef.current;
    if (!host) return;
    const scene = new Signalling3DScene(host);
    scene.onSelectNode = (id) => setSelectedNodeId(id);
    scene.onLabelsProjected = (labels) => {
      labelTickRef.current = (labelTickRef.current + 1) % 3;
      if (labelTickRef.current === 0) setProjectedLabels(labels);
    };
    sceneRef.current = scene;
    (host as unknown as Record<string, unknown>).__capturePng = () =>
      scene.capturePngDataUrl();
    return () => {
      delete (host as unknown as Record<string, unknown>).__capturePng;
      scene.dispose();
      sceneRef.current = null;
      setProjectedLabels([]);
    };
  }, [readyFor3d]);

  // Push pathway updates into Three.js scene
  useEffect(() => {
    if (!readyFor3d || !sceneRef.current || !pathway) return;
    sceneRef.current.setPathway(pathway, metricMode, senderColor, receiverColor);
  }, [readyFor3d, pathway, metricMode, senderColor, receiverColor]);

  useEffect(() => {
    sceneRef.current?.setPlaying(playing);
  }, [playing]);

  useEffect(() => {
    sceneRef.current?.setSelectedNode(selectedNodeId);
  }, [selectedNodeId]);

  const multiplexHref = useMemo(() => {
    if (!pathway) return buildMultiplexHref([]);
    const genes: string[] = [];
    for (const lr of pathway.ligands) {
      if (lr.ligand && !genes.includes(lr.ligand)) genes.push(lr.ligand);
      if (lr.receptor && !genes.includes(lr.receptor)) genes.push(lr.receptor);
      if (genes.length >= 5) break;
    }
    return buildMultiplexHref(genes.slice(0, 5));
  }, [pathway]);

  const handleExportCsv = () => {
    if (!pathway) return;
    const header = [
      "Gene",
      "Role",
      "Cell_Type",
      "log2FC",
      "FC_Source",
      "padj",
      `${pathway.comparison.test}_Detected_Pct`,
      `${pathway.comparison.test}_Mean_RNA`,
      `${pathway.comparison.reference}_Detected_Pct`,
      `${pathway.comparison.reference}_Mean_RNA`,
    ].join(",");
    const rows = pathway.nodes.map((n) =>
      [
        n.label,
        n.kind,
        `"${n.cellType.replace(/"/g, '""')}"`,
        n.log2fc ?? "",
        n.fcSource,
        n.padj ?? "",
        n.testDetectedPct,
        n.testMeanExpr,
        n.refDetectedPct,
        n.refMeanExpr,
      ].join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Signalling_${pathway.comparison.id}_${pathway.sender}_to_${pathway.receiver}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePinToReport = async () => {
    const compLabel = activeCompObj?.label || comparison;
    if (subView === "tissue") {
      if (!tissueGridRef.current || !activeTissueLr) return null;
      const snap = await captureSpatialContainer(tissueGridRef.current);
      return {
        sourceTab: "Condition & 3D Signalling",
        title: `Condition Tissue: ${activeTissueLr.ligand} -> ${activeTissueLr.receptor} (${compLabel})`,
        imageDataUrl: snap.dataUrl,
        width: snap.width,
        height: snap.height,
        parameters: {
          View: "Condition Tissue Split",
          Comparison: compLabel,
          Interaction: `${activeTissueLr.ligand} -> ${activeTissueLr.receptor}`,
          TestSamples: testTissuePanels
            .map((k) => k.split("::")[1] || k)
            .join(", "),
          RefSamples: refTissuePanels
            .map((k) => k.split("::")[1] || k)
            .join(", "),
        },
        stats: [
          {
            label: activeCompObj?.test || "Test",
            value: `${testTissuePanels.length} sample(s)`,
          },
          {
            label: activeCompObj?.reference || "Reference",
            value: `${refTissuePanels.length} sample(s)`,
          },
        ],
        legend: {
          type: "colorbar",
          title: `LIANA Interaction Score (${activeTissueLr.ligand} -> ${activeTissueLr.receptor})`,
          min: "Low",
          max: "High",
          colormap: "plasma",
        },
      };
    }

    if (subView === "diagram") {
      const svg = diagramContainerRef.current?.querySelector("svg");
      if (!svg || !pathway) return null;
      const snap = await captureSvgElement(svg, {
        bgColor: "#ffffff",
        scale: 2,
      });
      return {
        sourceTab: "Condition & 3D Signalling",
        title: `2D Signalling Pathway: ${sender} -> ${receiver} (${compLabel})`,
        imageDataUrl: snap.dataUrl,
        width: snap.width,
        height: snap.height,
        parameters: {
          View: "2D Pathway Diagram",
          Comparison: compLabel,
          Sender: sender,
          Receiver: receiver,
          Metric: metricMode === "log2fc" ? "log2 Fold Change" : "Pure RNA",
        },
        stats: [
          { label: "Nodes", value: String(pathway.nodes.length) },
          { label: "Ligands", value: String(pathway.ligands.length) },
        ],
        legend:
          metricMode === "log2fc"
            ? {
                type: "colorbar",
                title: `Node Color: log2 Fold Change (${pathway.comparison.test} vs ${pathway.comparison.reference})`,
                min: `-1.5 (${pathway.comparison.reference})`,
                mid: "0",
                max: `+1.5 (${pathway.comparison.test})`,
                colormap: "diverging",
              }
            : {
                type: "colorbar",
                title: "Node Color: Mean RNA Expression",
                min: "0 (Low)",
                max: "High",
                colormap: "viridis",
              },
      };
    }

    // 3D Signalling dual-pane capture
    if (!sceneRef.current || !pathway) return null;
    const dataUrlPng = sceneRef.current.capturePngDataUrl();
    const { width, height } = await measureDataUrl(dataUrlPng);
    return {
      sourceTab: "Condition & 3D Signalling",
      title: `3D Signalling: ${sender} -> ${receiver} (${compLabel})`,
      imageDataUrl: dataUrlPng,
      width,
      height,
      parameters: {
        View: "3D Dual-Pane Signalling",
        Comparison: compLabel,
        Sender: sender,
        Receiver: receiver,
        Metric: metricMode === "log2fc" ? "log2 Fold Change" : "Pure RNA",
        "Test Scope": testSampleKey === "All::All" ? "All samples" : testSampleKey.replace("::", " / "),
        "Ref Scope": refSampleKey === "All::All" ? "All samples" : refSampleKey.replace("::", " / "),
      },
      stats: [
        { label: "Nodes", value: String(pathway.nodes.length) },
        { label: "LR Pairs", value: String(pathway.ligands.length) },
      ],
      legend: {
        type: "categorical",
        title: "3D Signalling Condition & Metric Legend",
        items: [
          { label: `Left Pane: ${pathway.comparison.test}`, color: TEST_COLOR_HEX },
          {
            label: `Right Pane: ${pathway.comparison.reference}`,
            color: REF_COLOR_HEX,
          },
          { label: `Sender: ${sender}`, color: senderColor },
          { label: `Receiver: ${receiver}`, color: receiverColor },
          ...(metricMode === "log2fc"
            ? [
                {
                  label: `Warm/Bright: Higher in ${pathway.comparison.test}`,
                  color: TEST_COLOR_HEX,
                },
                {
                  label: `Cool/Muted: Higher in ${pathway.comparison.reference}`,
                  color: REF_COLOR_HEX,
                },
              ]
            : [
                {
                  label: "Node brightness & size: Pure RNA expression",
                  color: "#94a3b8",
                },
              ]),
        ],
      },
    };
  };

  const handleExportSvg = () => {
    const svg = diagramContainerRef.current?.querySelector("svg");
    if (!svg || !pathway) return;
    const serializer = new XMLSerializer();
    const src = serializer.serializeToString(svg);
    const blob = new Blob([src], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Pathway_${pathway.comparison.id}_${pathway.sender}_to_${pathway.receiver}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (catalogLoading) {
    return (
      <TabLoadingScreen
        title="Loading Condition & 3D Signalling"
        subtitle="Preparing ligand–receptor cascades and condition comparisons…"
      />
    );
  }

  if (catalogError || !catalog || catalog.comparisons.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-md rounded-xl border border-borderMain bg-panel p-5 text-xs space-y-2 shadow-sm">
          <h3 className="text-sm font-bold text-textMain">
            Condition &amp; 3D Signalling Unavailable
          </h3>
          <p className="text-textMuted leading-relaxed">
            {catalogError ||
              "This dataset needs at least two conditions (e.g. Healthy vs Diseased) and CellPhoneDB/LIANA interactions to compare signalling across conditions."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-app">
      {/* Row 1: Sub-View Switcher + Comparison + Sender -> Receiver + Ligand-Receptor + Metric */}
      <DockedToolbar>
        {/* Sub-view mode switcher */}
        <SegmentedControl
          variant="neutral"
          value={subView}
          onChange={(next: string) => setSubView(next as SubView)}
          ariaLabel="Condition signalling view"
          options={[
            { id: "3d", label: "3D Signalling", icon: Box },
            { id: "diagram", label: "2D Diagram", icon: GitBranch },
            { id: "tissue", label: "Tissue", icon: MapIcon },
          ]}
        />

        {/* Comparison */}
        <label className="flex items-center gap-1.5 font-semibold text-xs">
          <span className="text-textMuted">Comparison:</span>
          <select
            value={comparison}
            onChange={(e) => setComparison(e.target.value)}
            className="border border-borderMain rounded-md px-2 h-8 text-xs bg-panel text-textMain outline-none focus:border-borderDark cursor-pointer"
          >
            {catalog.comparisons.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        {/* Sender -> Receiver */}
        <div className="flex items-center gap-1.5 font-semibold text-xs">
          <span className="text-textMuted">Sender:</span>
          <select
            value={sender}
            onChange={(e) => {
              setSender(e.target.value);
              setSelectedLr("ALL");
            }}
            className="border border-borderMain rounded-md px-2 h-8 text-xs bg-panel text-textMain outline-none focus:border-borderDark max-w-[160px] cursor-pointer"
          >
            {availableSenders.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <span className="text-textMuted">→</span>
          <span className="text-textMuted">Receiver:</span>
          <select
            value={receiver}
            onChange={(e) => {
              setReceiver(e.target.value);
              setSelectedLr("ALL");
            }}
            className="border border-borderMain rounded-md px-2 h-8 text-xs bg-panel text-textMain outline-none focus:border-borderDark max-w-[160px] cursor-pointer"
          >
            {availableReceivers.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {/* Ligand-Receptor filter */}
        <label className="flex items-center gap-1.5 font-semibold text-xs">
          <span className="text-textMuted">Ligand–Receptor:</span>
          <select
            value={selectedLr}
            onChange={(e) => setSelectedLr(e.target.value)}
            className="border border-borderMain rounded-md px-2 h-8 text-xs bg-panel text-textMain font-semibold outline-none focus:border-borderDark max-w-[200px] cursor-pointer"
          >
            <option value="ALL">
              All Top Active LRs ({Math.min(activePair?.topLrs.length ?? 0, 6)})
            </option>
            {(activePair?.topLrs ?? []).map((lrItem) => (
              <option key={lrItem.id} value={lrItem.id}>
                {lrItem.ligand} → {lrItem.receptor} ({lrItem.score})
              </option>
            ))}
            {catalog.lianaLrs.length > 0 && (
              <optgroup label="LIANA Spatial LRs">
                {catalog.lianaLrs.map((lrItem) => (
                  <option key={`liana_${lrItem.id}`} value={lrItem.id}>
                    {lrItem.ligand} → {lrItem.receptor} (LIANA)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>

        {/* Color Metric Toggle: log2FC vs Pure RNA */}
        <div className="ml-auto">
          <SegmentedControl
            value={metricMode}
            onChange={(next: string) => setMetricMode(next as MetricMode)}
            ariaLabel="Coloring metric"
            options={[
              {
                id: "log2fc",
                label: "log₂ Fold Change",
                title: "Color nodes by log2 Fold Change between conditions",
              },
              {
                id: "rna",
                label: "Pure RNA",
                title:
                  "Color each side by its own Pure RNA expression (log2 normalized)",
              },
            ]}
          />
        </div>
      </DockedToolbar>

      {/* Row 2: Slide / Sample Comparison Bar + 3D Playback Controls (3D & 2D modes) */}
      {subView !== "tissue" && (
      <div className="bg-app/80 border-b border-borderLight px-4 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-textMain shrink-0">
        {/* Left Condition Slide/Sample */}
        <label className="flex items-center gap-1.5 font-semibold">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: TEST_COLOR_HEX }}
          />
          <span>{activeCompObj?.test || "Test"}:</span>
          <select
            value={testSampleKey}
            onChange={(e) => setTestSampleKey(e.target.value)}
            className="border border-borderMain rounded px-2 h-7 text-[11px] bg-panel text-textMain outline-none focus:border-primary cursor-pointer"
          >
            <option value="All::All">
              All {activeCompObj?.test} ({testSamples.length} samples)
            </option>
            {testSamples.map((s) => (
              <option
                key={`${s.slideId}::${s.sampleId}`}
                value={`${s.slideId}::${s.sampleId}`}
              >
                {s.slideId} · {s.sampleId} ({s.cells.toLocaleString()} cells)
              </option>
            ))}
          </select>
        </label>

        <span className="text-textMuted font-bold">vs</span>

        {/* Right Condition Slide/Sample */}
        <label className="flex items-center gap-1.5 font-semibold">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: REF_COLOR_HEX }}
          />
          <span>{activeCompObj?.reference || "Control"}:</span>
          <select
            value={refSampleKey}
            onChange={(e) => setRefSampleKey(e.target.value)}
            className="border border-borderMain rounded px-2 h-7 text-[11px] bg-panel text-textMain outline-none focus:border-primary cursor-pointer"
          >
            <option value="All::All">
              All {activeCompObj?.reference} ({refSamples.length} samples)
            </option>
            {refSamples.map((s) => (
              <option
                key={`${s.slideId}::${s.sampleId}`}
                value={`${s.slideId}::${s.sampleId}`}
              >
                {s.slideId} · {s.sampleId} ({s.cells.toLocaleString()} cells)
              </option>
            ))}
          </select>
        </label>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {subView === "3d" ? (
            <>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-borderMain bg-panel text-textMain hover:text-primary hover:border-primary font-semibold transition-colors cursor-pointer"
              >
                {playing ? <Pause size={12} /> : <Play size={12} />}
                {playing ? "Pause Flow" : "Play Flow"}
              </button>
              <button
                type="button"
                onClick={() => sceneRef.current?.resetCamera()}
                className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-borderMain bg-panel text-textMain hover:text-primary hover:border-primary font-semibold transition-colors cursor-pointer"
              >
                <Maximize size={12} />
                Reset View
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!pathway}
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-borderMain bg-panel text-textMain hover:text-primary hover:border-primary disabled:opacity-40 font-semibold transition-colors cursor-pointer"
            >
              <Download size={12} />
              Export SVG
            </button>
          )}
          <PinToReportButton
            size="sm"
            disabled={!pathway}
            onCapture={handlePinToReport}
          />
          <button
            type="button"
            disabled={!pathway}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-borderMain bg-panel text-textMain hover:text-primary hover:border-primary disabled:opacity-40 font-semibold transition-colors cursor-pointer"
          >
            <Download size={12} />
            Export CSV
          </button>
          <Link
            href={multiplexHref}
            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-md bg-primary text-textInverse hover:bg-primary-dark font-semibold transition-colors"
            title="Open these Ligand & Receptor genes in Multiplex Gene Overlay"
          >
            Multiplex
            <ExternalLink size={11} />
          </Link>
        </div>
      </div>
      )}

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left/Center Visualization */}
        {subView === "tissue" ? (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-app">
            {/* Tissue Interaction Score Selector Bar */}
            <div className="bg-panel border-b border-borderLight px-4 py-2 flex flex-wrap items-center gap-3 text-xs shrink-0">
              <label className="flex items-center gap-2 font-semibold text-textMain">
                <span className="text-textMuted">
                  Tissue Interaction Score (LIANA):
                </span>
                {catalog.lianaLrs.length > 0 ? (
                  <select
                    value={activeTissueLr?.id || ""}
                    onChange={(e) => setSelectedTissueLrId(e.target.value)}
                    className="border border-borderMain rounded-md px-2.5 h-8 text-xs bg-panel text-textMain font-semibold outline-none focus:border-borderDark cursor-pointer"
                  >
                    {catalog.lianaLrs.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.ligand} → {item.receptor}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-textMuted font-normal">
                    No LIANA spatial interaction scores (obs[&quot;LR_*&quot;])
                    in this dataset
                  </span>
                )}
              </label>
              <span className="text-[11px] text-textMuted ml-auto">
                Compare interaction score across samples from each condition ·
                Use <strong>+ Sample</strong> on either side to split views
              </span>
              <PinToReportButton
                size="sm"
                disabled={!activeTissueLr}
                onCapture={handlePinToReport}
              />
            </div>

            {!activeTissueLr ? (
              <div className="flex-1 flex items-center justify-center p-8 text-xs text-textMuted">
                This dataset does not contain precomputed LIANA spatial
                interaction scores (<code>obs[&quot;LR_*&quot;]</code>) to
                overlay on tissue.
              </div>
            ) : (
              <div
                ref={tissueGridRef}
                className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-3 p-3 min-h-0 overflow-hidden"
              >
                {/* LEFT CONDITION COLUMN (Test) */}
                <div className="flex flex-col min-h-0 rounded-lg border border-borderLight bg-panel overflow-hidden shadow-sm">
                  <div className="bg-app border-b border-borderLight px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: TEST_COLOR_HEX }}
                      />
                      <span className="text-xs font-bold text-textMain truncate">
                        {activeCompObj?.test || "Test"}
                      </span>
                      <span className="text-[10px] text-textMuted">
                        ({testTissuePanels.length}{" "}
                        {testTissuePanels.length === 1 ? "view" : "views"})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={
                        testTissuePanels.length >= 4 || testSamples.length === 0
                      }
                      onClick={() => {
                        const unused = testSamples.find(
                          (s) =>
                            !testTissuePanels.includes(
                              `${s.slideId}::${s.sampleId}`,
                            ),
                        );
                        const nextKey = unused
                          ? `${unused.slideId}::${unused.sampleId}`
                          : testSamples[0]
                            ? `${testSamples[0].slideId}::${testSamples[0].sampleId}`
                            : "All::All";
                        setTestTissuePanels((prev) => [...prev, nextKey]);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-primary/40 bg-primary-light text-primary-dark hover:bg-primary hover:text-textInverse disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-bold transition-colors cursor-pointer"
                      title={`Add another ${activeCompObj?.test || "Test"} sample view`}
                    >
                      <Plus size={12} />
                      Sample
                    </button>
                  </div>

                  <div
                    className={`flex-1 min-h-0 grid gap-2 p-2 bg-app/50 ${
                      testTissuePanels.length === 1
                        ? "grid-cols-1"
                        : testTissuePanels.length === 2
                          ? "grid-cols-1 grid-rows-2"
                          : "grid-cols-2 grid-rows-2"
                    }`}
                  >
                    {testTissuePanels.map((panelKey, idx) => {
                      const [pSlide, pSample] = panelKey.split("::");
                      return (
                        <div
                          key={`test_${idx}`}
                          className="flex flex-col min-h-0 rounded-md border border-borderLight bg-panel overflow-hidden"
                        >
                          <div className="bg-app/80 border-b border-borderLight px-2 py-1 flex items-center justify-between gap-2 shrink-0">
                            <select
                              value={panelKey}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTestTissuePanels((prev) =>
                                  prev.map((k, i) => (i === idx ? val : k)),
                                );
                              }}
                              className="flex-1 min-w-0 border border-borderMain rounded px-1.5 h-6 text-[11px] bg-panel text-textMain font-semibold outline-none focus:border-primary cursor-pointer"
                            >
                              {testSamples.map((s) => (
                                <option
                                  key={`${s.slideId}::${s.sampleId}`}
                                  value={`${s.slideId}::${s.sampleId}`}
                                >
                                  {s.slideId} · {s.sampleId} (
                                  {s.cells.toLocaleString()} cells)
                                </option>
                              ))}
                            </select>
                            {testTissuePanels.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTestTissuePanels((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-0.5 rounded text-textMuted hover:text-danger hover:bg-danger-light/50 transition-colors cursor-pointer shrink-0"
                                title="Remove this sample view"
                                aria-label="Remove sample view"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                          <div
                            className="flex-1 min-h-0"
                            data-report-panel-label={`${activeCompObj?.test || "Test"}: ${pSample || pSlide}`}
                          >
                            <SpatialMapCanvas
                              dataUrl={dataUrl}
                              configB64={configB64}
                              slide={pSlide || "All"}
                              sample={pSample || "All"}
                              categoryCol={catalog.celltypeCol || ""}
                              viewMode="Spatial"
                              feature={{
                                type: "obs",
                                name: `LR_${activeTissueLr.id}`,
                                label: `${activeTissueLr.ligand} → ${activeTissueLr.receptor}`,
                              }}
                              title={`${activeTissueLr.ligand} → ${activeTissueLr.receptor}`}
                              compact={true}
                              defaultColormap={0}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* RIGHT CONDITION COLUMN (Reference) */}
                <div className="flex flex-col min-h-0 rounded-lg border border-borderLight bg-panel overflow-hidden shadow-sm">
                  <div className="bg-app border-b border-borderLight px-3 py-2 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: REF_COLOR_HEX }}
                      />
                      <span className="text-xs font-bold text-textMain truncate">
                        {activeCompObj?.reference || "Control"}
                      </span>
                      <span className="text-[10px] text-textMuted">
                        ({refTissuePanels.length}{" "}
                        {refTissuePanels.length === 1 ? "view" : "views"})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={
                        refTissuePanels.length >= 4 || refSamples.length === 0
                      }
                      onClick={() => {
                        const unused = refSamples.find(
                          (s) =>
                            !refTissuePanels.includes(
                              `${s.slideId}::${s.sampleId}`,
                            ),
                        );
                        const nextKey = unused
                          ? `${unused.slideId}::${unused.sampleId}`
                          : refSamples[0]
                            ? `${refSamples[0].slideId}::${refSamples[0].sampleId}`
                            : "All::All";
                        setRefTissuePanels((prev) => [...prev, nextKey]);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-primary/40 bg-primary-light text-primary-dark hover:bg-primary hover:text-textInverse disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-bold transition-colors cursor-pointer"
                      title={`Add another ${activeCompObj?.reference || "Control"} sample view`}
                    >
                      <Plus size={12} />
                      Sample
                    </button>
                  </div>

                  <div
                    className={`flex-1 min-h-0 grid gap-2 p-2 bg-app/50 ${
                      refTissuePanels.length === 1
                        ? "grid-cols-1"
                        : refTissuePanels.length === 2
                          ? "grid-cols-1 grid-rows-2"
                          : "grid-cols-2 grid-rows-2"
                    }`}
                  >
                    {refTissuePanels.map((panelKey, idx) => {
                      const [pSlide, pSample] = panelKey.split("::");
                      return (
                        <div
                          key={`ref_${idx}`}
                          className="flex flex-col min-h-0 rounded-md border border-borderLight bg-panel overflow-hidden"
                        >
                          <div className="bg-app/80 border-b border-borderLight px-2 py-1 flex items-center justify-between gap-2 shrink-0">
                            <select
                              value={panelKey}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRefTissuePanels((prev) =>
                                  prev.map((k, i) => (i === idx ? val : k)),
                                );
                              }}
                              className="flex-1 min-w-0 border border-borderMain rounded px-1.5 h-6 text-[11px] bg-panel text-textMain font-semibold outline-none focus:border-primary cursor-pointer"
                            >
                              {refSamples.map((s) => (
                                <option
                                  key={`${s.slideId}::${s.sampleId}`}
                                  value={`${s.slideId}::${s.sampleId}`}
                                >
                                  {s.slideId} · {s.sampleId} (
                                  {s.cells.toLocaleString()} cells)
                                </option>
                              ))}
                            </select>
                            {refTissuePanels.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRefTissuePanels((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-0.5 rounded text-textMuted hover:text-danger hover:bg-danger-light/50 transition-colors cursor-pointer shrink-0"
                                title="Remove this sample view"
                                aria-label="Remove sample view"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                          <div
                            className="flex-1 min-h-0"
                            data-report-panel-label={`${activeCompObj?.reference || "Control"}: ${pSample || pSlide}`}
                          >
                            <SpatialMapCanvas
                              dataUrl={dataUrl}
                              configB64={configB64}
                              slide={pSlide || "All"}
                              sample={pSample || "All"}
                              categoryCol={catalog.celltypeCol || ""}
                              viewMode="Spatial"
                              feature={{
                                type: "obs",
                                name: `LR_${activeTissueLr.id}`,
                                label: `${activeTissueLr.ligand} → ${activeTissueLr.receptor}`,
                              }}
                              title={`${activeTissueLr.ligand} → ${activeTissueLr.receptor}`}
                              compact={true}
                              defaultColormap={0}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : subView === "3d" ? (
          <div
            className="spatial-3d-root relative flex-1 min-w-0 min-h-[460px] bg-[#0b0e14] overflow-hidden select-none"
            data-no-preserve-buffer
          >
            <div
              ref={canvasHostRef}
              className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
              data-no-preserve-buffer
            />

            {/* Center vertical pane divider */}
            <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-white/15 z-10" />

            {/* Left & Right Pane Headers */}
            {pathway && (
              <>
                <div className="pointer-events-none absolute top-3 left-4 z-10 flex items-center gap-2 rounded-full bg-[#131722]/90 border border-white/15 px-3 py-1 text-xs text-white shadow">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: TEST_COLOR_HEX }}
                  />
                  <strong>{pathway.comparison.test}</strong>
                  <span className="text-[10px] text-slate-300">
                    ({testSampleKey === "All::All" ? "All samples" : testSampleKey.replace("::", " · ")})
                  </span>
                </div>
                <div className="pointer-events-none absolute top-3 left-[calc(50%+16px)] z-10 flex items-center gap-2 rounded-full bg-[#131722]/90 border border-white/15 px-3 py-1 text-xs text-white shadow">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: REF_COLOR_HEX }}
                  />
                  <strong>{pathway.comparison.reference}</strong>
                  <span className="text-[10px] text-slate-300">
                    ({refSampleKey === "All::All" ? "All samples" : refSampleKey.replace("::", " · ")})
                  </span>
                </div>
              </>
            )}

            {/* Projected 3D Gene Labels in both panes */}
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              {projectedLabels.map(
                (lbl) =>
                  lbl.visible && (
                    <div key={lbl.id} className="contents">
                      <div
                        style={{
                          transform: `translate3d(${lbl.leftX.toFixed(0)}px, ${lbl.leftY.toFixed(0)}px, 0) translate(-50%, 0)`,
                        }}
                        className="absolute top-0 left-0 px-1.5 py-0.5 rounded bg-[#0b0e14]/80 border border-white/10 text-[10px] text-slate-100 leading-tight text-center whitespace-nowrap"
                      >
                        <div className="font-semibold">{lbl.label}</div>
                        <div className="text-[9px] text-orange-300 font-mono">
                          {lbl.subLeft}
                        </div>
                      </div>
                      <div
                        style={{
                          transform: `translate3d(${lbl.rightX.toFixed(0)}px, ${lbl.rightY.toFixed(0)}px, 0) translate(-50%, 0)`,
                        }}
                        className="absolute top-0 left-0 px-1.5 py-0.5 rounded bg-[#0b0e14]/80 border border-white/10 text-[10px] text-slate-100 leading-tight text-center whitespace-nowrap"
                      >
                        <div className="font-semibold">{lbl.label}</div>
                        <div className="text-[9px] text-sky-300 font-mono">
                          {lbl.subRight}
                        </div>
                      </div>
                    </div>
                  ),
              )}
            </div>

            {/* Bottom interaction hint */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 text-[11px] text-slate-200 bg-[#131722]/85 px-3 py-1 rounded-full border border-white/15">
              Drag to rotate both sides together ·{" "}
              <span className="text-pink-300 font-semibold">Click any node</span>{" "}
              for per-slide &amp; sample pure RNA
            </div>

            {pathwayLoading && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0e14]/70 backdrop-blur-sm">
                <div className="flex items-center gap-2 rounded-xl bg-[#131722] border border-white/15 px-4 py-2.5 text-xs text-slate-200">
                  <Loader2 size={15} className="animate-spin text-pink-400" />
                  Building 3D Signalling pathway &amp; slicing pure RNA…
                </div>
              </div>
            )}

            {pathwayError && !pathwayLoading && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0e14]/85 p-6">
                <div className="max-w-md rounded-xl bg-[#131722] border border-red-400/30 p-4 text-xs text-red-200">
                  <div className="font-bold text-red-300 mb-1">
                    Could not load signalling pathway
                  </div>
                  <div>{pathwayError}</div>
                </div>
              </div>
            )}
          </div>
        ) : pathway ? (
          <PathwayDiagram2D
            pathway={pathway}
            metricMode={metricMode}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            senderColor={senderColor}
            receiverColor={receiverColor}
            svgContainerRef={diagramContainerRef}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs text-textMuted gap-2">
            <Loader2 size={15} className="animate-spin text-primary" />
            Loading pathway diagram…
          </div>
        )}

        {/* Docked Right Inspector: Pathway Summary + Per-Slide/Sample Pure RNA */}
        {subView !== "tissue" && pathway && (
          <aside className="w-72 shrink-0 bg-panel border-l border-borderLight flex flex-col min-h-0 overflow-hidden">
            <NodeRnaInspector
              pathway={pathway}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
