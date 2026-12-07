<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { GraphEdge, GraphNode } from "@/types/graph";
import type { AccentPreset, LabelMode, LayoutMode } from "@/utils/graphHelpers";
import { SpatialCanvas2D } from "@/utils/spatial2d";
import { SpatialCanvas3D } from "@/utils/spatial3d";

const props = withDefaults(
  defineProps<{
    nodes: GraphNode[];
    links: GraphEdge[];
    mode: "2d" | "3d";
    theme: "dark" | "light";
    accentPreset?: AccentPreset;
    labelMode?: LabelMode;
    layoutMode?: LayoutMode;
    repulsion?: number;
    linkDistance?: number;
    centerForce?: number;
    linkForce?: number;
    nodeScale?: number;
    linkThickness?: number;
    textFade?: number;
    showArrows?: boolean;
    showGrid?: boolean;
    showGuides?: boolean;
    autoRotate?: boolean;
    hasInspector?: boolean;
    selectedNodeId: string | null;
    externalHoverNodeId?: string | null;
    highlightedType?: string | null;
    impactTargetId: string | null;
    impactHopsMap: Map<string, number>;
  }>(),
  {
    accentPreset: "blue",
    labelMode: "filename",
    layoutMode: "force",
    repulsion: 320,
    linkDistance: 86,
    centerForce: 0.045,
    linkForce: 0.065,
    nodeScale: 1.0,
    linkThickness: 1.0,
    textFade: 0.85,
    showArrows: false,
    showGrid: false,
    showGuides: false,
    autoRotate: true,
    hasInspector: false,
    externalHoverNodeId: null,
    highlightedType: null,
  }
);

const emit = defineEmits<{
  (e: "select-node", nodeId: string, opts?: { fromCanvas?: boolean }): void;
  (e: "hover-node", nodeId: string | null): void;
  (e: "clear-selection"): void;
}>();

const stageRef = ref<HTMLDivElement | null>(null);
const el2d = ref<HTMLDivElement | null>(null);
const el3d = ref<HTMLDivElement | null>(null);

let spatial2d: SpatialCanvas2D | null = null;
let spatial3d: SpatialCanvas3D | null = null;
let resizeObserver: ResizeObserver | null = null;

function syncEnginePlayback(): void {
  if (props.mode === "2d") {
    spatial3d?.pause();
    spatial2d?.start();
  } else {
    spatial2d?.pause();
    spatial3d?.start();
  }
}

function syncVisualConfig(): void {
  if (spatial2d) {
    spatial2d.updateConfig({
      theme: props.theme,
      accentPreset: props.accentPreset,
      labelMode: props.labelMode,
      layoutMode: props.layoutMode,
      repulsion: props.repulsion,
      linkDistance: props.linkDistance,
      centerForce: props.centerForce,
      linkForce: props.linkForce,
      nodeScale: props.nodeScale,
      linkThickness: props.linkThickness,
      textFade: props.textFade,
      showArrows: props.showArrows,
      showGrid: props.showGrid,
      hasInspector: props.hasInspector,
      selectedNodeId: props.selectedNodeId,
      externalHoverNodeId: props.externalHoverNodeId,
      highlightedType: props.highlightedType,
      impactTargetId: props.impactTargetId,
      impactHopsMap: props.impactHopsMap,
    });
  }
  if (spatial3d) {
    spatial3d.updateConfig({
      theme: props.theme,
      accentPreset: props.accentPreset,
      labelMode: props.labelMode,
      layoutMode: props.layoutMode,
      repulsion: props.repulsion,
      linkDistance: props.linkDistance,
      centerForce: props.centerForce,
      linkForce: props.linkForce,
      nodeScale: props.nodeScale,
      linkThickness: props.linkThickness,
      textFade: props.textFade,
      showArrows: props.showArrows,
      showGuides: props.showGuides,
      autoRotate: props.autoRotate,
      hasInspector: props.hasInspector,
      selectedNodeId: props.selectedNodeId,
      externalHoverNodeId: props.externalHoverNodeId,
      highlightedType: props.highlightedType,
      impactTargetId: props.impactTargetId,
      impactHopsMap: props.impactHopsMap,
    });
  }
}

function renderActiveGraph(): void {
  const stage = stageRef.value;
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;

  if (props.mode === "2d" && el2d.value) {
    if (!spatial2d) {
      spatial2d = new SpatialCanvas2D(
        el2d.value,
        {
          nodes: props.nodes,
          links: props.links,
          theme: props.theme,
          accentPreset: props.accentPreset,
          labelMode: props.labelMode,
          layoutMode: props.layoutMode,
          repulsion: props.repulsion,
          linkDistance: props.linkDistance,
          centerForce: props.centerForce,
          linkForce: props.linkForce,
          nodeScale: props.nodeScale,
          linkThickness: props.linkThickness,
          textFade: props.textFade,
          showArrows: props.showArrows,
          showGrid: props.showGrid,
          hasInspector: props.hasInspector,
          selectedNodeId: props.selectedNodeId,
          externalHoverNodeId: props.externalHoverNodeId,
          highlightedType: props.highlightedType,
          impactTargetId: props.impactTargetId,
          impactHopsMap: props.impactHopsMap,
          onHoverNode: (nodeId) => {
            emit("hover-node", nodeId);
          },
          onClickNode: (nodeId, isDouble) => {
            emit("select-node", nodeId, { fromCanvas: !isDouble });
          },
          onBackgroundClick: () => {
            emit("clear-selection");
          },
        },
        rect.width,
        rect.height
      );
    } else {
      spatial2d.resize(rect.width, rect.height);
      spatial2d.setData(props.nodes, props.links);
    }
    syncVisualConfig();
    syncEnginePlayback();
  } else if (props.mode === "3d" && el3d.value) {
    if (!spatial3d) {
      spatial3d = new SpatialCanvas3D(
        el3d.value,
        {
          nodes: props.nodes,
          links: props.links,
          theme: props.theme,
          accentPreset: props.accentPreset,
          labelMode: props.labelMode,
          layoutMode: props.layoutMode,
          repulsion: props.repulsion,
          linkDistance: props.linkDistance,
          centerForce: props.centerForce,
          linkForce: props.linkForce,
          nodeScale: props.nodeScale,
          linkThickness: props.linkThickness,
          textFade: props.textFade,
          showArrows: props.showArrows,
          showGuides: props.showGuides,
          autoRotate: props.autoRotate,
          hasInspector: props.hasInspector,
          selectedNodeId: props.selectedNodeId,
          externalHoverNodeId: props.externalHoverNodeId,
          highlightedType: props.highlightedType,
          impactTargetId: props.impactTargetId,
          impactHopsMap: props.impactHopsMap,
          onHoverNode: (nodeId) => {
            emit("hover-node", nodeId);
          },
          onClickNode: (nodeId, isDouble) => {
            emit("select-node", nodeId, { fromCanvas: !isDouble });
          },
          onBackgroundClick: () => {
            emit("clear-selection");
          },
        },
        rect.width,
        rect.height
      );
    } else {
      spatial3d.resize(rect.width, rect.height);
      spatial3d.setData(props.nodes, props.links);
    }
    syncVisualConfig();
    syncEnginePlayback();
  }
}

function focusNode(nodeId: string, gentle = false): void {
  if (props.mode === "2d") {
    spatial2d?.focusNode(nodeId, gentle);
  } else {
    spatial3d?.focusNode(nodeId, !gentle);
  }
}

function zoomToFit(): void {
  if (props.mode === "2d") spatial2d?.zoomToFit(false);
  if (props.mode === "3d") spatial3d?.zoomToFit(false);
}

function replayAnimation(): void {
  if (props.mode === "2d") spatial2d?.replayAnimation();
  if (props.mode === "3d") spatial3d?.replayAnimation();
}

function zoomBy(factor: number): void {
  if (props.mode === "2d") spatial2d?.zoomBy(factor);
  if (props.mode === "3d") spatial3d?.zoomBy(factor);
}

defineExpose({ focusNode, zoomToFit, replayAnimation, zoomBy });

watch(
  () => [props.nodes, props.links, props.mode],
  () => renderActiveGraph(),
  { flush: "post" }
);

watch(
  () => [
    props.theme,
    props.accentPreset,
    props.labelMode,
    props.layoutMode,
    props.repulsion,
    props.linkDistance,
    props.centerForce,
    props.linkForce,
    props.nodeScale,
    props.linkThickness,
    props.textFade,
    props.showArrows,
    props.showGrid,
    props.showGuides,
    props.autoRotate,
    props.hasInspector,
    props.selectedNodeId,
    props.externalHoverNodeId,
    props.highlightedType,
    props.impactTargetId,
    props.impactHopsMap,
  ],
  () => syncVisualConfig()
);

onMounted(() => {
  renderActiveGraph();
  if (stageRef.value && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width < 10 || height < 10) continue;
        if (spatial2d) spatial2d.resize(width, height);
        if (spatial3d) spatial3d.resize(width, height);
      }
    });
    resizeObserver.observe(stageRef.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  spatial2d?.destroy();
  spatial3d?.destroy();
  spatial2d = null;
  spatial3d = null;
});
</script>

<template>
  <div
    ref="stageRef"
    class="canvas-stage"
    :class="{ 'is-2d': mode === '2d', 'is-3d': mode === '3d' }"
  >
    <div v-show="mode === '2d'" ref="el2d" class="graph-canvas"></div>
    <div v-show="mode === '3d'" ref="el3d" class="graph-canvas"></div>
  </div>
</template>
