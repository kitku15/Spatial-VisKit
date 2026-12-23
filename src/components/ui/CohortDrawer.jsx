"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { API_BASE_URL } from "../../config/config";
import { useDataset, useViewer } from "../../providers/viewerContext";
import { useSelections } from "../../providers/selectionContext";
import {
  COHORT_PALETTE,
  toCohortSpec,
  useCohorts,
} from "../../providers/cohortContext";

function formatCohortSubtitle(cohort) {
  if (cohort.kind === "lasso") {
    const n = cohort.cell_ids?.length || cohort.count || 0;
    return `Lasso ROI • ${n.toLocaleString()} cells`;
  }
  if (cohort.kind === "polygon") {
    const np = cohort.polygons?.length || 0;
    const base = `GeoJSON Polygon${np !== 1 ? "s" : ""} (${np})`;
    return cohort.count != null
      ? `${base} • ${cohort.count.toLocaleString()} cells`
      : base;
  }
  const rules = (cohort.filters || [])
    .map((f) => `${f.col} = ${(f.values || []).join(", ")}`)
    .join(` ${cohort.logic || "AND"} `);
  const base = rules || "All cells";
  return cohort.count != null
    ? `${base} • ${cohort.count.toLocaleString()} cells`
    : base;
}

export default function CohortDrawer() {
  const router = useRouter();
  const { dataUrl, configB64 } = useDataset();
  const { meta } = useViewer();
  const { selections } = useSelections();
  const {
    cohorts,
    isDrawerOpen,
    setIsDrawerOpen,
    storageWarning,
    addCohort,
    updateCohort,
    removeCohort,
    promoteLassoSelection,
    exportCohortsJson,
    importCohortsFromText,
  } = useCohorts();

  const fileInputRef = useRef(null);
  const [schema, setSchema] = useState(null);
  const [statusMsg, setStatusMsg] = useState(null);
  const [exportBusy, setExportBusy] = useState(false);

  // Quick filter-cohort creator state
  const [newName, setNewName] = useState("");
  const [newCol, setNewCol] = useState("");
  const [newValues, setNewValues] = useState([]);
  const [newColor, setNewColor] = useState(COHORT_PALETTE[0]);

  // Inline rename for Vitessce lasso selections
  const [lassoNames, setLassoNames] = useState({});

  // Fetch /api/export/schema lazily when drawer opens
  useEffect(() => {
    if (!isDrawerOpen || !dataUrl || schema) return;
    const params = new URLSearchParams({ data_url: dataUrl });
    if (configB64) params.set("config_b64", configB64);
    fetch(`${API_BASE_URL}/api/export/schema?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setSchema(d);
          const cols = Object.keys(d.categorical_cols || {});
          if (cols.length > 0 && !newCol) setNewCol(cols[0]);
        }
      })
      .catch(() => {});
  }, [isDrawerOpen, dataUrl, configB64, schema, newCol]);

  const savedSelectionIds = new Set(
    cohorts.map((c) => c.sourceSelectionId).filter(Boolean),
  );
  const unsavedLassos = selections.filter(
    (s) => !savedSelectionIds.has(s.id) && s.cellIds?.length > 0,
  );

  const categoricalCols = schema?.categorical_cols || {};
  const availableColValues = newCol ? categoricalCols[newCol] || [] : [];

  const handleCreateFilterCohort = async () => {
    if (!newCol || newValues.length === 0) return;
    const name =
      newName.trim() || `${newCol}: ${newValues.slice(0, 2).join(", ")}`;
    const spec = {
      name,
      color: newColor,
      filters: [{ col: newCol, op: "in", values: newValues }],
      logic: "AND",
    };

    let count = null;
    try {
      const params = new URLSearchParams({ data_url: dataUrl });
      if (configB64) params.set("config_b64", configB64);
      const resp = await fetch(
        `${API_BASE_URL}/api/cohorts/count?${params.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cohort: spec }),
        },
      );
      if (resp.ok) {
        const d = await resp.json();
        count = d.n_cells;
      }
    } catch {
      // non-fatal
    }

    addCohort({
      ...spec,
      kind: "filter",
      count,
    });
    setNewName("");
    setNewValues([]);
    setNewColor(COHORT_PALETTE[(cohorts.length + 1) % COHORT_PALETTE.length]);
    setStatusMsg(`Saved cohort "${name}".`);
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const sampleCol = meta?.datasetConfig?.sample_col || null;
      const nImported = importCohortsFromText(text, sampleCol);
      setStatusMsg(
        `Imported ${nImported} cohort${nImported !== 1 ? "s" : ""} from ${file.name}.`,
      );
    } catch (err) {
      setStatusMsg(`Import failed: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  };

  const handleExportGeoJSON = async () => {
    if (cohorts.length === 0 || !dataUrl) return;
    setExportBusy(true);
    setStatusMsg(null);
    try {
      const params = new URLSearchParams({ data_url: dataUrl });
      if (configB64) params.set("config_b64", configB64);
      const resp = await fetch(
        `${API_BASE_URL}/api/cohorts/export_geojson?${params.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cohorts: cohorts.map(toCohortSpec) }),
        },
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "spatial_viskit_rois.geojson";
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg("Exported ROI GeoJSON.");
    } catch (err) {
      setStatusMsg(`GeoJSON export failed: ${err.message}`);
    } finally {
      setExportBusy(false);
    }
  };

  const handleExportMuSpAn = async (cohort) => {
    if (!dataUrl) return;
    setExportBusy(true);
    try {
      const params = new URLSearchParams({ data_url: dataUrl });
      if (configB64) params.set("config_b64", configB64);
      const resp = await fetch(
        `${API_BASE_URL}/api/cohorts/export_muspan_csv?${params.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cohort: toCohortSpec(cohort),
            annotation_col: meta?.datasetConfig?.primary_annotation || null,
          }),
        },
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${cohort.name.replace(/[^a-zA-Z0-9_-]/g, "_")}_muspan_selection.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`Exported MuSpAn selection CSV for "${cohort.name}".`);
    } catch (err) {
      setStatusMsg(`MuSpAn CSV export failed: ${err.message}`);
    } finally {
      setExportBusy(false);
    }
  };

  const toggleValue = (val) => {
    setNewValues((prev) =>
      prev.includes(val) ? prev.filter((v) => v !== val) : [...prev, val],
    );
  };

  return (
    <div
      aria-hidden={!isDrawerOpen}
      inert={!isDrawerOpen}
      className={`fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px] transition-opacity duration-200 ease-out ${
        isDrawerOpen
          ? "opacity-100 pointer-events-auto"
          : "opacity-0 pointer-events-none"
      }`}
    >
      <div
        className="flex-1"
        onClick={() => setIsDrawerOpen(false)}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal={isDrawerOpen ? "true" : undefined}
        aria-label="Cohorts and Saved ROIs"
        className={`w-full max-w-md bg-panel border-l border-borderMain shadow-2xl flex flex-col h-full overflow-hidden transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-borderLight flex items-center justify-between bg-app">
          <div>
            <h2 className="text-base font-bold text-textMain">
              Cohorts &amp; Saved ROIs
            </h2>
            <p className="text-xs text-textMuted">
              Save lassos or metadata filters to compare or export to pipeline
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsDrawerOpen(false)}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:bg-borderLight text-textMuted hover:text-textMain font-bold cursor-pointer shrink-0"
            aria-label="Close Cohorts Drawer"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          {storageWarning && (
            <div className="text-xs bg-warning-light text-warning-dark border border-warning rounded p-2.5">
              {storageWarning}
            </div>
          )}
          {statusMsg && (
            <div className="text-xs bg-primary-light text-primary-dark border border-primary/30 rounded p-2.5 flex justify-between items-center gap-2">
              <span>{statusMsg}</span>
              <button
                type="button"
                onClick={() => setStatusMsg(null)}
                className="font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Unsaved Vitessce Lassos */}
          {unsavedLassos.length > 0 && (
            <section className="border border-warning/60 bg-warning-light/40 rounded-lg p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-warning-dark">
                  Unsaved Lasso ROIs ({unsavedLassos.length})
                </h3>
                <span className="text-[11px] text-textMuted">
                  From Interactive Explorer
                </span>
              </div>
              {unsavedLassos.map((sel) => (
                <div
                  key={sel.id}
                  className="bg-panel border border-borderLight rounded p-2.5 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-textMain">
                      {sel.name}
                    </span>
                    <span className="text-textMuted font-mono">
                      {sel.count.toLocaleString()} cells
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={lassoNames[sel.id] ?? sel.name}
                      onChange={(e) =>
                        setLassoNames((prev) => ({
                          ...prev,
                          [sel.id]: e.target.value,
                        }))
                      }
                      placeholder="Name this ROI (e.g. Inflamed Niche)"
                      className="flex-1 text-xs border border-borderMain rounded px-2 py-1 bg-panel text-textMain outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const created = promoteLassoSelection(
                          sel,
                          lassoNames[sel.id] ?? sel.name,
                        );
                        if (created) {
                          setStatusMsg(`Saved lasso "${created.name}".`);
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-bold bg-primary text-textInverse rounded hover:bg-primary-dark cursor-pointer shrink-0"
                    >
                      Save ROI
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Saved Cohorts List */}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-textMuted">
                Saved Cohorts ({cohorts.length})
              </h3>
              {cohorts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    router.push(`/compare${window.location.search}`);
                  }}
                  className="text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  Open Compare Tab →
                </button>
              )}
            </div>

            {cohorts.length === 0 ? (
              <div className="text-xs text-textMuted border border-dashed border-borderMain rounded-lg p-4 text-center">
                No saved cohorts yet. Draw a lasso in{" "}
                <strong>Interactive Explorer</strong>, create a filter cohort
                below, or import a GeoJSON / Cohort JSON file.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {cohorts.map((c) => (
                  <div
                    key={c.id}
                    className="border border-borderLight rounded-lg p-3 bg-app/50 flex flex-col gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: c.color || "#2563eb" }}
                      />
                      <input
                        type="text"
                        value={c.name}
                        onChange={(e) =>
                          updateCohort(c.id, { name: e.target.value })
                        }
                        className="flex-1 text-sm font-bold text-textMain bg-transparent border-b border-transparent focus:border-primary outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleExportMuSpAn(c)}
                        disabled={exportBusy}
                        aria-busy={exportBusy}
                        title="Export selection as MuSpAn CSV"
                        className="text-[11px] font-semibold px-2 py-0.5 rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        MuSpAn CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCohort(c.id)}
                        title="Delete cohort"
                        className="text-xs text-danger hover:opacity-80 px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="text-[11px] text-textMuted pl-5">
                      {formatCohortSubtitle(c)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Create Filter Cohort */}
          <section className="border border-borderLight rounded-lg p-3 bg-app/40 flex flex-col gap-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-textMuted">
              Create Metadata Cohort
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Cohort name (optional)"
                className="flex-1 text-xs border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain outline-none focus:border-primary"
              />
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="w-8 h-8 p-0.5 border border-borderMain rounded bg-panel cursor-pointer"
                title="Cohort color"
              />
            </div>
            <select
              value={newCol}
              onChange={(e) => {
                setNewCol(e.target.value);
                setNewValues([]);
              }}
              className="text-xs border border-borderMain rounded px-2.5 h-8 bg-panel text-textMain outline-none focus:border-primary"
            >
              {Object.keys(categoricalCols).length === 0 ? (
                <option value="">Loading metadata columns...</option>
              ) : (
                Object.keys(categoricalCols).map((col) => (
                  <option key={col} value={col}>
                    {col} ({categoricalCols[col].length})
                  </option>
                ))
              )}
            </select>
            {availableColValues.length > 0 && (
              <div className="max-h-32 overflow-y-auto border border-borderLight rounded bg-panel p-2 flex flex-wrap gap-1.5">
                {availableColValues.map((val) => {
                  const active = newValues.includes(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => toggleValue(val)}
                      className={`text-[11px] px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                        active
                          ? "bg-primary text-textInverse border-primary font-semibold"
                          : "bg-app text-textMain border-borderMain hover:border-primary"
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={handleCreateFilterCohort}
              disabled={!newCol || newValues.length === 0}
              className="w-full py-1.5 text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              + Save Cohort ({newValues.length} value
              {newValues.length !== 1 ? "s" : ""})
            </button>
          </section>
        </div>

        {/* Footer: Import / Export Closed Loop */}
        <div className="p-4 border-t border-borderLight bg-app flex flex-col gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
            Import &amp; Export
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2 py-2 text-xs font-semibold rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary cursor-pointer whitespace-nowrap truncate"
              title="Import Spatial-VisKit Cohorts JSON or Pipeline/QuPath GeoJSON"
            >
              Import JSON/Geo
            </button>
            <button
              type="button"
              onClick={exportCohortsJson}
              disabled={cohorts.length === 0}
              className="px-2 py-2 text-xs font-semibold rounded border border-borderMain bg-panel text-textMain hover:border-primary hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              title="Export Cohorts JSON to share with collaborators"
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleExportGeoJSON}
              disabled={cohorts.length === 0 || exportBusy}
              aria-busy={exportBusy}
              className="px-2 py-2 text-xs font-bold rounded bg-primary text-textInverse hover:bg-primary-dark disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              title="Export ROIs as GeoJSON for scSpatial-Kit pipeline"
            >
              Export GeoJSON
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.geojson,application/json,application/geo+json"
            className="hidden"
            onChange={handleImportFile}
          />
        </div>
      </div>
    </div>
  );
}
