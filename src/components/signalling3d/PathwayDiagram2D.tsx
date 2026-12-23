"use client";

import { useMemo, type RefObject } from "react";
import {
  LOG2FC_GRADIENT,
  log2FcStyle,
  PURE_RNA_GRADIENT,
  pureRnaStyle,
  REF_COLOR_HEX,
  TEST_COLOR_HEX,
  type MetricMode,
  type PathwayNode,
  type SignallingPathwayPayload,
} from "@/lib/signalling3d/types";

type Props = {
  pathway: SignallingPathwayPayload;
  metricMode: MetricMode;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  senderColor: string;
  receiverColor: string;
  svgContainerRef?: RefObject<HTMLDivElement | null>;
};

type PlacedNode = PathwayNode & { x: number; y: number };

const NODE_H = 34;
const ROW_H = 48;

function computeLayout(pathway: SignallingPathwayPayload, width: number, nodeW: number) {
  const byLevel = new Map<number, PathwayNode[]>();
  for (const n of pathway.nodes) {
    const arr = byLevel.get(n.level) ?? [];
    arr.push(n);
    byLevel.set(n.level, arr);
  }
  const levels = [...byLevel.keys()].sort((a, b) => a - b);
  const perRow = width > 560 ? 5 : 4;
  const gap = width > 560 ? 14 : 10;

  const placed = new Map<string, PlacedNode>();
  const placeRowGroup = (nodes: PathwayNode[], topY: number) => {
    const rows = Math.max(1, Math.ceil(nodes.length / perRow));
    nodes.forEach((n, i) => {
      const r = Math.floor(i / perRow);
      const inRow = r < rows - 1 ? perRow : nodes.length - r * perRow;
      const rowW = inRow * nodeW + (inRow - 1) * gap;
      const x = (width - rowW) / 2 + (i % perRow) * (nodeW + gap);
      const y = topY + r * ROW_H;
      placed.set(n.id, { ...n, x, y });
    });
    return topY + rows * ROW_H;
  };

  let y = 34;
  const senderTop = 10;
  const ligands = byLevel.get(0) ?? [];
  if (ligands.length > 0) {
    y = placeRowGroup(ligands, y + 6);
  } else {
    y += 32;
  }
  const senderBottom = y + 8;

  const receiverTop = senderBottom + 42;
  y = receiverTop + 26;
  const membraneY = y + NODE_H / 2;

  const receptors = byLevel.get(1) ?? [];
  if (receptors.length > 0) {
    y = placeRowGroup(receptors, y);
  } else {
    y += 28;
  }

  const sigLevels = levels.filter((l) => l >= 2 && (byLevel.get(l)?.[0]?.kind !== "tf"));
  for (const lvl of sigLevels) {
    y = placeRowGroup(byLevel.get(lvl) ?? [], y + 10);
  }

  const tfNodes = pathway.nodes.filter((n) => n.kind === "tf");
  const nucleusTop = y + 14;
  let nucleusBottom = nucleusTop;
  if (tfNodes.length > 0) {
    y = placeRowGroup(tfNodes, nucleusTop + 26);
    nucleusBottom = y + 10;
  }
  const receiverBottom = Math.max(nucleusBottom + 14, y + 16);

  return {
    placed,
    senderTop,
    senderBottom,
    receiverTop,
    membraneY,
    hasTfs: tfNodes.length > 0,
    nucleusTop,
    nucleusBottom,
    receiverBottom,
  };
}

function edgePathD(from: PlacedNode, to: PlacedNode, nodeW: number) {
  const fx = from.x + nodeW / 2;
  const tx = to.x + nodeW / 2;
  if (to.y > from.y) {
    const sy = from.y + NODE_H;
    const mid = (to.y - sy) / 2;
    return `M${fx} ${sy} C${fx} ${sy + mid}, ${tx} ${to.y - mid}, ${tx} ${to.y}`;
  }
  const my = from.y + NODE_H / 2;
  const ty = to.y + NODE_H / 2;
  const bend = tx >= fx ? 18 : -18;
  return `M${fx} ${my} C${fx + bend} ${my}, ${tx - bend} ${ty}, ${tx} ${ty}`;
}

function SingleDiagram({
  title,
  accentHex,
  pathway,
  width,
  nodeW,
  mode,
  side,
  maxRna,
  selectedNodeId,
  onSelectNode,
  senderColor,
  receiverColor,
}: {
  title: string;
  accentHex?: string;
  pathway: SignallingPathwayPayload;
  width: number;
  nodeW: number;
  mode: MetricMode;
  side: "combined" | "test" | "ref";
  maxRna: number;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  senderColor: string;
  receiverColor: string;
}) {
  const layout = useMemo(
    () => computeLayout(pathway, width, nodeW),
    [pathway, width, nodeW],
  );

  return (
    <div className="flex-1 min-w-[320px] rounded-xl border border-borderLight bg-panel p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-borderLight">
        <div className="flex items-center gap-2">
          {accentHex && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: accentHex }}
            />
          )}
          <span className="text-xs font-bold text-textMain">{title}</span>
        </div>
        <span className="text-[11px] text-textMuted">
          {pathway.sender} → {pathway.receiver}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${layout.receiverBottom + 10}`}
        className="w-full h-auto block"
      >
        <defs>
          <marker
            id={`arrow-${side}`}
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 7 4 L 0 7 z" fill="#94a3b8" />
          </marker>
        </defs>

        {/* Sender Cell Band */}
        <rect
          x={10}
          y={layout.senderTop}
          width={width - 20}
          height={layout.senderBottom - layout.senderTop}
          rx={12}
          fill={senderColor}
          fillOpacity={0.08}
          stroke={senderColor}
          strokeOpacity={0.45}
          strokeWidth={1.5}
        />
        <text
          x={22}
          y={layout.senderTop + 17}
          fontSize={10.5}
          fontWeight={700}
          fill="var(--text-main)"
        >
          SENDER: {pathway.sender} (Ligands)
        </text>

        {/* Extracellular Space label */}
        <text
          x={width / 2}
          y={layout.senderBottom + 24}
          textAnchor="middle"
          fontSize={9.5}
          fontWeight={600}
          letterSpacing="0.08em"
          fill="var(--text-muted)"
        >
          EXTRACELLULAR SPACE
        </text>

        {/* Receiver Cell Band */}
        <rect
          x={10}
          y={layout.receiverTop}
          width={width - 20}
          height={layout.receiverBottom - layout.receiverTop}
          rx={12}
          fill={receiverColor}
          fillOpacity={0.07}
          stroke={receiverColor}
          strokeOpacity={0.45}
          strokeWidth={1.5}
        />
        <text
          x={22}
          y={layout.receiverTop + 17}
          fontSize={10.5}
          fontWeight={700}
          fill="var(--text-main)"
        >
          RECEIVER: {pathway.receiver}
        </text>

        {/* Membrane dashed guide behind receptors */}
        <line
          x1={18}
          y1={layout.membraneY}
          x2={width - 18}
          y2={layout.membraneY}
          stroke={receiverColor}
          strokeOpacity={0.3}
          strokeDasharray="4 4"
          strokeWidth={1.2}
        />

        {/* Receiver Nucleus Band */}
        {layout.hasTfs && (
          <>
            <rect
              x={22}
              y={layout.nucleusTop}
              width={width - 44}
              height={layout.nucleusBottom - layout.nucleusTop}
              rx={10}
              fill="#64748b"
              fillOpacity={0.09}
              stroke="#64748b"
              strokeOpacity={0.35}
              strokeDasharray="3 3"
              strokeWidth={1.2}
            />
            <text
              x={34}
              y={layout.nucleusTop + 16}
              fontSize={9.5}
              fontWeight={700}
              letterSpacing="0.05em"
              fill="var(--text-muted)"
            >
              NUCLEUS (Transcription Factors)
            </text>
          </>
        )}

        {/* Directed Edges */}
        {pathway.edges.map((e, i) => {
          const from = layout.placed.get(e.from);
          const to = layout.placed.get(e.to);
          if (!from || !to) return null;
          return (
            <path
              key={`${e.from}-${e.to}-${i}`}
              d={edgePathD(from, to, nodeW)}
              fill="none"
              stroke={e.sign < 0 ? "#ef4444" : "#94a3b8"}
              strokeOpacity={0.65}
              strokeWidth={1.4}
              markerEnd={`url(#arrow-${side})`}
            />
          );
        })}

        {/* Pathway Nodes */}
        {[...layout.placed.values()].map((node) => {
          const isSelected = node.id === selectedNodeId;
          const isSig = node.padj !== null && node.padj < 0.05;

          const style =
            mode === "log2fc"
              ? log2FcStyle(node.log2fc)
              : pureRnaStyle(
                  side === "test" ? node.testMeanExpr : node.refMeanExpr,
                  maxRna,
                );

          const subtitle =
            mode === "log2fc"
              ? node.log2fc !== null
                ? `${node.log2fc >= 0 ? "+" : ""}${node.log2fc.toFixed(2)} FC`
                : "n/a"
              : side === "test"
                ? `${node.testDetectedPct.toFixed(0)}% · ${node.testMeanExpr.toFixed(2)}`
                : `${node.refDetectedPct.toFixed(0)}% · ${node.refMeanExpr.toFixed(2)}`;

          return (
            <g
              key={node.id}
              onClick={() => onSelectNode(isSelected ? null : node.id)}
              className="cursor-pointer"
            >
              <rect
                x={node.x}
                y={node.y}
                width={nodeW}
                height={NODE_H}
                rx={7}
                fill={style.fill}
                stroke={
                  isSelected
                    ? "var(--primary)"
                    : isSig && mode === "log2fc"
                      ? "#ffffff"
                      : "rgba(15,23,42,0.22)"
                }
                strokeWidth={isSelected ? 2.8 : isSig && mode === "log2fc" ? 2 : 1}
              />
              <text
                x={node.x + nodeW / 2}
                y={node.y + 13.5}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={700}
                fill={style.text}
              >
                {node.label.length > 11
                  ? `${node.label.slice(0, 10)}…`
                  : node.label}
              </text>
              <text
                x={node.x + nodeW / 2}
                y={node.y + 26.5}
                textAnchor="middle"
                fontSize={9}
                fill={style.text}
                fillOpacity={0.88}
              >
                {subtitle}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function PathwayDiagram2D({
  pathway,
  metricMode,
  selectedNodeId,
  onSelectNode,
  senderColor,
  receiverColor,
  svgContainerRef,
}: Props) {
  const maxRna = useMemo(
    () =>
      Math.max(
        ...pathway.nodes.flatMap((n) => [n.testMeanExpr, n.refMeanExpr]),
        0.5,
      ),
    [pathway],
  );

  return (
    <div className="flex-1 overflow-y-auto p-4 bg-app/50 space-y-3">
      {/* Legend strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-borderLight bg-panel px-3.5 py-2 text-[11px] text-textMuted">
        {metricMode === "log2fc" ? (
          <div className="flex items-center gap-2.5">
            <span className="font-semibold text-textMain">
              Higher in {pathway.comparison.reference}
            </span>
            <span
              className="w-32 h-2.5 rounded-full inline-block border border-borderLight"
              style={{ background: LOG2FC_GRADIENT }}
            />
            <span className="font-semibold text-textMain">
              Higher in {pathway.comparison.test}
            </span>
            <span className="ml-2 text-[10px]">
              (White outline = padj &lt; 0.05)
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="font-semibold text-textMain">
              Pure RNA Mean Expression (log2):
            </span>
            <span>0</span>
            <span
              className="w-32 h-2.5 rounded-full inline-block border border-borderLight"
              style={{ background: PURE_RNA_GRADIENT }}
            />
            <span>{maxRna.toFixed(2)}</span>
          </div>
        )}
        <span>Click any node to compare slides &amp; samples on the right</span>
      </div>

      {/* Single log2FC Diagram OR Side-by-Side Pure RNA Diagrams */}
      <div ref={svgContainerRef}>
        {metricMode === "log2fc" ? (
          <div className="max-w-3xl mx-auto">
            <SingleDiagram
              title={`log₂ Fold Change: ${pathway.comparison.test} vs ${pathway.comparison.reference}`}
              pathway={pathway}
              width={680}
              nodeW={106}
              mode="log2fc"
              side="combined"
              maxRna={maxRna}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
              senderColor={senderColor}
              receiverColor={receiverColor}
            />
          </div>
        ) : (
          <div className="flex flex-wrap gap-4">
            <SingleDiagram
              title={`${pathway.comparison.test} (Pure RNA)`}
              accentHex={TEST_COLOR_HEX}
              pathway={pathway}
              width={480}
              nodeW={96}
              mode="rna"
              side="test"
              maxRna={maxRna}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
              senderColor={senderColor}
              receiverColor={receiverColor}
            />
            <SingleDiagram
              title={`${pathway.comparison.reference} (Pure RNA)`}
              accentHex={REF_COLOR_HEX}
              pathway={pathway}
              width={480}
              nodeW={96}
              mode="rna"
              side="ref"
              maxRna={maxRna}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
              senderColor={senderColor}
              receiverColor={receiverColor}
            />
          </div>
        )}
      </div>
    </div>
  );
}
