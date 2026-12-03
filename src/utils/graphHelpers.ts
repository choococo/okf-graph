import * as THREE from "three";
import type { GraphEdge, GraphNode } from "@/types/graph";

export const TYPE_COLORS: Record<string, string> = {
  index: "#38bdf8",
  architecture: "#818cf8",
  policy: "#f472b6",
  runbook: "#34d399",
  metric: "#fbbf24",
  table: "#2dd4bf",
  gotcha: "#fb7185",
  profile: "#a78bfa",
  source: "#94a3b8",
  journal: "#f59e0b",
};

export function colorForType(type: string): string {
  if (TYPE_COLORS[type]) return TYPE_COLORS[type];
  let hash = 0;
  for (let i = 0; i < type.length; i++) {
    hash = type.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 72%, 62%)`;
}

export function endpointId(ep: string | GraphNode): string {
  return typeof ep === "string" ? ep : ep.id;
}

export function resolveNodeColor(
  node: GraphNode,
  selectedNodeId: string | null,
  impactTargetId: string | null,
  impactHopsMap: Map<string, number>
): string {
  if (impactTargetId) {
    if (node.id === impactTargetId) return "#ef4444";
    const hop = impactHopsMap.get(node.id);
    if (hop === 1) return "#f97316";
    if (hop !== undefined) return "#eab308";
    return "#334155";
  }
  if (selectedNodeId && node.id === selectedNodeId) return "#ffffff";
  return colorForType(node.type);
}

export function resolveLinkColor(
  link: GraphEdge,
  selectedNodeId: string | null,
  impactTargetId: string | null,
  impactHopsMap: Map<string, number>
): string {
  const s = endpointId(link.source);
  const t = endpointId(link.target);
  if (impactTargetId) {
    const active =
      s === impactTargetId || t === impactTargetId || impactHopsMap.has(s) || impactHopsMap.has(t);
    return active ? "rgba(249, 115, 22, 0.82)" : "rgba(148, 163, 184, 0.08)";
  }
  if (selectedNodeId && (s === selectedNodeId || t === selectedNodeId)) {
    return "rgba(56, 189, 248, 0.92)";
  }
  if (link.relation === "hierarchy") return "rgba(148, 163, 184, 0.24)";
  if (link.relation === "citation") return "rgba(251, 191, 36, 0.5)";
  return "rgba(148, 163, 184, 0.36)";
}

/**
 * Create a Three.js 3D node mesh: glowing sphere + optional selection halo + 3D label sprite.
 */
export function createThreeNodeObject(
  node: GraphNode,
  color: string,
  isHighlighted: boolean,
  isDimmed: boolean,
  theme: "dark" | "light"
): THREE.Group {
  const group = new THREE.Group();
  const radius = Math.max(3.5, Math.sqrt(Math.max(1, node.val || 1)) * 2.6);

  const sphereGeo = new THREE.SphereGeometry(radius, 20, 20);
  const sphereMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: isHighlighted ? 0.55 : isDimmed ? 0.05 : 0.25,
    roughness: 0.35,
    metalness: 0.15,
    transparent: isDimmed,
    opacity: isDimmed ? 0.22 : 0.96,
  });
  group.add(new THREE.Mesh(sphereGeo, sphereMat));

  if (isHighlighted) {
    const haloGeo = new THREE.SphereGeometry(radius * 1.45, 20, 20);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.24,
    });
    group.add(new THREE.Mesh(haloGeo, haloMat));
  }

  if (!isDimmed) {
    const labelText = (node.label || node.id).slice(0, 26);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const fontSize = 36;
      ctx.font = `${isHighlighted ? "700" : "500"} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      const textWidth = Math.ceil(ctx.measureText(labelText).width);
      canvas.width = Math.max(64, textWidth + 24);
      canvas.height = fontSize + 18;

      ctx.font = `${isHighlighted ? "700" : "500"} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme === "light" ? "rgba(15, 23, 42, 0.92)" : "rgba(226, 232, 240, 0.94)";
      ctx.fillText(labelText, canvas.width / 2, canvas.height / 2);

      const texture = new THREE.CanvasTexture(canvas);
      texture.needsUpdate = true;
      const spriteMat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      const scaleFactor = isHighlighted ? 0.17 : 0.13;
      sprite.scale.set(canvas.width * scaleFactor, canvas.height * scaleFactor, 1);
      sprite.position.set(0, -(radius + 5.5), 0);
      group.add(sprite);
    }
  }

  return group;
}
