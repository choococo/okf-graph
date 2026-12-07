import type { GraphEdge, GraphNode } from "@/types/graph";

/**
 * Editorial Cartographic Palette — distinct muted-archival domain hues
 * (zero neon, zero purple slop) so every node type reads at a glance.
 */
export const TYPE_COLORS: Record<string, string> = {
  index: "#4c82f7",
  architecture: "#7b9ce2",
  profile: "#6e8fd4",
  metric: "#42a898",
  table: "#3b9286",
  runbook: "#c49a5c",
  policy: "#b38d58",
  gotcha: "#d9655c",
  journal: "#8a94a6",
  source: "#778194",
};

export const LIGHT_TYPE_COLORS: Record<string, string> = {
  index: "#2563eb",
  architecture: "#3b5fb8",
  profile: "#3e5fa8",
  metric: "#187a6b",
  table: "#1f6c61",
  runbook: "#966b2d",
  policy: "#856230",
  gotcha: "#c0433a",
  journal: "#526074",
  source: "#606f85",
};

export type LabelMode = "filename" | "title";
export type LayoutMode = "force" | "radial" | "tree";
export type AccentPreset = "blue" | "teal" | "copper" | "mono";

export const ACCENT_PRESETS: Array<{ id: AccentPreset; label: string; swatch: string }> = [
  { id: "blue", label: "Prism Blue", swatch: "#2563eb" },
  { id: "teal", label: "Teal", swatch: "#2ea88a" },
  { id: "copper", label: "Copper", swatch: "#c26d4a" },
  { id: "mono", label: "Graphite", swatch: "#a1a1a6" },
];

export function colorForType(type: string, theme: "dark" | "light" = "dark"): string {
  const palette = theme === "light" ? LIGHT_TYPE_COLORS : TYPE_COLORS;
  if (palette[type]) return palette[type];
  let hash = 0;
  for (let i = 0; i < type.length; i++) {
    hash = type.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return theme === "light" ? `hsl(${hue}, 44%, 40%)` : `hsl(${hue}, 46%, 60%)`;
}

export function endpointId(ep: string | GraphNode): string {
  return typeof ep === "string" ? ep : ep.id;
}

export function resolveDisplayLabel(node: GraphNode, mode: LabelMode = "filename"): string {
  if (mode === "title") {
    return node.label || node.id;
  }
  const cleanId = (node.id || node.path || "").replace(/\.md$/i, "").replace(/^\/+/, "");
  if (!cleanId) return node.label || "";
  const parts = cleanId.split("/");
  const last = parts[parts.length - 1];
  if (last === "index" && parts.length >= 2) {
    return `${parts[parts.length - 2]}/index`;
  }
  return last || cleanId;
}

export function resolveNodeColor(
  node: GraphNode,
  selectedNodeId: string | null,
  impactTargetId: string | null,
  impactHopsMap: Map<string, number>,
  theme: "dark" | "light" = "dark",
  hoverNeighbors?: Set<string> | null
): string {
  const dimmed = theme === "light" ? "#d1d8e3" : "#252a36";

  if (impactTargetId) {
    if (node.id === impactTargetId) return "#d96b6b";
    const hop = impactHopsMap.get(node.id);
    if (hop === 1) return "#4176e6";
    if (hop !== undefined) return "#7da4f2";
    return dimmed;
  }

  if (hoverNeighbors && hoverNeighbors.size > 0 && !hoverNeighbors.has(node.id)) {
    return dimmed;
  }

  if (selectedNodeId && node.id === selectedNodeId) {
    return theme === "light" ? "#1e293b" : "#ffffff";
  }

  return colorForType(node.type, theme);
}

export function resolveLinkColor(
  link: GraphEdge,
  selectedNodeId: string | null,
  impactTargetId: string | null,
  impactHopsMap: Map<string, number>,
  theme: "dark" | "light" = "dark",
  hoveredNodeId?: string | null
): string {
  const s = endpointId(link.source);
  const t = endpointId(link.target);
  const faint = theme === "light" ? "rgba(15, 23, 42, 0.05)" : "rgba(255, 255, 255, 0.04)";

  if (impactTargetId) {
    const active =
      s === impactTargetId || t === impactTargetId || impactHopsMap.has(s) || impactHopsMap.has(t);
    return active ? "rgba(65, 118, 230, 0.86)" : faint;
  }

  if (hoveredNodeId) {
    return s === hoveredNodeId || t === hoveredNodeId
      ? theme === "light"
        ? "rgba(53, 100, 204, 0.88)"
        : "rgba(65, 118, 230, 0.92)"
      : faint;
  }

  if (selectedNodeId && (s === selectedNodeId || t === selectedNodeId)) {
    return theme === "light" ? "rgba(53, 100, 204, 0.88)" : "rgba(65, 118, 230, 0.92)";
  }

  if (link.relation === "hierarchy") {
    return theme === "light" ? "rgba(51, 65, 85, 0.16)" : "rgba(148, 163, 184, 0.14)";
  }
  if (link.relation === "citation") {
    return theme === "light" ? "rgba(65, 118, 230, 0.44)" : "rgba(100, 143, 232, 0.42)";
  }
  return theme === "light" ? "rgba(51, 65, 85, 0.3)" : "rgba(148, 163, 184, 0.28)";
}

/**
 * O(N) spatial-hash-grid collision force so 2D nodes never pile on top of each other,
 * scaling cleanly even to 5,000-10,000+ nodes without O(N^2) freezes.
 */
export function createCollideForce(minDistance = 26) {
  let nodes: GraphNode[] = [];
  const force = (alpha: number) => {
    const n = nodes.length;
    if (n < 2) return;
    const strength = Math.min(0.65, alpha * 0.9);
    const cellSize = Math.max(36, minDistance * 1.8);
    const invCell = 1 / cellSize;
    const grid = new Map<number, number[]>();
    const cellKey = (cx: number, cy: number) => ((cx + 32768) << 16) ^ (cy + 32768);

    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      const key = cellKey(Math.floor((a.x ?? 0) * invCell), Math.floor((a.y ?? 0) * invCell));
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(i);
    }

    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      const ax = a.x ?? 0;
      const ay = a.y ?? 0;
      const ra = Math.sqrt(Math.max(1.2, Math.sqrt(a.val || 1) * 1.4)) * 3.4 + minDistance * 0.5;
      const gcx = Math.floor(ax * invCell);
      const gcy = Math.floor(ay * invCell);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(cellKey(gcx + ox, gcy + oy));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k];
            if (j <= i) continue;
            const b = nodes[j];
            const bx = b.x ?? 0;
            const by = b.y ?? 0;
            const rb =
              Math.sqrt(Math.max(1.2, Math.sqrt(b.val || 1) * 1.4)) * 3.4 + minDistance * 0.5;
            let dx = bx - ax;
            let dy = by - ay;
            let dist = Math.hypot(dx, dy);
            const minDist = ra + rb;
            if (dist < minDist) {
              if (dist < 0.01) {
                dx = (i % 2 === 0 ? 1 : -1) * 0.5;
                dy = (j % 2 === 0 ? 1 : -1) * 0.5;
                dist = Math.hypot(dx, dy);
              }
              const push = ((minDist - dist) / dist) * 0.5 * strength;
              const oxPush = dx * push;
              const oyPush = dy * push;
              a.vx = (a.vx ?? 0) - oxPush;
              a.vy = (a.vy ?? 0) - oyPush;
              b.vx = (b.vx ?? 0) + oxPush;
              b.vy = (b.vy ?? 0) + oyPush;
            }
          }
        }
      }
    }
  };
  force.initialize = (nextNodes: GraphNode[]) => {
    nodes = nextNodes;
  };
  return force;
}

/**
 * Gentle Obsidian-style center gravity so orphans and outer clusters stay
 * framed cohesively around the core instead of drifting far away.
 */
export function createCenterGravityForce(strength = 0.045) {
  let nodes: GraphNode[] = [];
  const force = (alpha: number) => {
    const k = strength * alpha;
    for (const node of nodes) {
      node.vx = (node.vx ?? 0) - (node.x ?? 0) * k;
      node.vy = (node.vy ?? 0) - (node.y ?? 0) * k;
    }
  };
  force.initialize = (nextNodes: GraphNode[]) => {
    nodes = nextNodes;
  };
  return force;
}

/**
 * Draw an Obsidian-style straight 2D link with smooth dimming and a crisp
 * directional arrow seated cleanly outside the target node border when active.
 */
export function draw2DLink(
  ctx: CanvasRenderingContext2D,
  link: GraphEdge,
  globalScale: number,
  isActive: boolean,
  dimFactor: number,
  theme: "dark" | "light"
): void {
  const src = link.source as GraphNode;
  const tgt = link.target as GraphNode;
  if (
    typeof src === "string" ||
    typeof tgt === "string" ||
    src.x === undefined ||
    src.y === undefined ||
    tgt.x === undefined ||
    tgt.y === undefined
  ) {
    return;
  }

  const dx = tgt.x - src.x;
  const dy = tgt.y - src.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-3) return;

  const isLight = theme === "light";
  const scaleNorm = Math.sqrt(Math.max(0.45, globalScale));
  const targetRadius = Math.sqrt(Math.max(1.2, Math.sqrt(tgt.val || 1) * 1.4)) * 3.4;

  ctx.save();
  if (isActive) {
    ctx.strokeStyle = isLight ? "rgba(53, 100, 204, 0.88)" : "rgba(65, 118, 230, 0.92)";
    ctx.lineWidth = Math.max(1.1, 1.55 / scaleNorm);
  } else {
    const baseAlpha =
      link.relation === "hierarchy"
        ? isLight
          ? 0.12
          : 0.1
        : link.relation === "citation"
          ? isLight
            ? 0.3
            : 0.28
          : isLight
            ? 0.22
            : 0.2;
    const alpha = baseAlpha * dimFactor;
    ctx.strokeStyle = isLight
      ? `rgba(71, 85, 105, ${alpha.toFixed(3)})`
      : `rgba(148, 163, 184, ${alpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(0.55, 0.8 / scaleNorm);
  }

  ctx.beginPath();
  ctx.moveTo(src.x, src.y);
  ctx.lineTo(tgt.x, tgt.y);
  ctx.stroke();

  // Crisp tiny Obsidian-style directional chevron on active links, seated outside target dot
  if (isActive && dist > targetRadius + 8) {
    const ux = dx / dist;
    const uy = dy / dist;
    const arrowLen = Math.max(3.6, Math.min(6.2, 5.2 / scaleNorm));
    const arrowHalfW = arrowLen * 0.56;
    const tipX = tgt.x - ux * (targetRadius + 2.4 / scaleNorm);
    const tipY = tgt.y - uy * (targetRadius + 2.4 / scaleNorm);
    const baseX = tipX - ux * arrowLen;
    const baseY = tipY - uy * arrowLen;
    const px = -uy * arrowHalfW;
    const py = ux * arrowHalfW;

    ctx.fillStyle = isLight ? "#3564cc" : "#4176e6";
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseX + px, baseY + py);
    ctx.lineTo(baseX - px, baseY - py);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Obsidian-style borderless floating typography on 2D Canvas with smooth zoom fade.
 */
export function draw2DNodeLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  radius: number,
  globalScale: number,
  isHighlight: boolean,
  theme: "dark" | "light",
  alpha = 1
): void {
  const fontSize = Math.max(9, Math.min(12, 11 / Math.sqrt(Math.max(0.45, globalScale))));
  const labelY = y + radius + 5 / Math.max(0.65, globalScale) + 2;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `${isHighlight ? "500 " : "400 "}${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  // Crisp backdrop halo so active links never slice through label glyphs
  ctx.lineWidth = Math.max(3.4, 4.4 / Math.max(0.65, globalScale));
  ctx.lineJoin = "round";
  ctx.strokeStyle = theme === "light" ? "rgba(237, 242, 247, 0.98)" : "rgba(18, 21, 27, 0.98)";
  ctx.strokeText(label, x, labelY);

  ctx.fillStyle = isHighlight
    ? theme === "light"
      ? "#161b24"
      : "#ecebe6"
    : theme === "light"
      ? "rgba(22, 27, 36, 0.88)"
      : "rgba(164, 173, 188, 0.9)";
  ctx.fillText(label, x, labelY);
  ctx.restore();
}

/**
 * Draw an Obsidian/Figma-style zoomable architectural dot grid inside 2D canvas.
 */
export function draw2DDotGrid(
  ctx: CanvasRenderingContext2D,
  globalScale: number,
  theme: "dark" | "light"
): void {
  const transform = ctx.getTransform();
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  if (!transform.a || !w || !h) return;

  const invScale = 1 / transform.a;
  const minX = -transform.e * invScale;
  const minY = -transform.f * invScale;
  const maxX = (w - transform.e) * invScale;
  const maxY = (h - transform.f) * invScale;

  const step = globalScale < 0.35 ? 112 : globalScale < 0.7 ? 56 : 28;
  const startX = Math.floor(minX / step) * step;
  const startY = Math.floor(minY / step) * step;

  ctx.save();
  ctx.fillStyle = theme === "light" ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.052)";
  const dotR = Math.max(0.7, Math.min(1.5, 1.05 / Math.sqrt(Math.max(0.3, globalScale))));
  for (let x = startX; x <= maxX; x += step) {
    for (let y = startY; y <= maxY; y += step) {
      ctx.fillRect(x - dotR / 2, y - dotR / 2, dotR, dotR);
    }
  }
  ctx.restore();
}

export function computeLocalImpact(
  targetId: string,
  nodes: GraphNode[],
  links: GraphEdge[],
  hops: number
): {
  target: string;
  hops: number;
  impacted_count: number;
  impacted: Array<{
    id: string;
    hop: number;
    relation: "link" | "citation";
    path: string;
    owner: string;
    label: string;
  }>;
} {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, Array<{ source: string; relation: "link" | "citation" }>>();

  for (const edge of links) {
    if (edge.relation === "hierarchy") continue;
    const src = endpointId(edge.source);
    const dst = endpointId(edge.target);
    if (!incoming.has(dst)) incoming.set(dst, []);
    incoming.get(dst)!.push({
      source: src,
      relation: edge.relation === "citation" ? "citation" : "link",
    });
  }

  const visited = new Set<string>([targetId]);
  const queue: Array<{ id: string; depth: number }> = [{ id: targetId, depth: 0 }];
  const impacted: Array<{
    id: string;
    hop: number;
    relation: "link" | "citation";
    path: string;
    owner: string;
    label: string;
  }> = [];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.depth >= hops) continue;
    for (const edge of incoming.get(curr.id) ?? []) {
      if (visited.has(edge.source)) continue;
      visited.add(edge.source);
      const meta = nodeMap.get(edge.source);
      impacted.push({
        id: edge.source,
        hop: curr.depth + 1,
        relation: edge.relation,
        path: meta?.path ?? `${edge.source}.md`,
        owner: meta?.owner ?? "",
        label: meta?.label ?? edge.source,
      });
      queue.push({ id: edge.source, depth: curr.depth + 1 });
    }
  }

  return {
    target: targetId,
    hops,
    impacted_count: impacted.length,
    impacted,
  };
}
