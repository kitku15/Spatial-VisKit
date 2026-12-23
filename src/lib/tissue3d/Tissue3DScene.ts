import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  fragmentShader,
  highlightFragmentShader,
  highlightVertexShader,
  MAX_CELL_TYPES,
  polygonBorderFragmentShader,
  polygonFragmentShader,
  polygonVertexShader,
  vertexShader,
} from "./shaders";
import type {
  Bounds2D,
  DecodedPolygonMesh,
  Tissue3DDecodedSlide,
} from "./types";

export const NEIGHBOURHOOD_RADIUS_UM = 54;

const MAX_CELL_EDGES = 96;
const FOV = 45;
const CELL_RADIUS_UM = 4.2;
const IDLE_MS = 170;
const CLICK_MAX_MOVE_PX = 5;
const PICK_MIN_RADIUS_PX = 11;
const BACKGROUND = 0x0b0e14;

export type SampleLabelAnchor = {
  element: HTMLElement;
  x: number;
  y: number;
  side: "top" | "left" | "right";
};

export type LayerLabelAnchor = {
  element: HTMLElement;
  offset: number;
};

export type ViewportWorldBounds = {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  spanUm: number;
};

export type CellPolygonItem = {
  i: number;
  p: [number, number][];
};

export type ViewParams = {
  zScale: number;
  measured: number;
  layer: number;
  layerGap: number;
  umap: number;
  umapCenterX: number;
  umapCenterY: number;
  umapSize: number;
  focus: number;
};

type CameraPose = { position: THREE.Vector3; target: THREE.Vector3 };

export type CameraSyncState = {
  pos: [number, number, number];
  target: [number, number, number];
};

/** Lift very dark palette colours slightly so they stay legible on the #0b0e14 3D canvas. */
export function displayColor3D(hex: string): THREE.Color {
  const color = new THREE.Color(hex || "#94a3b8");
  const lum = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return lum < 0.2 ? color.lerp(new THREE.Color(0xffffff), 0.36) : color;
}

function spreadVertically(
  labels: { y: number; height: number }[],
  top: number,
  bottom: number,
  gap: number,
) {
  const inOrder = [...labels].sort((a, b) => a.y - b.y);
  let next = top;
  for (const l of inOrder) {
    l.y = Math.max(l.y, next);
    next = l.y + l.height + gap;
  }
  let limit = bottom;
  for (const l of inOrder.reverse()) {
    l.y = Math.min(l.y, limit - l.height);
    limit = l.y - gap;
  }
}

export class Tissue3DScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private umapCamera: THREE.PerspectiveCamera;
  private umapControls: OrbitControls;
  private externalControlsEnabled = true;
  private material: THREE.ShaderMaterial;

  private clouds: {
    points: THREE.Points;
    start: number;
    count: number;
    sample: string;
  }[] = [];

  private positions: Float32Array | null = null;
  private cellTypes: Uint8Array | null = null;
  private umap: Float32Array | null = null;
  private featureAttr: THREE.BufferAttribute | null = null;
  private lassoAttr: THREE.BufferAttribute | null = null;
  private slideBounds: Bounds2D | null = null;
  private splitUmapMode = false;

  private highlight: THREE.Points;
  private edges: THREE.LineSegments;
  private polygonLines: THREE.LineSegments | null = null;
  private polygonMesh: THREE.Mesh | null = null;
  private polygonBorders: THREE.LineSegments | null = null;
  private polygonMaterial: THREE.ShaderMaterial | null = null;
  private polygonBorderMaterial: THREE.ShaderMaterial | null = null;
  private meshCellIndices: Uint32Array | null = null;
  private meshFeatureAttr: THREE.BufferAttribute | null = null;
  private meshLassoAttr: THREE.BufferAttribute | null = null;
  private lastFeatureValues: Uint8Array | null = null;
  private lastLassoMask: Uint8Array | null = null;
  private lassoActive = false;
  private renderPolygons = true;
  private edgeCells: number[] = [];
  private pickedCell: number | null = null;
  private pointerStart: { x: number; y: number } | null = null;

  private sampleLabels: SampleLabelAnchor[] = [];
  private layerLabels: LayerLabelAnchor[] = [];
  private layerLabelRightInset = 0;

  onCellPicked: ((index: number | null) => void) | null = null;
  onClearLasso: (() => void) | null = null;
  onViewportSettled: ((bounds: ViewportWorldBounds | null) => void) | null = null;
  onCameraChange: ((state: CameraSyncState) => void) | null = null;
  private suppressCameraBroadcast = false;

  private view: ViewParams = {
    zScale: 600,
    measured: 0,
    layer: 0,
    layerGap: 260,
    umap: 0,
    umapCenterX: 0,
    umapCenterY: 0,
    umapSize: 1000,
    focus: 0,
  };

  private animation: {
    start: number;
    duration: number;
    fromView: ViewParams;
    toView: ViewParams;
    pose: { from: CameraPose; to: CameraPose } | null;
    layerOffsets: { from: number[]; to: number[] } | null;
  } | null = null;

  private rafId = 0;
  private lastActive = -Infinity;
  private dirty = true;
  private controlsChanged = false;
  private moving = false;
  private resizeObserver: ResizeObserver;

  constructor(private container: HTMLElement) {
    THREE.ColorManagement.enabled = false;

    // Create canvas explicitly with data-no-preserve-buffer so canvasPatch.js
    // does NOT force preserveDrawingBuffer:true (keeps Three.js at full 60 FPS).
    const canvas = document.createElement("canvas");
    canvas.dataset.noPreserveBuffer = "true";
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(BACKGROUND);
    container.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 5, 300_000);
    this.camera.up.set(0, 0, 1);

    this.umapCamera = new THREE.PerspectiveCamera(FOV, 1, 5, 300_000);
    this.umapCamera.up.set(0, 0, 1);

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uPalette: {
          value: Array.from({ length: MAX_CELL_TYPES }, () => new THREE.Color()),
        },
        uEmphasis: { value: new Array(MAX_CELL_TYPES).fill(1) },
        uLayerIndex: { value: new Array(MAX_CELL_TYPES).fill(0) },
        uZScale: { value: this.view.zScale },
        uMeasured: { value: 0 },
        uLayer: { value: 0 },
        uLayerGap: { value: this.view.layerGap },
        uUmap: { value: 0 },
        uUmapCenter: { value: new THREE.Vector2() },
        uUmapSize: { value: 1000 },
        uFocus: { value: 0 },
        uFocusCenter: { value: new THREE.Vector2() },
        uFocusRadius: { value: NEIGHBOURHOOD_RADIUS_UM },
        uFocusRange: { value: new THREE.Vector2() },
        uLassoActive: { value: 0 },
        uRadius: { value: CELL_RADIUS_UM },
        uProjScale: { value: 1 },
        uFeatureMode: { value: 0 },
        uFeatureThreshold: { value: 0 },
        uColorMap: { value: 0 },
      },
    });

    const hlGeo = new THREE.BufferGeometry();
    hlGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0, 0, 0], 3),
    );
    this.highlight = new THREE.Points(
      hlGeo,
      new THREE.ShaderMaterial({
        vertexShader: highlightVertexShader,
        fragmentShader: highlightFragmentShader,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.highlight.frustumCulled = false;
    this.highlight.renderOrder = 2;
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    const edgesGeo = new THREE.BufferGeometry();
    edgesGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(MAX_CELL_EDGES * 2 * 3), 3),
    );
    this.edges = new THREE.LineSegments(
      edgesGeo,
      new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.edges.frustumCulled = false;
    this.edges.renderOrder = 1;
    this.edges.visible = false;
    this.scene.add(this.edges);

    // Capture-phase routing ensures only the hovered half-pane's OrbitControls
    // responds to drag/zoom when Side-by-Side mode is active.
    canvas.addEventListener("pointerdown", this.onSplitRoutePointer, { capture: true });
    canvas.addEventListener("wheel", this.onSplitRouteWheel, { capture: true, passive: true });

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", () => {
      this.controlsChanged = true;
      if (!this.suppressCameraBroadcast && this.onCameraChange) {
        const p = this.camera.position;
        const t = this.controls.target;
        this.onCameraChange({
          pos: [p.x, p.y, p.z],
          target: [t.x, t.y, t.z],
        });
      }
    });
    this.controls.addEventListener("start", () => {
      this.animation = null;
    });

    this.umapControls = new OrbitControls(this.umapCamera, canvas);
    this.umapControls.enableDamping = false;
    this.umapControls.enableRotate = false;
    this.umapControls.zoomToCursor = true;
    this.umapControls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.umapControls.enabled = false;
    this.umapControls.addEventListener("change", () => {
      this.controlsChanged = true;
    });

    canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.applyView();
    this.rafId = requestAnimationFrame(this.onFrame);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onSplitRoutePointer, { capture: true });
    canvas.removeEventListener("wheel", this.onSplitRouteWheel, { capture: true });
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();
    this.umapControls.dispose();
    this.clearClouds();
    this.clearPolygons();
    this.clearPolygonMesh();
    this.highlight.geometry.dispose();
    (this.highlight.material as THREE.Material).dispose();
    this.edges.geometry.dispose();
    (this.edges.material as THREE.Material).dispose();
    this.material.dispose();
    this.renderer.dispose();
    canvas.remove();
  }

  private clearPolygonMesh() {
    if (this.polygonMesh) {
      this.scene.remove(this.polygonMesh);
      this.polygonMesh.geometry.dispose();
      this.polygonMesh = null;
    }
    if (this.polygonBorders) {
      this.scene.remove(this.polygonBorders);
      this.polygonBorders.geometry.dispose();
      this.polygonBorders = null;
    }
    if (this.polygonMaterial) {
      this.polygonMaterial.dispose();
      this.polygonMaterial = null;
    }
    if (this.polygonBorderMaterial) {
      this.polygonBorderMaterial.dispose();
      this.polygonBorderMaterial = null;
    }
    this.meshCellIndices = null;
    this.meshFeatureAttr = null;
    this.meshLassoAttr = null;
  }

  setRenderPolygons(enabled: boolean) {
    this.renderPolygons = enabled;
    this.dirty = true;
  }

  setPolygonMesh(mesh: DecodedPolygonMesh | null) {
    this.clearPolygonMesh();
    if (!mesh || mesh.vertexCount === 0) {
      this.dirty = true;
      return;
    }

    const posAttr = new THREE.BufferAttribute(mesh.positions, 3);
    const typeAttr = new THREE.BufferAttribute(mesh.types, 1);
    const cellIdxFloat = new Float32Array(mesh.cellIndices.length);
    for (let i = 0; i < mesh.cellIndices.length; i++) {
      cellIdxFloat[i] = mesh.cellIndices[i];
    }
    const cellIdxAttr = new THREE.BufferAttribute(cellIdxFloat, 1);

    const featArr = new Uint8Array(mesh.vertexCount);
    if (this.lastFeatureValues) {
      const src = this.lastFeatureValues;
      for (let i = 0; i < mesh.vertexCount; i++) {
        featArr[i] = src[mesh.cellIndices[i]] ?? 0;
      }
    }
    const featAttr = new THREE.BufferAttribute(featArr, 1, true);

    const lassoArr = new Uint8Array(mesh.vertexCount);
    if (this.lastLassoMask) {
      const src = this.lastLassoMask;
      for (let i = 0; i < mesh.vertexCount; i++) {
        lassoArr[i] = src[mesh.cellIndices[i]] ?? 0;
      }
    }
    const meshLassoAttr = new THREE.BufferAttribute(lassoArr, 1, true);

    this.meshCellIndices = mesh.cellIndices;
    this.meshFeatureAttr = featAttr;
    this.meshLassoAttr = meshLassoAttr;

    const fillGeo = new THREE.BufferGeometry();
    fillGeo.setAttribute("position", posAttr);
    fillGeo.setAttribute("aType", typeAttr);
    fillGeo.setAttribute("aFeature", featAttr);
    fillGeo.setAttribute("aCellIndex", cellIdxAttr);
    fillGeo.setAttribute("aLasso", meshLassoAttr);
    fillGeo.setIndex(new THREE.BufferAttribute(mesh.triIndices, 1));

    // Share the exact same uniform object references with this.material so palette,
    // emphasis, Z-scale, compartments, focus, lasso, and feature overlays stay 100% synced!
    const sharedUniforms = {
      ...this.material.uniforms,
      uZOffset: { value: 0.0 },
    };
    this.polygonMaterial = new THREE.ShaderMaterial({
      vertexShader: polygonVertexShader,
      fragmentShader: polygonFragmentShader,
      uniforms: sharedUniforms,
      side: THREE.DoubleSide,
    });
    this.polygonMesh = new THREE.Mesh(fillGeo, this.polygonMaterial);
    this.polygonMesh.frustumCulled = false;
    this.scene.add(this.polygonMesh);

    const borderGeo = new THREE.BufferGeometry();
    borderGeo.setAttribute("position", posAttr);
    borderGeo.setAttribute("aType", typeAttr);
    borderGeo.setAttribute("aFeature", featAttr);
    borderGeo.setAttribute("aCellIndex", cellIdxAttr);
    borderGeo.setAttribute("aLasso", meshLassoAttr);
    borderGeo.setIndex(new THREE.BufferAttribute(mesh.edgeIndices, 1));

    this.polygonBorderMaterial = new THREE.ShaderMaterial({
      vertexShader: polygonVertexShader,
      fragmentShader: polygonBorderFragmentShader,
      uniforms: {
        ...this.material.uniforms,
        uZOffset: { value: 0.6 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.polygonBorders = new THREE.LineSegments(
      borderGeo,
      this.polygonBorderMaterial,
    );
    this.polygonBorders.frustumCulled = false;
    this.polygonBorders.renderOrder = 1;
    this.scene.add(this.polygonBorders);

    this.dirty = true;
  }

  private clearPolygons() {
    if (!this.polygonLines) return;
    this.scene.remove(this.polygonLines);
    this.polygonLines.geometry.dispose();
    (this.polygonLines.material as THREE.Material).dispose();
    this.polygonLines = null;
  }

  setControlsEnabled(enabled: boolean) {
    this.externalControlsEnabled = enabled;
    if (!enabled) {
      this.controls.enabled = false;
      this.umapControls.enabled = false;
    } else if (!this.splitUmapMode) {
      this.controls.enabled = true;
      this.umapControls.enabled = false;
    } else {
      this.controls.enabled = true;
      this.umapControls.enabled = false;
    }
  }

  private routeSplitControls(clientX: number) {
    if (!this.externalControlsEnabled) {
      this.controls.enabled = false;
      this.umapControls.enabled = false;
      return;
    }
    if (!this.splitUmapMode) {
      this.controls.enabled = true;
      this.umapControls.enabled = false;
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    const isRight = clientX >= rect.left + rect.width / 2;
    this.controls.enabled = !isRight;
    this.umapControls.enabled = isRight;
  }

  private onSplitRoutePointer = (e: PointerEvent) => {
    this.routeSplitControls(e.clientX);
  };

  private onSplitRouteWheel = (e: WheelEvent) => {
    this.routeSplitControls(e.clientX);
  };

  /** Highlight only the specified viewer cell indices across both Tissue and UMAP (or clear with null). */
  setLassoMask(indices: number[] | null) {
    const u = this.material.uniforms;
    if (!indices || indices.length === 0 || !this.lassoAttr || !this.cellTypes) {
      this.lassoActive = false;
      this.lastLassoMask = null;
      u.uLassoActive.value = 0;
      this.dirty = true;
      return;
    }
    const n = this.cellTypes.length;
    const mask = new Uint8Array(n);
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      if (idx >= 0 && idx < n) mask[idx] = 255;
    }
    (this.lassoAttr.array as Uint8Array).set(mask);
    this.lassoAttr.needsUpdate = true;

    if (this.meshLassoAttr && this.meshCellIndices) {
      const dst = this.meshLassoAttr.array as Uint8Array;
      const cellIdx = this.meshCellIndices;
      for (let i = 0; i < dst.length; i++) {
        dst[i] = mask[cellIdx[i]] ?? 0;
      }
      this.meshLassoAttr.needsUpdate = true;
    }

    this.lastLassoMask = mask;
    this.lassoActive = true;
    u.uLassoActive.value = 1;
    this.dirty = true;
  }

  setPolygons(polygons: CellPolygonItem[]) {
    this.clearPolygons();
    if (!polygons.length || !this.cellTypes) {
      this.dirty = true;
      return;
    }

    // Count total line segments across all polygon rings
    let segCount = 0;
    for (const item of polygons) {
      if (item.p.length >= 3) segCount += item.p.length;
    }
    if (segCount === 0) {
      this.dirty = true;
      return;
    }

    const posArr = new Float32Array(segCount * 2 * 3);
    const colArr = new Float32Array(segCount * 2 * 3);
    const palette = this.material.uniforms.uPalette.value as THREE.Color[];
    const emphasis = this.material.uniforms.uEmphasis.value as number[];
    const isFeature = (this.material.uniforms.uFeatureMode.value as number) > 0.5;
    let offset = 0;

    for (const item of polygons) {
      const ring = item.p;
      const m = ring.length;
      if (m < 3) continue;
      const t = this.cellTypes[item.i] ?? 0;
      const dim = emphasis[t] <= 0.01 ? 0.22 : 1.0;
      const c = isFeature ? new THREE.Color(0xe2e8f0) : palette[t] ?? new THREE.Color(0xffffff);
      const r = c.r * dim;
      const g = c.g * dim;
      const b = c.b * dim;

      for (let k = 0; k < m; k++) {
        const a = ring[k];
        const next = ring[(k + 1) % m];
        posArr[offset] = a[0];
        posArr[offset + 1] = a[1];
        posArr[offset + 2] = 3.0;
        colArr[offset] = r;
        colArr[offset + 1] = g;
        colArr[offset + 2] = b;

        posArr[offset + 3] = next[0];
        posArr[offset + 4] = next[1];
        posArr[offset + 5] = 3.0;
        colArr[offset + 6] = r;
        colArr[offset + 7] = g;
        colArr[offset + 8] = b;
        offset += 6;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    this.polygonLines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      }),
    );
    this.polygonLines.frustumCulled = false;
    this.polygonLines.renderOrder = 1;
    this.scene.add(this.polygonLines);
    this.dirty = true;
  }

  /** Return viewer indices of all non-dimmed cells whose screen position falls inside the lasso polygon. */
  selectCellsInScreenLasso(screenPts: [number, number][]): number[] {
    if (!this.positions || !this.cellTypes || !this.umap || screenPts.length < 3) {
      return [];
    }
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return [];

    // Determine whether lasso was drawn in left (Spatial) or right (UMAP) pane if splitUmapMode
    let paneLeft = 0;
    let paneW = w;
    let useUmap = this.view.umap;
    if (this.splitUmapMode) {
      const avgX = screenPts.reduce((s, p) => s + p[0], 0) / screenPts.length;
      const halfW = Math.floor(w / 2);
      if (avgX < halfW) {
        paneLeft = 0;
        paneW = halfW;
        useUmap = 0;
      } else {
        paneLeft = halfW;
        paneW = w - halfW;
        useUmap = 1;
      }
    }

    // Bounding box of lasso in screen space for fast rejection
    let minSx = Infinity, maxSx = -Infinity, minSy = Infinity, maxSy = -Infinity;
    for (const [sx, sy] of screenPts) {
      if (sx < minSx) minSx = sx;
      if (sx > maxSx) maxSx = sx;
      if (sy < minSy) minSy = sy;
      if (sy > maxSy) maxSy = sy;
    }

    const activeCam = this.splitUmapMode && useUmap > 0.5 ? this.umapCamera : this.camera;
    activeCam.updateMatrixWorld();
    const mvp = new THREE.Matrix4().multiplyMatrices(
      activeCam.projectionMatrix,
      activeCam.matrixWorldInverse,
    );
    const m = mvp.elements;
    const emphasis = this.material.uniforms.uEmphasis.value as number[];
    const layerIdx = this.material.uniforms.uLayerIndex.value as number[];

    const ucx = this.view.umapCenterX;
    const ucy = this.view.umapCenterY;
    const usz = this.view.umapSize;
    const zMul = this.view.zScale * this.view.measured * (1 - useUmap);
    const lMul = this.view.layerGap * this.view.layer;

    const selected: number[] = [];
    const n = this.cellTypes.length;
    const mPts = screenPts.length;

    for (let i = 0; i < n; i++) {
      const t = this.cellTypes[i];
      if (emphasis[t] <= 0.01) continue;

      const ox = this.positions[i * 3];
      const oy = this.positions[i * 3 + 1];
      const oz = this.positions[i * 3 + 2];
      const x = useUmap > 0 ? ox + (ucx + (this.umap[i * 2] - 0.5) * usz - ox) * useUmap : ox;
      const y = useUmap > 0 ? oy + (ucy + (this.umap[i * 2 + 1] - 0.5) * usz - oy) * useUmap : oy;
      const z = oz * zMul + layerIdx[t] * lMul;

      const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (clipW <= 0) continue;
      const ndcX = (m[0] * x + m[4] * y + m[8] * z + m[12]) / clipW;
      const ndcY = (m[1] * x + m[5] * y + m[9] * z + m[13]) / clipW;
      const sx = paneLeft + (ndcX * 0.5 + 0.5) * paneW;
      const sy = (-ndcY * 0.5 + 0.5) * h;

      if (sx < minSx || sx > maxSx || sy < minSy || sy > maxSy) continue;

      // Even-odd point-in-polygon test
      let inside = false;
      for (let a = 0, b = mPts - 1; a < mPts; b = a++) {
        const [xi, yi] = screenPts[a];
        const [xj, yj] = screenPts[b];
        if (yi > sy !== yj > sy && sx < ((xj - xi) * (sy - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
      }
      if (inside) selected.push(i);
    }
    return selected;
  }

  private emitViewportSettled() {
    if (!this.onViewportSettled) return;
    if (
      this.view.umap > 0.05 ||
      this.view.measured > 0.05 ||
      this.view.layer > 0.05
    ) {
      this.onViewportSettled(null);
      return;
    }
    const dist = Math.abs(this.camera.position.z - this.controls.target.z);
    const fovRad = THREE.MathUtils.degToRad(FOV);
    const halfH = Math.tan(fovRad / 2) * dist;
    const halfW = halfH * this.camera.aspect;
    const cx = this.controls.target.x;
    const cy = this.controls.target.y;
    this.onViewportSettled({
      xmin: cx - halfW,
      xmax: cx + halfW,
      ymin: cy - halfH,
      ymax: cy + halfH,
      spanUm: Math.max(halfW * 2, halfH * 2),
    });
  }

  private clearClouds() {
    for (const c of this.clouds) {
      this.scene.remove(c.points);
      c.points.geometry.dispose();
    }
    this.clouds = [];
  }

  setSlide(data: Tissue3DDecodedSlide, hexPalette: string[]) {
    this.clearClouds();
    this.clearPolygons();
    this.clearPolygonMesh();
    this.lastFeatureValues = null;
    this.lastLassoMask = null;
    this.lassoActive = false;
    this.material.uniforms.uLassoActive.value = 0;
    this.positions = data.positions;
    this.cellTypes = data.cellTypes;
    this.umap = data.umap;
    this.slideBounds = data.bounds;

    const posAttr = new THREE.BufferAttribute(data.positions, 3);
    const typeAttr = new THREE.BufferAttribute(data.cellTypes, 1);
    const sizeAttr = new THREE.BufferAttribute(data.sizes, 1, true);
    const umapAttr = new THREE.BufferAttribute(data.umap, 2);
    const featAttr = new THREE.BufferAttribute(
      new Uint8Array(data.cellCount),
      1,
      true,
    );
    const lassoAttr = new THREE.BufferAttribute(
      new Uint8Array(data.cellCount),
      1,
      true,
    );
    this.featureAttr = featAttr;
    this.lassoAttr = lassoAttr;

    for (const sample of data.samples) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", posAttr);
      geo.setAttribute("aType", typeAttr);
      geo.setAttribute("aSize", sizeAttr);
      geo.setAttribute("aUmap", umapAttr);
      geo.setAttribute("aFeature", featAttr);
      geo.setAttribute("aLasso", lassoAttr);
      geo.setDrawRange(sample.start, sample.count);

      const points = new THREE.Points(geo, this.material);
      points.frustumCulled = false;
      this.scene.add(points);
      this.clouds.push({
        points,
        start: sample.start,
        count: sample.count,
        sample: sample.id,
      });
    }

    // Center UMAP neatly in the middle of the slide's XY footprint
    const cx = (data.bounds.min[0] + data.bounds.max[0]) / 2;
    const cy = (data.bounds.min[1] + data.bounds.max[1]) / 2;
    const spanX = Math.max(data.bounds.max[0] - data.bounds.min[0], 100);
    const spanY = Math.max(data.bounds.max[1] - data.bounds.min[1], 100);
    const umapSize = Math.min(spanX, spanY) * 0.9;
    this.view.umapCenterX = cx;
    this.view.umapCenterY = cy;
    this.view.umapSize = umapSize;

    // Scale default Z relief & layer gap proportionally to tissue size
    const tissueSpan = Math.max(spanX, spanY);
    this.view.zScale = Math.max(120, Math.min(tissueSpan * 0.14, 1400));
    this.view.layerGap = Math.max(100, Math.min(tissueSpan * 0.08, 600));

    this.setPalette(hexPalette);
    this.setPickedCell(null);
    this.applyView();
    this.fitBounds(data.bounds, 0, this.view.measured > 0.5 || this.view.layer > 0.5 ? 0.85 : 0);
    this.fitUmapCamera();
  }

  setPalette(hexColors: string[]) {
    const { uPalette } = this.material.uniforms;
    for (let i = 0; i < Math.min(hexColors.length, MAX_CELL_TYPES); i++) {
      (uPalette.value[i] as THREE.Color).copy(displayColor3D(hexColors[i]));
    }
    this.dirty = true;
  }

  setDimmedTypes(dimmed: Set<number>) {
    const { uEmphasis } = this.material.uniforms;
    for (let i = 0; i < MAX_CELL_TYPES; i++) {
      uEmphasis.value[i] = dimmed.has(i) ? 0 : 1;
    }
    if (
      this.pickedCell !== null &&
      this.cellTypes &&
      dimmed.has(this.cellTypes[this.pickedCell])
    ) {
      this.setPickedCell(null);
    }
    this.dirty = true;
  }

  setUmapImmediate(value: number) {
    this.animation = null;
    this.view.umap = Math.max(0, Math.min(1, value));
    this.applyView();
  }

  animateUmap(target: number, duration = 550) {
    this.animateTo(null, { umap: target }, duration);
  }

  setZScale(scale: number) {
    this.view.zScale = scale;
    this.applyView();
  }

  setLayerGap(gap: number) {
    this.view.layerGap = gap;
    this.applyView();
  }

  setPointSizeScale(scale: number) {
    this.material.uniforms.uRadius.value = CELL_RADIUS_UM * Math.max(0.2, scale);
    this.dirty = true;
  }

  setFeatureValues(
    values: Uint8Array | null,
    threshold = 0,
    colormap: 0 | 1 | 2 = 0,
  ) {
    const u = this.material.uniforms;
    this.lastFeatureValues = values;
    if (!values || !this.featureAttr || values.length !== this.featureAttr.count) {
      u.uFeatureMode.value = 0;
      this.dirty = true;
      return;
    }
    (this.featureAttr.array as Uint8Array).set(values);
    this.featureAttr.needsUpdate = true;

    // Sync filled polygon mesh feature attribute too!
    if (this.meshFeatureAttr && this.meshCellIndices) {
      const dst = this.meshFeatureAttr.array as Uint8Array;
      const idx = this.meshCellIndices;
      for (let i = 0; i < dst.length; i++) {
        dst[i] = values[idx[i]] ?? 0;
      }
      this.meshFeatureAttr.needsUpdate = true;
    }

    u.uFeatureMode.value = 1;
    u.uFeatureThreshold.value = Math.max(0, Math.min(0.99, threshold));
    u.uColorMap.value = colormap;
    this.dirty = true;
  }

  setFeatureStyle(threshold: number, colormap: 0 | 1 | 2 = 0) {
    this.material.uniforms.uFeatureThreshold.value = Math.max(
      0,
      Math.min(0.99, threshold),
    );
    this.material.uniforms.uColorMap.value = colormap;
    this.dirty = true;
  }

  setSplitUmapMode(enabled: boolean) {
    if (this.splitUmapMode === enabled) return;
    this.splitUmapMode = enabled;
    this.resize();
    if (enabled) {
      this.fitUmapCamera();
    } else {
      this.controls.enabled = this.externalControlsEnabled;
      this.umapControls.enabled = false;
    }
    this.dirty = true;
  }

  private fitUmapCamera(tiltRad?: number) {
    const cx = this.view.umapCenterX;
    const cy = this.view.umapCenterY;
    const half = Math.max(this.view.umapSize * 0.54, 100);
    const bounds: Bounds2D = {
      min: [cx - half, cy - half],
      max: [cx + half, cy + half],
    };
    const tilt = tiltRad ?? (this.view.layer > 0.5 ? 0.88 : 0);
    const pose = this.framePoseForAspect(bounds, tilt, this.umapCamera.aspect);
    this.umapCamera.position.copy(pose.position);
    this.umapControls.target.copy(pose.target);
    this.umapControls.update();
    this.dirty = true;
  }

  capturePngDataUrl(): string {
    this.renderNow();
    return this.renderer.domElement.toDataURL("image/png");
  }

  setDepthMode(
    mode: "flat" | "measured" | "compartments" | "cellTypes",
    layerOffsets: number[],
    duration = 550,
  ) {
    const measured = mode === "measured" ? 1 : 0;
    const layer = mode === "compartments" || mode === "cellTypes" ? 1 : 0;
    const tilt = mode === "flat" ? 0 : 0.88;
    const pose = this.slideBounds ? this.framePose(this.slideBounds, tilt) : null;

    // Allow 3D orbit on UMAP pane in Side-by-Side mode when Compartments / Cell Types is active
    this.umapControls.enableRotate = layer > 0.5;
    this.umapControls.mouseButtons = layer > 0.5
      ? {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }
      : {
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        };
    if (this.splitUmapMode) {
      this.fitUmapCamera(layer > 0.5 ? 0.88 : 0);
    }

    const currentOffsets = (this.material.uniforms.uLayerIndex.value as number[]).slice();
    const targetOffsets = new Array(MAX_CELL_TYPES).fill(0);
    for (let i = 0; i < Math.min(layerOffsets.length, MAX_CELL_TYPES); i++) {
      targetOffsets[i] = layerOffsets[i];
    }

    this.animateTo(pose, { measured, layer }, duration, {
      from: currentOffsets,
      to: targetOffsets,
    });
  }

  updateLayerOffsetsImmediate(layerOffsets: number[]) {
    const arr = this.material.uniforms.uLayerIndex.value as number[];
    for (let i = 0; i < MAX_CELL_TYPES; i++) {
      arr[i] = i < layerOffsets.length ? layerOffsets[i] : 0;
    }
    this.dirty = true;
  }

  setSampleLabels(labels: SampleLabelAnchor[]) {
    this.sampleLabels = labels;
    this.dirty = true;
  }

  setLayerLabels(labels: LayerLabelAnchor[], rightInset = 0) {
    this.layerLabels = labels;
    this.layerLabelRightInset = rightInset;
    this.dirty = true;
  }

  setPickedCell(index: number | null, notify = true) {
    if (index === this.pickedCell) return;
    this.pickedCell = index;
    this.highlight.visible = index !== null;
    this.setDirectNeighbours([]);

    if (index !== null && this.positions) {
      const { uFocusCenter, uFocusRange } = this.material.uniforms;
      uFocusCenter.value.set(
        this.positions[index * 3],
        this.positions[index * 3 + 1],
      );
      const owner = this.clouds.find(
        (c) => index >= c.start && index < c.start + c.count,
      );
      if (owner) {
        uFocusRange.value.set(owner.start, owner.start + owner.count);
      } else {
        uFocusRange.value.set(0, this.positions.length / 3);
      }
    }

    this.animateTo(null, { focus: index === null ? 0 : 1 }, 220);
    this.dirty = true;
    if (notify) this.onCellPicked?.(index);
  }

  setDirectNeighbours(indices: number[]) {
    this.edgeCells = indices.slice(0, MAX_CELL_EDGES);
    this.edges.visible =
      this.pickedCell !== null && this.edgeCells.length > 0;
    this.updatePickedGeometry();
    this.dirty = true;
  }

  setCameraSyncState(state: CameraSyncState) {
    this.animation = null;
    this.suppressCameraBroadcast = true;
    this.camera.position.set(state.pos[0], state.pos[1], state.pos[2]);
    this.controls.target.set(state.target[0], state.target[1], state.target[2]);
    this.controls.update();
    this.suppressCameraBroadcast = false;
    this.dirty = true;
  }

  fitSlide(duration = 550) {
    if (!this.slideBounds) return;
    const tilt =
      this.view.layer > 0.5
        ? 0.88
        : this.view.umap > 0.5
          ? 0
          : this.view.measured > 0.5
            ? 0.88
            : 0;
    this.fitBounds(this.slideBounds, duration, tilt);
    if (this.splitUmapMode) {
      this.fitUmapCamera(this.view.layer > 0.5 ? 0.88 : 0);
    }
  }

  zoomToCell(index: number, marginUm = 95, duration = 550) {
    if (!this.positions) return;
    const p = this.cellWorldPosition(index);
    const bounds: Bounds2D = {
      min: [p.x - marginUm, p.y - marginUm],
      max: [p.x + marginUm, p.y + marginUm],
    };
    const tilt = this.view.umap > 0.5 ? 0 : 0.45;
    const pose = this.framePose(bounds, tilt);
    pose.target.z = p.z;
    pose.position.z = Math.max(p.z + 110, pose.position.z);
    this.animateTo(pose, {}, duration);
  }

  private fitBounds(bounds: Bounds2D, duration: number, tilt: number) {
    const pose = this.framePose(bounds, tilt);
    if (duration <= 0) {
      this.animation = null;
      this.camera.position.copy(pose.position);
      this.controls.target.copy(pose.target);
      this.controls.update();
      this.dirty = true;
    } else {
      this.animateTo(pose, {}, duration);
    }
  }

  private framePose(bounds: Bounds2D, tiltRad: number): CameraPose {
    return this.framePoseForAspect(bounds, tiltRad, this.camera.aspect);
  }

  private framePoseForAspect(bounds: Bounds2D, tiltRad: number, aspect: number): CameraPose {
    const cx = (bounds.min[0] + bounds.max[0]) / 2;
    const cy = (bounds.min[1] + bounds.max[1]) / 2;
    const w = Math.max(bounds.max[0] - bounds.min[0], 100);
    const h = Math.max(bounds.max[1] - bounds.min[1], 100);
    const fovRad = THREE.MathUtils.degToRad(FOV);
    const distY = (h / 2) / Math.tan(fovRad / 2);
    const distX = (w / 2) / (Math.tan(fovRad / 2) * Math.max(aspect, 0.4));
    const dist = Math.max(distX, distY) * 1.18;

    const target = new THREE.Vector3(cx, cy, 0);
    const position = new THREE.Vector3(
      cx,
      cy - Math.sin(tiltRad) * dist,
      Math.max(Math.cos(tiltRad) * dist, 120),
    );
    return { position, target };
  }

  private animateTo(
    pose: CameraPose | null,
    partialView: Partial<ViewParams>,
    duration: number,
    layerOffsets: { from: number[]; to: number[] } | null = null,
  ) {
    const fromView = { ...this.view };
    const toView = { ...this.view, ...partialView };
    this.animation = {
      start: performance.now(),
      duration: Math.max(1, duration),
      fromView,
      toView,
      pose: pose
        ? {
            from: {
              position: this.camera.position.clone(),
              target: this.controls.target.clone(),
            },
            to: pose,
          }
        : null,
      layerOffsets,
    };
    this.dirty = true;
  }

  private cellWorldPosition(index: number, overrideUmap?: number): THREE.Vector3 {
    if (!this.positions || !this.umap || !this.cellTypes) {
      return new THREE.Vector3();
    }
    const px = this.positions[index * 3];
    const py = this.positions[index * 3 + 1];
    const pz = this.positions[index * 3 + 2];
    const ux = this.umap[index * 2];
    const uy = this.umap[index * 2 + 1];
    const type = this.cellTypes[index];
    const layerIdx = (this.material.uniforms.uLayerIndex.value as number[])[type] ?? 0;

    const u = overrideUmap ?? this.view.umap;
    const x = px + (this.view.umapCenterX + (ux - 0.5) * this.view.umapSize - px) * u;
    const y = py + (this.view.umapCenterY + (uy - 0.5) * this.view.umapSize - py) * u;
    const z =
      pz * this.view.zScale * this.view.measured * (1 - u) +
      layerIdx * this.view.layerGap * this.view.layer +
      10;
    return new THREE.Vector3(x, y, z);
  }

  private updatePickedGeometry(overrideUmap?: number) {
    if (this.pickedCell === null || !this.positions) return;
    const p0 = this.cellWorldPosition(this.pickedCell, overrideUmap);
    const hlAttr = this.highlight.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    hlAttr.setXYZ(0, p0.x, p0.y, p0.z);
    hlAttr.needsUpdate = true;

    if (this.edgeCells.length > 0) {
      const edgeAttr = this.edges.geometry.getAttribute(
        "position",
      ) as THREE.BufferAttribute;
      for (let i = 0; i < this.edgeCells.length; i++) {
        const pn = this.cellWorldPosition(this.edgeCells[i], overrideUmap);
        edgeAttr.setXYZ(i * 2, p0.x, p0.y, p0.z);
        edgeAttr.setXYZ(i * 2 + 1, pn.x, pn.y, pn.z);
      }
      edgeAttr.needsUpdate = true;
      this.edges.geometry.setDrawRange(0, this.edgeCells.length * 2);
    }
  }

  private applyView() {
    const u = this.material.uniforms;
    u.uZScale.value = this.view.zScale;
    u.uMeasured.value = this.view.measured;
    u.uLayer.value = this.view.layer;
    u.uLayerGap.value = this.view.layerGap;
    u.uUmap.value = this.view.umap;
    (u.uUmapCenter.value as THREE.Vector2).set(
      this.view.umapCenterX,
      this.view.umapCenterY,
    );
    u.uUmapSize.value = this.view.umapSize;
    u.uFocus.value = this.view.focus;
    this.updatePickedGeometry();
    this.dirty = true;
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const paneW = this.splitUmapMode ? Math.max(1, Math.floor(w / 2)) : w;
    const rightPaneW = this.splitUmapMode ? Math.max(1, w - paneW) : w;
    this.camera.aspect = paneW / h;
    this.camera.updateProjectionMatrix();
    this.umapCamera.aspect = rightPaneW / h;
    this.umapCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    const pr = this.renderer.getPixelRatio();
    const fovRad = THREE.MathUtils.degToRad(FOV);
    this.material.uniforms.uProjScale.value =
      (h * pr) / (2 * Math.tan(fovRad / 2));
    this.dirty = true;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.pointerStart = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointerStart) return;
    const dx = e.clientX - this.pointerStart.x;
    const dy = e.clientY - this.pointerStart.y;
    this.pointerStart = null;
    if (Math.hypot(dx, dy) > CLICK_MAX_MOVE_PX) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }

    const picked = this.pickCellAt(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height,
    );
    if (picked === null && this.lassoActive) {
      this.onClearLasso?.();
    }
    this.setPickedCell(picked);
  };

  private pickCellAt(
    px: number,
    py: number,
    width: number,
    height: number,
  ): number | null {
    if (!this.positions || !this.cellTypes || !this.umap) return null;

    let paneLeft = 0;
    let paneW = width;
    let activeCam = this.camera;
    let u = this.view.umap;

    if (this.splitUmapMode) {
      const halfW = Math.floor(width / 2);
      if (px < halfW) {
        paneLeft = 0;
        paneW = halfW;
        activeCam = this.camera;
        u = 0;
      } else {
        paneLeft = halfW;
        paneW = Math.max(1, width - halfW);
        activeCam = this.umapCamera;
        u = 1;
      }
    }

    activeCam.updateMatrixWorld();
    const mvp = new THREE.Matrix4().multiplyMatrices(
      activeCam.projectionMatrix,
      activeCam.matrixWorldInverse,
    );
    const m = mvp.elements;
    const emphasis = this.material.uniforms.uEmphasis.value as number[];
    const layerIdx = this.material.uniforms.uLayerIndex.value as number[];

    const ucx = this.view.umapCenterX;
    const ucy = this.view.umapCenterY;
    const usz = this.view.umapSize;
    const zMul = this.view.zScale * this.view.measured * (1 - u);
    const lMul = this.view.layerGap * this.view.layer;

    let bestIdx: number | null = null;
    let bestDistSq = PICK_MIN_RADIUS_PX * PICK_MIN_RADIUS_PX;
    const n = this.cellTypes.length;

    for (let i = 0; i < n; i++) {
      const t = this.cellTypes[i];
      if (emphasis[t] <= 0.01) continue;

      const ox = this.positions[i * 3];
      const oy = this.positions[i * 3 + 1];
      const oz = this.positions[i * 3 + 2];

      const x = u > 0 ? ox + (ucx + (this.umap[i * 2] - 0.5) * usz - ox) * u : ox;
      const y = u > 0 ? oy + (ucy + (this.umap[i * 2 + 1] - 0.5) * usz - oy) * u : oy;
      const z = oz * zMul + layerIdx[t] * lMul;

      const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (clipW <= 0) continue;
      const ndcX = (m[0] * x + m[4] * y + m[8] * z + m[12]) / clipW;
      const ndcY = (m[1] * x + m[5] * y + m[9] * z + m[13]) / clipW;

      const sx = paneLeft + (ndcX * 0.5 + 0.5) * paneW;
      const sy = (-ndcY * 0.5 + 0.5) * height;
      const dSq = (sx - px) * (sx - px) + (sy - py) * (sy - py);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private placeOverlayLabels() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;

    const labelW = this.splitUmapMode ? Math.floor(w / 2) : w;
    const showSample = (this.splitUmapMode || this.view.umap < 0.25) && this.view.layer < 0.25;
    const tmp = new THREE.Vector3();

    for (const anchor of this.sampleLabels) {
      if (!showSample) {
        anchor.element.style.opacity = "0";
        anchor.element.style.pointerEvents = "none";
        continue;
      }
      tmp.set(anchor.x, anchor.y, 0).project(this.camera);
      if (tmp.z < -1 || tmp.z > 1) {
        anchor.element.style.opacity = "0";
        anchor.element.style.pointerEvents = "none";
        continue;
      }
      const sx = (tmp.x * 0.5 + 0.5) * labelW;
      const sy = (-tmp.y * 0.5 + 0.5) * h;
      anchor.element.style.opacity = "1";
      anchor.element.style.pointerEvents = "auto";
      anchor.element.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }

    const showLayers = this.view.layer > 0.35 && this.slideBounds;
    if (!showLayers) {
      for (const l of this.layerLabels) {
        l.element.style.opacity = "0";
      }
      return;
    }

    const inSingleUmap = !this.splitUmapMode && this.view.umap >= 0.5;
    const bx = inSingleUmap
      ? this.view.umapCenterX + this.view.umapSize * 0.5
      : this.slideBounds!.max[0];
    const by = inSingleUmap
      ? this.view.umapCenterY
      : (this.slideBounds!.min[1] + this.slideBounds!.max[1]) / 2;
    const projected: { el: HTMLElement; x: number; y: number; height: number }[] = [];

    for (const l of this.layerLabels) {
      const z = l.offset * this.view.layerGap * this.view.layer;
      tmp.set(bx, by, z).project(this.camera);
      const sx = Math.min((tmp.x * 0.5 + 0.5) * labelW + 12, labelW - this.layerLabelRightInset - 150);
      const sy = (-tmp.y * 0.5 + 0.5) * h;
      projected.push({
        el: l.element,
        x: Math.max(16, sx),
        y: sy,
        height: l.element.offsetHeight || 22,
      });
    }

    spreadVertically(projected, 64, h - 68, 6);
    for (const p of projected) {
      p.el.style.opacity = "1";
      p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    }
  }

  private setPointsVisible(visible: boolean) {
    for (const c of this.clouds) c.points.visible = visible;
  }

  private renderNow() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;

    const canShowPolyMesh =
      this.renderPolygons && this.polygonMesh !== null;

    if (!this.splitUmapMode) {
      const showMeshNow = canShowPolyMesh && this.view.umap < 0.05;
      if (this.polygonMesh) this.polygonMesh.visible = showMeshNow;
      if (this.polygonBorders) this.polygonBorders.visible = showMeshNow;
      this.setPointsVisible(!showMeshNow);

      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const halfW = Math.floor(w / 2);
    const savedUmap = this.material.uniforms.uUmap.value;
    const hadEdges = this.edges.visible;
    this.renderer.setScissorTest(true);

    // Left pane: Tissue (solid-filled polygons if loaded, else points; own camera)
    this.material.uniforms.uUmap.value = 0;
    this.updatePickedGeometry(0);
    this.edges.visible = hadEdges;
    if (this.polygonMesh) this.polygonMesh.visible = canShowPolyMesh;
    if (this.polygonBorders) this.polygonBorders.visible = canShowPolyMesh;
    if (this.polygonLines) this.polygonLines.visible = !canShowPolyMesh;
    this.setPointsVisible(!canShowPolyMesh);
    this.renderer.setViewport(0, 0, halfW, h);
    this.renderer.setScissor(0, 0, halfW, h);
    this.renderer.render(this.scene, this.camera);

    // Right pane: UMAP (always points; independent UMAP camera)
    this.material.uniforms.uUmap.value = 1;
    this.updatePickedGeometry(1);
    this.edges.visible = false;
    if (this.polygonMesh) this.polygonMesh.visible = false;
    if (this.polygonBorders) this.polygonBorders.visible = false;
    if (this.polygonLines) this.polygonLines.visible = false;
    this.setPointsVisible(true);
    this.renderer.setViewport(halfW, 0, w - halfW, h);
    this.renderer.setScissor(halfW, 0, w - halfW, h);
    this.renderer.render(this.scene, this.umapCamera);

    this.edges.visible = hadEdges;
    this.material.uniforms.uUmap.value = savedUmap;
    this.updatePickedGeometry();
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
  }

  private onFrame = (now: number) => {
    this.rafId = requestAnimationFrame(this.onFrame);

    if (this.animation) {
      const a = this.animation;
      const rawT = Math.min(1, (now - a.start) / a.duration);
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      for (const key of Object.keys(a.toView) as (keyof ViewParams)[]) {
        this.view[key] = a.fromView[key] + (a.toView[key] - a.fromView[key]) * t;
      }
      if (a.pose) {
        this.camera.position.lerpVectors(a.pose.from.position, a.pose.to.position, t);
        this.controls.target.lerpVectors(a.pose.from.target, a.pose.to.target, t);
        this.controls.update();
      }
      if (a.layerOffsets) {
        const arr = this.material.uniforms.uLayerIndex.value as number[];
        for (let i = 0; i < MAX_CELL_TYPES; i++) {
          arr[i] =
            a.layerOffsets.from[i] +
            (a.layerOffsets.to[i] - a.layerOffsets.from[i]) * t;
        }
      }
      this.applyView();
      if (rawT >= 1) this.animation = null;
    }

    if (this.controlsChanged) {
      this.controlsChanged = false;
      this.dirty = true;
      this.lastActive = now;
      if (!this.moving) {
        this.moving = true;
      }
    } else if (this.moving && now - this.lastActive >= IDLE_MS) {
      this.moving = false;
      this.dirty = true;
      this.emitViewportSettled();
    }

    if (!this.dirty) return;
    this.dirty = false;
    this.renderNow();
    this.placeOverlayLabels();
  };
}
