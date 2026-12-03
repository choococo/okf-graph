<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import ForceGraph from "force-graph";
import ForceGraph3D from "3d-force-graph";
import type { GraphEdge, GraphNode } from "@/types/graph";
import {
  createStarfield,
  createThreeNodeObject,
  draw2DNodeLabel,
  endpointId,
  resolveLinkColor,
  resolveNodeColor,
} from "@/utils/graphHelpers";

const props = defineProps<{
  nodes: GraphNode[];
  links: GraphEdge[];
  mode: "2d" | "3d";
  theme: "dark" | "light";
  selectedNodeId: string | null;
  impactTargetId: string | null;
  impactHopsMap: Map<string, number>;
}>();

const emit = defineEmits<{
  (e: "select-node", nodeId: string): void;
}>();

const stageRef = ref<HTMLDivElement | null>(null);
const el2d = ref<HTMLDivElement | null>(null);
const el3d = ref<HTMLDivElement | null>(null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fg2d: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fg3d: any = null;
let resizeObserver: ResizeObserver | null = null;

function getCanvasBg(): string {
  return props.theme === "light" ? "#f8fafc" : "#060b16";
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
  const color = resolveNodeColor(
    node,
    props.selectedNodeId,
    props.impactTargetId,
    props.impactHopsMap
  );
  const isHighlighted =
    node.id === props.selectedNodeId ||
    node.id === props.impactTargetId ||
    props.impactHopsMap.has(node.id);
  const isDimmed = Boolean(props.impactTargetId) && !isHighlighted;
  return createThreeNodeObject(node, color, isHighlighted, isDimmed, props.theme);
}

function refreshVisuals(): void {
  const bg = getCanvasBg();
  if (fg2d) {
    fg2d
      .backgroundColor(bg)
      .nodeColor((n: GraphNode) =>
        resolveNodeColor(n, props.selectedNodeId, props.impactTargetId, props.impactHopsMap)
      )
      .linkColor((l: GraphEdge) =>
        resolveLinkColor(l, props.selectedNodeId, props.impactTargetId, props.impactHopsMap)
      );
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
          props.impactHopsMap
        )
      )
      .linkDirectionalParticles((raw: unknown) => {
        const l = raw as GraphEdge;
        const s = endpointId(l.source);
        const t = endpointId(l.target);
        if (
          s === props.selectedNodeId ||
          t === props.selectedNodeId ||
          s === props.impactTargetId
        ) {
          return 3;
        }
        return l.relation === "link" ? 1 : 0;
      });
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
        .nodeLabel((n) => `${n.label} (${n.type})`)
        .nodeVal((n) => Math.max(2, n.val || 1))
        .nodeColor((n) =>
          resolveNodeColor(n, props.selectedNodeId, props.impactTargetId, props.impactHopsMap)
        )
        .linkColor((l) =>
          resolveLinkColor(l, props.selectedNodeId, props.impactTargetId, props.impactHopsMap)
        )
        .linkDirectionalArrowLength(4)
        .linkDirectionalArrowRelPos(1)
        .nodeCanvasObjectMode(() => "after")
        .nodeCanvasObject((node, ctx: CanvasRenderingContext2D, globalScale: number) => {
          const isHighlight =
            node.id === props.selectedNodeId ||
            node.id === props.impactTargetId ||
            props.impactHopsMap.has(node.id);
          const radius = Math.sqrt(Math.max(2, node.val || 1)) * 4;
          if (isHighlight) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(node.x ?? 0, node.y ?? 0, radius + 3.5 / globalScale, 0, Math.PI * 2);
            ctx.strokeStyle =
              node.id === props.impactTargetId
                ? "rgba(239, 68, 68, 0.9)"
                : "rgba(56, 189, 248, 0.9)";
            ctx.lineWidth = Math.max(1.2, 2.2 / globalScale);
            ctx.stroke();
            ctx.restore();
          }
          if (globalScale < 0.95 && !isHighlight && (node.val || 1) < 6) return;
          const rawLabel = node.label || node.id;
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
        .onEngineStop(() => {
          if (!props.selectedNodeId) fg2d?.zoomToFit(350, 56);
        })
        .onNodeClick((node) => {
          emit("select-node", node.id);
        });
      fg2d.d3Force("charge")?.strength(-300);
      fg2d.d3Force("link")?.distance(78);
    }
    fg2d.width(rect.width).height(rect.height).graphData(data);
  } else if (props.mode === "3d" && el3d.value) {
    if (!fg3d) {
      fg3d = new ForceGraph3D(el3d.value)
        .width(rect.width)
        .height(rect.height)
        .backgroundColor(getCanvasBg())
        .nodeLabel((raw) => {
          const n = raw as GraphNode;
          return `${n.label} [${n.type}]`;
        })
        .nodeThreeObject((raw) => buildThreeNode(raw))
        .linkColor((raw) =>
          resolveLinkColor(
            raw as GraphEdge,
            props.selectedNodeId,
            props.impactTargetId,
            props.impactHopsMap
          )
        )
        .linkDirectionalArrowLength(3.5)
        .linkDirectionalArrowRelPos(1)
        .linkDirectionalParticleSpeed(0.005)
        .linkDirectionalParticleWidth(1.6)
        .onEngineStop(() => {
          if (!props.selectedNodeId) fg3d?.zoomToFit(400, 60);
        })
        .onNodeClick((raw) => {
          const node = raw as GraphNode;
          if (node.id) emit("select-node", node.id);
        });
      fg3d.d3Force("charge")?.strength(-180);
      const scene = fg3d.scene?.();
      if (scene && !scene.getObjectByName("okf-starfield")) {
        scene.add(createStarfield(520));
      }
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
    fg2d.centerAt(node.x, node.y, 550);
    fg2d.zoom(2.5, 550);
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
      750
    );
  }
}

function zoomToFit(): void {
  if (props.mode === "2d" && fg2d) fg2d.zoomToFit(450, 40);
  if (props.mode === "3d" && fg3d) fg3d.zoomToFit(450, 40);
}

defineExpose({ focusNode, zoomToFit });

watch(
  () => [props.nodes, props.links, props.mode],
  () => renderActiveGraph()
);

watch(
  () => [props.theme, props.selectedNodeId, props.impactTargetId, props.impactHopsMap],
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
});
</script>

<template>
  <div ref="stageRef" class="canvas-stage">
    <div ref="el2d" class="graph-canvas" :class="{ hidden: mode !== '2d' }"></div>
    <div ref="el3d" class="graph-canvas" :class="{ hidden: mode !== '3d' }"></div>
    <slot />
  </div>
</template>
