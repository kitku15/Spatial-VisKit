"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, Layers, LogOut, PanelLeft, Settings } from "lucide-react";
import { APP_MODE, PROJECT_TITLE } from "../../config/config";
import { useCohorts } from "../../providers/cohortContext";
import { useSelections } from "../../providers/selectionContext";

const exploreLinks = [
  {
    to: "/interactive",
    label: "Interactive Explorer",
  },
  { to: "/compare", label: "Cohort & ROI Compare" },
  { to: "/annotation", label: "Cell Type Annotation" },
  {
    to: "/composition",
    label: "Composition Analysis",
  },
  { to: "/multiplex", label: "Multiplex Overlay" },
  { to: "/export", label: "Data Export & Filtering" },
];

const analysisLinks = [
  { to: "/qc", label: "Quality Control" },
  { to: "/stats", label: "Spatial Statistics" },
  {
    to: "/tf",
    label: "Transcription Factor Enrichment",
  },
  {
    to: "/signatures",
    label: "Gene Signature Scoring",
  },
  { to: "/ccc", label: "Cell-Cell Communication" },
  { to: "/spatial-ccc", label: "Spatial CCC" },
  {
    to: "/de-analysis",
    label: "Cell Type DE Analysis",
  },
  {
    to: "/conditions-de",
    label: "Conditions DE Analysis",
  },
  { to: "/gsea", label: "GSEA" },
  {
    to: "/conditions-causal",
    label: "Conditions CCC",
  },
];

// Drop-in replacement for react-router's NavLink (className receives isActive).
function NavLink({ to, className, children }) {
  const pathname = usePathname();
  const isActive = pathname === to.split("?")[0];
  return (
    <Link
      href={to}
      aria-current={isActive ? "page" : undefined}
      className={className({ isActive })}
    >
      {children}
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
  selectedEmbedding,
  setSelectedEmbedding,
  setSelectedR,
  handleRefresh,
  sidebarOpen,
  setSidebarOpen,
  needsUpdate,
  onOpenSettings,
  onCloseDataset,
}) {
  const isFullMode = APP_MODE === "full";
  const { cohorts, setIsDrawerOpen } = useCohorts();
  const { selections } = useSelections();
  const savedSelIds = new Set(
    cohorts.map((c) => c.sourceSelectionId).filter(Boolean),
  );
  const unsavedLassoCount = selections.filter(
    (s) => !savedSelIds.has(s.id) && s.cellIds?.length > 0,
  ).length;
  // Keep the ?data=&config=... query on every internal link.
  const search = window.location.search;

  const navItemBase =
    "block w-full text-left px-4 py-2 text-sm transition-colors border-l-4 ";
  const activeNav =
    navItemBase + "bg-primary-light text-primary-dark border-primary font-bold";
  const inactiveNav =
    navItemBase +
    "text-textMain border-transparent hover:bg-borderLight hover:border-borderMain font-medium";
  const disabledNav =
    navItemBase +
    "text-textMuted border-transparent opacity-50 cursor-not-allowed font-medium flex justify-between items-center";

  const headerRef = useRef(null);
  const shortcutsRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 250);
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
    <div className="flex flex-col h-screen bg-app">
      <header
        ref={headerRef}
        className="bg-header text-3xl p-3 flex items-center gap-4 text-textInverse font-semibold shrink-0"
      >
        <button
          type="button"
          onClick={() => setSidebarOpen((prev) => !prev)}
          aria-pressed={!sidebarOpen}
          aria-label={sidebarOpen ? "Hide sidebar (H)" : "Show sidebar (H)"}
          className="flex items-center justify-center w-10 h-10 rounded hover:bg-primary transition-colors cursor-pointer"
          title={sidebarOpen ? "Hide Sidebar (H)" : "Show Sidebar (H)"}
        >
          <PanelLeft size={20} aria-hidden="true" />
        </button>
        <span>{PROJECT_TITLE}</span>
        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className={`text-sm font-bold px-3 py-1.5 rounded border transition-colors cursor-pointer flex items-center gap-2 tabular-nums ${
              unsavedLassoCount > 0
                ? "bg-warning text-textInverse border-warning-dark shadow-sm"
                : "bg-primary/90 hover:bg-primary text-textInverse border-white/25"
            }`}
            title="Manage saved cohorts and lasso ROIs (C)"
          >
            <Layers size={15} aria-hidden="true" />
            <span>
              Cohorts ({cohorts.length})
              {unsavedLassoCount > 0 ? ` • +${unsavedLassoCount} Lasso` : ""}
            </span>
          </button>
          {!isFullMode && (
            <span className="text-sm font-bold bg-primary px-3 py-1 rounded">
              Lite Mode
            </span>
          )}
          <div className="h-5 w-px bg-white/20 mx-0.5" aria-hidden="true" />
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 px-2.5 h-9 rounded border border-white/20 hover:bg-white/15 transition-colors cursor-pointer text-xs font-semibold text-textInverse"
              title="Dataset Settings"
              aria-label="Dataset Settings"
            >
              <Settings size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          )}
          {onCloseDataset && (
            <button
              type="button"
              onClick={onCloseDataset}
              className="flex items-center gap-1.5 px-2.5 h-9 rounded border border-white/20 hover:bg-danger hover:border-danger transition-colors cursor-pointer text-xs font-semibold text-textInverse"
              title="Close current dataset and return to dataset picker"
              aria-label="Switch Dataset"
            >
              <LogOut size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Switch Dataset</span>
            </button>
          )}
          <details ref={shortcutsRef} className="svk-popover relative">
            <summary
              className="flex items-center justify-center w-9 h-9 rounded border border-white/20 hover:bg-white/15 transition-colors cursor-pointer text-textInverse"
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <CircleHelp size={18} aria-hidden="true" />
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
        <aside
          className={`bg-sidebar border-r border-borderMain flex flex-col transition-all duration-200 shrink-0 ${
            sidebarOpen ? "w-72" : "w-0 overflow-hidden border-none"
          }`}
        >
          <div className="p-4 bg-borderLight flex justify-center border-b border-borderMain shrink-0">
            <img
              src="/logo_hor.svg"
              alt="Project Logo"
              className="h-10 w-auto"
            />
          </div>

          <div className="flex-1 overflow-y-auto flex flex-col py-2">
            <div className="mb-4">
              <h3 className="px-4 text-xs font-extrabold text-textMuted uppercase tracking-wider mb-2">
                Explore
              </h3>
              <nav className="flex flex-col">
                {exploreLinks.map((link) => (
                  <NavLink
                    key={link.to}
                    to={`${link.to}${search}`}
                    className={({ isActive }) =>
                      isActive ? activeNav : inactiveNav
                    }
                  >
                    {link.label}
                  </NavLink>
                ))}
              </nav>
            </div>

            <div className="mb-4">
              <h3 className="px-4 text-xs font-extrabold text-textMuted uppercase tracking-wider mb-2">
                Analysis Outputs
              </h3>
              <nav className="flex flex-col">
                {analysisLinks.map((link) => {
                  if (!isFullMode) {
                    return (
                      <div
                        key={link.to}
                        className={disabledNav}
                        title="Available in Full mode"
                      >
                        {link.label}
                        <span className="text-[10px] bg-borderMain text-textInverse px-1.5 py-0.5 rounded font-bold tracking-wide">
                          LOCKED
                        </span>
                      </div>
                    );
                  }
                  return (
                    <NavLink
                      key={link.to}
                      to={`${link.to}${search}`}
                      className={({ isActive }) =>
                        isActive ? activeNav : inactiveNav
                      }
                    >
                      {link.label}
                    </NavLink>
                  );
                })}
              </nav>
            </div>

            <div className="mx-4 border-t border-borderMain my-2"></div>

            <div className="p-4 pt-2">
              <h3 className="text-xs font-extrabold text-textMuted uppercase tracking-wider mb-4">
                Plot Settings
              </h3>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-semibold text-textMain">
                    Colors
                  </label>
                  <NavLink
                    to={`/colors${search}`}
                    className={({ isActive }) =>
                      isActive
                        ? "bg-primary-light text-primary-dark border border-primary px-3 py-2 rounded text-sm font-bold text-center shadow-sm"
                        : "bg-panel text-textMain border border-borderMain hover:border-primary hover:text-primary px-3 py-2 rounded text-sm font-semibold text-center shadow-sm transition-colors"
                    }
                  >
                    Edit Color Palette
                  </NavLink>
                </div>

                {isFullMode && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-semibold text-textMain">
                      Neighbours (n)
                    </label>
                    <div className="bg-panel border border-borderMain rounded p-2 flex flex-col gap-1 shadow-sm">
                      {availableN.length === 0 && (
                        <span className="text-xs text-textMuted">
                          Scanning...
                        </span>
                      )}
                      {availableN.map((val) => (
                        <label
                          key={val}
                          className="flex items-center text-sm text-textMain cursor-pointer hover:text-primary transition-colors"
                        >
                          <input
                            type="radio"
                            name="n_val"
                            value={val}
                            checked={selectedN === String(val)}
                            onChange={(e) => setSelectedN(e.target.value)}
                            className="mr-2 accent-primary cursor-pointer"
                          />
                          {val}
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {isFullMode && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-semibold text-textMain">
                      Resolution (r)
                    </label>
                    <div className="bg-panel border border-borderMain rounded p-2 flex flex-col gap-1 shadow-sm">
                      {availableR.length === 0 && (
                        <span className="text-xs text-textMuted">
                          Scanning...
                        </span>
                      )}
                      {availableR.map((val) => (
                        <label
                          key={val}
                          className="flex items-center text-sm text-textMain cursor-pointer hover:text-primary transition-colors"
                        >
                          <input
                            type="radio"
                            name="r_val"
                            value={val}
                            checked={selectedR === String(val)}
                            onChange={(e) => setSelectedR(e.target.value)}
                            className="mr-2 accent-primary cursor-pointer"
                          />
                          {val}
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-semibold text-textMain">
                    Embedding
                  </label>
                  <div className="bg-panel border border-borderMain rounded p-2 flex flex-col gap-1 shadow-sm">
                    {availableEmbeddings.length === 0 && (
                      <span className="text-xs text-textMuted">
                        Scanning...
                      </span>
                    )}
                    {availableEmbeddings.map((val) => (
                      <label
                        key={val}
                        className="flex items-center text-sm text-textMain cursor-pointer hover:text-primary transition-colors"
                      >
                        <input
                          type="radio"
                          name="embedding_val"
                          value={val}
                          checked={selectedEmbedding === val}
                          onChange={(e) => setSelectedEmbedding(e.target.value)}
                          className="mr-2 accent-primary cursor-pointer"
                        />
                        {val}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-borderMain bg-sidebar shrink-0 flex flex-col gap-2 relative min-h-[90px] justify-center shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-10">
            {needsUpdate && (
              <span className="text-xs text-warning-dark font-bold text-center animate-pulse">
                ⚠️ Please click to apply changes
              </span>
            )}
            <button
              onClick={handleRefresh}
              className={`w-full px-4 py-2.5 text-sm font-bold rounded shadow-sm transition-colors cursor-pointer ${
                needsUpdate
                  ? "bg-warning text-textInverse border border-warning-dark hover:bg-warning-dark shadow-md"
                  : "bg-success-light text-success-dark border border-success hover:bg-success hover:text-textInverse"
              }`}
            >
              Update Plot
            </button>
          </div>
        </aside>

        <div className="flex-1 min-w-0 bg-app overflow-hidden">{children}</div>
      </main>
    </div>
  );
}
