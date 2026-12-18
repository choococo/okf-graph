import type { GraphEdge, GraphNode } from "@/types/graph";
import {
  draw2DDotGrid,
  draw2DNodeLabel,
  endpointId,
  resolveDisplayLabel,
  resolveNodeColor,
  type AccentPreset,
  type LabelMode,
  type LayoutMode,
} from "@/utils/graphHelpers";

export interface Spatial2DConfig {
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
  textFade: number; // 0.3 (show early) .. 1.6 (show only zoomed in)
  showArrows: boolean;
  showGrid: boolean;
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

const ACCENT_HEX: Record<
  AccentPreset,
  { dark: string; light: string; rgbDark: string; rgbLight: string }
> = {
  blue: { dark: "#4176e6", light: "#2563eb", rgbDark: "65, 118, 230", rgbLight: "37, 99, 235" },
  teal: { dark: "#2ea88a", light: "#157f66", rgbDark: "46, 168, 138", rgbLight: "21, 127, 102" },
  copper: { dark: "#c26d4a", light: "#a85232", rgbDark: "194, 109, 74", rgbLight: "168, 82, 50" },
  mono: { dark: "#a1a1a6", light: "#334155", rgbDark: "161, 161, 166", rgbLight: "51, 65, 85" },
};

/**
 * Obsidian-native, zero-dependency 2D Canvas Knowledge Graph Engine.
 *
 * Extreme performance & memory architecture (5,000-10,000+ nodes):
 * - Structure-of-Arrays Float32Array / Uint32Array buffers (~48B/node, 9B/edge, zero GC in render)
 * - O(N) 2D Spatial Hash Grid for repulsion & collision avoidance
 * - Cycle-safe deterministic Radial (concentric rings) & Tree (layered) layouts (zero center jitter!)
 * - Batched ctx.stroke() for passive edges (all non-active edges in 2 draw calls)
 * - Demand-driven RAF loop (0% idle CPU/GPU when settled)
 * - Obsidian gestures: zoom-to-cursor, smooth pan, elastic node drag, smooth spotlight fade
 */
export class SpatialCanvas2D {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: Spatial2DConfig;

  private width = 0;
  private height = 0;
  private dpr = 1;

  // Compact SoA node buffers
  private nodeCount = 0;
  private nodes: GraphNode[] = [];
  private nodeIndexMap = new Map<string, number>();
  private adjacency: number[][] = [];
  private posX = new Float32Array(0);
  private posY = new Float32Array(0);
  private velX = new Float32Array(0);
  private velY = new Float32Array(0);
  private tarX = new Float32Array(0);
  private tarY = new Float32Array(0);
  private baseRadius = new Float32Array(0);
  private labelBoxes = new Float32Array(64 * 4);
  private focusMaskBuf = new Uint8Array(0);
  private activeEdgeBuf = new Uint32Array(0);

  // Pre-allocated zero-GC 2D linked-list spatial hash table
  private readonly gridTableSize = 4096;
  private gridHead = new Int32Array(4096);
  private gridNext = new Int32Array(0);

  // Compact SoA edge buffers
  private edgeCount = 0;
  private edgeSrc = new Uint32Array(0);
  private edgeDst = new Uint32Array(0);
  private edgeRel = new Uint8Array(0); // 0=link, 1=hierarchy, 2=citation
  private edgeSem = new Uint8Array(0); // 0=plain, 1=depends_on, 2=constrains, 3=conflicts_with, 4=supersedes, 5=evidenced_by

  // 2D Camera (world-to-screen: sx = (wx - camX) * zoom + width/2)
  private camX = 0;
  private camY = 0;
  private targetCamX = 0;
  private targetCamY = 0;
  private zoom = 1;
  private targetZoom = 1;

  // Physics & animation state
  private simAlpha = 1;
  private dimAmount = 0;
  private hoveredIdx = -1;
  private draggedIdx = -1;
  private dirty = true;
  private growthProgress = 1; // < 1 during Obsidian replay animation

  // Pointer interaction state
  private isPointerDown = false;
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
    config: Spatial2DConfig,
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

    this.bindEvents();
    this.resize(
      initialWidth || container.clientWidth || window.innerWidth,
      initialHeight || container.clientHeight || window.innerHeight
    );
    this.setData(config.nodes, config.links);
    this.requestRender();
  }

  public resize(width: number, height: number): void {
    const w = Math.round(width);
    const h = Math.round(height);
    if (w < 10 || h < 10) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, this.nodeCount > 1500 ? 1.5 : 2);
    if (w === this.width && h === this.height && nextDpr === this.dpr) return;
    this.width = w;
    this.height = h;
    this.dpr = nextDpr;
    this.canvas.width = Math.round(w * nextDpr);
    this.canvas.height = Math.round(h * nextDpr);
    this.requestRender();
  }

  private syncContainerSize(): void {
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    if (cw > 10 && ch > 10 && (cw !== this.width || ch !== this.height)) {
      this.resize(cw, ch);
    }
  }

  public updateConfig(partial: Partial<Spatial2DConfig>): void {
    const prevLayout = this.config.layoutMode;
    const prevRepel = this.config.repulsion;
    const prevDist = this.config.linkDistance;
    const prevCenter = this.config.centerForce;
    const prevLinkForce = this.config.linkForce;
    this.config = { ...this.config, ...partial };

    if (
      this.config.layoutMode !== prevLayout ||
      this.config.repulsion !== prevRepel ||
      this.config.linkDistance !== prevDist ||
      this.config.centerForce !== prevCenter ||
      this.config.linkForce !== prevLinkForce
    ) {
      this.computeLayoutTargets();
      this.simAlpha = this.config.layoutMode !== prevLayout ? 0.95 : 0.72;
      if (this.config.layoutMode !== prevLayout) {
        this.velX.fill(0);
        this.velY.fill(0);
      }
    }
    this.requestRender();
  }

  public setData(nodes: GraphNode[], links: GraphEdge[]): void {
    const prevPos = new Map<string, [number, number]>();
    for (let i = 0; i < this.nodeCount; i++) {
      prevPos.set(this.nodes[i].id, [this.posX[i], this.posY[i]]);
    }

    const n = nodes.length;
    this.nodeCount = n;
    this.nodes = nodes;
    this.nodeIndexMap.clear();
    this.adjacency = Array.from({ length: n }, () => []);

    this.posX = new Float32Array(n);
    this.posY = new Float32Array(n);
    this.velX = new Float32Array(n);
    this.velY = new Float32Array(n);
    this.tarX = new Float32Array(n);
    this.tarY = new Float32Array(n);
    this.baseRadius = new Float32Array(n);
    this.labelBoxes = new Float32Array(64 * 4);
    this.focusMaskBuf = new Uint8Array(n);
    this.gridNext = new Int32Array(n);

    // Place nodes into group-based angular sectors so domain clusters unfold cleanly without tangling
    const groups = [...new Set(nodes.map((nd) => nd.group || "root"))].sort();
    const groupAngle = new Map(
      groups.map((g, idx) => [g, (idx / Math.max(1, groups.length)) * Math.PI * 2])
    );
    const spread = Math.min(340, 105 + Math.sqrt(n) * 32);

    for (let i = 0; i < n; i++) {
      const node = nodes[i];
      this.nodeIndexMap.set(node.id, i);
      const prev = prevPos.get(node.id);
      if (prev) {
        this.posX[i] = prev[0];
        this.posY[i] = prev[1];
      } else if (node.type === "index" && node.id === "index") {
        this.posX[i] = 0;
        this.posY[i] = 0;
      } else {
        const baseAngle = groupAngle.get(node.group || "root") ?? 0;
        const jitter = ((i % 7) - 3) * 0.16;
        const ring =
          node.type === "index" ? spread * 0.48 : spread * (0.68 + ((i * 37) % 10) * 0.045);
        this.posX[i] = Math.cos(baseAngle + jitter) * ring;
        this.posY[i] = Math.sin(baseAngle + jitter) * ring;
      }
      // Delicate Obsidian dot radii (3.0..6.4px base)
      this.baseRadius[i] = Math.max(
        3.0,
        Math.min(6.4, 2.8 + Math.sqrt(Math.max(1, node.val || 1)) * 1.05)
      );
    }

    const validSrc: number[] = [];
    const validDst: number[] = [];
    const validRel: number[] = [];
    const validSem: number[] = [];
    const semCode = (sem?: string | null): number => {
      if (sem === "depends_on") return 1;
      if (sem === "constrains") return 2;
      if (sem === "conflicts_with") return 3;
      if (sem === "supersedes") return 4;
      if (sem === "evidenced_by") return 5;
      return 0;
    };
    for (let i = 0; i < links.length; i++) {
      const edge = links[i];
      const s = this.nodeIndexMap.get(endpointId(edge.source));
      const t = this.nodeIndexMap.get(endpointId(edge.target));
      if (s === undefined || t === undefined || s === t) continue;
      validSrc.push(s);
      validDst.push(t);
      validRel.push(edge.relation === "hierarchy" ? 1 : edge.relation === "citation" ? 2 : 0);
      validSem.push(semCode(edge.semantic));
      this.adjacency[s].push(t);
      this.adjacency[t].push(s);
    }
    this.edgeCount = validSrc.length;
    this.edgeSrc = Uint32Array.from(validSrc);
    this.edgeDst = Uint32Array.from(validDst);
    this.edgeRel = Uint8Array.from(validRel);
    this.edgeSem = Uint8Array.from(validSem);
    this.activeEdgeBuf = new Uint32Array(this.edgeCount);

    this.computeLayoutTargets();
    this.simAlpha = 1;
    const warmup = n > 1000 ? 22 : 68;
    for (let t = 0; t < warmup; t++) {
      this.stepPhysics();
    }
    this.zoomToFit(true);
    this.requestRender();
  }

  /**
   * Obsidian-style Replay / Timelapse animation: smoothly unfolds nodes & edges outward.
   */
  public replayAnimation(): void {
    const n = this.nodeCount;
    if (n === 0) return;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const r = 12 + Math.sqrt(i) * 5;
      const a = i * golden;
      this.posX[i] = Math.cos(a) * r;
      this.posY[i] = Math.sin(a) * r;
      this.velX[i] = 0;
      this.velY[i] = 0;
    }
    this.computeLayoutTargets();
    this.simAlpha = 1;
    this.growthProgress = 0.08;
    this.zoomToFit(false);
    this.requestRender();
  }

  public getMemoryBytes(): number {
    return (
      this.posX.byteLength * 7 +
      this.focusMaskBuf.byteLength +
      this.gridHead.byteLength +
      this.gridNext.byteLength +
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
    if (n === 0 || this.config.layoutMode === "force") return;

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

    const sortedLayers = [...layers.keys()].sort((a, b) => a - b);

    if (this.config.layoutMode === "radial") {
      // Cycle-safe deterministic concentric rings (index sits rock-solid at (0,0), ZERO jitter!)
      const ringStep = Math.max(76, this.config.linkDistance * 1.05);
      for (let li = 0; li < sortedLayers.length; li++) {
        const depth = sortedLayers[li];
        const list = layers.get(depth)!;
        // Sort by group then id for crisp visual clustering around each ring
        list.sort((a, b) => {
          const ga = this.nodes[a].group || "";
          const gb = this.nodes[b].group || "";
          return ga === gb
            ? this.nodes[a].id.localeCompare(this.nodes[b].id)
            : ga.localeCompare(gb);
        });
        if (depth === 0 && list.length === 1) {
          this.tarX[list[0]] = 0;
          this.tarY[list[0]] = 0;
          continue;
        }
        const minCircumferenceR = (list.length * 46) / (Math.PI * 2);
        const ringR = Math.max(li * ringStep, minCircumferenceR);
        const phase = li * 0.35 - Math.PI / 2;
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          const a = phase + (i / list.length) * Math.PI * 2;
          this.tarX[idx] = Math.cos(a) * ringR;
          this.tarY[idx] = Math.sin(a) * ringR;
        }
      }
    } else if (this.config.layoutMode === "tree") {
      // Cycle-safe top-down hierarchy rows
      const rowGap = Math.max(78, this.config.linkDistance * 0.95);
      const totalH = (sortedLayers.length - 1) * rowGap;
      for (let li = 0; li < sortedLayers.length; li++) {
        const list = layers.get(sortedLayers[li])!;
        list.sort((a, b) => (this.nodes[a].group || "").localeCompare(this.nodes[b].group || ""));
        const yPos = -totalH / 2 + li * rowGap;
        const colGap = Math.max(54, Math.min(115, 720 / Math.max(1, list.length)));
        const rowW = (list.length - 1) * colGap;
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          this.tarX[idx] = -rowW / 2 + i * colGap;
          this.tarY[idx] = yPos;
        }
      }
    }
  }

  private stepPhysics(): void {
    const n = this.nodeCount;
    if (n === 0 || this.simAlpha < 0.003) return;

    if (this.config.layoutMode === "radial" || this.config.layoutMode === "tree") {
      // Smooth deterministic easing to target positions (ZERO oscillation / jitter!)
      const k = 0.16 * Math.max(0.28, this.simAlpha);
      for (let i = 0; i < n; i++) {
        if (i === this.draggedIdx) continue;
        this.posX[i] += (this.tarX[i] - this.posX[i]) * k;
        this.posY[i] += (this.tarY[i] - this.posY[i]) * k;
      }
      this.simAlpha *= 0.94;
      return;
    }

    const alpha = this.simAlpha;
    const repel = this.config.repulsion * 5.2;
    const idealDist = this.config.linkDistance;
    const linkStrength = this.config.linkForce;
    const centerStrength = this.config.centerForce;

    // 1. Repulsion + collision avoidance (exact for small graphs, O(N) spatial hash for N > 180)
    if (n <= 180) {
      for (let i = 0; i < n; i++) {
        const ax = this.posX[i];
        const ay = this.posY[i];
        const ra = this.baseRadius[i] * this.config.nodeScale + 22;
        for (let j = i + 1; j < n; j++) {
          let dx = this.posX[j] - ax;
          let dy = this.posY[j] - ay;
          let distSq = dx * dx + dy * dy;
          if (distSq < 1) {
            dx = (i & 1 ? 1 : -1) * 0.6;
            dy = (j & 1 ? 1 : -1) * 0.6;
            distSq = dx * dx + dy * dy;
          }
          const dist = Math.sqrt(distSq);
          // Smooth inverse-square repulsion
          let f = ((repel / (distSq + 260)) * alpha) / dist;
          // Extra collision separation so labels have clean breathing room around every dot
          const minSep = ra + this.baseRadius[j] * this.config.nodeScale + 22;
          if (dist < minSep) {
            f += ((minSep - dist) / dist) * 0.42 * alpha;
          }
          const fx = dx * f;
          const fy = dy * f;
          this.velX[i] -= fx;
          this.velY[i] -= fy;
          this.velX[j] += fx;
          this.velY[j] += fy;
        }
      }
    } else {
      // Zero-GC O(N) 2D flat linked-list spatial hash grid for 1,000-10,000+ nodes
      const cellSize = Math.max(46, idealDist * 0.9);
      const invCell = 1 / cellSize;
      const mask = this.gridTableSize - 1;
      const head = this.gridHead;
      const next = this.gridNext;
      head.fill(-1);

      for (let i = 0; i < n; i++) {
        const cx = Math.floor(this.posX[i] * invCell);
        const cy = Math.floor(this.posY[i] * invCell);
        const h = ((cx * 73856093) ^ (cy * 19349663)) & mask;
        next[i] = head[h];
        head[h] = i;
      }

      const maxChecks = 30;
      for (let i = 0; i < n; i++) {
        const ax = this.posX[i];
        const ay = this.posY[i];
        const gcx = Math.floor(ax * invCell);
        const gcy = Math.floor(ay * invCell);
        let checked = 0;
        for (let ox = -1; ox <= 1 && checked < maxChecks; ox++) {
          const hx = (gcx + ox) * 73856093;
          for (let oy = -1; oy <= 1 && checked < maxChecks; oy++) {
            const h = (hx ^ ((gcy + oy) * 19349663)) & mask;
            for (let j = head[h]; j !== -1 && checked < maxChecks; j = next[j]) {
              if (j <= i) continue;
              checked++;
              let dx = this.posX[j] - ax;
              let dy = this.posY[j] - ay;
              let distSq = dx * dx + dy * dy;
              if (distSq < 1) {
                dx = 0.5;
                dy = -0.5;
                distSq = 0.5;
              }
              const dist = Math.sqrt(distSq);
              const f = ((repel / (distSq + 260)) * alpha) / dist;
              const fx = dx * f;
              const fy = dy * f;
              this.velX[i] -= fx;
              this.velY[i] -= fy;
              this.velX[j] += fx;
              this.velY[j] += fy;
            }
          }
        }
      }
    }

    // 2. Spring links (O(E))
    for (let e = 0; e < this.edgeCount; e++) {
      const a = this.edgeSrc[e];
      const b = this.edgeDst[e];
      const dx = this.posX[b] - this.posX[a];
      const dy = this.posY[b] - this.posY[a];
      const dist = Math.hypot(dx, dy) || 1;
      const k = (this.edgeRel[e] === 1 ? linkStrength * 0.72 : linkStrength) * alpha;
      const diff = ((dist - idealDist) / dist) * k;
      const fx = dx * diff;
      const fy = dy * diff;
      this.velX[a] += fx;
      this.velY[a] += fy;
      this.velX[b] -= fx;
      this.velY[b] -= fy;
    }

    // 3. Center gravity + damping + velocity integration
    for (let i = 0; i < n; i++) {
      if (i === this.draggedIdx) {
        this.velX[i] = 0;
        this.velY[i] = 0;
        continue;
      }
      const hubBoost = 1 + Math.min(0.6, (this.nodes[i].val || 1) * 0.06);
      this.velX[i] = (this.velX[i] - this.posX[i] * centerStrength * hubBoost * alpha) * 0.78;
      this.velY[i] = (this.velY[i] - this.posY[i] * centerStrength * hubBoost * alpha) * 0.78;
      this.posX[i] += this.velX[i];
      this.posY[i] += this.velY[i];
    }

    this.simAlpha *= this.draggedIdx >= 0 ? 0.992 : n > 800 ? 0.945 : 0.968;
  }

  private getInspectorWidth(): number {
    if (!this.config.hasInspector) return 0;
    if (this.width > 960) return 416;
    if (this.width > 560) return 356;
    return 0;
  }

  public focusNode(nodeId: string, gentle = false): void {
    const idx = this.nodeIndexMap.get(nodeId);
    if (idx === undefined) return;
    const wx = this.posX[idx];
    const wy = this.posY[idx];
    const inspW = this.getInspectorWidth();
    const inspectorOffsetWorld = inspW > 0 ? (inspW * 0.5) / Math.max(0.5, this.zoom) : 0;

    if (gentle) {
      const sx = (wx - this.camX) * this.zoom + this.width * 0.5;
      const sy = (wy - this.camY) * this.zoom + this.height * 0.5;
      const visibleRight = inspW > 0 ? this.width - inspW - 24 : this.width - 48;
      if (sx > visibleRight || sx < 48 || sy < 64 || sy > this.height - 92) {
        this.targetCamX = wx + inspectorOffsetWorld;
        this.targetCamY = wy;
        this.requestRender();
      }
      return;
    }

    const nextZoom = Math.min(1.65, Math.max(this.zoom, 1.32));
    const offsetAtTarget = inspW > 0 ? (inspW * 0.5) / nextZoom : 0;
    this.targetCamX = wx + offsetAtTarget;
    this.targetCamY = wy;
    this.targetZoom = nextZoom;
    this.requestRender();
  }

  public zoomToFit(instant = false): void {
    if (this.nodeCount === 0 || this.width < 10 || this.height < 10) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < this.nodeCount; i++) {
      const x = this.posX[i];
      const y = this.posY[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanX = Math.max(80, maxX - minX);
    const spanY = Math.max(80, maxY - minY);
    const inspectorW = this.getInspectorWidth();
    const padX = inspectorW > 0 ? 52 : 76;
    const padY = 68;
    const availW = Math.max(180, this.width - inspectorW - padX * 2);
    const availH = Math.max(180, this.height - padY * 2);
    const fitZoom = Math.max(0.28, Math.min(1.42, Math.min(availW / spanX, availH / spanY)));

    this.targetCamX = (minX + maxX) * 0.5 + (inspectorW * 0.5) / fitZoom;
    this.targetCamY = (minY + maxY) * 0.5;
    this.targetZoom = fitZoom;
    if (instant) {
      this.camX = this.targetCamX;
      this.camY = this.targetCamY;
      this.zoom = this.targetZoom;
    }
    this.requestRender();
  }

  private getActiveFocusIdx(): number {
    if (this.config.impactTargetId) return -1;
    if (this.draggedIdx >= 0) return this.draggedIdx;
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
    this.targetZoom = Math.max(0.2, Math.min(4.2, this.targetZoom * factor));
    this.requestRender();
  }

  private screenToWorld(sx: number, sy: number): [number, number] {
    return [
      (sx - this.width * 0.5) / this.zoom + this.camX,
      (sy - this.height * 0.5) / this.zoom + this.camY,
    ];
  }

  private hitTest(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const [wx, wy] = this.screenToWorld(clientX - rect.left, clientY - rect.top);
    const pad = 6 / Math.max(0.5, this.zoom);
    for (let i = this.nodeCount - 1; i >= 0; i--) {
      const r = this.baseRadius[i] * this.config.nodeScale + pad;
      const dx = wx - this.posX[i];
      const dy = wy - this.posY[i];
      if (dx * dx + dy * dy <= r * r) {
        return i;
      }
    }
    return -1;
  }

  private renderFrame(): boolean {
    this.syncContainerSize();
    if (this.width < 10 || this.height < 10) return false;

    const physicsActive = this.simAlpha >= 0.003;
    if (physicsActive) {
      this.stepPhysics();
    }

    let motionActive = physicsActive || this.isPointerDown || this.draggedIdx >= 0;

    if (this.growthProgress < 1) {
      this.growthProgress = Math.min(1, this.growthProgress + 0.035);
      motionActive = true;
    }

    if (
      Math.abs(this.targetCamX - this.camX) > 0.15 ||
      Math.abs(this.targetCamY - this.camY) > 0.15
    ) {
      this.camX += (this.targetCamX - this.camX) * 0.16;
      this.camY += (this.targetCamY - this.camY) * 0.16;
      motionActive = true;
    } else {
      this.camX = this.targetCamX;
      this.camY = this.targetCamY;
    }

    if (Math.abs(this.targetZoom - this.zoom) > 0.001) {
      this.zoom += (this.targetZoom - this.zoom) * 0.16;
      motionActive = true;
    } else {
      this.zoom = this.targetZoom;
    }

    const focusIdx = this.getActiveFocusIdx();
    const hasTypeSpotlight = Boolean(
      this.config.highlightedType && focusIdx < 0 && !this.config.impactTargetId
    );
    const targetDim = focusIdx >= 0 || this.config.impactTargetId || hasTypeSpotlight ? 1 : 0;
    if (Math.abs(targetDim - this.dimAmount) > 0.005) {
      this.dimAmount += (targetDim - this.dimAmount) * 0.22;
      motionActive = true;
    } else {
      this.dimAmount = targetDim;
    }

    const ctx = this.ctx;
    const isLight = this.config.theme === "light";
    const bg = isLight ? "#edf2f7" : "#12151b";
    const accent = ACCENT_HEX[this.config.accentPreset] ?? ACCENT_HEX.blue;
    const accentHex = isLight ? accent.light : accent.dark;
    const accentRgb = isLight ? accent.rgbLight : accent.rgbDark;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Apply 2D world camera transform
    ctx.translate(this.width * 0.5, this.height * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 1. Optional subtle dot-grid (clean matte Obsidian canvas by default)
    if (this.config.showGrid) {
      draw2DDotGrid(ctx, this.zoom, this.config.theme);
    }

    const n = this.nodeCount;
    const visibleCount = n === 0 ? 0 : Math.max(1, Math.ceil(n * this.growthProgress));
    const scaleNorm = Math.sqrt(Math.max(0.45, this.zoom));

    // Compute visible world bounds for frustum culling
    const halfW = this.width / (2 * this.zoom) + 40;
    const halfH = this.height / (2 * this.zoom) + 40;
    const viewMinX = this.camX - halfW;
    const viewMaxX = this.camX + halfW;
    const viewMinY = this.camY - halfH;
    const viewMaxY = this.camY + halfH;

    // Reuse pre-allocated O(1) neighbor mask for focus spotlight (zero GC)
    let focusMask: Uint8Array | null = null;
    if (focusIdx >= 0) {
      this.focusMaskBuf.fill(0);
      this.focusMaskBuf[focusIdx] = 2;
      const nbs = this.adjacency[focusIdx];
      for (let i = 0; i < nbs.length; i++) {
        this.focusMaskBuf[nbs[i]] = 1;
      }
      focusMask = this.focusMaskBuf;
    }

    // 2. Collect active spotlight edges first, then draw passive edges in 3 batched passes
    const dimMod = 1 - this.dimAmount * 0.72;
    let activeEdgeCount = 0;
    const baseLineW = (0.85 * this.config.linkThickness) / scaleNorm;

    for (let e = 0; e < this.edgeCount; e++) {
      const s = this.edgeSrc[e];
      const t = this.edgeDst[e];
      if (s >= visibleCount || t >= visibleCount) continue;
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

    for (let relPass = 0; relPass < 3; relPass++) {
      const alpha =
        (relPass === 0
          ? isLight
            ? 0.2
            : 0.14
          : relPass === 2
            ? isLight
              ? 0.36
              : 0.3
            : isLight
              ? 0.32
              : 0.24) * dimMod;
      if (alpha < 0.015) continue;
      ctx.strokeStyle =
        relPass === 2
          ? isLight
            ? `rgba(24, 122, 107, ${alpha.toFixed(3)})`
            : `rgba(66, 168, 152, ${alpha.toFixed(3)})`
          : isLight
            ? `rgba(30, 41, 59, ${alpha.toFixed(3)})`
            : `rgba(148, 163, 184, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(0.45, baseLineW);
      if (relPass === 0) {
        ctx.setLineDash([3 / scaleNorm, 3 / scaleNorm]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.beginPath();

      for (let e = 0; e < this.edgeCount; e++) {
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        if (s >= visibleCount || t >= visibleCount) continue;

        const isActive = this.config.impactTargetId
          ? this.nodes[s].id === this.config.impactTargetId ||
            this.nodes[t].id === this.config.impactTargetId ||
            this.config.impactHopsMap.has(this.nodes[s].id) ||
            this.config.impactHopsMap.has(this.nodes[t].id)
          : focusIdx >= 0 && (s === focusIdx || t === focusIdx);

        if (isActive) continue;

        const relBucket = this.edgeRel[e] === 1 ? 0 : this.edgeRel[e] === 2 ? 2 : 1;
        if (relPass !== relBucket) continue;

        const sx = this.posX[s];
        const sy = this.posY[s];
        const tx = this.posX[t];
        const ty = this.posY[t];
        if (
          (sx < viewMinX && tx < viewMinX) ||
          (sx > viewMaxX && tx > viewMaxX) ||
          (sy < viewMinY && ty < viewMinY) ||
          (sy > viewMaxY && ty > viewMaxY)
        ) {
          continue;
        }
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Passive typed OKF v0.4 semantic edges (drawn over plain links with crisp archival hues)
    const semPalette: Record<
      number,
      { light: string; dark: string; dashed: boolean; width: number }
    > = {
      1: { light: "13, 148, 136", dark: "45, 212, 191", dashed: false, width: 1.3 }, // depends_on
      2: { light: "180, 83, 9", dark: "245, 158, 11", dashed: false, width: 1.45 }, // constrains
      3: { light: "220, 38, 38", dark: "248, 113, 113", dashed: true, width: 1.45 }, // conflicts_with
      4: { light: "124, 58, 237", dark: "167, 139, 250", dashed: true, width: 1.2 }, // supersedes
      5: { light: "5, 150, 105", dark: "52, 211, 153", dashed: false, width: 1.1 }, // evidenced_by
    };
    const semAlpha = (isLight ? 0.56 : 0.5) * dimMod;
    if (semAlpha >= 0.02) {
      for (let semId = 1; semId <= 5; semId++) {
        const style = semPalette[semId];
        ctx.strokeStyle = `rgba(${isLight ? style.light : style.dark}, ${semAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.75, (style.width * this.config.linkThickness) / scaleNorm);
        ctx.setLineDash(style.dashed ? [5 / scaleNorm, 3.5 / scaleNorm] : []);
        ctx.beginPath();
        let drew = false;
        for (let e = 0; e < this.edgeCount; e++) {
          if (this.edgeSem[e] !== semId) continue;
          const s = this.edgeSrc[e];
          const t = this.edgeDst[e];
          if (s >= visibleCount || t >= visibleCount) continue;
          const isActive = this.config.impactTargetId
            ? this.nodes[s].id === this.config.impactTargetId ||
              this.nodes[t].id === this.config.impactTargetId ||
              this.config.impactHopsMap.has(this.nodes[s].id) ||
              this.config.impactHopsMap.has(this.nodes[t].id)
            : focusIdx >= 0 && (s === focusIdx || t === focusIdx);
          if (isActive) continue;
          ctx.moveTo(this.posX[s], this.posY[s]);
          ctx.lineTo(this.posX[t], this.posY[t]);
          drew = true;
        }
        if (drew) ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Optional always-on passive directional arrows (frustum-culled, skips active edges)
    if (this.config.showArrows && this.edgeCount <= 800 && dimMod > 0.2) {
      ctx.fillStyle = isLight
        ? `rgba(30, 58, 108, ${(0.36 * dimMod).toFixed(3)})`
        : `rgba(148, 163, 184, ${(0.34 * dimMod).toFixed(3)})`;
      ctx.beginPath();
      const arrowLen = Math.max(3.2, 4.6 / scaleNorm);
      const arrowHalfW = arrowLen * 0.52;
      for (let e = 0; e < this.edgeCount; e++) {
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        if (s >= visibleCount || t >= visibleCount) continue;
        if (focusIdx >= 0 && (s === focusIdx || t === focusIdx)) continue;
        const tx = this.posX[t];
        const ty = this.posY[t];
        if (tx < viewMinX || tx > viewMaxX || ty < viewMinY || ty > viewMaxY) continue;
        const sx = this.posX[s];
        const sy = this.posY[s];
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.hypot(dx, dy);
        const tr = this.baseRadius[t] * this.config.nodeScale;
        if (dist <= tr + arrowLen + 4) continue;
        const ux = dx / dist;
        const uy = dy / dist;
        const tipX = tx - ux * (tr + 2.2 / scaleNorm);
        const tipY = ty - uy * (tr + 2.2 / scaleNorm);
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

    // Active spotlight edges + crisp directional chevrons
    if (activeEdgeCount > 0) {
      ctx.strokeStyle = `rgba(${accentRgb}, 0.92)`;
      ctx.lineWidth = Math.max(1.05, (1.55 * this.config.linkThickness) / scaleNorm);
      ctx.beginPath();
      for (let i = 0; i < activeEdgeCount; i++) {
        const e = this.activeEdgeBuf[i];
        ctx.moveTo(this.posX[this.edgeSrc[e]], this.posY[this.edgeSrc[e]]);
        ctx.lineTo(this.posX[this.edgeDst[e]], this.posY[this.edgeDst[e]]);
      }
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      const arrowLen = Math.max(3.8, Math.min(6.4, 5.2 / scaleNorm));
      const arrowHalfW = arrowLen * 0.55;
      for (let i = 0; i < activeEdgeCount; i++) {
        const e = this.activeEdgeBuf[i];
        const s = this.edgeSrc[e];
        const t = this.edgeDst[e];
        const sx = this.posX[s];
        const sy = this.posY[s];
        const tx = this.posX[t];
        const ty = this.posY[t];
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.hypot(dx, dy);
        const tr = this.baseRadius[t] * this.config.nodeScale;
        if (dist <= tr + arrowLen + 4) continue;
        const ux = dx / dist;
        const uy = dy / dist;
        const tipX = tx - ux * (tr + 2.4 / scaleNorm);
        const tipY = ty - uy * (tr + 2.4 / scaleNorm);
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

    // Sub-linear visual dot scaling: zooming in opens breathing room instead of inflating dots into huge blobs
    const dotZoomComp = 1 / Math.pow(Math.max(0.55, this.zoom), 0.38);

    // 3. Draw nodes (frustum-culled, delicate Obsidian circles)
    for (let i = 0; i < visibleCount; i++) {
      const nx = this.posX[i];
      const ny = this.posY[i];
      if (nx < viewMinX || nx > viewMaxX || ny < viewMinY || ny > viewMaxY) continue;

      const node = this.nodes[i];
      const matchesType = hasTypeSpotlight && node.type === this.config.highlightedType;
      const isPrimary =
        i === focusIdx ||
        matchesType ||
        node.id === this.config.impactTargetId ||
        (focusIdx < 0 && !hasTypeSpotlight && node.id === this.config.selectedNodeId);
      const isNeighbor =
        (focusMask !== null && focusMask[i] === 1) ||
        (Boolean(this.config.impactTargetId) && this.config.impactHopsMap.has(node.id));
      const isDimmed =
        (Boolean(this.config.impactTargetId) && !isPrimary && !isNeighbor) ||
        (focusMask !== null && focusMask[i] === 0) ||
        (hasTypeSpotlight && !matchesType);

      const baseR = this.baseRadius[i] * this.config.nodeScale * dotZoomComp;
      const r = isPrimary ? baseR * 1.18 : baseR;
      const nodeAlpha = isDimmed ? 1 - this.dimAmount * (isLight ? 0.68 : 0.72) : 1;
      const isHub = node.type === "index" || (node.val || 1) >= 6;

      // Preserve semantic type color when spotlighting a group (e.g. gotcha stays crimson)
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

      if (isPrimary) {
        ctx.beginPath();
        ctx.arc(nx, ny, r + 4.2 / scaleNorm, 0, Math.PI * 2);
        ctx.fillStyle =
          node.id === this.config.impactTargetId || (matchesType && node.type === "gotcha")
            ? "rgba(217, 107, 107, 0.14)"
            : `rgba(${accentRgb}, 0.14)`;
        ctx.fill();
      }

      // Clean separator ring in canvas bg color
      ctx.beginPath();
      ctx.arc(nx, ny, r + 1.2 / scaleNorm, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(nx, ny, r, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();

      if (isPrimary) {
        ctx.beginPath();
        ctx.arc(nx, ny, r + 1.8 / scaleNorm, 0, Math.PI * 2);
        ctx.strokeStyle =
          node.id === this.config.impactTargetId || (matchesType && node.type === "gotcha")
            ? "rgba(217, 107, 107, 0.92)"
            : `rgba(${accentRgb}, 0.92)`;
        ctx.lineWidth = Math.max(1.0, 1.45 / scaleNorm);
        ctx.stroke();
      } else if (isNeighbor) {
        ctx.beginPath();
        ctx.arc(nx, ny, r + 1.1 / scaleNorm, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${accentRgb}, 0.48)`;
        ctx.lineWidth = Math.max(0.75, 1.0 / scaleNorm);
        ctx.stroke();
      } else if (isHub && !isDimmed) {
        ctx.beginPath();
        ctx.arc(nx, ny, r + 2.4 / scaleNorm, 0, Math.PI * 2);
        ctx.strokeStyle =
          node.type === "index"
            ? isLight
              ? "rgba(37, 99, 235, 0.34)"
              : "rgba(76, 130, 247, 0.36)"
            : isLight
              ? "rgba(22, 27, 36, 0.16)"
              : "rgba(236, 235, 230, 0.18)";
        ctx.lineWidth = Math.max(0.7, 0.9 / scaleNorm);
        ctx.stroke();
      }
    }

    // 4. Crisp borderless labels with Text Fade + label-vs-label AND label-vs-node collision culling
    let placedCount = 0;
    const maxLabels = 48;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < visibleCount && placedCount < maxLabels; i++) {
        const nx = this.posX[i];
        const ny = this.posY[i];
        if (nx < viewMinX || nx > viewMaxX || ny < viewMinY || ny > viewMaxY) continue;

        const node = this.nodes[i];
        const matchesType = hasTypeSpotlight && node.type === this.config.highlightedType;
        const isPrimary =
          i === focusIdx ||
          matchesType ||
          node.id === this.config.impactTargetId ||
          (focusIdx < 0 && !hasTypeSpotlight && node.id === this.config.selectedNodeId);
        const isNeighbor =
          (focusMask !== null && focusMask[i] === 1) ||
          (Boolean(this.config.impactTargetId) && this.config.impactHopsMap.has(node.id));
        const isHighlighted = isPrimary || isNeighbor;

        if (pass === 0 && !isHighlighted) continue;
        if (pass === 1 && isHighlighted) continue;
        if (pass === 1 && this.dimAmount > 0.35) break;

        let alpha = 1;
        if (!isHighlighted) {
          const isHub = (node.val || 1) >= 4;
          const threshold = isHub ? this.config.textFade * 0.65 : this.config.textFade;
          if (this.zoom < threshold) continue;
          alpha = Math.min(1, (this.zoom - threshold) / 0.45 + 0.32) * (1 - this.dimAmount * 0.9);
          if (alpha < 0.08) continue;
        }

        const baseR = this.baseRadius[i] * this.config.nodeScale * dotZoomComp;
        const r = isPrimary ? baseR * 1.18 : baseR;
        const rawLabel = resolveDisplayLabel(node, this.config.labelMode);
        const maxChars = isPrimary ? 30 : 18;
        const label = rawLabel.length > maxChars ? `${rawLabel.slice(0, maxChars - 1)}…` : rawLabel;

        const fontSize = Math.max(9, Math.min(12, 11 / Math.sqrt(Math.max(0.45, this.zoom))));
        const labelY = ny + r + 5 / Math.max(0.65, this.zoom) + 2;
        const approxW = label.length * fontSize * 0.58;
        const x1 = nx - approxW * 0.5 - 6;
        const y1 = labelY - 2;
        const x2 = nx + approxW * 0.5 + 6;
        const y2 = labelY + fontSize + 3;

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
          if (!overlaps && !isNeighbor && visibleCount <= 220) {
            for (let j = 0; j < visibleCount; j++) {
              if (j === i) continue;
              const ox = this.posX[j];
              const oy = this.posY[j];
              const or = this.baseRadius[j] * this.config.nodeScale * dotZoomComp + 2;
              if (ox + or > x1 && ox - or < x2 && oy + or > y1 && oy - or < y2) {
                overlaps = true;
                break;
              }
            }
          }
          if (overlaps) continue;
        }

        const off = placedCount * 4;
        this.labelBoxes[off] = x1;
        this.labelBoxes[off + 1] = y1;
        this.labelBoxes[off + 2] = x2;
        this.labelBoxes[off + 3] = y2;
        placedCount++;

        draw2DNodeLabel(ctx, label, nx, ny, r, this.zoom, isPrimary, this.config.theme, alpha);
      }
    }

    ctx.restore();
    return motionActive;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.isPointerDown = true;
    this.pointerDragged = false;
    this.downPointerX = e.clientX;
    this.downPointerY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;

    const hitIdx = this.hitTest(e.clientX, e.clientY);
    this.draggedIdx = hitIdx;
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

      if (this.draggedIdx >= 0) {
        const rect = this.canvas.getBoundingClientRect();
        const [wx, wy] = this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        this.posX[this.draggedIdx] = wx;
        this.posY[this.draggedIdx] = wy;
        if (this.config.layoutMode !== "force") {
          this.tarX[this.draggedIdx] = wx;
          this.tarY[this.draggedIdx] = wy;
        } else if (this.simAlpha < 0.25) {
          this.simAlpha = 0.25;
        }
        this.canvas.style.cursor = "grabbing";
      } else {
        this.camX -= dx / this.zoom;
        this.camY -= dy / this.zoom;
        this.targetCamX = this.camX;
        this.targetCamY = this.camY;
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
      this.canvas.style.cursor = hitIdx >= 0 ? "pointer" : "default";
      this.config.onHoverNode?.(hitIdx >= 0 ? this.nodes[hitIdx].id : null);
      this.requestRender();
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.isPointerDown) return;
    const clickedNodeIdx = this.draggedIdx;
    this.isPointerDown = false;
    this.draggedIdx = -1;
    this.canvas.releasePointerCapture?.(e.pointerId);
    this.canvas.style.cursor = this.hoveredIdx >= 0 ? "pointer" : "default";

    if (!this.pointerDragged) {
      const now = Date.now();
      if (clickedNodeIdx >= 0) {
        const isDouble = this.lastClickIdx === clickedNodeIdx && now - this.lastClickTime < 340;
        this.lastClickIdx = clickedNodeIdx;
        this.lastClickTime = now;
        this.config.onClickNode?.(this.nodes[clickedNodeIdx].id, isDouble);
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
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const [wxBefore, wyBefore] = this.screenToWorld(sx, sy);

    const sens = e.ctrlKey ? 0.0052 : 0.0014;
    const factor = Math.exp(-e.deltaY * sens);
    const nextZoom = Math.max(0.18, Math.min(4.2, this.zoom * factor));
    // Obsidian-style zoom directly toward cursor
    this.zoom = nextZoom;
    this.targetZoom = nextZoom;
    this.camX = wxBefore - (sx - this.width * 0.5) / nextZoom;
    this.camY = wyBefore - (sy - this.height * 0.5) / nextZoom;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;
    this.requestRender();
  };

  private bindEvents(): void {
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
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.container.innerHTML = "";
  }
}
