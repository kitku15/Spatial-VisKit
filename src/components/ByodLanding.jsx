"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Database, Microscope } from "lucide-react";
import { API_BASE_URL } from "../config/config";

// BYOD Landing Page: shown when no ?data= URL is present (or restorable).
export default function ByodLanding() {
  const [inputUrl, setInputUrl] = useState("");
  const [inputMode, setInputMode] = useState("full");
  const [inputTitle, setInputTitle] = useState("My Analysis");
  const [localDatasets, setLocalDatasets] = useState([]);

  useEffect(() => {
    let active = true;
    const apiBase = API_BASE_URL || "";
    fetch(`${apiBase}/api/local-datasets`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.datasets)) {
          setLocalDatasets(data.datasets);
        }
      })
      .catch(() => {
        // Silently ignore on cloud deployments or when backend has no local datasets
      });
    return () => {
      active = false;
    };
  }, []);

  const openLocalDataset = (ds) => {
    const origin =
      API_BASE_URL ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const localUrl = `${origin}${ds.relative_url}`;
    window.location.assign(
      `/?data=${encodeURIComponent(localUrl)}&mode=${encodeURIComponent(inputMode)}&title=${encodeURIComponent(ds.name)}`,
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="bg-paper p-8 rounded-xl shadow-lg border border-stroke max-w-xl w-full text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-light text-primary-dark text-xs font-semibold mb-3 border border-primary/20">
          <Microscope size={14} aria-hidden="true" />
          <span>Spatial-VisKit</span>
        </div>
        <h1 className="text-2xl font-bold text-label mb-2">
          Spatial Transcriptomics Explorer
        </h1>
        <p className="text-selpanel text-sm mb-6">
          {localDatasets.length > 0
            ? "Choose a local dataset or paste a dataset URL to get started."
            : "Paste a public dataset URL to get started."}
        </p>

        {/* Local Datasets Library (auto-discovered from LOCAL_DATASETS_DIR; hidden on cloud) */}
        {localDatasets.length > 0 && (
          <div className="mb-6 text-left">
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-bold text-sm text-label">
                Local Datasets on This Device
              </span>
              <span className="text-xs text-selpanel tabular-nums">
                {localDatasets.length} found
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-60 overflow-y-auto pr-1">
              {localDatasets.map((ds) => (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => openLocalDataset(ds)}
                  className="group text-left p-3.5 rounded-lg border border-stroke bg-background hover:border-primary hover:bg-primary-light/40 hover:shadow-md transition-all flex flex-col gap-1.5 shadow-sm cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary-light text-primary-dark border border-primary/20">
                      <Database size={10} aria-hidden="true" />
                      Local · {inputMode === "full" ? "Full" : "Lite"}
                    </span>
                  </div>
                  <span className="font-bold text-sm text-label truncate">
                    {ds.name}
                  </span>
                  <span className="text-[11px] text-selpanel truncate font-mono">
                    {ds.path_label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-primary font-semibold mt-1 group-hover:translate-x-0.5 transition-transform">
                    Open locally
                    <ArrowRight size={12} aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-center gap-4">
              <div className="h-px bg-stroke flex-1"></div>
              <span className="text-xs text-selpanel font-bold uppercase tracking-wider">
                Or Load Remote URL
              </span>
              <div className="h-px bg-stroke flex-1"></div>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            window.location.href = `/?data=${encodeURIComponent(inputUrl.trim())}&mode=${encodeURIComponent(inputMode)}&title=${encodeURIComponent(inputTitle)}`;
          }}
          className="flex flex-col gap-4 text-left"
        >
          <label className="flex flex-col gap-1">
            <span className="font-bold text-sm text-label">Dataset URL</span>
            <input
              type="url"
              required
              className="w-full border border-stroke rounded p-3 bg-background text-label outline-none focus:border-primary"
              placeholder="e.g., https://pub-xyz.r2.dev/my-dataset"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
            />
          </label>

          <div className="flex gap-4">
            <label className="flex flex-col gap-1 flex-1">
              <span className="font-bold text-sm text-label">App Mode</span>
              <select
                className="w-full border border-stroke rounded p-3 bg-background text-label outline-none focus:border-primary cursor-pointer"
                value={inputMode}
                onChange={(e) => setInputMode(e.target.value)}
              >
                <option value="full">Full (All Analytics)</option>
                <option value="lite">Lite (Viewer Only)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 flex-1">
              <span className="font-bold text-sm text-label">
                Project Title
              </span>
              <input
                type="text"
                required
                className="w-full border border-stroke rounded p-3 bg-background text-label outline-none focus:border-primary"
                placeholder="My Analysis"
                value={inputTitle}
                onChange={(e) => setInputTitle(e.target.value)}
              />
            </label>
          </div>

          <button
            type="submit"
            className="w-full bg-primary text-white font-bold py-3 px-4 rounded hover:opacity-90 transition-opacity mt-2 shadow-sm"
          >
            Load Dataset
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-4">
          <div className="h-px bg-stroke flex-1"></div>
          <span className="text-xs text-selpanel font-bold uppercase tracking-wider">
            Or
          </span>
          <div className="h-px bg-stroke flex-1"></div>
        </div>

        <button
          onClick={() => {
            const sampleUrl =
              "https://pub-e25e16386a87449cbfc5fb4e20e977f0.r2.dev/data_pCosMx_new";
            window.location.href = `/?data=${encodeURIComponent(sampleUrl)}&mode=full&title=${encodeURIComponent("Sample Dataset (CosMx)")}`;
          }}
          className="w-full mt-6 bg-background border-2 border-primary text-primary font-bold py-3 px-4 rounded hover:bg-primary hover:text-white transition-colors shadow-sm"
        >
          Explore Sample Dataset
        </button>
      </div>
    </div>
  );
}
