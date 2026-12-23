"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ChevronDown,
  CircleHelp,
  Clock,
  Compass,
  Dna,
  Download,
  FolderOpen,
  GitBranch,
  GitCompareArrows,
  Home,
  Layers,
  Network,
  Orbit,
  Palette,
  PanelLeft,
  PieChart,
  RefreshCw,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { APP_MODE, PROJECT_TITLE } from "../../config/config";
import { useCohorts } from "../../providers/cohortContext";
import { useSelections } from "../../providers/selectionContext";
import { useReport } from "../../providers/reportContext";
import { LOGO_CAT_PATH } from "../landing/catSilhouettePath";
import {
  formatRelativeTime,
  getRecentDatasets,
} from "../../utils/recentDatasets";
import SlidingPillGroup from "../ui/SlidingPillGroup";
import TabHeader from "../ui/TabHeader";
import InfoModal from "../ui/InfoModal";
import { tabInfo } from "../../constants/infoHelper";

const ROUTE_INFO_MAP = {
  "/interactive": tabInfo.interactive,
  "/qc": tabInfo.qc,
  "/annotation": tabInfo.annotation,
  "/composition": tabInfo.composition,
  "/multiplex": tabInfo.multiplex,
  "/de-analysis": tabInfo.deAnalysis,
  "/signatures": tabInfo.signatures,
  "/tf": tabInfo.tf,
  "/stats": tabInfo.stats,
  "/ccc": tabInfo.ccc,
  "/spatial-ccc": tabInfo.spatialCcc,
  "/conditions-causal": tabInfo.causal,
  "/compare": tabInfo.compare,
  "/conditions-de": tabInfo.conditionsDe,
  "/gsea": tabInfo.gsea,
  "/export": tabInfo.export,
  "/colors": tabInfo.colors,
};

const navGroups = [
  {
    id: "overview",
    title: "Overview",
    items: [
      {
        to: "/interactive",
        label: "Spatial Explorer",
        icon: Compass,
        description:
          "Explore tissue coordinates alongside UMAP embeddings, gene expression, and lasso selections.",
      },
      {
        to: "/qc",
        label: "Quality Control",
        icon: ShieldCheck,
        fullOnly: true,
        description:
          "Inspect pre-filter QC cutoffs, probe diagnostics, FOV maps, and live interactive thresholds.",
      },
    ],
  },
  {
    id: "cell-types",
    title: "Cell Types",
    items: [
      {
        to: "/annotation",
        label: "Annotation Flows",
        icon: GitBranch,
        description:
          "Compare clusterings and annotators via Sankey flows, agreement matrices, and a relabel sandbox.",
      },
      {
        to: "/composition",
        label: "Cell Composition",
        icon: PieChart,
        description:
          "Quantify cell-type proportions, counts, and differential abundance across samples or conditions.",
      },
    ],
  },
  {
    id: "expression",
    title: "Expression & Regulation",
    items: [
      {
        to: "/multiplex",
        label: "Multiplex Overlay",
        icon: Layers,
        description:
          "Co-localize up to 5 genes with additive RGB blending, contrast controls, and proximity stats.",
      },
      {
        to: "/de-analysis",
        label: "Marker Genes",
        icon: Dna,
        fullOnly: true,
        description:
          "Identify cluster marker genes with interactive volcano plots, tables, and expression violins.",
      },
      {
        to: "/signatures",
        label: "Gene Signatures",
        icon: Sparkles,
        fullOnly: true,
        description:
          "Map custom pathway signature scores and constituent gene expression across tissue and UMAP.",
      },
      {
        to: "/tf",
        label: "TF Activity",
        icon: Activity,
        fullOnly: true,
        description:
          "Explore DecoupleR transcription factor activity heatmaps, cluster bars, and spatial maps.",
      },
    ],
  },
  {
    id: "spatial-signaling",
    title: "Spatial & Signaling",
    items: [
      {
        to: "/stats",
        label: "Spatial Statistics",
        icon: Orbit,
        fullOnly: true,
        description:
          "Analyze neighborhood enrichment, Cross-PCF curves, cell morphometrics, and Moran's I.",
      },
      {
        to: "/ccc",
        matchPaths: ["/ccc", "/spatial-ccc", "/conditions-causal"],
        label: "Cell-Cell Signaling",
        icon: Network,
        fullOnly: true,
        description:
          "Explore CellPhoneDB networks, LIANA+ spatial colocalization, and Condition / 3D Causal Signalling.",
      },
    ],
  },
  {
    id: "comparisons",
    title: "Group Comparisons",
    items: [
      {
        to: "/compare",
        label: "Custom Cohorts & ROIs",
        icon: GitCompareArrows,
        description:
          "Compare saved cell cohorts or tissue ROIs side-by-side with exploratory differential expression.",
      },
      {
        to: "/conditions-de",
        label: "Condition DE",
        icon: Scale,
        fullOnly: true,
        description:
          "Compare pseudobulk differential expression across experimental conditions within cell types.",
      },
      {
        to: "/gsea",
        label: "Pathway Enrichment (GSEA)",
        icon: Workflow,
        fullOnly: true,
        description:
          "Browse precomputed pathway enrichment maps or run live preranked GSEA across gene sets.",
      },
    ],
  },
  {
    id: "workspace",
    title: "Workspace",
    dividerTop: true,
    items: [
      {
        to: "/export",
        label: "Export & Figures",
        icon: Download,
        description:
          "Filter cells by metadata or lasso selection to export tables and high-DPI spatial figures.",
      },
      {
        to: "/colors",
        label: "Color Palette",
        icon: Palette,
        description:
          "Customize and share consistent category color palettes across all plots and figure exports.",
      },
    ],
  },
];

function NavLink({
  to,
  matchPaths,
  icon: Icon,
  description,
  disabled = false,
  className,
  children,
}) {
  const pathname = usePathname();
  const basePath = to.split("?")[0];
  const isActive = matchPaths
    ? matchPaths.includes(pathname)
    : pathname === basePath;
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        className="flex items-center gap-2.5 w-full text-left pl-4 pr-3 py-2 text-sm text-textMuted opacity-50 cursor-not-allowed font-medium select-none"
      >
        {Icon && <Icon size={15} aria-hidden="true" className="shrink-0" />}
        <span className="truncate">{children}</span>
      </span>
    );
  }
  return (
    <Link
      href={to}
      aria-current={isActive ? "page" : undefined}
      className={`group ${className({ isActive })}`}
    >
      <span className="flex items-center gap-2.5">
        {Icon && (
          <Icon
            size={15}
            aria-hidden="true"
            className={`shrink-0 transition-colors ${
              isActive
                ? "text-accent"
                : "text-textMuted group-hover:text-accent"
            }`}
          />
        )}
        <span className="truncate">{children}</span>
      </span>
      {description && (
        <span
          className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
            isActive
              ? "grid-rows-[1fr] opacity-100 mt-1"
              : "grid-rows-[0fr] opacity-0 mt-0"
          }`}
        >
          <span className="overflow-hidden block pl-[25px] text-[11px] font-normal leading-snug text-textMuted">
            {description}
          </span>
        </span>
      )}
    </Link>
  );
}

export default function Layout({
  children,
  availableN,
  availableR,
  availableEmbeddings,
  selectedN,
  setSelectedN,
  selectedR,
  setSelectedR,
  selectedEmbedding,
  setSelectedEmbedding,
  handleRefresh,
  sidebarOpen,
  setSidebarOpen,
  needsUpdate,
  isReady = true,
  onOpenSettings,
  onCloseDataset,
  onOpenDatasetSwitcher,
  onQuickSwitchDataset,
}) {
  const isFullMode = APP_MODE === "full";
  const pathname = usePathname();
  const router = useRouter();
  const activeNavItem = navGroups
    .flatMap((group) => group.items)
    .find((item) =>
      item.matchPaths
        ? item.matchPaths.includes(pathname)
        : pathname === item.to.split("?")[0],
    );
  const activeTabInfo = ROUTE_INFO_MAP[pathname] || null;
  const isColorsPage = pathname === "/colors";
  const { cohorts, setIsDrawerOpen } = useCohorts();
  const { selections } = useSelections();
  const { pinnedFigures } = useReport();
  const [recentDatasets, setRecentDatasets] = useState([]);

  const savedSelIds = new Set(
    cohorts.map((c) => c.sourceSelectionId).filter(Boolean),
  );
  const unsavedLassoCount = selections.filter(
    (s) => !savedSelIds.has(s.id) && s.cellIds?.length > 0,
  ).length;

  // Keep the ?data=&config=... query on every internal link.
  const search = window.location.search;

  const navItemBase =
    "relative block w-full text-left pl-4 pr-3 py-2 text-sm font-medium transition-colors duration-150 before:content-[''] before:absolute before:left-0 before:inset-y-1 before:w-1 before:rounded-r before:bg-accent before:origin-center before:transition-[transform,opacity] before:duration-200 before:ease-[cubic-bezier(0.22,1,0.36,1)] ";
  const activeNav =
    navItemBase +
    "bg-accent-light text-accent-dark before:scale-y-100 before:opacity-100";
  const inactiveNav =
    navItemBase +
    "text-textMain hover:bg-borderLight before:scale-y-0 before:opacity-0 hover:before:scale-y-50 hover:before:opacity-40";
  const disabledNav =
    navItemBase +
    "text-textMuted opacity-55 cursor-not-allowed before:scale-y-0 before:opacity-0 flex justify-between items-center gap-2";

  const headerRef = useRef(null);
  const shortcutsRef = useRef(null);

  useEffect(() => {
    setRecentDatasets(getRecentDatasets());
  }, []);

  useEffect(() => {
    if (pathname && pathname !== "/colors") {
      try {
        sessionStorage.setItem("svk_prev_before_colors", pathname);
      } catch {
        // ignore storage errors
      }
    }
  }, [pathname]);

  const handleTogglePalette = () => {
    if (isColorsPage) {
      let prev = "/interactive";
      try {
        const stored = sessionStorage.getItem("svk_prev_before_colors");
        if (stored && stored !== "/colors") prev = stored;
      } catch {
        // ignore
      }
      router.push(`${prev}${search}`);
      return;
    }
    try {
      sessionStorage.setItem("svk_prev_before_colors", pathname);
    } catch {
      // ignore
    }
    router.push(`/colors${search}`);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 300);
    return () => clearTimeout(timer);
  }, [sidebarOpen]);

  // Close native <details> header popovers on outside pointerdown
  useEffect(() => {
    const onPointerDown = (event) => {
      headerRef.current
        ?.querySelectorAll("details.svk-popover[open]")
        .forEach((popover) => {
          if (!popover.contains(event.target)) popover.open = false;
        });
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  // Global keyboard shortcuts: H (focus mode / sidebar), C (cohorts), ? (help), Esc (close)
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "SELECT" ||
        tag === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.key === "Escape") {
        setIsDrawerOpen(false);
        headerRef.current
          ?.querySelectorAll("details.svk-popover[open]")
          .forEach((popover) => {
            popover.open = false;
          });
        return;
      }

      if (event.key === "h" || event.key === "H") {
        event.preventDefault();
        setSidebarOpen((prev) => !prev);
      } else if (event.key === "c" || event.key === "C") {
        event.preventDefault();
        setIsDrawerOpen((prev) => !prev);
      } else if (event.key === "?") {
        event.preventDefault();
        if (shortcutsRef.current) {
          shortcutsRef.current.open = !shortcutsRef.current.open;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSidebarOpen, setIsDrawerOpen]);

  return (
    <div className="flex flex-col h-screen bg-app overflow-x-clip">
      {/* Global Header: Brand + Dataset Switcher Top-Left, Ghost Utilities Top-Right */}
      <header
        ref={headerRef}
        className="bg-header px-3 py-2.5 flex items-center gap-3 text-textInverse shrink-0 border-b border-white/10 min-w-0"
      >
        <button
          type="button"
          onClick={() => setSidebarOpen((prev) => !prev)}
          aria-pressed={!sidebarOpen}
          aria-label={sidebarOpen ? "Hide sidebar (H)" : "Show sidebar (H)"}
          className="flex items-center justify-center w-9 h-9 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
          title={sidebarOpen ? "Hide Sidebar (H)" : "Show Sidebar (H)"}
        >
          <PanelLeft size={18} aria-hidden="true" />
        </button>

        {/* Brand Mark -> Returns to Workspace Hub */}
        <button
          type="button"
          onClick={onCloseDataset}
          title="Return to Spatial-VisKit Hub"
          className="inline-flex items-center gap-2 px-2 py-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <svg
            width="24"
            height="22"
            viewBox="0 0 156 138"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="74"
              y="8"
              width="74"
              height="112"
              rx="12"
              fill="rgba(236, 72, 153, 0.18)"
              stroke="rgba(255, 255, 255, 0.4)"
              strokeWidth="5"
            />
            <circle cx="98" cy="36" r="6" fill="#f472b6" />
            <circle cx="122" cy="44" r="5" fill="#fbbf24" />
            <circle cx="104" cy="64" r="6.5" fill="#ec4899" />
            <g transform="translate(2, 4) scale(0.95)">
              <path d={LOGO_CAT_PATH} fill="#f4f4f5" />
            </g>
          </svg>
          <span className="text-sm font-bold tracking-tight hidden sm:inline">
            Spatial-VisKit
          </span>
        </button>

        <span className="text-white/25 select-none" aria-hidden="true">
          /
        </span>

        {/* Dataset Switcher Dropdown */}
        <details className="svk-popover relative min-w-0">
          <summary className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 transition-colors cursor-pointer select-none max-w-[260px] sm:max-w-[340px]">
            <FolderOpen
              size={14}
              aria-hidden="true"
              className="text-pink-400 shrink-0"
            />
            <span className="text-xs sm:text-sm font-semibold truncate">
              {PROJECT_TITLE}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider shrink-0 ${
                isFullMode
                  ? "bg-pink-500/25 text-pink-200"
                  : "bg-white/15 text-zinc-200"
              }`}
            >
              {isFullMode ? "FULL" : "LITE"}
            </span>
            <ChevronDown
              size={13}
              aria-hidden="true"
              className="text-zinc-400 shrink-0 svk-chevron"
            />
          </summary>

          <div className="absolute left-0 mt-2 w-80 rounded-xl bg-panel text-textMain border border-borderMain shadow-xl overflow-hidden z-50">
            <div className="p-2 border-b border-borderLight flex flex-col gap-1">
              {onOpenDatasetSwitcher && (
                <button
                  type="button"
                  onClick={(e) => {
                    const details = e.currentTarget.closest("details");
                    if (details) details.open = false;
                    onOpenDatasetSwitcher();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-primary-dark bg-primary-light hover:bg-primary hover:text-textInverse transition-colors cursor-pointer"
                >
                  <FolderOpen size={14} aria-hidden="true" />
                  Open Another Dataset…
                </button>
              )}
              {onCloseDataset && (
                <button
                  type="button"
                  onClick={onCloseDataset}
                  className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold text-textMain hover:bg-app transition-colors cursor-pointer"
                >
                  <Home size={14} aria-hidden="true" className="text-textMuted" />
                  Back to Workspace Hub
                </button>
              )}
            </div>

            {recentDatasets.length > 0 && (
              <div className="p-2 max-h-60 overflow-y-auto">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-textMuted">
                  Recent Datasets
                </div>
                {recentDatasets.map((item) => (
                  <button
                    key={`${item.mode}-${item.url}`}
                    type="button"
                    onClick={(e) => {
                      const details = e.currentTarget.closest("details");
                      if (details) details.open = false;
                      onQuickSwitchDataset?.(
                        item.url,
                        item.mode,
                        item.title,
                        `quick-${item.url}`,
                        item.source || "remote",
                      );
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-app transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-textMain truncate flex items-center gap-1.5">
                        <Clock
                          size={11}
                          aria-hidden="true"
                          className="text-textMuted shrink-0"
                        />
                        <span className="truncate">{item.title}</span>
                      </div>
                      <div className="text-[10px] text-textMuted truncate font-mono mt-0.5">
                        {formatRelativeTime(item.lastOpenedAt)}
                      </div>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-borderLight text-[9px] font-bold uppercase text-textMain shrink-0">
                      {item.mode}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </details>

        {/* Top-Right Ghost Utility Cluster */}
        <div className="ml-auto flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!isReady}
            onClick={() => setIsDrawerOpen(true)}
            className={`text-xs font-semibold px-2.5 h-8 rounded-md border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 tabular-nums whitespace-nowrap shrink-0 ${
              unsavedLassoCount > 0
                ? "bg-warning text-textInverse border-warning-dark shadow-sm"
                : "border-white/15 hover:bg-white/10 text-zinc-200 hover:text-white"
            }`}
            title="Manage saved cohorts and lasso ROIs (C)"
          >
            <Layers size={14} aria-hidden="true" />
            <span>
              Cohorts ({cohorts.length})
              {unsavedLassoCount > 0 ? ` • +${unsavedLassoCount} Lasso` : ""}
            </span>
          </button>

          {onOpenSettings && (
            <button
              type="button"
              disabled={!isReady}
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 px-2.5 h-8 rounded-md border border-white/15 hover:bg-white/10 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
              title="Dataset Settings"
              aria-label="Dataset Settings"
            >
              <Settings size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          )}

          <details ref={shortcutsRef} className="svk-popover relative">
            <summary
              className="flex items-center justify-center w-9 h-9 rounded-md border border-white/15 hover:bg-white/10 transition-colors cursor-pointer text-zinc-200 hover:text-white"
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <CircleHelp size={16} aria-hidden="true" />
            </summary>
            <div className="absolute right-0 mt-2 w-64 rounded-lg bg-panel text-textMain border border-borderMain shadow-xl p-3.5 z-50 text-left font-normal">
              <div className="text-xs font-bold uppercase tracking-wider text-textMuted mb-2.5 pb-1.5 border-b border-borderLight">
                Keyboard Shortcuts
              </div>
              <dl className="flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-textMain">Toggle sidebar / focus mode</dt>
                  <dd className="px-1.5 py-0.5 rounded bg-app border border-borderMain font-mono text-[11px] font-semibold text-textMain">
                    H
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-textMain">Open / close Cohorts</dt>
                  <dd className="px-1.5 py-0.5 rounded bg-app border border-borderMain font-mono text-[11px] font-semibold text-textMain">
                    C
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-textMain">Keyboard shortcuts</dt>
                  <dd className="px-1.5 py-0.5 rounded bg-app border border-borderMain font-mono text-[11px] font-semibold text-textMain">
                    ?
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-textMain">
                    Close drawers &amp; popovers
                  </dt>
                  <dd className="px-1.5 py-0.5 rounded bg-app border border-borderMain font-mono text-[11px] font-semibold text-textMain">
                    Esc
                  </dd>
                </div>
              </dl>
            </div>
          </details>
        </div>
      </header>

      <main className="flex-1 overflow-hidden flex">
        {/* Left Sidebar: Strictly Module Navigation */}
        <aside
          aria-hidden={!sidebarOpen}
          inert={!sidebarOpen}
          className={`bg-sidebar border-r border-borderMain flex flex-col overflow-hidden will-change-[width] transition-[width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 ${
            sidebarOpen ? "w-64" : "w-0 border-r-0"
          }`}
        >
          <div
            className={`w-64 min-w-[16rem] [contain:layout_style] flex-1 overflow-y-auto flex flex-col py-3 gap-3.5 transition-[transform,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              sidebarOpen
                ? "translate-x-0 opacity-100"
                : "-translate-x-4 opacity-0"
            }`}
          >
            {navGroups.map((group) => (
              <div
                key={group.id}
                className={
                  group.dividerTop
                    ? "pt-3 border-t border-borderMain"
                    : undefined
                }
              >
                <h3 className="px-4 text-[10px] font-extrabold text-textMuted uppercase tracking-wider mb-1">
                  {group.title}
                </h3>
                <nav className="flex flex-col" aria-label={group.title}>
                  {group.items.map((link) => {
                    const ItemIcon = link.icon;
                    if (link.fullOnly && !isFullMode) {
                      return (
                        <div
                          key={link.to}
                          className={disabledNav}
                          title="Requires scSpatial-Kit Full Mode"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {ItemIcon && (
                              <ItemIcon
                                size={15}
                                aria-hidden="true"
                                className="shrink-0"
                              />
                            )}
                            <span className="truncate">{link.label}</span>
                          </span>
                          <span className="text-[9px] bg-borderMain text-textMain px-1.5 py-0.5 rounded font-bold tracking-wide shrink-0">
                            FULL
                          </span>
                        </div>
                      );
                    }
                    return (
                      <NavLink
                        key={link.to}
                        to={`${link.to}${search}`}
                        matchPaths={link.matchPaths}
                        icon={ItemIcon}
                        description={link.description}
                        disabled={!isReady}
                        className={({ isActive }) =>
                          isActive ? activeNav : inactiveNav
                        }
                      >
                        <span className="flex items-center justify-between gap-2 w-full min-w-0">
                          <span className="truncate">{link.label}</span>
                          {link.to === "/export" && pinnedFigures.length > 0 && (
                            <span
                              className="px-1.5 py-0.5 rounded-full bg-primary text-textInverse text-[10px] font-bold leading-none tabular-nums shrink-0"
                              title={`${pinnedFigures.length} pinned figure${pinnedFigures.length === 1 ? "" : "s"} ready for PDF report`}
                            >
                              {pinnedFigures.length}
                            </span>
                          )}
                        </span>
                      </NavLink>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        </aside>

        {/* Main Workspace Column: Compact Plot Controls Strip + Active View */}
        <div className="flex-1 min-w-0 bg-app overflow-hidden flex flex-col">
          {isReady && (
            <div className="bg-panel border-b border-borderMain px-4 py-2 flex flex-wrap items-center gap-3 shrink-0 text-xs">
              {isFullMode && availableN.length > 0 && (
                <div className="inline-flex items-center gap-1.5 font-semibold text-textMuted">
                  <span>Neighbours (n)</span>
                  {availableN.length === 1 ? (
                    <span
                      className="px-2.5 h-7 inline-flex items-center rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted tabular-nums select-none"
                      title="Only one neighbours value available"
                    >
                      {availableN[0]}
                    </span>
                  ) : availableN.length <= 8 ? (
                    <SlidingPillGroup
                      value={String(selectedN)}
                      className="inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-7"
                      pillClassName="rounded bg-panel shadow-sm ring-1 ring-black/[0.08]"
                      role="group"
                      aria-label="Neighbours (n)"
                    >
                      {availableN.map((val) => {
                        const active = String(selectedN) === String(val);
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedN(String(val))}
                            className={`relative z-10 px-2 h-full rounded text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                              active
                                ? "text-ink"
                                : "text-textMuted hover:text-textMain"
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </SlidingPillGroup>
                  ) : (
                    <select
                      value={selectedN}
                      onChange={(e) => setSelectedN(e.target.value)}
                      className="rounded-md border border-borderMain bg-app px-2 py-1 text-xs font-semibold text-textMain focus:outline-none focus:border-borderDark cursor-pointer tabular-nums"
                    >
                      {availableN.map((val) => (
                        <option key={val} value={val}>
                          {val}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {isFullMode && availableR.length > 0 && (
                <div className="inline-flex items-center gap-1.5 font-semibold text-textMuted">
                  <span>Resolution (r)</span>
                  {availableR.length === 1 ? (
                    <span
                      className="px-2.5 h-7 inline-flex items-center rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted tabular-nums select-none"
                      title="Only one resolution value available"
                    >
                      {availableR[0]}
                    </span>
                  ) : availableR.length <= 8 ? (
                    <SlidingPillGroup
                      value={String(selectedR)}
                      className="inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-7"
                      pillClassName="rounded bg-panel shadow-sm ring-1 ring-black/[0.08]"
                      role="group"
                      aria-label="Resolution (r)"
                    >
                      {availableR.map((val) => {
                        const active = String(selectedR) === String(val);
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedR(String(val))}
                            className={`relative z-10 px-2 h-full rounded text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                              active
                                ? "text-ink"
                                : "text-textMuted hover:text-textMain"
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </SlidingPillGroup>
                  ) : (
                    <select
                      value={selectedR}
                      onChange={(e) => setSelectedR(e.target.value)}
                      className="rounded-md border border-borderMain bg-app px-2 py-1 text-xs font-semibold text-textMain focus:outline-none focus:border-borderDark cursor-pointer tabular-nums"
                    >
                      {availableR.map((val) => (
                        <option key={val} value={val}>
                          {val}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {availableEmbeddings.length > 0 && (
                <div className="inline-flex items-center gap-1.5 font-semibold text-textMuted">
                  <span>Embedding</span>
                  {availableEmbeddings.length === 1 ? (
                    <span
                      className="px-2.5 h-7 inline-flex items-center rounded-md border border-borderLight bg-app text-xs font-semibold text-textMuted select-none"
                      title="Only one embedding available"
                    >
                      {availableEmbeddings[0]}
                    </span>
                  ) : availableEmbeddings.length <= 4 ? (
                    <SlidingPillGroup
                      value={selectedEmbedding}
                      className="inline-flex items-center rounded-md border border-borderMain bg-track p-0.5 h-7"
                      pillClassName="rounded bg-panel shadow-sm ring-1 ring-black/[0.08]"
                      role="group"
                      aria-label="Embedding"
                    >
                      {availableEmbeddings.map((val) => {
                        const active = selectedEmbedding === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedEmbedding(val)}
                            className={`relative z-10 px-2 h-full rounded text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? "text-ink"
                                : "text-textMuted hover:text-textMain"
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </SlidingPillGroup>
                  ) : (
                    <select
                      value={selectedEmbedding}
                      onChange={(e) => setSelectedEmbedding(e.target.value)}
                      className="rounded-md border border-borderMain bg-app px-2 py-1 text-xs font-semibold text-textMain focus:outline-none focus:border-borderDark cursor-pointer"
                    >
                      {availableEmbeddings.map((val) => (
                        <option key={val} value={val}>
                          {val}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleTogglePalette}
                aria-pressed={isColorsPage}
                title={
                  isColorsPage
                    ? "Return to previous view"
                    : "Edit colors for active category"
                }
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md border font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isColorsPage
                    ? "bg-ink text-white border-ink shadow-sm"
                    : "border-borderMain bg-app hover:border-borderDark hover:bg-panel text-textMain"
                }`}
              >
                <Palette size={13} aria-hidden="true" />
                <span>{isColorsPage ? "Palette (Back)" : "Palette"}</span>
              </button>

              <div className="ml-auto flex items-center gap-2 shrink-0">
                {needsUpdate && (
                  <span className="text-[11px] font-bold text-warning-dark hidden sm:inline whitespace-nowrap">
                    Unapplied plot settings
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={!needsUpdate}
                  className={`inline-flex items-center gap-1.5 px-3 h-7 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    needsUpdate
                      ? "bg-warning hover:bg-warning-dark text-textInverse shadow-sm cursor-pointer"
                      : "bg-app text-textMuted border border-borderLight cursor-not-allowed opacity-60"
                  }`}
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  Apply
                </button>
              </div>
            </div>
          )}

          {activeNavItem && (
            <div className="bg-panel border-b border-borderLight px-5 h-11 flex items-center shrink-0">
              <TabHeader
                icon={activeNavItem.icon}
                title={activeNavItem.label}
                className="w-full"
                right={
                  activeTabInfo ? (
                    <InfoModal
                      title={activeTabInfo.title}
                      content={activeTabInfo.content}
                    />
                  ) : null
                }
              />
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
        </div>
      </main>
    </div>
  );
}
