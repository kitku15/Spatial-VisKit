import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  log2FcStyle,
  pureRnaStyle,
  REF_COLOR_HEX,
  TEST_COLOR_HEX,
  type MetricMode,
  type PathwayNode,
  type SignallingPathwayPayload,
} from "./types";

const BACKGROUND = 0x0b0e14;
const FOV = 38;
const SOURCE_CENTER = new THREE.Vector3(0, 7.6, 0);
const SOURCE_RADIUS = 3.1;
const RECEIVER_CENTER = new THREE.Vector3(0, -1.5, 0);
const RECEIVER_RADIUS = 6.2;
const NUCLEUS_CENTER = new THREE.Vector3(0, -5.0, 0);
const NUCLEUS_RADIUS = 2.2;

type NodeVisual = {
  node: PathwayNode;
  pos: THREE.Vector3;
  meshes: [THREE.Mesh, THREE.Mesh]; // [leftPane(test), rightPane(ref)]
  halos: [THREE.Mesh, THREE.Mesh];
};

type FlowParticle = {
  from: THREE.Vector3;
  to: THREE.Vector3;
  phaseOffset: number;
  speed: number;
  meshLeft: THREE.Mesh;
  meshRight: THREE.Mesh;
  activeLeft: boolean;
  activeRight: boolean;
};

export type ProjectedNodeLabel = {
  id: string;
  label: string;
  subLeft: string;
  subRight: string;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  visible: boolean;
};

export class Signalling3DScene {
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private scenes: [THREE.Scene, THREE.Scene] = [new THREE.Scene(), new THREE.Scene()];
  private rootGroups: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];

  private nodeVisuals: NodeVisual[] = [];
  private particles: FlowParticle[] = [];
  private raycaster = new THREE.Raycaster();
  private pointerDownPos: { x: number; y: number } | null = null;

  private playing = true;
  private selectedNodeId: string | null = null;
  private rafId = 0;
  private lastTime = 0;
  private simTime = 0;
  private resizeObserver: ResizeObserver;

  onSelectNode: ((nodeId: string | null) => void) | null = null;
  onLabelsProjected: ((labels: ProjectedNodeLabel[]) => void) | null = null;

  constructor(private container: HTMLElement) {
    THREE.ColorManagement.enabled = false;

    const canvas = document.createElement("canvas");
    canvas.dataset.noPreserveBuffer = "true";
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(BACKGROUND);
    container.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 200);
    this.camera.position.set(0, 1.4, 24.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 1.0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 48;
    this.controls.update();

    for (let p = 0; p < 2; p++) {
      const s = this.scenes[p];
      const amb = new THREE.AmbientLight(0xffffff, 0.85);
      const key = new THREE.DirectionalLight(0xffffff, 1.15);
      key.position.set(10, 18, 22);
      const rim = new THREE.DirectionalLight(p === 0 ? 0xff9e66 : 0x6ec1ff, 0.55);
      rim.position.set(-12, -8, -10);
      s.add(amb, key, rim, this.rootGroups[p]);
    }

    canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.onFrame);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();
    this.clearGroups();
    this.renderer.dispose();
    canvas.remove();
  }

  setPlaying(play: boolean) {
    this.playing = play;
  }

  setSelectedNode(nodeId: string | null) {
    this.selectedNodeId = nodeId;
    for (const nv of this.nodeVisuals) {
      const isSel = nv.node.id === nodeId;
      for (const h of nv.halos) {
        const mat = h.material as THREE.MeshBasicMaterial;
        mat.opacity = isSel ? 0.95 : nv.node.padj !== null && nv.node.padj < 0.05 ? 0.45 : 0.0;
        h.scale.setScalar(isSel ? 1.48 : 1.24);
      }
    }
  }

  resetCamera() {
    this.camera.position.set(0, 1.4, 24.5);
    this.controls.target.set(0, 1.0, 0);
    this.controls.update();
  }

  private clearGroups() {
    for (let p = 0; p < 2; p++) {
      const g = this.rootGroups[p];
      while (g.children.length > 0) {
        const child = g.children[0];
        g.remove(child);
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else {
            child.material.dispose();
          }
        }
      }
    }
    this.nodeVisuals = [];
    this.particles = [];
  }

  setPathway(
    payload: SignallingPathwayPayload,
    metricMode: MetricMode,
    senderHex: string,
    receiverHex: string,
  ) {
    this.clearGroups();

    const maxRna = Math.max(
      ...payload.nodes.flatMap((n) => [n.testMeanExpr, n.refMeanExpr]),
      0.5,
    );

    // 1. Build translucent 3D Cell Anatomy in both panes (Sender dome, Receiver dome, Nucleus)
    const senderColor = new THREE.Color(senderHex || "#ec4899");
    const receiverColor = new THREE.Color(receiverHex || "#38bdf8");

    for (let p = 0; p < 2; p++) {
      const group = this.rootGroups[p];
      const paneAccent = new THREE.Color(p === 0 ? TEST_COLOR_HEX : REF_COLOR_HEX);

      // Sender Cell sphere
      const srcShell = new THREE.Mesh(
        new THREE.SphereGeometry(SOURCE_RADIUS, 36, 24),
        new THREE.MeshPhongMaterial({
          color: senderColor,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      srcShell.position.copy(SOURCE_CENTER);
      group.add(srcShell);

      // Sender membrane ring
      const srcRing = new THREE.Mesh(
        new THREE.TorusGeometry(SOURCE_RADIUS, 0.045, 12, 64),
        new THREE.MeshBasicMaterial({
          color: senderColor,
          transparent: true,
          opacity: 0.55,
        }),
      );
      srcRing.position.copy(SOURCE_CENTER);
      group.add(srcRing);

      // Receiver Cell sphere
      const recShell = new THREE.Mesh(
        new THREE.SphereGeometry(RECEIVER_RADIUS, 40, 28),
        new THREE.MeshPhongMaterial({
          color: receiverColor,
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      recShell.position.copy(RECEIVER_CENTER);
      group.add(recShell);

      // Receiver membrane bilayer rings
      const recRingOuter = new THREE.Mesh(
        new THREE.TorusGeometry(RECEIVER_RADIUS, 0.055, 12, 72),
        new THREE.MeshBasicMaterial({
          color: receiverColor,
          transparent: true,
          opacity: 0.55,
        }),
      );
      recRingOuter.position.copy(RECEIVER_CENTER);
      group.add(recRingOuter);

      // Receiver Nucleus (only prominent when TFs exist, subtle otherwise)
      const nucShell = new THREE.Mesh(
        new THREE.SphereGeometry(NUCLEUS_RADIUS, 28, 20),
        new THREE.MeshPhongMaterial({
          color: 0xcbd5e1,
          transparent: true,
          opacity: payload.hasCausalCascade ? 0.18 : 0.08,
          depthWrite: false,
        }),
      );
      nucShell.position.copy(NUCLEUS_CENTER);
      group.add(nucShell);

      const nucRing = new THREE.Mesh(
        new THREE.TorusGeometry(NUCLEUS_RADIUS, 0.035, 10, 48),
        new THREE.MeshBasicMaterial({
          color: paneAccent,
          transparent: true,
          opacity: payload.hasCausalCascade ? 0.4 : 0.15,
        }),
      );
      nucRing.position.copy(NUCLEUS_CENTER);
      group.add(nucRing);
    }

    // 2. Compute clean 3D coordinates for every node level
    const byLevel = new Map<number, PathwayNode[]>();
    for (const n of payload.nodes) {
      const arr = byLevel.get(n.level) ?? [];
      arr.push(n);
      byLevel.set(n.level, arr);
    }
    const levels = [...byLevel.keys()].sort((a, b) => a - b);
    const posMap = new Map<string, THREE.Vector3>();

    const yForKind = (lvl: number, kind: PathwayNode["kind"]) => {
      if (kind === "ligand" || lvl === 0) return 5.3;
      if (kind === "receptor" || lvl === 1) return 3.6;
      if (kind === "tf") return -4.8;
      // Intracellular signalling cascade spaced neatly between receptor (3.6) and nucleus (-4.8)
      const sigLevels = levels.filter((l) => l >= 2 && l < Math.max(...levels, 3));
      const idx = Math.max(0, sigLevels.indexOf(lvl));
      const frac = sigLevels.length > 1 ? idx / (sigLevels.length - 1) : 0.5;
      return 1.2 - frac * 3.8;
    };

    for (const lvl of levels) {
      const list = byLevel.get(lvl)!;
      const perRow = 5;
      const spacing = 1.85;
      list.forEach((node, i) => {
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const inRow = Math.min(perRow, list.length - row * perRow);
        const x = (col - (inRow - 1) / 2) * spacing;
        const baseY = yForKind(lvl, node.kind);
        const y = baseY - row * 1.15;
        const z = row % 2 === 0 ? 0.4 : -0.35;
        posMap.set(node.id, new THREE.Vector3(x, y, z));
      });
    }

    // 3. Create 3D Node Spheres + Significance/Selection Halos in both panes
    const sphereGeo = new THREE.SphereGeometry(0.42, 24, 18);
    const haloGeo = new THREE.RingGeometry(0.48, 0.58, 32);

    for (const node of payload.nodes) {
      const pos = posMap.get(node.id) ?? new THREE.Vector3();

      const scaleForPane = (paneIdx: 0 | 1) => {
        const mine = paneIdx === 0 ? node.testDetectedPct : node.refDetectedPct;
        const other = paneIdx === 0 ? node.refDetectedPct : node.testDetectedPct;
        if (mine <= 0 && other <= 0) return 0.72;
        const ratio = mine / Math.max(other, 1);
        return Math.max(0.55, Math.min(1.42, 0.75 + 0.35 * Math.min(ratio, 2.0)));
      };

      const colorForPane = (paneIdx: 0 | 1) => {
        if (metricMode === "rna") {
          const val = paneIdx === 0 ? node.testMeanExpr : node.refMeanExpr;
          return new THREE.Color(pureRnaStyle(val, maxRna).fill);
        }
        // log2FC mode: highlight what's higher in THIS pane's condition
        const fc = node.log2fc;
        if (fc === null) return new THREE.Color("#475569");
        if (paneIdx === 0) {
          return fc > 0.15
            ? new THREE.Color(log2FcStyle(fc).fill)
            : new THREE.Color("#334155");
        }
        return fc < -0.15
          ? new THREE.Color(log2FcStyle(fc).fill)
          : new THREE.Color("#334155");
      };

      const meshes: THREE.Mesh[] = [];
      const halos: THREE.Mesh[] = [];
      const isSig = node.padj !== null && node.padj < 0.05;

      for (let p = 0; p < 2; p++) {
        const col = colorForPane(p as 0 | 1);
        const sc = scaleForPane(p as 0 | 1);
        const mesh = new THREE.Mesh(
          sphereGeo.clone(),
          new THREE.MeshPhongMaterial({
            color: col,
            emissive: col.clone().multiplyScalar(0.25),
            shininess: 65,
          }),
        );
        mesh.position.copy(pos);
        mesh.scale.setScalar(sc);
        mesh.userData = { nodeId: node.id };
        this.rootGroups[p].add(mesh);
        meshes.push(mesh);

        const halo = new THREE.Mesh(
          haloGeo.clone(),
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: node.id === this.selectedNodeId ? 0.95 : isSig ? 0.45 : 0.0,
            side: THREE.DoubleSide,
            depthTest: false,
          }),
        );
        halo.position.copy(pos);
        halo.scale.setScalar(sc * (node.id === this.selectedNodeId ? 1.45 : 1.2));
        this.rootGroups[p].add(halo);
        halos.push(halo);
      }

      this.nodeVisuals.push({
        node,
        pos,
        meshes: [meshes[0], meshes[1]],
        halos: [halos[0], halos[1]],
      });
    }

    // 4. Create 3D Edges + Animated Signal Molecules
    const particleGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const nodeById = new Map(payload.nodes.map((n) => [n.id, n]));

    for (const edge of payload.edges) {
      const pFrom = posMap.get(edge.from);
      const pTo = posMap.get(edge.to);
      if (!pFrom || !pTo) continue;

      const srcNode = nodeById.get(edge.from);
      const isLigandEdge = srcNode?.kind === "ligand";

      for (let p = 0; p < 2; p++) {
        const curve = new THREE.LineCurve3(pFrom, pTo);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 8, isLigandEdge ? 0.032 : 0.025, 6, false),
          new THREE.MeshBasicMaterial({
            color: edge.sign < 0 ? 0xf87171 : p === 0 ? 0xffb380 : 0x8cc8ff,
            transparent: true,
            opacity: isLigandEdge ? 0.42 : 0.28,
          }),
        );
        this.rootGroups[p].add(tube);
      }

      // Spawn 2 animated flow pulses per edge
      const activeLeft = (srcNode?.testDetectedPct ?? 10) >= 1;
      const activeRight = (srcNode?.refDetectedPct ?? 10) >= 1;
      for (let k = 0; k < 2; k++) {
        const mL = new THREE.Mesh(
          particleGeo.clone(),
          new THREE.MeshBasicMaterial({
            color: isLigandEdge ? 0xffe97a : 0xffa666,
            transparent: true,
            opacity: activeLeft ? 0.92 : 0.18,
          }),
        );
        const mR = new THREE.Mesh(
          particleGeo.clone(),
          new THREE.MeshBasicMaterial({
            color: isLigandEdge ? 0xffe97a : 0x7ac0ff,
            transparent: true,
            opacity: activeRight ? 0.92 : 0.18,
          }),
        );
        this.rootGroups[0].add(mL);
        this.rootGroups[1].add(mR);
        this.particles.push({
          from: pFrom,
          to: pTo,
          phaseOffset: k * 0.5 + (isLigandEdge ? 0 : 0.25),
          speed: isLigandEdge ? 0.34 : 0.42,
          meshLeft: mL,
          meshRight: mR,
          activeLeft,
          activeRight,
        });
      }
    }

    this.setSelectedNode(this.selectedNodeId);
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = Math.max(0.25, w / 2 / h);
    this.camera.updateProjectionMatrix();
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (Math.hypot(dx, dy) > 5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }

    const halfW = rect.width / 2;
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const paneIdx: 0 | 1 = relX < halfW ? 0 : 1;
    const localX = paneIdx === 0 ? relX : relX - halfW;

    const ndc = new THREE.Vector2(
      (localX / halfW) * 2 - 1,
      -(relY / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = this.nodeVisuals.map((nv) => nv.meshes[paneIdx]);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const nid = String(hits[0].object.userData.nodeId || "");
      this.onSelectNode?.(nid === this.selectedNodeId ? null : nid);
    }
  };

  capturePngDataUrl(): string {
    this.renderNow();
    return this.renderer.domElement.toDataURL("image/png");
  }

  private renderNow() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;

    const halfW = Math.floor(w / 2);
    this.camera.aspect = Math.max(0.25, halfW / h);
    this.camera.updateProjectionMatrix();

    this.renderer.setScissorTest(true);

    // Left pane: Test / Diseased
    this.renderer.setViewport(0, 0, halfW, h);
    this.renderer.setScissor(0, 0, halfW, h);
    this.renderer.render(this.scenes[0], this.camera);

    // Right pane: Reference / Control
    this.renderer.setViewport(halfW, 0, w - halfW, h);
    this.renderer.setScissor(halfW, 0, w - halfW, h);
    this.renderer.render(this.scenes[1], this.camera);

    this.renderer.setScissorTest(false);
  }

  private onFrame = (now: number) => {
    this.rafId = requestAnimationFrame(this.onFrame);
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.playing) this.simTime += dt;

    this.controls.update();

    // Billboard halos toward camera
    for (const nv of this.nodeVisuals) {
      nv.halos[0].quaternion.copy(this.camera.quaternion);
      nv.halos[1].quaternion.copy(this.camera.quaternion);
    }

    // Advance animated ligand & signalling molecules
    for (const p of this.particles) {
      const t = (this.simTime * p.speed + p.phaseOffset) % 1;
      p.meshLeft.position.lerpVectors(p.from, p.to, t);
      p.meshRight.position.lerpVectors(p.from, p.to, t);
    }

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;

    const halfW = Math.floor(w / 2);
    this.renderNow();

    // Project 3D node labels to 2D overlay coordinates for both panes
    if (this.onLabelsProjected && this.nodeVisuals.length > 0) {
      const tmp = new THREE.Vector3();
      const projected: ProjectedNodeLabel[] = this.nodeVisuals.map((nv) => {
        tmp.copy(nv.pos).add(new THREE.Vector3(0, -0.58, 0)).project(this.camera);
        const visible = tmp.z >= -1 && tmp.z <= 1;
        const paneX = (tmp.x * 0.5 + 0.5) * halfW;
        const paneY = (-tmp.y * 0.5 + 0.5) * h;
        return {
          id: nv.node.id,
          label: nv.node.label,
          subLeft: `${nv.node.testDetectedPct.toFixed(0)}%`,
          subRight: `${nv.node.refDetectedPct.toFixed(0)}%`,
          leftX: paneX,
          leftY: paneY,
          rightX: halfW + paneX,
          rightY: paneY,
          visible,
        };
      });
      this.onLabelsProjected(projected);
    }
  };
}
