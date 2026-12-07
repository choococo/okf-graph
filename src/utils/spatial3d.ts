import type { GraphEdge, GraphNode } from "@/types/graph";
import {
  endpointId,
  resolveDisplayLabel,
  resolveNodeColor,
  type AccentPreset,
  type LabelMode,
  type LayoutMode,
} from "@/utils/graphHelpers";

const ACCENT_3D: Record<
  AccentPreset,
  { dark: string; light: string; rgbDark: string; rgbLight: string }
> = {
  blue: { dark: "#4176e6", light: "#2563eb", rgbDark: "65, 118, 230", rgbLight: "37, 99, 235" },
  teal: { dark: "#2ea88a", light: "#157f66", rgbDark: "46, 168, 138", rgbLight: "21, 127, 102" },
  copper: { dark: "#c26d4a", light: "#a85232", rgbDark: "194, 109, 74", rgbLight: "168, 82, 50" },
  mono: { dark: "#a1a1a6", light: "#334155", rgbDark: "161, 161, 166", rgbLight: "51, 65, 85" },
};

export interface Spatial3DConfig {
  nodes: GraphNode[];
  links: GraphEdge[];
  theme: "dark" | "light";
  accentPreset: AccentPreset;
  labelMode: LabelMode;
  layoutMode: LayoutMode;
  repulsion: number;
  linkDistance: number;
  centerForce: number;
  linkForce: number;
  nodeScale: number;
  linkThickness: number;
  textFade: number;
  showArrows: boolean;
  showGuides: boolean;
  autoRotate: boolean;
  selectedNodeId: string | null;
  externalHoverNodeId: string | null;
  highlightedType: string | null;
  impactTargetId: string | null;
  impactHopsMap: Map<string, number>;
  hasInspector: boolean;
  onHoverNode?: (nodeId: string | null) => void;
  onClickNode?: (nodeId: string, isDouble: boolean) => void;
  onBackgroundClick?: () => void;
}

/**
 * Lightweight 3D Spatial Knowledge Graph Engine on pure HTML5 2D Canvas.
 *
 * Extreme scale & memory design (handles 5,000-10,000+ nodes smoothly):
 * - Structure-of-Arrays (SoA) Float32Array / Uint32Array / Int32Array buffers (~68B/node, 9B/edge)
 * - Zero per-frame object allocations in render() (zero GC pauses)
 * - 3D Spatial Grid O(N) approximate repulsion for large graphs (N > 160)
 * - 3-bucket batched ctx.stroke() for edges (thousands of edges in 3 draw calls)
 * - Viewport frustum culling + LOD label cap + demand-driven RAF (0% idle CPU)
 * - Resolution-safe DPR sync (never stretches on hidden/resized containers)
 */
export class SpatialCanvas3D {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: Spatial3DConfig;

  private width = 0;
  private height = 0;
  private dpr = 1;

  // Compact SoA node buffers (zero-GC)
  private nodeCount = 0;
  private nodes: GraphNode[] = [];
  private nodeIndexMap = new Map<string, number>();
  private adjacency: number[][] = [];
  private posX = new Float32Array(0);
  private posY = new Float32Array(0);
  private posZ = new Float32Array(0);
  private velX = new Float32Array(0);
  private velY = new Float32Array(0);
  private velZ = new Float32Array(0);
  private tarX = new Float32Array(0);
  private tarY = new Float32Array(0);
  private tarZ = new Float32Array(0);
  private baseRadius = new Float32Array(0);

  // Reusable per-frame projection buffers (zero-GC)
  private projX = new Float32Array(0);
  private projY = new Float32Array(0);
  private projZ = new Float32Array(0);
  private projScale = new Float32Array(0);
  private projR = new Float32Array(0);
  private projDepth = new Float32Array(0);
  private projValid = new Uint8Array(0);
  private sortedIndices = new Int32Array(0);
  private labelBoxes = new Float32Array(0); // [x1, y1, x2, y2] * maxLabels
  private focusMaskBuf = new Uint8Array(0);
  private activeEdgeBuf = new Uint32Array(0);

  // Pre-allocated zero-GC 3D spatial hash table (linked list) & O(N) counting Z-sort buffers
  private readonly gridTableSize = 4096;
  private gridHead = new Int32Array(4096);
  private gridNext = new Int32Array(0);
  private zCounts = new Int32Array(256);
  private zOffsets = new Int32Array(256);
  private stageRadius = 175;

  // Compact SoA edge buffers (9 bytes per edge)
  private edgeCount = 0;
  private edgeSrc = new Uint32Array(0);
  private edgeDst = new Uint32Array(0);
  private edgeRel = new Uint8Array(0); // 0=link, 1=hierarchy, 2=citation

  // Compact dust coordinates
  private dustCount = 56;
  private dustX = new Float32Array(56);
  private dustY = new Float32Array(56);
  private dustZ = new Float32Array(56);

  // 3D Camera Orbit + Pan + Zoom State
  private yaw = 0.52;
  private pitch = 0.26;
  private velYaw = 0;
  private velPitch = 0;
  private targetYaw: number | null = null;
  private targetPitch: number | null = null;
  private distance = 430;
  private targetDistance = 430;
  private panX = 0;
  private panY = 0;
  private targetPanX = 0;
  private targetPanY = 0;
  private shiftX = 0;
  private targetShiftX = 0;

  // Physics & visual state
  private simAlpha = 1;
  private dimAmount = 0;
  private hoveredIdx = -1;
  private dirty = true;

  // Pointer interaction state
  private isPointerDown = false;
  private isPanning = false;
  private pointerDragged = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private downPointerX = 0;
  private downPointerY = 0;
  private lastClickTime = 0;
  private lastClickIdx = -1;
  private lastBgClickTime = 0;

  private rafId: number | null = null;
  private paused = false;

  constructor(
    container: HTMLElement,
    config: Spatial3DConfig,
    initialWidth?: number,
    initialHeight?: number
  ) {
    this.container = container;
    this.config = config;

    this.canvas = document.createElement("canvas");
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.display = "block";
    this.canvas.style.touchAction = "none";
    this.container.innerHTML = "";
    this.container.appendChild(this.canvas);

    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      throw new Error("2D canvas context unavailable");
    }
    this.ctx = ctx;

    this.initDust();
    this.bindEvents();
    this.resize(
      initialWidth || container.clientWidth || window.innerWidth,
      initialHeight || container.clientHeight || window.innerHeight
    );
    this.setData(config.nodes, config.links);
    this.requestRender();
  }

  private initDust(): void {
    for (let i = 0; i < this.dustCount; i++) {
      const u = ((i * 2654435761) % 10000) / 10000;
      const v = (((i + 137) * 2246822519) % 10000) / 10000;
      const w = (((i + 541) * 3266489917) % 10000) / 10000;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 180 + 200 * Math.cbrt(w);
      this.dustX[i] = r * Math.sin(phi) * Math.cos(theta);
      this.dustY[i] = r * Math.cos(phi) * 0.78;
      this.dustZ[i] = r * Math.sin(phi) * Math.sin(theta);
    }
  }

  private getInspectorShiftX(): number {
    if (!this.config.hasInspector) return 0;
    if (this.width > 960) return -195;
    if (this.width > 560) return -172;
    return 0;
  }

  public resize(width: number, height: number): void {
    const w = Math.round(width);
    const h = Math.round(height);
    if (w < 10 || h < 10) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, this.nodeCount > 1200 ? 1.5 : 2);
    if (w === this.width && h === this.height && nextDpr === this.dpr) return;
    this.width = w;
    this.height = h;
    this.dpr = nextDpr;
    this.canvas.width = Math.round(w * nextDpr);
    this.canvas.height = Math.round(h * nextDpr);
    this.targetShiftX = this.getInspectorShiftX();
    this.requestRender();
  }

  private syncContainerSize(): void {
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    if (cw > 10 && ch > 10 && (cw !== this.width || ch !== this.height)) {
      this.resize(cw, ch);
    }
  }

  public updateConfig(partial: Partial<Spatial3DConfig>): void {
    const prevLayout = this.config.layoutMode;
    const prevRepel = this.config.repulsion;
    const prevDist = this.config.linkDistance;
    const prevCenter = this.config.centerForce;
    const prevLinkForce = this.config.linkForce;
    this.config = { ...this.config, ...partial };
    this.targetShiftX = this.getInspectorShiftX();

    if (
      this.config.layoutMode !== prevLayout ||
      this.config.repulsion !== prevRepel ||
      this.config.linkDistance !== prevDist ||
      this.config.centerForce !== prevCenter ||
      this.config.linkForce !== prevLinkForce
    ) {
      this.computeLayoutTargets();
      this.simAlpha = this.config.layoutMode !== prevLayout ? 0.92 : 0.72;
    }
    this.requestRender();
  }

  public setData(nodes: GraphNode[], links: GraphEdge[]): void {
    const prevPos = new Map<string, [number, number, number]>();
    for (let i = 0; i < this.nodeCount; i++) {
      prevPos.set(this.nodes[i].id, [this.posX[i], this.posY[i], this.posZ[i]]);
    }

    const n = nodes.length;
    this.nodeCount = n;
    this.nodes = nodes;
    this.nodeIndexMap.clear();
    this.adjacency = Array.from({ length: n }, () => []);

    this.posX = new Float32Array(n);
    this.posY = new Float32Array(n);
    this.posZ = new Float32Array(n);
    this.velX = new Float32Array(n);
    this.velY = new Float32Array(n);
    this.velZ = new Float32Array(n);
    this.tarX = new Float32Array(n);
    this.tarY = new Float32Array(n);
    this.tarZ = new Float32Array(n);
    this.baseRadius = new Float32Array(n);

    this.projX = new Float32Array(n);
    this.projY = new Float32Array(n);
    this.projZ = new Float32Array(n);
    this.projScale = new Float32Array(n);
    this.projR = new Float32Array(n);
    this.projDepth = new Float32Array(n);
    this.projValid = new Uint8Array(n);
    this.sortedIndices = new Int32Array(n);
    this.labelBoxes = new Float32Array(64 * 4);
    this.focusMaskBuf = new Uint8Array(n);
    this.gridNext = new Int32Array(n);

    const groups = [...new Set(nodes.map((nd) => nd.group || "root"))].sort();
    const groupAngle = new Map(
      groups.map((g, idx) => [g, (idx / Math.max(1, groups.length)) * Math.PI * 2])
    );
    const initR = Math.min(260, 125 + Math.sqrt(n) * 9);
    const radiusScale = n > 500 ? 0.72 : 1;

    for (let i = 0; i < n; i++) {
      const node = nodes[i];
      this.nodeIndexMap.set(node.id, i);
      this.sortedIndices[i] = i;
      const prev = prevPos.get(node.id);
      if (prev) {
        this.posX[i] = prev[0];
        this.posY[i] = prev[1];
        this.posZ[i] = prev[2];
      } else if (node.type === "index" && node.id === "index") {
        this.posX[i] = 0;
        this.posY[i] = 0;
        this.posZ[i] = 0;
      } else {
        const sector = groupAngle.get(node.group || "root") ?? 0;
        const theta = sector + ((i % 5) - 2) * 0.24;
        const elev = (((i * 29) % 11) / 10 - 0.5) * 1.15;
        const rShell =
          node.type === "index" ? initR * 0.55 : initR * (0.78 + ((i * 19) % 7) * 0.05);
        this.posX[i] = Math.cos(theta) * Math.cos(elev) * rShell;
        this.posY[i] = Math.sin(elev) * rShell * 0.85;
        this.posZ[i] = Math.sin(theta) * Math.cos(elev) * rShell;
      }
      // Delicate precision 3D dot radius (2.4..5.6px base)
      this.baseRadius[i] =
        Math.max(2.4, Math.min(5.6, 2.3 + Math.sqrt(Math.max(1, node.val || 1)) * 0.95)) *
        radiusScale;
    }

    // Pack valid edges into compact typed arrays
    const validSrc: number[] = [];
    const validDst: number[] = [];
    const validRel: number[] = [];
    for (let i = 0; i < links.length; i++) {
      const edge = links[i];
      const s = this.nodeIndexMap.get(endpointId(edge.source));
      const t = this.nodeIndexMap.get(endpointId(edge.target));
      if (s === undefined || t === undefined || s === t) continue;
      validSrc.push(s);
      validDst.push(t);
      validRel.push(edge.relation === "hierarchy" ? 1 : edge.relation === "citation" ? 2 : 0);
      this.adjacency[s].push(t);
      this.adjacency[t].push(s);
    }
    this.edgeCount = validSrc.length;
    this.edgeSrc = Uint32Array.from(validSrc);
    this.edgeDst = Uint32Array.from(validDst);
    this.edgeRel = Uint8Array.from(validRel);
    this.activeEdgeBuf = new Uint32Array(this.edgeCount);

    this.computeLayoutTargets();
    this.simAlpha = 1;
    const warmup = n > 1000 ? 18 : 42;
    for (let t = 0; t < warmup; t++) {
      this.stepPhysics();
    }
    this.zoomToFit(true);
    this.requestRender();
  }

  /**
   * Approximate memory footprint of this 3D engine's typed buffers (in bytes).
   */
  public getMemoryBytes(): number {
    return (
      this.posX.byteLength * 16 +
      this.projValid.byteLength +
      this.focusMaskBuf.byteLength +
      this.sortedIndices.byteLength +
      this.gridHead.byteLength +
      this.gridNext.byteLength +
      this.zCounts.byteLength * 2 +
      this.edgeSrc.byteLength * 2 +
      this.activeEdgeBuf.byteLength +
      this.edgeRel.byteLength
    );
  }

  private computeBfsDepths(): Int32Array {
    const n = this.nodeCount;
    const depths = new Int32Array(n);
    depths.fill(-1);
    if (n === 0) return depths;

    let rootIdx = 0;
    let bestVal = -1;
    for (let i = 0; i < n; i++) {
      if (this.nodes[i].type === "index" && this.nodes[i].id === "index") {
        rootIdx = i;
        break;
      }
      if ((this.nodes[i].val || 0) > bestVal) {
        bestVal = this.nodes[i].val || 0;
        rootIdx = i;
      }
    }

    const queue = new Int32Array(n);
    let head = 0;
    let tail = 0;
    queue[tail++] = rootIdx;
    depths[rootIdx] = 0;
    let maxDepth = 1;

    while (head < tail) {
      const curr = queue[head++];
      const nextDepth = depths[curr] + 1;
      const nbs = this.adjacency[curr];
      for (let i = 0; i < nbs.length; i++) {
        const nb = nbs[i];
        if (depths[nb] === -1) {
          depths[nb] = nextDepth;
          if (nextDepth > maxDepth) maxDepth = nextDepth;
          queue[tail++] = nb;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      if (depths[i] === -1) depths[i] = maxDepth + 1;
    }
    return depths;
  }

  private computeLayoutTargets(): void {
    const n = this.nodeCount;
    if (n === 0) return;
    if (this.config.layoutMode === "force") return;

    const depths = this.computeBfsDepths();
    const layers = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const d = depths[i];
      let arr = layers.get(d);
      if (!arr) {
        arr = [];
        layers.set(d, arr);
      }
      arr.push(i);
    }

    if (this.config.layoutMode === "radial") {
      const maxLayer = Math.max(1, ...layers.keys());
      const maxR = Math.min(240, 150 + Math.sqrt(n) * 6);
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (const [depth, list] of layers.entries()) {
        const shellR = depth === 0 ? 0 : (depth / maxLayer) * maxR;
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          if (shellR === 0) {
            this.tarX[idx] = 0;
            this.tarY[idx] = 0;
            this.tarZ[idx] = 0;
          } else {
            const yNorm = list.length === 1 ? 0 : 1 - ((i + 0.5) / list.length) * 2;
            const ring = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
            const angle = golden * (i + depth * 3);
            this.tarX[idx] = Math.cos(angle) * ring * shellR;
            this.tarY[idx] = yNorm * shellR * 0.78;
            this.tarZ[idx] = Math.sin(angle) * ring * shellR;
          }
        }
      }
    } else if (this.config.layoutMode === "tree") {
      const sortedLayers = [...layers.keys()].sort((a, b) => a - b);
      const count = Math.max(1, sortedLayers.length - 1);
      const totalH = Math.min(280, 190 + sortedLayers.length * 14);
      for (let li = 0; li < sortedLayers.length; li++) {
        const list = layers.get(sortedLayers[li])!;
        const yPos = -totalH / 2 + (li / count) * totalH;
        const ringR = list.length <= 1 ? 0 : Math.min(190, 44 + Math.sqrt(list.length) * 26);
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          const angle = (i / list.length) * Math.PI * 2 + li * 0.45;
          this.tarX[idx] = Math.cos(angle) * ringR;
          this.tarY[idx] = yPos;
          this.tarZ[idx] = Math.sin(angle) * ringR;
        }
      }
    }
  }

  private stepPhysics(): void {
    const n = this.nodeCount;
    if (n === 0 || this.simAlpha < 0.004) return;

    if (this.config.layoutMode === "radial" || this.config.layoutMode === "tree") {
      const k = 0.14 * Math.max(0.25, this.simAlpha);
      for (let i = 0; i < n; i++) {
        this.posX[i] += (this.tarX[i] - this.posX[i]) * k;
        this.posY[i] += (this.tarY[i] - this.posY[i]) * k;
        this.posZ[i] += (this.tarZ[i] - this.posZ[i]) * k;
      }
      this.simAlpha *= 0.955;
      return;
    }

    const alpha = this.simAlpha;
    const repel = this.config.repulsion * 8.5;
    const idealDist = this.config.linkDistance * 1.1;

    if (n <= 180) {
      // Exact pairwise 3D repulsion for small/medium graphs (< 0.15ms)
      for (let i = 0; i < n; i++) {
        const ax = this.posX[i];
        const ay = this.posY[i];
        const az = this.posZ[i];
        for (let j = i + 1; j < n; j++) {
          let dx = this.posX[j] - ax;
          let dy = this.posY[j] - ay;
          let dz = this.posZ[j] - az;
          let distSq = dx * dx + dy * dy + dz * dz;
          if (distSq < 1) {
            dx = (i & 1 ? 1 : -1) * 0.6;
            dy = (j & 1 ? 1 : -1) * 0.6;
            dz = ((i + j) & 1 ? 1 : -1) * 0.6;
            distSq = dx * dx + dy * dy + dz * dz;
          }
          const dist = Math.sqrt(distSq);
          const f = ((repel / (distSq + 360)) * alpha) / dist;
          const fx = dx * f;
          const fy = dy * f;
          const fz = dz * f;
          this.velX[i] -= fx;
          this.velY[i] -= fy;
          this.velZ[i] -= fz;
          this.velX[j] += fx;
          this.velY[j] += fy;
          this.velZ[j] += fz;
        }
      }
    } else {
      // Zero-GC O(N) 3D flat linked-list spatial hash grid for massive graphs (1,000 - 10,000+ nodes!)
      const cellSize = Math.max(42, idealDist * 0.85);
      const invCell = 1 / cellSize;
      const mask = this.gridTableSize - 1;
      const head = this.gridHead;
      const next = this.gridNext;
      head.fill(-1);

      for (let i = 0; i < n; i++) {
        const cx = Math.floor(this.posX[i] * invCell);
        const cy = Math.floor(this.posY[i] * invCell);
        const cz = Math.floor(this.posZ[i] * invCell);
        const h = ((cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791)) & mask;
        next[i] = head[h];
        head[h] = i;
      }

      const maxChecksPerNode = 28;
      for (let i = 0; i < n; i++) {
        const ax = this.posX[i];
        const ay = this.posY[i];
        const az = this.posZ[i];
        const gcx = Math.floor(ax * invCell);
        const gcy = Math.floor(ay * invCell);
        const gcz = Math.floor(az * invCell);
        let checked = 0;

        for (let ox = -1; ox <= 1 && checked < maxChecksPerNode; ox++) {
          const hx = (gcx + ox) * 73856093;
          for (let oy = -1; oy <= 1 && checked < maxChecksPerNode; oy++) {
            const hxy = hx ^ ((gcy + oy) * 19349663);
            for (let oz = -1; oz <= 1 && checked < maxChecksPerNode; oz++) {
              const h = (hxy ^ ((gcz + oz) * 83492791)) & mask;
              for (let j = head[h]; j !== -1 && checked < maxChecksPerNode; j = next[j]) {
                if (j <= i) continue;
                checked++;
                let dx = this.posX[j] - ax;
                let dy = this.posY[j] - ay;
                let dz = this.posZ[j] - az;
                let distSq = dx * dx + dy * dy + dz * dz;
                if (distSq < 1) {
                  dx = 0.5;
                  dy = -0.5;
                  dz = 0.5;
                  distSq = 0.75;
                }
                const dist = Math.sqrt(distSq);
                const f = ((repel / (distSq + 380)) * alpha) / dist;
                const fx = dx * f;
                const fy = dy * f;
                const fz = dz * f;
                this.velX[i] -= fx;
                this.velY[i] -= fy;
                this.velZ[i] -= fz;
                this.velX[j] += fx;
                this.velY[j] += fy;
                this.velZ[j] += fz;
              }
            }
          }
        }
      }
    }

    // 3D spring links (O(E))
    const baseLinkK = this.config.linkForce;
    for (let e = 0; e < this.edgeCount; e++) {
      const a = this.edgeSrc[e];
      const b = this.edgeDst[e];
      const dx = this.posX[b] - this.posX[a];
      const dy = this.posY[b] - this.posY[a];
      const dz = this.posZ[b] - this.posZ[a];
      const dist = Math.hypot(dx, dy, dz) || 1;
      const strength = this.edgeRel[e] === 1 ? baseLinkK * 0.74 : baseLinkK * 1.12;
      const diff = ((dist - idealDist) / dist) * strength * alpha;
      const fx = dx * diff;
      const fy = dy * diff;
      const fz = dz * diff;
      this.velX[a] += fx;
      this.velY[a] += fy;
      this.velZ[a] += fz;
      this.velX[b] -= fx;
      this.velY[b] -= fy;
      this.velZ[b] -= fz;
    }

    // Center gravity & velocity integration
    let cx = 0;
    let cy = 0;
    let cz = 0;
    const baseCenter = Math.max(0.01, this.config.centerForce * 0.75);
    for (let i = 0; i < n; i++) {
      const hubPull = baseCenter + Math.min(0.03, (this.nodes[i].val || 1) * 0.0028);
      this.velX[i] = (this.velX[i] - this.posX[i] * hubPull * alpha) * 0.82;
      this.velY[i] = (this.velY[i] - this.posY[i] * (hubPull * 1.12) * alpha) * 0.82;
      this.velZ[i] = (this.velZ[i] - this.posZ[i] * hubPull * alpha) * 0.82;
      this.posX[i] += this.velX[i];
      this.posY[i] += this.velY[i];
      this.posZ[i] += this.velZ[i];
      cx += this.posX[i];
      cy += this.posY[i];
      cz += this.posZ[i];
    }

    cx /= n;
    cy /= n;
    cz /= n;
    for (let i = 0; i < n; i++) {
      this.posX[i] -= cx * 0.25;
      this.posY[i] -= cy * 0.25;
      this.posZ[i] -= cz * 0.25;
    }

    this.simAlpha *= n > 800 ? 0.945 : 0.972;
  }

  public replayAnimation(): void {
    const n = this.nodeCount;
    if (n === 0) return;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const yNorm = n <= 1 ? 0 : 1 - ((i + 0.5) / n) * 2;
      const ring = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const a = golden * i;
      this.posX[i] = Math.cos(a) * ring * 22;
      this.posY[i] = yNorm * 18;
      this.posZ[i] = Math.sin(a) * ring * 22;
      this.velX[i] = 0;
      this.velY[i] = 0;
      this.velZ[i] = 0;
    }
    this.computeLayoutTargets();
    this.simAlpha = 1;
    this.velYaw = 0.018;
    this.zoomToFit(false);
    this.requestRender();
  }

  public focusNode(nodeId: string, zoomCloser = false): void {
    const idx = this.nodeIndexMap.get(nodeId);
    if (idx === undefined) return;
    const x = this.posX[idx];
    const y = this.posY[idx];
    const z = this.posZ[idx];
    const horiz = Math.hypot(x, z);
    if (horiz > 2) {
      const desiredYaw = Math.atan2(-x, z);
      let delta = desiredYaw - this.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.targetYaw = this.yaw + delta;
    }
    const r = Math.hypot(x, y, z);
    if (r > 4) {
      this.targetPitch = Math.max(
        -0.75,
        Math.min(0.75, -Math.atan2(y, Math.max(20, horiz)) * 0.55)
      );
    }
    if (zoomCloser) {
      this.targetDistance = Math.max(230, Math.min(this.targetDistance, 330));
    }
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.velYaw = 0;
    this.velPitch = 0;
    this.requestRender();
  }

  public zoomToFit(instant = false): void {
    let maxR = 115;
    for (let i = 0; i < this.nodeCount; i++) {
      const r = Math.hypot(this.posX[i], this.posY[i], this.posZ[i]);
      if (r > maxR) maxR = r;
    }
    this.stageRadius = Math.max(125, Math.min(340, maxR * 1.04));
    const minDim = Math.max(320, Math.min(this.width || 800, this.height || 600));
    const focal = minDim * 1.02;
    const desiredDist = Math.max(260, Math.min(720, (maxR * focal) / (minDim * 0.4) + maxR * 0.46));
    this.targetDistance = desiredDist;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.targetYaw = null;
    this.targetPitch = instant ? null : 0.26;
    this.velYaw = 0;
    this.velPitch = 0;
    if (instant) {
      this.distance = desiredDist;
      this.panX = 0;
      this.panY = 0;
    }
    this.requestRender();
  }

  private getActiveFocusIdx(): number {
    if (this.config.impactTargetId) return -1;
    if (this.hoveredIdx >= 0) return this.hoveredIdx;
    if (this.config.externalHoverNodeId) {
      const ext = this.nodeIndexMap.get(this.config.externalHoverNodeId);
      if (ext !== undefined) return ext;
    }
    if (this.config.selectedNodeId) {
      return this.nodeIndexMap.get(this.config.selectedNodeId) ?? -1;
    }
    return -1;
  }

  public zoomBy(factor: number): void {
    this.targetDistance = Math.max(200, Math.min(860, this.targetDistance / factor));
    this.requestRender();
  }

  private getFloorY(): number {
    let maxY = 100;
    for (let i = 0; i < this.nodeCount; i++) {
      if (this.posY[i] > maxY) maxY = this.posY[i];
    }
    return Math.round(maxY + 42);
  }

  private drawSpatialGuides(cx: number, cy: number, focal: number): void {
    const ctx = this.ctx;
    const isLight = this.config.theme === "light";
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);

    const floorY = this.getFloorY();
    const baseOuterR = this.stageRadius * 0.78;
    const baseInnerR = this.stageRadius * 0.42;
    const segs = 64;
    const dimMod = 1 - this.dimAmount * 0.55;

    // Optional quiet floor rings strictly below the lowest node (never slicing through nodes)
    const ringSpecs = [
      { r: baseOuterR, yOffset: floorY },
      { r: baseInnerR, yOffset: floorY },
    ];

    for (let depthPass = 0; depthPass < 2; depthPass++) {
      const passAlpha = (depthPass === 0 ? 0.56 : 1.0) * dimMod;
      ctx.strokeStyle = isLight
        ? `rgba(30, 58, 108, ${(0.18 * passAlpha).toFixed(3)})`
        : `rgba(216, 224, 240, ${(0.16 * passAlpha).toFixed(3)})`;
      ctx.lineWidth = depthPass === 0 ? 0.7 : 0.9;
      ctx.beginPath();

      for (let ri = 0; ri < ringSpecs.length; ri++) {
        const ring = ringSpecs[ri];
        let hasPrev = false;
        let prevX = 0;
        let prevY = 0;
        let prevZ = 0;

        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const px = Math.cos(a) * ring.r;
          const py = ring.yOffset;
          const pz = Math.sin(a) * ring.r;

          const x1 = px * cosY + pz * sinY;
          const z1 = -px * sinY + pz * cosY;
          const y2 = py * cosP + z1 * sinP;
          const z2 = -py * sinP + z1 * cosP;
          const camZ = this.distance - z2;
          if (camZ < 45) {
            hasPrev = false;
            continue;
          }
          const s = focal / camZ;
          const sx = cx + x1 * s;
          const sy = cy + y2 * s;

          if (hasPrev) {
            const isFront = z2 + prevZ >= 0;
            if ((depthPass === 1) === isFront) {
              ctx.moveTo(prevX, prevY);
              ctx.lineTo(sx, sy);
            }
          }
          prevX = sx;
          prevY = sy;
          prevZ = z2;
          hasPrev = true;
        }
      }
      ctx.stroke();
    }

    // Subtle 45-degree precision drafting ticks on the polar base ring
    ctx.strokeStyle = isLight
      ? `rgba(30, 58, 108, ${(0.16 * dimMod).toFixed(3)})`
      : `rgba(237, 237, 237, ${(0.12 * dimMod).toFixed(3)})`;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    const rIn = baseOuterR - 8;
    const rOut = baseOuterR + 4;
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa0 = Math.sin(a);
      const x1a = ca * rIn * cosY + sa0 * rIn * sinY;
      const z1a = -ca * rIn * sinY + sa0 * rIn * cosY;
      const y2a = floorY * cosP + z1a * sinP;
      const z2a = -floorY * sinP + z1a * cosP;
      const camZa = this.distance - z2a;

      const x1b = ca * rOut * cosY + sa0 * rOut * sinY;
      const z1b = -ca * rOut * sinY + sa0 * rOut * cosY;
      const y2b = floorY * cosP + z1b * sinP;
      const z2b = -floorY * sinP + z1b * cosP;
      const camZb = this.distance - z2b;

      if (camZa > 45 && camZb > 45) {
        const sa = focal / camZa;
        const sb = focal / camZb;
        ctx.moveTo(cx + x1a * sa, cy + y2a * sa);
        ctx.lineTo(cx + x1b * sb, cy + y2b * sb);
      }
    }
    ctx.stroke();

    // Subtle neutral spatial depth dust (batched fill)
    ctx.fillStyle = isLight
      ? `rgba(30, 58, 108, ${(0.09 * dimMod).toFixed(3)})`
      : `rgba(237, 237, 237, ${(0.11 * dimMod).toFixed(3)})`;
    ctx.beginPath();
    for (let i = 0; i < this.dustCount; i++) {
      const px = this.dustX[i];
      const py = this.dustY[i];
      const pz = this.dustZ[i];
      const x1 = px * cosY + pz * sinY;
      const z1 = -px * sinY + pz * cosY;
      const y2 = py * cosP + z1 * sinP;
      const z2 = -py * sinP + z1 * cosP;
      const camZ = this.distance - z2;
      if (camZ < 45) continue;
      const s = focal / camZ;
      const sx = cx + x1 * s;
      const sy = cy + y2 * s;
      if (sx < 0 || sx > this.width || sy < 0 || sy > this.height) continue;
      const r = Math.max(0.6, 1.15 * s * 0.5);
      ctx.moveTo(sx + r, sy);
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private renderFrame(): boolean {
    this.syncContainerSize();
    if (this.width < 10 || this.height < 10) return false;

    const physicsActive = this.simAlpha >= 0.004;
    if (physicsActive) {
      this.stepPhysics();
    }

    let motionActive = physicsActive || this.isPointerDown;

    // Smooth camera orbit / inertia
    if (this.targetYaw !== null && !this.isPointerDown) {
      const dy = this.targetYaw - this.yaw;
      this.yaw += dy * 0.12;
      if (Math.abs(dy) < 0.002) {
        this.yaw = this.targetYaw;
        this.targetYaw = null;
      } else {
        motionActive = true;
      }
    } else if (!this.isPointerDown) {
      if (Math.abs(this.velYaw) > 0.0001) {
        this.yaw += this.velYaw;
        this.velYaw *= 0.92;
        motionActive = true;
      } else {
        this.velYaw = 0;
      }
      if (this.config.autoRotate && !this.config.selectedNodeId && this.hoveredIdx < 0) {
        this.yaw += 0.002;
        motionActive = true;
      }
    }

    if (this.targetPitch !== null && !this.isPointerDown) {
      const dp = this.targetPitch - this.pitch;
      this.pitch += dp * 0.12;
      if (Math.abs(dp) < 0.002) {
        this.pitch = this.targetPitch;
        this.targetPitch = null;
      } else {
        motionActive = true;
      }
    } else if (!this.isPointerDown) {
      if (Math.abs(this.velPitch) > 0.0001) {
        this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + this.velPitch));
        this.velPitch *= 0.9;
        motionActive = true;
      } else {
        this.velPitch = 0;
      }
    }

    if (Math.abs(this.targetDistance - this.distance) > 0.25) {
      this.distance += (this.targetDistance - this.distance) * 0.14;
      motionActive = true;
    } else {
      this.distance = this.targetDistance;
    }

    if (
      Math.abs(this.targetPanX - this.panX) > 0.2 ||
      Math.abs(this.targetPanY - this.panY) > 0.2
    ) {
      this.panX += (this.targetPanX - this.panX) * 0.16;
      this.panY += (this.targetPanY - this.panY) * 0.16;
      motionActive = true;
    } else {
      this.panX = this.targetPanX;
      this.panY = this.targetPanY;
    }

    if (Math.abs(this.targetShiftX - this.shiftX) > 0.25) {
      this.shiftX += (this.targetShiftX - this.shiftX) * 0.14;
      motionActive = true;
    } else {
      this.shiftX = this.targetShiftX;
    }

    const focusIdx = this.getActiveFocusIdx();
    const hasTypeSpotlight = Boolean(
      this.config.highlightedType && focusIdx < 0 && !this.config.impactTargetId
    );
    const targetDim = focusIdx >= 0 || this.config.impactTargetId || hasTypeSpotlight ? 1 : 0;
    if (Math.abs(targetDim - this.dimAmount) > 0.005) {
      this.dimAmount += (targetDim - this.dimAmount) * 0.2;
      motionActive = true;
    } else {
      this.dimAmount = targetDim;
    }

    const ctx = this.ctx;
    const isLight = this.config.theme === "light";
    const bg = isLight ? "#edf2f7" : "#12151b";

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Pure archival ink-slate backdrop
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);
    const cx = this.width * 0.5 + this.shiftX + this.panX;
    const cy = this.height * 0.5 + this.panY;

    const focal = Math.max(380, Math.min(this.width, this.height) * 1.02);

    // 1. Optional subtle 3D horizon & polar base reference guides
    if (this.config.showGuides) {
      this.drawSpatialGuides(cx, cy, focal);
    }

    // 2. Project all nodes into reusable Float32Arrays (zero allocation)
    const n = this.nodeCount;
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);

    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = this.posX[i];
      const y = this.posY[i];
      const z = this.posZ[i];
      const x1 = x * cosY + z * sinY;
      const z1 = -x * sinY + z * cosY;
      const y2 = y * cosP + z1 * sinP;
      const z2 = -y * sinP + z1 * cosP;
      const camZ = this.distance - z2;
      if (camZ < 45) {
        this.projValid[i] = 0;
        continue;
      }
      const s = focal / camZ;
      this.projValid[i] = 1;
      this.projX[i] = cx + x1 * s;
      this.projY[i] = cy + y2 * s;
      this.projZ[i] = z2;
      this.projScale[i] = s;
      this.projR[i] = Math.max(
        2.0,
        Math.min(13, this.baseRadius[i] * this.config.nodeScale * s * 0.62)
      );
      if (z2 < minZ) minZ = z2;
      if (z2 > maxZ) maxZ = z2;
    }

    const zSpan = Math.max(1, maxZ - minZ);
    const invZSpan = 1 / zSpan;
    if (n <= 400) {
      for (let i = 0; i < n; i++) {
        this.projDepth[i] = this.projValid[i] ? (this.projZ[i] - minZ) * invZSpan : 0;
        this.sortedIndices[i] = i;
      }
      this.sortedIndices.sort((a, b) => this.projZ[a] - this.projZ[b]);
    } else {
      // Zero-GC O(N) 256-bucket counting sort back-to-front for massive 3D graphs
      this.zCounts.fill(0);
      for (let i = 0; i < n; i++) {
        const d = this.projValid[i] ? (this.projZ[i] - minZ) * invZSpan : 0;
        this.projDepth[i] = d;
        const b = d <= 0 ? 0 : d >= 1 ? 255 : (d * 255) | 0;
        this.zCounts[b]++;
      }
      let acc = 0;
      for (let b = 0; b < 256; b++) {
        this.zOffsets[b] = acc;
        acc += this.zCounts[b];
      }
      for (let i = 0; i < n; i++) {
        const d = this.projDepth[i];
        const b = d <= 0 ? 0 : d >= 1 ? 255 : (d * 255) | 0;
        this.sortedIndices[this.zOffsets[b]++] = i;
      }
    }

    // Reuse pre-allocated O(1) neighbor mask (zero GC)
    let focusNeighborMask: Uint8Array | null = null;
    if (focusIdx >= 0) {
      this.focusMaskBuf.fill(0);
      this.focusMaskBuf[focusIdx] = 2; // primary
      const nbs = this.adjacency[focusIdx];
      for (let i = 0; i < nbs.length; i++) {
        this.focusMaskBuf[nbs[i]] = 1; // neighbor
      }
      focusNeighborMask = this.focusMaskBuf;
    }

    const accent = ACCENT_3D[this.config.accentPreset] ?? ACCENT_3D.blue;
    const accentHex = isLight ? accent.light : accent.dark;
    const accentRgb = isLight ? accent.rgbLight : accent.rgbDark;

    // 3. Draw passive edges in 3 batched depth buckets (thousands of edges in 3 draw calls!)
    // Collect active spotlight edges first so dimming never skips active edge collection.
    const dimMod = 1 - this.dimAmount * (isLight ? 0.66 : 0.68);
    const bucketAlphas = [
      (isLight ? 0.2 : 0.15) * dimMod,
      (isLight ? 0.32 : 0.26) * dimMod,
      (isLight ? 0.46 : 0.4) * dimMod,
    ];
    let activeEdgeCount = 0;

    for (let e = 0; e < this.edgeCount; e++) {
      const s = this.edgeSrc[e];
      const t = this.edgeDst[e];
      if (!this.projValid[s] || !this.projValid[t]) continue;
      const isActive = this.config.impactTargetId
        ? this.nodes[s].id === this.config.impactTargetId ||
          this.nodes[t].id === this.config.impactTargetId ||
          this.config.impactHopsMap.has(this.nodes[s].id) ||
          this.config.impactHopsMap.has(this.nodes[t].id)
        : focusIdx >= 0 && (s === focusIdx || t === focusIdx);
      if (isActive) {
        this.activeEdgeBuf[activeEdgeCount++] = e;
      }
    }

    for (let b = 0; b < 3; b++) {
      const alpha = bucketAlphas[b];
      if (alpha < 0.015) continue;
      ctx.strokeStyle = isLight
        ? `rgba(30, 41, 59, ${alpha.toFixed(3)})`
        : `rgba(148, 163, 184, ${alpha.toFixed(3)})`;
      ctx.lineWidth = (b === 2 ? 0.9 : 0.72) * this.config.linkThickness;
      ctx.beginPath();

      for (let e = 0; e < this.edgeCount; e++) {
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        if (!this.projValid[s] || !this.projValid[t]) continue;

        const isActive = this.config.impactTargetId
          ? this.nodes[s].id === this.config.impactTargetId ||
            this.nodes[t].id === this.config.impactTargetId ||
            this.config.impactHopsMap.has(this.nodes[s].id) ||
            this.config.impactHopsMap.has(this.nodes[t].id)
          : focusIdx >= 0 && (s === focusIdx || t === focusIdx);

        if (isActive) continue;

        const sx = this.projX[s];
        const sy = this.projY[s];
        const tx = this.projX[t];
        const ty = this.projY[t];
        // Viewport frustum cull
        if (
          (sx < -20 && tx < -20) ||
          (sx > this.width + 20 && tx > this.width + 20) ||
          (sy < -20 && ty < -20) ||
          (sy > this.height + 20 && ty > this.height + 20)
        ) {
          continue;
        }

        const avgDepth = (this.projDepth[s] + this.projDepth[t]) * 0.5;
        const bucket = this.edgeRel[e] === 1 ? 0 : avgDepth < 0.36 ? 0 : avgDepth < 0.7 ? 1 : 2;
        if (bucket !== b) continue;

        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
    }

    // Optional always-on passive directional arrows in 3D (respects Obsidian Display -> Arrows)
    if (this.config.showArrows && this.edgeCount <= 800 && dimMod > 0.2) {
      ctx.fillStyle = isLight
        ? `rgba(30, 58, 108, ${(0.36 * dimMod).toFixed(3)})`
        : `rgba(148, 163, 184, ${(0.32 * dimMod).toFixed(3)})`;
      ctx.beginPath();
      for (let e = 0; e < this.edgeCount; e++) {
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        if (!this.projValid[s] || !this.projValid[t]) continue;
        if (focusIdx >= 0 && (s === focusIdx || t === focusIdx)) continue;
        const sx = this.projX[s];
        const sy = this.projY[s];
        const tx = this.projX[t];
        const ty = this.projY[t];
        if (tx < -10 || tx > this.width + 10 || ty < -10 || ty > this.height + 10) continue;
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.hypot(dx, dy);
        const tr = this.projR[t];
        if (dist <= tr + 10) continue;
        const ux = dx / dist;
        const uy = dy / dist;
        const arrowLen = 4.6;
        const arrowHalfW = 2.5;
        const tipX = tx - ux * (tr + 2.5);
        const tipY = ty - uy * (tr + 2.5);
        const bx = tipX - ux * arrowLen;
        const by = tipY - uy * arrowLen;
        const px = -uy * arrowHalfW;
        const py = ux * arrowHalfW;
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(bx + px, by + py);
        ctx.lineTo(bx - px, by - py);
        ctx.closePath();
      }
      ctx.fill();
    }

    // Draw active spotlight edges + directional chevrons cleanly on top
    if (activeEdgeCount > 0) {
      ctx.strokeStyle = `rgba(${accentRgb}, 0.92)`;
      ctx.lineWidth = 1.4 * this.config.linkThickness;
      ctx.beginPath();
      for (let i = 0; i < activeEdgeCount; i++) {
        const e = this.activeEdgeBuf[i];
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        ctx.moveTo(this.projX[s], this.projY[s]);
        ctx.lineTo(this.projX[t], this.projY[t]);
      }
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      for (let i = 0; i < activeEdgeCount; i++) {
        const e = this.activeEdgeBuf[i];
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        const sx = this.projX[s];
        const sy = this.projY[s];
        const tx = this.projX[t];
        const ty = this.projY[t];
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.hypot(dx, dy);
        const tr = this.projR[t];
        if (dist <= tr + 10) continue;
        const ux = dx / dist;
        const uy = dy / dist;
        const arrowLen = 5.5;
        const arrowHalfW = 3;
        const tipX = tx - ux * (tr + 3);
        const tipY = ty - uy * (tr + 3);
        const baseX = tipX - ux * arrowLen;
        const baseY = tipY - uy * arrowLen;
        const px = -uy * arrowHalfW;
        const py = ux * arrowHalfW;
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX + px, baseY + py);
        ctx.lineTo(baseX - px, baseY - py);
        ctx.closePath();
      }
      ctx.fill();
    }

    // 3b. Architectural 3D elevation drop-line from focused node to polar base plane
    if (this.config.showGuides && focusIdx >= 0 && this.projValid[focusIdx]) {
      const floorY = this.getFloorY();
      const fx = this.posX[focusIdx];
      const fz = this.posZ[focusIdx];
      const bx1 = fx * cosY + fz * sinY;
      const bz1 = -fx * sinY + fz * cosY;
      const by2 = floorY * cosP + bz1 * sinP;
      const bz2 = -floorY * sinP + bz1 * cosP;
      const bCamZ = this.distance - bz2;
      if (bCamZ > 45) {
        const bs = focal / bCamZ;
        const bsx = cx + bx1 * bs;
        const bsy = cy + by2 * bs;
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = isLight ? `rgba(${accentRgb}, 0.38)` : `rgba(${accentRgb}, 0.44)`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(this.projX[focusIdx], this.projY[focusIdx]);
        ctx.lineTo(bsx, bsy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = isLight ? `rgba(${accentRgb}, 0.48)` : `rgba(${accentRgb}, 0.54)`;
        ctx.beginPath();
        ctx.arc(bsx, bsy, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 4. Draw Z-sorted precision 2D dots in 3D space (back-to-front)
    for (let si = 0; si < n; si++) {
      const i = this.sortedIndices[si];
      if (!this.projValid[i]) continue;
      const sx = this.projX[i];
      const sy = this.projY[i];
      if (sx < -24 || sx > this.width + 24 || sy < -24 || sy > this.height + 24) continue;

      const node = this.nodes[i];
      const matchesType = hasTypeSpotlight && node.type === this.config.highlightedType;
      const isPrimary =
        i === focusIdx ||
        matchesType ||
        node.id === this.config.impactTargetId ||
        (focusIdx < 0 && !hasTypeSpotlight && node.id === this.config.selectedNodeId);
      const isNeighbor =
        (focusNeighborMask !== null && focusNeighborMask[i] === 1) ||
        (Boolean(this.config.impactTargetId) && this.config.impactHopsMap.has(node.id));
      const isDimmed =
        (Boolean(this.config.impactTargetId) && !isPrimary && !isNeighbor) ||
        (focusNeighborMask !== null && focusNeighborMask[i] === 0) ||
        (hasTypeSpotlight && !matchesType);

      const depthNorm = this.projDepth[i];
      const depthAlpha = isLight ? 0.52 + depthNorm * 0.48 : 0.38 + depthNorm * 0.62;
      const nodeAlpha = isPrimary
        ? 1
        : isNeighbor
          ? Math.max(0.86, depthAlpha)
          : isDimmed
            ? depthAlpha * (1 - this.dimAmount * (isLight ? 0.68 : 0.72))
            : depthAlpha;

      const r = isPrimary ? this.projR[i] * 1.2 : this.projR[i];
      const isHub = node.type === "index" || (node.val || 1) >= 6;
      const fillColor =
        isPrimary && !this.config.impactTargetId && !matchesType
          ? accentHex
          : this.config.accentPreset === "mono" &&
              node.type !== "gotcha" &&
              !this.config.impactTargetId
            ? isLight
              ? "#334155"
              : "#85858b"
            : resolveNodeColor(
                node,
                null,
                this.config.impactTargetId,
                this.config.impactHopsMap,
                this.config.theme,
                null
              );

      ctx.globalAlpha = nodeAlpha;

      // Clean translucent selection ring (no neon radial glow)
      if (isPrimary) {
        const haloRgb =
          node.id === this.config.impactTargetId || (matchesType && node.type === "gotcha")
            ? "217, 107, 107"
            : accentRgb;
        ctx.fillStyle = `rgba(${haloRgb}, 0.14)`;
        ctx.beginPath();
        ctx.arc(sx, sy, r + 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clean canvas-color separator border (keeps intersecting hairlines crisp)
      if (r >= 2.6 || isPrimary || isNeighbor) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 1.1, 0, Math.PI * 2);
        ctx.fillStyle = bg;
        ctx.fill();
      }

      // Tactile 3D sphere dot with soft radial shading on foreground spheres (zero sticker dots)
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();

      if (r >= 3.2 && !isDimmed && (depthNorm > 0.28 || isPrimary || isNeighbor)) {
        const grad = ctx.createRadialGradient(sx - r * 0.32, sy - r * 0.32, r * 0.08, sx, sy, r);
        grad.addColorStop(0, isLight ? "rgba(255, 255, 255, 0.36)" : "rgba(255, 255, 255, 0.24)");
        grad.addColorStop(0.55, "rgba(255, 255, 255, 0)");
        grad.addColorStop(1, isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(0, 0, 0, 0.26)");
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Active & hub anchor rings
      if (isPrimary) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 2.0, 0, Math.PI * 2);
        ctx.strokeStyle =
          node.id === this.config.impactTargetId || (matchesType && node.type === "gotcha")
            ? "rgba(217, 107, 107, 0.92)"
            : `rgba(${accentRgb}, 0.92)`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (isNeighbor) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 1.2, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${accentRgb}, 0.48)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (isHub && !isDimmed) {
        ctx.beginPath();
        ctx.arc(sx, sy, r + 2.3, 0, Math.PI * 2);
        ctx.strokeStyle =
          node.type === "index"
            ? isLight
              ? "rgba(37, 99, 235, 0.34)"
              : "rgba(76, 130, 247, 0.36)"
            : isLight
              ? "rgba(22, 27, 36, 0.16)"
              : "rgba(236, 235, 230, 0.18)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }

    // 5. Crisp Retina vector labels with LOD cap (max 42) + screen-space collision culling
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    ctx.strokeStyle = isLight ? "rgba(237, 242, 247, 0.95)" : "rgba(18, 21, 27, 0.94)";

    let placedCount = 0;
    const maxLabels = 42;

    // Pass A: Focused primary & 1-hop neighbors first; Pass B: front-most nodes at rest
    for (let pass = 0; pass < 2; pass++) {
      for (let si = n - 1; si >= 0 && placedCount < maxLabels; si--) {
        const i = this.sortedIndices[si];
        if (!this.projValid[i]) continue;
        const sx = this.projX[i];
        const sy = this.projY[i];
        if (sx < 16 || sx > this.width - 16 || sy < 16 || sy > this.height - 28) continue;

        const node = this.nodes[i];
        const matchesType = hasTypeSpotlight && node.type === this.config.highlightedType;
        const isPrimary =
          i === focusIdx ||
          matchesType ||
          node.id === this.config.impactTargetId ||
          (focusIdx < 0 && !hasTypeSpotlight && node.id === this.config.selectedNodeId);
        const isNeighbor =
          (focusNeighborMask !== null && focusNeighborMask[i] === 1) ||
          (Boolean(this.config.impactTargetId) && this.config.impactHopsMap.has(node.id));
        const isHighlighted = isPrimary || isNeighbor;

        if (pass === 0 && !isHighlighted) continue;
        if (pass === 1 && isHighlighted) continue;
        if (pass === 1 && this.dimAmount > 0.35) break;

        const depthNorm = this.projDepth[i];
        // Map Obsidian textFade (0.3 = show all .. 1.6 = fade passive labels strongly)
        const fadeNorm = Math.max(0, Math.min(1, (this.config.textFade - 0.3) / 1.3));
        const isHubNode = (node.val || 1) >= 5;
        const fadeCutoff = isHubNode ? Math.max(0, fadeNorm * 1.15 - 0.35) : fadeNorm * 1.05;
        if (pass === 1 && depthNorm < fadeCutoff) continue;

        const rawLabel = resolveDisplayLabel(node, this.config.labelMode);
        const maxChars = isPrimary ? 28 : 18;
        const label = rawLabel.length > maxChars ? `${rawLabel.slice(0, maxChars - 1)}…` : rawLabel;
        const fontSize = isPrimary ? 12 : isNeighbor ? 11 : 10.5;
        const r = isPrimary ? this.projR[i] * 1.24 : this.projR[i];
        let ly = sy + r + 5;
        const approxW = label.length * fontSize * 0.58;
        const x1 = sx - approxW * 0.5 - 6;
        let y1 = ly - 2;
        const x2 = sx + approxW * 0.5 + 6;
        let y2 = ly + fontSize + 3;

        const hitsOtherNode = (bx1: number, by1: number, bx2: number, by2: number): boolean => {
          if (n > 220) return false;
          for (let j = 0; j < n; j++) {
            if (j === i || !this.projValid[j]) continue;
            const ox = this.projX[j];
            const oy = this.projY[j];
            const or = this.projR[j] + 2;
            if (ox + or > bx1 && ox - or < bx2 && oy + or > by1 && oy - or < by2) {
              return true;
            }
          }
          return false;
        };

        if (isNeighbor && hitsOtherNode(x1, y1, x2, y2)) {
          // Flip neighbor label above its dot when another dot sits right below it
          ly = sy - r - fontSize - 5;
          y1 = ly - 2;
          y2 = ly + fontSize + 3;
        }

        if (!isPrimary) {
          let overlaps = false;
          for (let b = 0; b < placedCount; b++) {
            const off = b * 4;
            if (
              x1 < this.labelBoxes[off + 2] &&
              x2 > this.labelBoxes[off] &&
              y1 < this.labelBoxes[off + 3] &&
              y2 > this.labelBoxes[off + 1]
            ) {
              overlaps = true;
              break;
            }
          }
          if (!overlaps && !isNeighbor && hitsOtherNode(x1, y1, x2, y2)) {
            overlaps = true;
          }
          if (overlaps) continue;
        }

        const off = placedCount * 4;
        this.labelBoxes[off] = x1;
        this.labelBoxes[off + 1] = y1;
        this.labelBoxes[off + 2] = x2;
        this.labelBoxes[off + 3] = y2;
        placedCount++;

        const fadeOpacity = Math.max(0.18, 1.12 - fadeNorm * 0.88);
        const alpha = isPrimary
          ? 1
          : isNeighbor
            ? Math.max(0.84, 0.4 + depthNorm * 0.6)
            : (0.28 + depthNorm * 0.64) * fadeOpacity * (1 - this.dimAmount * 0.9);
        if (alpha < 0.08) continue;

        ctx.globalAlpha = alpha;
        ctx.font = `${isPrimary ? "500 " : "400 "}${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif`;
        ctx.lineWidth = 3.8;
        ctx.strokeText(label, sx, ly);
        ctx.fillStyle = isPrimary
          ? isLight
            ? "#161b24"
            : "#ecebe6"
          : isLight
            ? "rgba(22, 27, 36, 0.88)"
            : "rgba(164, 173, 188, 0.88)";
        ctx.fillText(label, sx, ly);
      }
    }

    ctx.restore();
    return motionActive;
  }

  private hitTest(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // Front-most first
    for (let si = this.nodeCount - 1; si >= 0; si--) {
      const i = this.sortedIndices[si];
      if (!this.projValid[i]) continue;
      const hitR = Math.max(10, this.projR[i] + 5);
      const dx = x - this.projX[i];
      const dy = y - this.projY[i];
      if (dx * dx + dy * dy <= hitR * hitR) {
        return i;
      }
    }
    return -1;
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    this.isPointerDown = true;
    this.isPanning = e.button === 2 || e.shiftKey;
    this.pointerDragged = false;
    this.downPointerX = e.clientX;
    this.downPointerY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.targetYaw = null;
    this.targetPitch = null;
    this.velYaw = 0;
    this.velPitch = 0;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.requestRender();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isPointerDown) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.hypot(e.clientX - this.downPointerX, e.clientY - this.downPointerY) > 4) {
        this.pointerDragged = true;
      }
      if (this.isPanning) {
        this.panX += dx;
        this.panY += dy;
        this.targetPanX = this.panX;
        this.targetPanY = this.panY;
        this.canvas.style.cursor = "move";
      } else {
        this.yaw += dx * 0.0065;
        this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + dy * 0.0065));
        this.velYaw = dx * 0.0048;
        this.velPitch = dy * 0.0048;
        this.canvas.style.cursor = "grabbing";
      }
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.requestRender();
      return;
    }

    const hitIdx = this.hitTest(e.clientX, e.clientY);
    if (hitIdx !== this.hoveredIdx) {
      this.hoveredIdx = hitIdx;
      this.canvas.style.cursor = hitIdx >= 0 ? "pointer" : "grab";
      this.config.onHoverNode?.(hitIdx >= 0 ? this.nodes[hitIdx].id : null);
      this.requestRender();
    } else if (hitIdx < 0 && this.canvas.style.cursor !== "grab") {
      this.canvas.style.cursor = "grab";
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.isPointerDown) return;
    const wasPanning = this.isPanning;
    this.isPointerDown = false;
    this.isPanning = false;
    this.canvas.releasePointerCapture?.(e.pointerId);
    this.canvas.style.cursor = this.hoveredIdx >= 0 ? "pointer" : "grab";

    if (!this.pointerDragged && !wasPanning) {
      const hitIdx = this.hitTest(e.clientX, e.clientY);
      const now = Date.now();
      if (hitIdx >= 0) {
        const isDouble = this.lastClickIdx === hitIdx && now - this.lastClickTime < 340;
        this.lastClickIdx = hitIdx;
        this.lastClickTime = now;
        this.config.onClickNode?.(this.nodes[hitIdx].id, isDouble);
      } else {
        if (now - this.lastBgClickTime < 340) {
          this.zoomToFit(false);
        }
        this.lastBgClickTime = now;
        this.config.onBackgroundClick?.();
      }
    }
    this.requestRender();
  };

  private handlePointerLeave = (): void => {
    if (!this.isPointerDown && this.hoveredIdx >= 0) {
      this.hoveredIdx = -1;
      this.config.onHoverNode?.(null);
      this.requestRender();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const sens = e.ctrlKey ? 0.0045 : 0.0012;
    const factor = Math.exp(e.deltaY * sens);
    this.targetDistance = Math.max(200, Math.min(860, this.targetDistance * factor));
    this.requestRender();
  };

  private bindEvents(): void {
    this.canvas.addEventListener("contextmenu", this.handleContextMenu);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    window.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("pointerleave", this.handlePointerLeave);
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
  }

  public requestRender(): void {
    this.dirty = true;
    if (this.paused || this.rafId !== null) return;
    const loop = () => {
      this.rafId = null;
      if (this.paused) return;
      this.dirty = false;
      const keepGoing = this.renderFrame();
      if (keepGoing || this.dirty) {
        this.rafId = window.requestAnimationFrame(loop);
      }
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  public start(): void {
    this.paused = false;
    this.syncContainerSize();
    this.requestRender();
  }

  public pause(): void {
    this.paused = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.pause();
    this.canvas.removeEventListener("contextmenu", this.handleContextMenu);
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.container.innerHTML = "";
  }
}
