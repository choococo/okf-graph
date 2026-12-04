<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import ForceGraph from "force-graph";
import ForceGraph3D from "3d-force-graph";
import type { GraphEdge, GraphNode } from "@/types/graph";
import {
  createThreeNodeObject,
  disposeThreeCaches,
  draw2DNodeLabel,
  endpointId,
  resolveDisplayLabel,
  resolveLinkColor,
  resolveNodeColor,
  type LabelMode,
} from "@/utils/graphHelpers";

const props = withDefaults(
  defineProps<{
    nodes: GraphNode[];
    links: GraphEdge[];
    mode: "2d" | "3d";
    theme: "dark" | "light";
    labelMode?: LabelMode;
    selectedNodeId: string | null;
    impactTargetId: string | null;
    impactHopsMap: Map<string, number>;
  }>(),
  {
    labelMode: "filename",
  }
);

const emit = defineEmits<{
  (e: "select-node", nodeId: string): void;
}>();

const stageRef = ref<HTMLDivElement | null>(null);
const el2d = ref<HTMLDivElement | null>(null);
const el3d = ref<HTMLDivElement | null>(null);
const hoveredNodeId = ref<string | null>(null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fg2d: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fg3d: any = null;
let resizeObserver: ResizeObserver | null = null;

// Precomputed adjacency map for O(1) hover neighborhood highlight
const adjacencyMap = computed(() => {
  const map = new Map<string, Set<string>>();
  for (const link of props.links) {
    const s = endpointId(link.source);
    const t = endpointId(link.target);
    if (!map.has(s)) map.set(s, new Set());
    if (!map.has(t)) map.set(t, new Set());
    map.get(s)!.add(t);
    map.get(t)!.add(s);
  }
  return map;
});

function getHoverNeighbors(): Set<string> | null {
  if (!hoveredNodeId.value || props.impactTargetId) return null;
  const set = new Set<string>([hoveredNodeId.value]);
  for (const nb of adjacencyMap.value.get(hoveredNodeId.value) ?? []) {
    set.add(nb);
  }
  return set;
}

function getCanvasBg(): string {
  return props.theme === "light" ? "#f7f6f3" : "#111214";
}

function cloneGraphData(): { nodes: GraphNode[]; links: GraphEdge[] } {
  return {
    nodes: props.nodes.map((n) => ({ ...n })),
    links: props.links.map((l) => ({
      source: endpointId(l.source),
      target: endpointId(l.target),
      relation: l.relation,
      weight: l.weight,
    })),
  };
}

function buildThreeNode(raw: unknown) {
  const node = raw as GraphNode;
  const hoverSet = getHoverNeighbors();
  const color = resolveNodeColor(
    node,
    props.selectedNodeId,
    props.impactTargetId,
    props.impactHopsMap,
    props.theme,
    hoverSet
  );
  const isHighlighted =
    node.id === props.selectedNodeId ||
    node.id === hoveredNodeId.value ||
    node.id === props.impactTargetId ||
    props.impactHopsMap.has(node.id);
  const isDimmed =
    (Boolean(props.impactTargetId) && !isHighlighted) ||
    (Boolean(hoverSet) && !hoverSet!.has(node.id));
  return createThreeNodeObject(node, color, isHighlighted, isDimmed, props.theme, props.labelMode);
}

function syncThreeFog(): void {
  const scene = fg3d?.scene?.();
  if (scene) {
    scene.fog = new THREE.FogExp2(getCanvasBg(), 0.0014);
  }
}

function refreshVisuals(): void {
  const bg = getCanvasBg();
  const hoverSet = getHoverNeighbors();

  if (fg2d) {
    fg2d
      .backgroundColor(bg)
      .nodeColor((n: GraphNode) =>
        resolveNodeColor(
          n,
          props.selectedNodeId,
          props.impactTargetId,
          props.impactHopsMap,
          props.theme,
          hoverSet
        )
      )
      .linkColor((l: GraphEdge) =>
        resolveLinkColor(
          l,
          props.selectedNodeId,
          props.impactTargetId,
          props.impactHopsMap,
          props.theme,
          hoveredNodeId.value
        )
      )
      .linkWidth((l: GraphEdge) => {
        const s = endpointId(l.source);
        const t = endpointId(l.target);
        if (
          s === hoveredNodeId.value ||
          t === hoveredNodeId.value ||
          s === props.selectedNodeId ||
          t === props.selectedNodeId
        ) {
          return 1.8;
        }
        return 1;
      });
  }

  if (fg3d) {
    fg3d
      .backgroundColor(bg)
      .nodeThreeObject((raw: unknown) => buildThreeNode(raw))
      .linkColor((raw: unknown) =>
        resolveLinkColor(
          raw as GraphEdge,
          props.selectedNodeId,
          props.impactTargetId,
          props.impactHopsMap,
          props.theme,
          hoveredNodeId.value
        )
      )
      .linkDirectionalParticles((raw: unknown) => {
        const l = raw as GraphEdge;
        const s = endpointId(l.source);
        const t = endpointId(l.target);
        return s === props.selectedNodeId ||
          t === props.selectedNodeId ||
          s === props.impactTargetId
          ? 2
          : 0;
      });
    syncThreeFog();
  }
}

function renderActiveGraph(): void {
  if (!stageRef.value) return;
  const rect = stageRef.value.getBoundingClientRect();
  const data = cloneGraphData();

  if (props.mode === "2d" && el2d.value) {
    if (!fg2d) {
      fg2d = new ForceGraph<GraphNode, GraphEdge>(el2d.value)
        .width(rect.width)
        .height(rect.height)
        .backgroundColor(getCanvasBg())
        .cooldownTicks(100)
        .d3AlphaDecay(0.03)
        .d3VelocityDecay(0.32)
        .nodeLabel((n) => `${n.label} · ${n.type}`)
        .nodeVal((n) => Math.max(2, n.val || 1))
        .nodeColor((n) =>
          resolveNodeColor(
            n,
            props.selectedNodeId,
            props.impactTargetId,
            props.impactHopsMap,
            props.theme,
            getHoverNeighbors()
          )
        )
        .linkColor((l) =>
          resolveLinkColor(
            l,
            props.selectedNodeId,
            props.impactTargetId,
            props.impactHopsMap,
            props.theme,
            hoveredNodeId.value
          )
        )
        .linkDirectionalArrowLength(3.8)
        .linkDirectionalArrowRelPos(1)
        .nodeCanvasObjectMode(() => "after")
        .nodeCanvasObject((node, ctx: CanvasRenderingContext2D, globalScale: number) => {
          const hoverSet = getHoverNeighbors();
          const isHighlight =
            node.id === props.selectedNodeId ||
            node.id === hoveredNodeId.value ||
            node.id === props.impactTargetId ||
            props.impactHopsMap.has(node.id);
          const isNeighbor = Boolean(hoverSet?.has(node.id));
          const radius = Math.sqrt(Math.max(2, node.val || 1)) * 4;

          if (isHighlight) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(node.x ?? 0, node.y ?? 0, radius + 3.2 / globalScale, 0, Math.PI * 2);
            ctx.strokeStyle =
              node.id === props.impactTargetId
                ? "rgba(217, 83, 79, 0.9)"
                : props.theme === "light"
                  ? "rgba(59, 110, 165, 0.9)"
                  : "rgba(130, 174, 224, 0.9)";
            ctx.lineWidth = Math.max(1.2, 2 / globalScale);
            ctx.stroke();
            ctx.restore();
          }

          if (hoverSet && !isNeighbor) return;
          if (globalScale < 1.15 && !isHighlight && !isNeighbor && (node.val || 1) < 6) return;

          const rawLabel = resolveDisplayLabel(node, props.labelMode);
          const maxChars = isHighlight ? 26 : 18;
          const displayLabel =
            rawLabel.length > maxChars ? `${rawLabel.slice(0, maxChars - 1)}…` : rawLabel;
          draw2DNodeLabel(
            ctx,
            displayLabel,
            node.x ?? 0,
            node.y ?? 0,
            radius,
            globalScale,
            isHighlight,
            props.theme
          );
        })
        .onNodeHover((node) => {
          const nextId = node ? node.id : null;
          if (nextId !== hoveredNodeId.value) {
            hoveredNodeId.value = nextId;
            if (el2d.value) el2d.value.style.cursor = nextId ? "pointer" : "default";
            refreshVisuals();
          }
        })
        .onEngineStop(() => {
          if (!props.selectedNodeId) fg2d?.zoomToFit(350, 56);
        })
        .onNodeClick((node) => {
          emit("select-node", node.id);
        });
      fg2d.d3Force("charge")?.strength(-310);
      fg2d.d3Force("link")?.distance(80);
    }
    fg2d.width(rect.width).height(rect.height).graphData(data);
  } else if (props.mode === "3d" && el3d.value) {
    if (!fg3d) {
      fg3d = new ForceGraph3D(el3d.value)
        .width(rect.width)
        .height(rect.height)
        .backgroundColor(getCanvasBg())
        .cooldownTicks(100)
        .d3AlphaDecay(0.03)
        .d3VelocityDecay(0.32)
        .nodeLabel((raw) => {
          const n = raw as GraphNode;
          return `${n.label} · ${n.type}`;
        })
        .nodeThreeObject((raw) => buildThreeNode(raw))
        .linkColor((raw) =>
          resolveLinkColor(
            raw as GraphEdge,
            props.selectedNodeId,
            props.impactTargetId,
            props.impactHopsMap,
            props.theme,
            hoveredNodeId.value
          )
        )
        .linkDirectionalArrowLength(3.2)
        .linkDirectionalArrowRelPos(1)
        .linkDirectionalParticleSpeed(0.0045)
        .linkDirectionalParticleWidth(1.4)
        .onEngineStop(() => {
          if (!props.selectedNodeId) fg3d?.zoomToFit(400, 60);
        })
        .onNodeClick((raw) => {
          const node = raw as GraphNode;
          if (node.id) emit("select-node", node.id);
        });
      fg3d.d3Force("charge")?.strength(-185);
      syncThreeFog();
    }
    fg3d.width(rect.width).height(rect.height).graphData(data);
    refreshVisuals();
  }
}

function focusNode(nodeId: string): void {
  const graph = props.mode === "2d" ? fg2d : fg3d;
  if (!graph) return;
  const gd = graph.graphData();
  const node = (gd.nodes as GraphNode[]).find((n) => n.id === nodeId);
  if (!node) return;
  if (props.mode === "2d" && node.x !== undefined && node.y !== undefined) {
    fg2d.centerAt(node.x, node.y, 500);
    fg2d.zoom(2.3, 500);
  } else if (
    props.mode === "3d" &&
    node.x !== undefined &&
    node.y !== undefined &&
    node.z !== undefined
  ) {
    const dist = 135;
    const distRatio = 1 + dist / Math.hypot(node.x, node.y, node.z || 1);
    fg3d.cameraPosition(
      { x: node.x * distRatio, y: node.y * distRatio, z: (node.z || 1) * distRatio },
      node,
      700
    );
  }
}

function zoomToFit(): void {
  if (props.mode === "2d" && fg2d) fg2d.zoomToFit(420, 48);
  if (props.mode === "3d" && fg3d) fg3d.zoomToFit(420, 48);
}

defineExpose({ focusNode, zoomToFit });

watch(
  () => [props.nodes, props.links, props.mode],
  () => renderActiveGraph()
);

watch(
  () => [
    props.theme,
    props.labelMode,
    props.selectedNodeId,
    props.impactTargetId,
    props.impactHopsMap,
  ],
  () => refreshVisuals()
);

onMounted(() => {
  renderActiveGraph();
  if (stageRef.value) {
    resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      if (fg2d) fg2d.width(rect.width).height(rect.height);
      if (fg3d) fg3d.width(rect.width).height(rect.height);
    });
    resizeObserver.observe(stageRef.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  if (fg2d) fg2d._destructor?.();
  if (fg3d) fg3d._destructor?.();
  disposeThreeCaches();
});
</script>

<template>
  <div ref="stageRef" class="canvas-stage">
    <div ref="el2d" class="graph-canvas" :class="{ hidden: mode !== '2d' }"></div>
    <div ref="el3d" class="graph-canvas" :class="{ hidden: mode !== '3d' }"></div>
    <slot />
  </div>
</template>
