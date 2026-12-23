export type Bounds2D = {
  min: [number, number];
  max: [number, number];
};

export type Tissue3DSampleMeta = {
  id: string;
  start: number;
  count: number;
  bounds: Bounds2D;
  conditionLabel: string;
  secondaryLabel: string;
  countsByType: number[];
};

export type Tissue3DZStats = {
  column: string | null;
  min: number;
  max: number;
  span: number;
  isRelative: boolean;
};

export type Tissue3DApiPayload = {
  slide: string;
  sample: string;
  category: string;
  embedding: string;
  hasUmap: boolean;
  hasMeasuredZ: boolean;
  zStats: Tissue3DZStats;
  cellCount: number;
  bounds: Bounds2D;
  cellTypeNames: string[];
  cellTypeCounts: number[];
  availableLabelCols: string[];
  activeLabelCol: string;
  samples: Tissue3DSampleMeta[];
  buffers: {
    positions: string;
    umap: string;
    sizes: string;
    cellTypes: string;
    density: string;
  };
};

export type Tissue3DDecodedSlide = Omit<Tissue3DApiPayload, "buffers"> & {
  positions: Float32Array;
  umap: Float32Array;
  sizes: Uint8Array;
  cellTypes: Uint8Array;
  density: Uint16Array;
};

export type Tissue3DNeighborResponse = {
  cellIdx: number;
  cellId: string;
  sampleId: string;
  cellType: string;
  coords: [number, number, number | null];
  nearestUm: number;
  radiusUm: number;
  maxContactUm: number;
  directNeighbours: number[];
  directByType: { name: string; count: number }[];
  neighbourhoodTotal: number;
  neighbourhoodByType: { name: string; count: number; percent: number }[];
  details: Record<string, string | number>;
};

export type CompartmentDef = {
  id: string;
  name: string;
  members: string[]; // cell type names assigned to this compartment
};

export type DepthMode = "flat" | "measured" | "compartments" | "cellTypes";

export type FeatureOverlayApiPayload = {
  featureName: string;
  featureType: string;
  cellCount: number;
  min: number;
  max: number;
  scaleMax: number;
  nonzeroPct: number;
  values: string;
};

export type DecodedFeatureOverlay = Omit<FeatureOverlayApiPayload, "values"> & {
  values: Uint8Array;
};

export function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = window.atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function decodeFeatureOverlay(
  raw: FeatureOverlayApiPayload,
): DecodedFeatureOverlay {
  return {
    featureName: raw.featureName,
    featureType: raw.featureType,
    cellCount: raw.cellCount,
    min: raw.min,
    max: raw.max,
    scaleMax: raw.scaleMax,
    nonzeroPct: raw.nonzeroPct,
    values: decodeBase64ToBytes(raw.values),
  };
}

export function decodeTissue3DPayload(
  raw: Tissue3DApiPayload,
): Tissue3DDecodedSlide {
  const posBytes = decodeBase64ToBytes(raw.buffers.positions);
  const umapBytes = decodeBase64ToBytes(raw.buffers.umap);
  const sizeBytes = decodeBase64ToBytes(raw.buffers.sizes);
  const typeBytes = decodeBase64ToBytes(raw.buffers.cellTypes);
  const densBytes = decodeBase64ToBytes(raw.buffers.density);

  return {
    slide: raw.slide,
    sample: raw.sample,
    category: raw.category,
    embedding: raw.embedding,
    hasUmap: raw.hasUmap,
    hasMeasuredZ: raw.hasMeasuredZ,
    zStats: raw.zStats,
    cellCount: raw.cellCount,
    bounds: raw.bounds,
    cellTypeNames: raw.cellTypeNames,
    cellTypeCounts: raw.cellTypeCounts,
    availableLabelCols: raw.availableLabelCols,
    activeLabelCol: raw.activeLabelCol,
    samples: raw.samples,
    positions: new Float32Array(
      posBytes.buffer,
      posBytes.byteOffset,
      posBytes.byteLength / 4,
    ),
    umap: new Float32Array(
      umapBytes.buffer,
      umapBytes.byteOffset,
      umapBytes.byteLength / 4,
    ),
    sizes: sizeBytes,
    cellTypes: typeBytes,
    density: new Uint16Array(
      densBytes.buffer,
      densBytes.byteOffset,
      densBytes.byteLength / 2,
    ),
  };
}


export type PolygonMeshApiPayload = {
  available: boolean;
  tooLarge?: boolean;
  reason?: string;
  cellCount: number;
  maxCells?: number;
  polygonCount?: number;
  vertexCount?: number;
  buffers?: {
    positions: string;
    cellIndices: string;
    types: string;
    triIndices: string;
    edgeIndices: string;
  };
};

export type DecodedPolygonMesh = {
  cellCount: number;
  polygonCount: number;
  vertexCount: number;
  positions: Float32Array;
  cellIndices: Uint32Array;
  types: Uint8Array;
  triIndices: Uint32Array;
  edgeIndices: Uint32Array;
};

export function decodePolygonMesh(
  raw: PolygonMeshApiPayload,
): DecodedPolygonMesh | null {
  if (!raw.available || !raw.buffers) return null;
  const posB = decodeBase64ToBytes(raw.buffers.positions);
  const cellB = decodeBase64ToBytes(raw.buffers.cellIndices);
  const typeB = decodeBase64ToBytes(raw.buffers.types);
  const triB = decodeBase64ToBytes(raw.buffers.triIndices);
  const edgeB = decodeBase64ToBytes(raw.buffers.edgeIndices);
  return {
    cellCount: raw.cellCount,
    polygonCount: raw.polygonCount ?? 0,
    vertexCount: raw.vertexCount ?? 0,
    positions: new Float32Array(posB.buffer, posB.byteOffset, posB.byteLength / 4),
    cellIndices: new Uint32Array(cellB.buffer, cellB.byteOffset, cellB.byteLength / 4),
    types: typeB,
    triIndices: new Uint32Array(triB.buffer, triB.byteOffset, triB.byteLength / 4),
    edgeIndices: new Uint32Array(edgeB.buffer, edgeB.byteOffset, edgeB.byteLength / 4),
  };
}
