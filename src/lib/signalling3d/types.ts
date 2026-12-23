export type SignallingComparison = {
  id: string;
  test: string;
  reference: string;
  label: string;
};

export type ConditionSampleInfo = {
  sampleId: string;
  slideId: string;
  cells: number;
};

export type SignallingLrItem = {
  id: string;
  ligand: string;
  receptor: string;
  score: number;
  source: string;
};

export type SignallingPairInfo = {
  sender: string;
  receiver: string;
  lrCount: number;
  hasCausalByComp: Record<string, string>;
  topLrs: SignallingLrItem[];
};

export type SignallingCatalog = {
  celltypeCol: string;
  treatmentCol: string;
  slideCol: string;
  sampleCol: string;
  cellTypes: string[];
  conditions: string[];
  comparisons: SignallingComparison[];
  conditionSamples: Record<string, ConditionSampleInfo[]>;
  pairs: SignallingPairInfo[];
  lianaLrs: { id: string; ligand: string; receptor: string; source: string }[];
  hasCausalCcc: boolean;
  hasConditionsDe: boolean;
};

export type PathwayNodeKind = "ligand" | "receptor" | "signalling" | "tf";

export type PathwayNode = {
  id: string;
  label: string;
  gene: string;
  kind: PathwayNodeKind;
  cellType: string;
  level: number;
  measured: boolean;
  log2fc: number | null;
  fcSource: "DESeq2" | "PureRNA";
  padj: number | null;
  baseMean: number | null;
  testCells: number;
  testDetectedPct: number;
  testMeanExpr: number;
  refCells: number;
  refDetectedPct: number;
  refMeanExpr: number;
};

export type PathwayEdge = {
  from: string;
  to: string;
  sign: number;
  weight: number;
};

export type SampleGeneStat = {
  sampleId: string;
  slideId: string;
  condition: string;
  cells: number;
  detectedPct: number;
  meanExpr: number;
};

export type SignallingPathwayPayload = {
  comparison: { id: string; test: string; reference: string };
  sender: string;
  receiver: string;
  selectedLr: string;
  hasCausalCascade: boolean;
  ligands: SignallingLrItem[];
  nodes: PathwayNode[];
  edges: PathwayEdge[];
  samplesByNode: Record<string, SampleGeneStat[]>;
};

export type MetricMode = "log2fc" | "rna";

// Diverging condition palette (matching Spatial3DModelling: Orange = Test/Diseased, Blue = Control/Healthy)
export const TEST_COLOR_HEX = "#ff8a3d";
export const REF_COLOR_HEX = "#56a8f5";
export const NEUTRAL_COLOR_HEX = "#475569";

function mixRgb(a: [number, number, number], b: [number, number, number], t: number) {
  const c = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * c),
    Math.round(a[1] + (b[1] - a[1]) * c),
    Math.round(a[2] + (b[2] - a[2]) * c),
  ] as [number, number, number];
}

function rgbToHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function textOnRgb([r, g, b]: [number, number, number]) {
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.56 ? "#0f172a" : "#ffffff";
}

/** Diverging blue (ref higher) <-> slate (0) <-> orange (test higher), saturating at |log2FC| = 1.5 */
export function log2FcStyle(log2fc: number | null): { fill: string; text: string } {
  if (log2fc === null || !Number.isFinite(log2fc)) {
    return { fill: "#334155", text: "#e2e8f0" };
  }
  const neutral: [number, number, number] = [45, 55, 72];
  const testPole: [number, number, number] = [255, 138, 61];
  const refPole: [number, number, number] = [86, 168, 245];
  const t = Math.min(Math.abs(log2fc) / 1.5, 1);
  const rgb = mixRgb(neutral, log2fc >= 0 ? testPole : refPole, t);
  return { fill: rgbToHex(rgb), text: textOnRgb(rgb) };
}

/** Pure RNA expression scale (dark slate -> berry magenta -> warm gold), sqrt-scaled */
export function pureRnaStyle(meanExpr: number, maxExpr: number): { fill: string; text: string } {
  const top = Math.max(maxExpr, 0.25);
  const t = Math.sqrt(Math.max(0, Math.min(meanExpr / top, 1)));
  const low: [number, number, number] = [38, 46, 66];
  const mid: [number, number, number] = [214, 56, 128];
  const high: [number, number, number] = [255, 232, 115];
  const rgb = t < 0.5 ? mixRgb(low, mid, t * 2) : mixRgb(mid, high, (t - 0.5) * 2);
  return { fill: rgbToHex(rgb), text: textOnRgb(rgb) };
}

export const LOG2FC_GRADIENT =
  "linear-gradient(to right, #56a8f5, #2d3748, #ff8a3d)";
export const PURE_RNA_GRADIENT =
  "linear-gradient(to right, #262e42, #d63880, #ffe873)";
