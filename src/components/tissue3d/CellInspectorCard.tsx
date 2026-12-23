"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Crosshair, Loader2, X } from "lucide-react";
import type { Tissue3DNeighborResponse } from "@/lib/tissue3d/types";

type Props = {
  loading: boolean;
  error: string | null;
  data: Tissue3DNeighborResponse | null;
  colorMap: Record<string, string>;
  onZoomToCell?: () => void;
  onClose: () => void;
};

export default function CellInspectorCard({
  loading,
  error,
  data,
  colorMap,
  onZoomToCell,
  onClose,
}: Props) {
  const [pulseZoom, setPulseZoom] = useState(true);

  useEffect(() => {
    setPulseZoom(true);
    const timer = window.setTimeout(() => setPulseZoom(false), 3200);
    return () => window.clearTimeout(timer);
  }, [data?.cellIdx]);

  return (
    <div className="flex flex-col h-full min-h-0 bg-panel text-textMain text-xs">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-borderLight bg-app/50 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-textMuted hover:text-primary transition-colors cursor-pointer"
        >
          <ArrowLeft size={13} />
          Legend
        </button>
        <span className="text-[11px] font-bold uppercase tracking-wider text-textMuted">
          Cell Inspector
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-textMuted hover:text-textMain hover:bg-app transition-colors cursor-pointer"
          aria-label="Close cell inspector"
          title="Close (Esc)"
        >
          <X size={14} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Cell type heading + Zoom to Cell */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-borderLight">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0 ring-2 ring-borderLight"
              style={{
                backgroundColor: data
                  ? colorMap[data.cellType] || "#94a3b8"
                  : "#94a3b8",
              }}
            />
            <strong className="text-sm font-bold text-textMain truncate">
              {data ? data.cellType : "Inspecting Cell…"}
            </strong>
          </div>
          {onZoomToCell && (
            <button
              type="button"
              onClick={() => {
                setPulseZoom(false);
                onZoomToCell();
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-all shrink-0 cursor-pointer ${
                pulseZoom
                  ? "border-primary bg-primary text-textInverse ring-2 ring-primary/45 shadow-md animate-pulse motion-reduce:animate-none"
                  : "border-primary/40 bg-primary-light text-primary-dark hover:bg-primary hover:text-textInverse"
              }`}
              title="Fly camera directly into this cell's 54 µm neighbourhood and contact lines"
            >
              <Crosshair size={12} />
              Zoom
            </button>
          )}
        </div>

        {loading && !data && (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-textMuted">
            <Loader2 size={18} className="animate-spin text-primary" />
            <span>Computing Delaunay contacts &amp; neighbourhood…</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-danger-light border border-danger/30 text-danger-dark px-3 py-2 text-[11px]">
            {error}
          </div>
        )}

        {data && (
          <>
            {/* Core metadata */}
            <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px]">
              <dt className="text-textMuted">Cell ID</dt>
              <dd
                className="text-right font-mono text-textMain truncate"
                title={data.cellId}
              >
                {data.cellId}
              </dd>
              <dt className="text-textMuted">Sample</dt>
              <dd
                className="text-right font-medium text-textMain truncate"
                title={data.sampleId}
              >
                {data.sampleId}
              </dd>
              <dt className="text-textMuted">Position (µm)</dt>
              <dd className="text-right font-mono tabular-nums text-textMain">
                {data.coords[0].toFixed(0)}, {data.coords[1].toFixed(0)}
              </dd>
              {data.coords[2] !== null && (
                <>
                  <dt className="text-textMuted">Proseg Z</dt>
                  <dd className="text-right font-mono tabular-nums font-semibold text-primary">
                    {data.coords[2].toFixed(3)}
                  </dd>
                </>
              )}
              <dt className="text-textMuted">Nearest Cell</dt>
              <dd className="text-right font-mono tabular-nums text-textMain">
                {data.nearestUm.toFixed(1)} µm
              </dd>
              {Object.entries(data.details).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-textMuted truncate">{k}</dt>
                  <dd
                    className="text-right tabular-nums text-textMain truncate"
                    title={String(v)}
                  >
                    {typeof v === "number" ? v.toLocaleString("en-US") : v}
                  </dd>
                </div>
              ))}
            </dl>

            {/* Direct contacting / Delaunay neighbours */}
            <div className="pt-3 border-t border-borderLight">
              <div className="flex items-baseline justify-between mb-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-textMain">
                  Direct Contacts ({data.directNeighbours.length})
                </h4>
                <span className="text-[10px] text-textMuted">
                  Delaunay ≤ {data.maxContactUm} µm
                </span>
              </div>
              {data.directByType.length === 0 ? (
                <p className="text-[11px] text-textMuted">
                  No direct neighbours within {data.maxContactUm} µm.
                </p>
              ) : (
                <ul className="space-y-1">
                  {data.directByType.map((item) => (
                    <li
                      key={item.name}
                      className="flex items-center justify-between gap-2 text-[11px] py-0.5 px-1.5 rounded bg-app/50"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: colorMap[item.name] || "#94a3b8",
                          }}
                        />
                        <span className="truncate text-textMain font-medium">
                          {item.name}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-textMuted font-semibold">
                        {item.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 54 µm Neighbourhood */}
            <div className="pt-3 border-t border-borderLight">
              <div className="flex items-baseline justify-between mb-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-textMain">
                  Neighbourhood ({data.neighbourhoodTotal})
                </h4>
                <span className="text-[10px] text-textMuted">
                  within {data.radiusUm} µm
                </span>
              </div>
              {data.neighbourhoodByType.length === 0 ? (
                <p className="text-[11px] text-textMuted">Isolated cell.</p>
              ) : (
                <ul className="space-y-1">
                  {data.neighbourhoodByType.slice(0, 8).map((item) => (
                    <li
                      key={item.name}
                      className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded overflow-hidden border border-borderLight/60"
                      style={{
                        background: `linear-gradient(to right, var(--primary-light) ${item.percent}%, transparent ${item.percent}%)`,
                      }}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: colorMap[item.name] || "#94a3b8",
                          }}
                        />
                        <span className="truncate text-textMain font-medium">
                          {item.name}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-textMuted shrink-0">
                        {item.count} · {item.percent.toFixed(0)}%
                      </span>
                    </li>
                  ))}
                  {data.neighbourhoodByType.length > 8 && (
                    <li className="text-[10px] text-textMuted pl-1 pt-0.5">
                      +{data.neighbourhoodByType.length - 8} more types
                    </li>
                  )}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
