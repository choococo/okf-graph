import * as THREE from "three";
import type { GraphEdge, GraphNode } from "@/types/graph";

/**
 * Restrained architectural / editorial palette (low-glare, high-legibility).
 */
export const TYPE_COLORS: Record<string, string> = {
  index: "#5c8ec9",
  architecture: "#7c83b8",
  policy: "#b57a8c",
  runbook: "#4f9a82",
  metric: "#cfa052",
  table: "#5f9598",
  gotcha: "#c86d5e",
  profile: "#8d7da8",
  source: "#7f8794",
  journal: "#b88c5a",
};

// Shared Three.js unit geometries to avoid per-node GPU buffer allocations
const SHARED_SPHERE_GEO = new THREE.SphereGeometry(1, 20, 20);
const SHARED_HALO_GEO = new THREE.SphereGeometry(1.38, 16, 16);
const LABEL_TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();
const MAX_TEXTURE_CACHE = 240;

export function colorForType(type: string): string {
  if (TYPE_COLORS[type]) return TYPE_COLORS[type];
  let hash = 0;
  for (let i = 0; i < type.length; i++) {
    hash = type.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 38%, 56%)`;
}

export function endpointId(ep: string | GraphNode): string {
  return typeof ep === "string" ? ep : ep.id;
}

export function resolveNodeColor(
  node: GraphNode,
  selectedNodeId: string | null,
  impactTargetId: string | null,
  impactHopsMap: Map<string, number>,
  theme: "dark" | "light" = "dark",
  hoverNeighbors?: Set<string> | null
): string {
  const dimmed = theme === "light" ? "#d5d3cc" : "#2c3038";

  if (impactTargetId) {
    if (node.id === impactTargetId) return "#d9534f";
    const hop = impactHopsMap.get(node.id);
    if (hop === 1) return "#e08e45";
    if (hop !== undefined) return "#cfa94f";
    return dimmed;
  }

  if (hoverNeighbors && hoverNeighbors.size > 0 && !hoverNeighbors.has(node.id)) {
    return dimmed;
  }

  if (selectedNodeId && node.id === selectedNodeId) {
    return theme === "light" ? "#1c1b19" : "#f3f4f6";
  }

  return colorForType(node.type);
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
  const faint = theme === "light" ? "rgba(28, 27, 25, 0.06)" : "rgba(255, 255, 255, 0.05)";

  if (impactTargetId) {
    const active =
      s === impactTargetId || t === impactTargetId || impactHopsMap.has(s) || impactHopsMap.has(t);
    return active ? "rgba(224, 142, 69, 0.85)" : faint;
  }

  if (hoveredNodeId) {
    return s === hoveredNodeId || t === hoveredNodeId
      ? theme === "light"
        ? "rgba(59, 110, 165, 0.85)"
        : "rgba(130, 174, 224, 0.85)"
      : faint;
  }

  if (selectedNodeId && (s === selectedNodeId || t === selectedNodeId)) {
    return theme === "light" ? "rgba(59, 110, 165, 0.88)" : "rgba(130, 174, 224, 0.9)";
  }

  if (link.relation === "hierarchy") {
    return theme === "light" ? "rgba(28, 27, 25, 0.14)" : "rgba(255, 255, 255, 0.12)";
  }
  if (link.relation === "citation") {
    return theme === "light" ? "rgba(184, 134, 52, 0.45)" : "rgba(207, 160, 82, 0.42)";
  }
  return theme === "light" ? "rgba(71, 85, 105, 0.28)" : "rgba(148, 163, 184, 0.26)";
}

/**
 * Draw a crisp, low-glare editorial label on 2D Canvas.
 */
export function draw2DNodeLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  radius: number,
  globalScale: number,
  isHighlight: boolean,
  theme: "dark" | "light"
): void {
  const fontSize = Math.max(9, Math.min(12.5, 11.5 / globalScale));
  ctx.font = `${isHighlight ? "600 " : "500 "}${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
  const textWidth = ctx.measureText(label).width;
  const padX = 5 / globalScale + 2;
  const padY = 2.2 / globalScale + 1;
  const boxW = textWidth + padX * 2;
  const boxH = fontSize + padY * 2;
  const topY = y + radius + 3.5 / globalScale + 1;

  ctx.save();
  ctx.fillStyle = theme === "light" ? "rgba(255, 255, 255, 0.92)" : "rgba(22, 24, 28, 0.88)";
  ctx.strokeStyle = isHighlight
    ? theme === "light"
      ? "rgba(59, 110, 165, 0.75)"
      : "rgba(130, 174, 224, 0.75)"
    : theme === "light"
      ? "rgba(28, 27, 25, 0.12)"
      : "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = Math.max(0.6, 0.9 / globalScale);

  ctx.beginPath();
  ctx.roundRect(x - boxW / 2, topY, boxW, boxH, 4 / globalScale + 1);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = theme === "light" ? "#1c1b19" : "#eceef2";
  ctx.fillText(label, x, topY + boxH / 2);
  ctx.restore();
}

function getCachedLabelTexture(
  labelText: string,
  color: string,
  isHighlighted: boolean,
  theme: "dark" | "light"
): THREE.CanvasTexture | null {
  const cacheKey = `${labelText}|${color}|${isHighlighted ? 1 : 0}|${theme}`;
  const cached = LABEL_TEXTURE_CACHE.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const fontSize = 32;
  ctx.font = `${isHighlighted ? "600" : "500"} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
  const textWidth = Math.ceil(ctx.measureText(labelText).width);
  canvas.width = Math.max(84, textWidth + 34);
  canvas.height = fontSize + 22;

  ctx.fillStyle = theme === "light" ? "rgba(255, 255, 255, 0.9)" : "rgba(22, 24, 28, 0.84)";
  ctx.strokeStyle = isHighlighted
    ? color
    : theme === "light"
      ? "rgba(28, 27, 25, 0.14)"
      : "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 10);
  ctx.fill();
  ctx.stroke();

  ctx.font = `${isHighlighted ? "600" : "500"} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = theme === "light" ? "#1c1b19" : "#eceef2";
  ctx.fillText(labelText, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  if (LABEL_TEXTURE_CACHE.size >= MAX_TEXTURE_CACHE) {
    const oldest = LABEL_TEXTURE_CACHE.keys().next().value;
    if (oldest) {
      LABEL_TEXTURE_CACHE.get(oldest)?.dispose();
      LABEL_TEXTURE_CACHE.delete(oldest);
    }
  }
  LABEL_TEXTURE_CACHE.set(cacheKey, texture);
  return texture;
}

export function disposeThreeCaches(): void {
  for (const tex of LABEL_TEXTURE_CACHE.values()) {
    tex.dispose();
  }
  LABEL_TEXTURE_CACHE.clear();
}

export type LabelMode = "filename" | "title";

/**
 * Resolve a restrained Obsidian-style short filename label or full frontmatter title.
 * For `dir/index`, keep `dir/index` so multiple index files remain distinguishable.
 */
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

/**
 * Create a lightweight Three.js 3D node mesh reusing shared unit geometries & cached label textures.
 */
export function createThreeNodeObject(
  node: GraphNode,
  color: string,
  isHighlighted: boolean,
  isDimmed: boolean,
  theme: "dark" | "light",
  labelMode: LabelMode = "filename"
): THREE.Group {
  const group = new THREE.Group();
  const radius = Math.max(3.4, Math.sqrt(Math.max(1, node.val || 1)) * 2.5);

  const sphereMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: isHighlighted ? 0.32 : isDimmed ? 0.02 : 0.12,
    roughness: 0.48,
    metalness: 0.12,
    transparent: isDimmed,
    opacity: isDimmed ? 0.22 : 0.96,
  });
  const sphere = new THREE.Mesh(SHARED_SPHERE_GEO, sphereMat);
  sphere.scale.setScalar(radius);
  group.add(sphere);

  if (isHighlighted) {
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.2,
    });
    const halo = new THREE.Mesh(SHARED_HALO_GEO, haloMat);
    halo.scale.setScalar(radius);
    group.add(halo);
  }

  if (!isDimmed) {
    const rawLabel = resolveDisplayLabel(node, labelMode);
    const labelText = rawLabel.length > 22 ? `${rawLabel.slice(0, 21)}…` : rawLabel;
    const texture = getCachedLabelTexture(labelText, color, isHighlighted, theme);
    if (texture) {
      const spriteMat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      const scaleFactor = isHighlighted ? 0.155 : 0.12;
      const img = texture.image as HTMLCanvasElement;
      sprite.scale.set(img.width * scaleFactor, img.height * scaleFactor, 1);
      sprite.position.set(0, -(radius + 6), 0);
      group.add(sprite);
    }
  }

  return group;
}
