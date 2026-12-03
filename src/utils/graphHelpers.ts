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
    return active ? "rgba(249, 115, 22, 0.88)" : "rgba(148, 163, 184, 0.08)";
  }
  if (selectedNodeId && (s === selectedNodeId || t === selectedNodeId)) {
    return "rgba(56, 189, 248, 0.95)";
  }
  if (link.relation === "hierarchy") return "rgba(148, 163, 184, 0.28)";
  if (link.relation === "citation") return "rgba(251, 191, 36, 0.58)";
  return "rgba(96, 165, 250, 0.42)";
}

/**
 * Draw a crisp pill-backed label on 2D Canvas so node text never clashes with edges.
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
  const fontSize = Math.max(9, Math.min(13, 12 / globalScale));
  ctx.font = `${isHighlight ? "600 " : "500 "}${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
  const textWidth = ctx.measureText(label).width;
  const padX = 5 / globalScale + 2;
  const padY = 2.5 / globalScale + 1;
  const boxW = textWidth + padX * 2;
  const boxH = fontSize + padY * 2;
  const topY = y + radius + 3 / globalScale + 1;

  ctx.save();
  ctx.fillStyle = theme === "light" ? "rgba(255, 255, 255, 0.88)" : "rgba(15, 23, 42, 0.82)";
  ctx.strokeStyle = isHighlight
    ? "rgba(56, 189, 248, 0.8)"
    : theme === "light"
      ? "rgba(203, 213, 225, 0.9)"
      : "rgba(51, 65, 85, 0.85)";
  ctx.lineWidth = Math.max(0.6, 1 / globalScale);

  ctx.beginPath();
  ctx.roundRect(x - boxW / 2, topY, boxW, boxH, 4 / globalScale + 1);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = theme === "light" ? "#0f172a" : "#f1f5f9";
  ctx.fillText(label, x, topY + boxH / 2);
  ctx.restore();
}

/**
 * Create a subtle Three.js starfield backdrop for the 3D knowledge brain scene.
 */
export function createStarfield(count = 550): THREE.Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 380 + Math.random() * 620;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0x64748b,
    size: 1.8,
    transparent: true,
    opacity: 0.45,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.name = "okf-starfield";
  return points;
}

/**
 * Create a Three.js 3D node mesh: glowing sphere + halo + pill-backed 3D label sprite.
 */
export function createThreeNodeObject(
  node: GraphNode,
  color: string,
  isHighlighted: boolean,
  isDimmed: boolean,
  theme: "dark" | "light"
): THREE.Group {
  const group = new THREE.Group();
  const radius = Math.max(3.8, Math.sqrt(Math.max(1, node.val || 1)) * 2.7);

  const sphereGeo = new THREE.SphereGeometry(radius, 24, 24);
  const sphereMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: isHighlighted ? 0.65 : isDimmed ? 0.05 : 0.3,
    roughness: 0.28,
    metalness: 0.18,
    transparent: isDimmed,
    opacity: isDimmed ? 0.2 : 0.98,
  });
  group.add(new THREE.Mesh(sphereGeo, sphereMat));

  // Subtle ambient halo for hubs and highlighted nodes
  if (isHighlighted || (node.val || 1) >= 6) {
    const haloGeo = new THREE.SphereGeometry(radius * (isHighlighted ? 1.55 : 1.32), 20, 20);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: isHighlighted ? 0.26 : 0.12,
    });
    group.add(new THREE.Mesh(haloGeo, haloMat));
  }

  if (!isDimmed) {
    const labelText = (node.label || node.id).slice(0, 28);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const fontSize = 34;
      ctx.font = `${isHighlighted ? "700" : "600"} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      const textWidth = Math.ceil(ctx.measureText(labelText).width);
      canvas.width = Math.max(88, textWidth + 36);
      canvas.height = fontSize + 24;

      ctx.fillStyle = theme === "light" ? "rgba(255, 255, 255, 0.86)" : "rgba(15, 23, 42, 0.78)";
      ctx.strokeStyle = isHighlighted
        ? color
        : theme === "light"
          ? "rgba(203, 213, 225, 0.9)"
          : "rgba(51, 65, 85, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 12);
      ctx.fill();
      ctx.stroke();

      ctx.font = `${isHighlighted ? "700" : "600"} ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme === "light" ? "#0f172a" : "#f1f5f9";
      ctx.fillText(labelText, canvas.width / 2, canvas.height / 2);

      const texture = new THREE.CanvasTexture(canvas);
      texture.needsUpdate = true;
      const spriteMat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      const scaleFactor = isHighlighted ? 0.165 : 0.125;
      sprite.scale.set(canvas.width * scaleFactor, canvas.height * scaleFactor, 1);
      sprite.position.set(0, -(radius + 6.5), 0);
      group.add(sprite);
    }
  }

  return group;
}
