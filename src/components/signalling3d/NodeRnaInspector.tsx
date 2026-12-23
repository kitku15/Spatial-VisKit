"use client";

import { ArrowLeft, X } from "lucide-react";
import {
  REF_COLOR_HEX,
  TEST_COLOR_HEX,
  type SignallingPathwayPayload,
} from "@/lib/signalling3d/types";

type Props = {
  pathway: SignallingPathwayPayload;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
};

const KIND_LABEL: Record<string, string> = {
  ligand: "Ligand (Sender)",
  receptor: "Receptor (Receiver)",
  signalling: "Intracellular Cascade",
  tf: "Transcription Factor",
};

export default function NodeRnaInspector({
  pathway,
  selectedNodeId,
  onSelectNode,
}: Props) {
  const node = selectedNodeId
    ? pathway.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;

  if (!node) {
    return (
      <div className="flex flex-col h-full min-h-0 bg-panel text-textMain text-xs">
        <div className="px-3.5 py-2.5 border-b border-borderLight bg-app/50 shrink-0">
          <div className="font-bold text-textMain">Pathway Summary</div>
          <div className="text-[11px] text-textMuted">
            {pathway.sender} → {pathway.receiver}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          <div className="rounded-lg border border-borderLight bg-app/40 p-3 space-y-1.5 text-[11px]">
            <div className="flex justify-between">
              <span className="text-textMuted">Comparison</span>
              <span className="font-semibold text-textMain">
                {pathway.comparison.test} vs {pathway.comparison.reference}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted">Active Ligands</span>
              <span className="font-mono font-semibold text-textMain">
                {pathway.ligands.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted">Pathway Nodes</span>
              <span className="font-mono font-semibold text-textMain">
                {pathway.nodes.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-textMuted">Causal Cascade (8c)</span>
              <span className="font-semibold text-textMain">
                {pathway.hasCausalCascade ? "Included" : "LR Only"}
              </span>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-textMuted mb-2">
              Click a Gene to Compare Slides &amp; Samples
            </div>
            <div className="space-y-1">
              {pathway.nodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectNode(n.id)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-borderLight/70 bg-panel hover:border-primary hover:bg-app/50 transition-colors text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-textMain truncate">
                      {n.label}
                    </div>
                    <div className="text-[10px] text-textMuted">
                      {KIND_LABEL[n.kind] || n.kind}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    {n.log2fc !== null ? (
                      <div
                        className="text-[11px] font-bold"
                        style={{
                          color:
                            n.log2fc >= 0 ? TEST_COLOR_HEX : REF_COLOR_HEX,
                        }}
                      >
                        {n.log2fc >= 0 ? "+" : ""}
                        {n.log2fc.toFixed(2)}
                      </div>
                    ) : (
                      <div className="text-[10px] text-textMuted">n/a</div>
                    )}
                    <div className="text-[10px] text-textMuted">
                      {n.testDetectedPct.toFixed(0)}% /{" "}
                      {n.refDetectedPct.toFixed(0)}%
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const samples = pathway.samplesByNode[node.id] ?? [];
  const maxSampleExpr = Math.max(...samples.map((s) => s.meanExpr), 0.25);

  return (
    <div className="flex flex-col h-full min-h-0 bg-panel text-textMain text-xs">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-borderLight bg-app/50 shrink-0">
        <button
          type="button"
          onClick={() => onSelectNode(null)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-textMuted hover:text-primary transition-colors cursor-pointer"
        >
          <ArrowLeft size={13} />
          All Nodes
        </button>
        <span className="text-[10px] font-bold uppercase tracking-wider text-textMuted">
          Pure RNA &amp; DE
        </span>
        <button
          type="button"
          onClick={() => onSelectNode(null)}
          className="p-1 rounded text-textMuted hover:text-textMain hover:bg-app transition-colors cursor-pointer"
          aria-label="Close node inspector"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Node header */}
        <div className="pb-2.5 border-b border-borderLight">
          <div className="text-sm font-bold text-textMain">{node.label}</div>
          <div className="text-[11px] text-textMuted mt-0.5">
            {KIND_LABEL[node.kind]} · <strong className="text-textMain">{node.cellType}</strong>
          </div>
        </div>

        {/* Fold change + Condition summary */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-borderLight bg-app/40 p-2.5">
            <div className="text-[10px] font-semibold text-textMuted uppercase">
              log₂FC ({node.fcSource})
            </div>
            <div
              className="text-sm font-bold font-mono tabular-nums mt-0.5"
              style={{
                color:
                  node.log2fc === null
                    ? "var(--text-muted)"
                    : node.log2fc >= 0
                      ? TEST_COLOR_HEX
                      : REF_COLOR_HEX,
              }}
            >
              {node.log2fc !== null
                ? `${node.log2fc >= 0 ? "+" : ""}${node.log2fc.toFixed(2)}`
                : "n/a"}
            </div>
          </div>
          <div className="rounded-lg border border-borderLight bg-app/40 p-2.5">
            <div className="text-[10px] font-semibold text-textMuted uppercase">
              Adjusted p-value
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-textMain mt-0.5">
              {node.padj !== null ? node.padj.toExponential(1) : "n/a"}
            </div>
          </div>
        </div>

        {/* Side-by-side Pure RNA summary */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg border border-borderLight p-2.5 bg-panel">
            <div className="flex items-center gap-1.5 font-bold text-textMain mb-1">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: TEST_COLOR_HEX }}
              />
              {pathway.comparison.test}
            </div>
            <div className="font-mono tabular-nums text-textMain">
              {node.testDetectedPct.toFixed(1)}% cells
            </div>
            <div className="font-mono tabular-nums text-textMuted text-[10px]">
              mean {node.testMeanExpr.toFixed(2)} ({node.testCells.toLocaleString()} cells)
            </div>
          </div>

          <div className="rounded-lg border border-borderLight p-2.5 bg-panel">
            <div className="flex items-center gap-1.5 font-bold text-textMain mb-1">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: REF_COLOR_HEX }}
              />
              {pathway.comparison.reference}
            </div>
            <div className="font-mono tabular-nums text-textMain">
              {node.refDetectedPct.toFixed(1)}% cells
            </div>
            <div className="font-mono tabular-nums text-textMuted text-[10px]">
              mean {node.refMeanExpr.toFixed(2)} ({node.refCells.toLocaleString()} cells)
            </div>
          </div>
        </div>

        {/* Per-Slide & Per-Sample Pure RNA Breakdown */}
        <div className="pt-2 border-t border-borderLight">
          <div className="text-[10px] font-bold uppercase tracking-wider text-textMuted mb-2">
            Per-Slide &amp; Sample Pure RNA ({samples.length})
          </div>
          {samples.length === 0 ? (
            <p className="text-[11px] text-textMuted">
              Gene not measured in Zarr expression matrix.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {samples.map((s) => {
                const isTest = s.condition === pathway.comparison.test;
                const accent = isTest ? TEST_COLOR_HEX : REF_COLOR_HEX;
                const barPct = Math.min(100, (s.meanExpr / maxSampleExpr) * 100);
                return (
                  <li
                    key={`${s.slideId}-${s.sampleId}-${s.condition}`}
                    className="rounded-md border border-borderLight/70 px-2 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: accent }}
                        />
                        <span
                          className="font-semibold text-textMain truncate"
                          title={`${s.slideId} · ${s.sampleId} (${s.condition})`}
                        >
                          {s.sampleId}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-textMuted shrink-0">
                        {s.detectedPct.toFixed(0)}% · {s.meanExpr.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-app overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${barPct}%`, backgroundColor: accent }}
                      />
                    </div>
                    <div className="mt-0.5 flex justify-between text-[9.5px] text-textMuted">
                      <span>
                        {s.slideId} · {s.condition}
                      </span>
                      <span>{s.cells.toLocaleString()} cells</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
