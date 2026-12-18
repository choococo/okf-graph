<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { GraphEdge, GraphNode, QualityLevel } from "@/types/graph";
import { colorForType } from "@/utils/graphHelpers";
import { computeMindmapLayout } from "@/utils/mindmapLayout";

const props = defineProps<{
  nodes: GraphNode[];
  links: GraphEdge[];
  rootTitle: string;
  theme: "dark" | "light";
  showGrid?: boolean;
  selectedNodeId: string | null;
  externalHoverNodeId: string | null;
  highlightedType: string | null;
  impactTargetId: string | null;
  impactHopsMap: Map<string, number>;
}>();

const emit = defineEmits<{
  (e: "select-node", nodeId: string, opts?: { fromCanvas?: boolean }): void;
  (e: "hover-node", nodeId: string | null): void;
  (e: "clear-selection"): void;
}>();

const stageRef = ref<HTMLDivElement | null>(null);
const focusedGroup = ref<string | null>(null);
const collapsedGroups = ref<Set<string>>(new Set());
const localHoverId = ref<string | null>(null);

// Pan / zoom viewport state (world coords -> screen: screenX = cx + panX + worldX * zoom)
const zoom = ref(1);
const panX = ref(0);
const panY = ref(0);
const dragging = ref(false);
let dragStartX = 0;
let dragStartY = 0;
let dragOriginPanX = 0;
let dragOriginPanY = 0;
let didDragMove = false;
let stageWidth = 960;
let stageHeight = 640;
let resizeObserver: ResizeObserver | null = null;

const layout = computed(() =>
  computeMindmapLayout({
    nodes: props.nodes,
    links: props.links,
    rootTitle: props.rootTitle,
    focusedGroup: focusedGroup.value,
    collapsedGroups: collapsedGroups.value,
  })
);

const activeFocusId = computed(
  () => localHoverId.value ?? props.externalHoverNodeId ?? props.selectedNodeId
);

const relatedNodeIds = computed(() => {
  const focus = activeFocusId.value;
  if (!focus) return null;
  if (!layout.value.cards.some((c) => c.node.id === focus)) return null;
  const set = new Set<string>([focus]);
  for (const link of layout.value.crossLinks) {
    if (link.sourceId === focus && link.targetId) set.add(link.targetId);
    if (link.targetId === focus && link.sourceId) set.add(link.sourceId);
  }
  return set;
});

const activeCrossLinks = computed(() => {
  const focus = activeFocusId.value;
  if (!focus) return [];
  return layout.value.crossLinks.filter((l) => l.sourceId === focus || l.targetId === focus);
});

const worldTransform = computed(() => {
  const tx = stageWidth / 2 + panX.value;
  const ty = stageHeight / 2 + panY.value;
  return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${zoom.value.toFixed(4)})`;
});

const svgViewBox = computed(() => {
  const b = layout.value.bounds;
  return `${b.minX - 180} ${b.minY - 180} ${b.width + 360} ${b.height + 360}`;
});

const svgStyle = computed(() => {
  const b = layout.value.bounds;
  return {
    left: `${b.minX - 180}px`,
    top: `${b.minY - 180}px`,
    width: `${b.width + 360}px`,
    height: `${b.height + 360}px`,
  };
});

function measureStage(): void {
  if (!stageRef.value) return;
  const rect = stageRef.value.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    stageWidth = rect.width;
    stageHeight = rect.height;
  }
}

function zoomToFit(): void {
  measureStage();
  const b = layout.value.bounds;
  const availW = Math.max(240, stageWidth - 48);
  const availH = Math.max(240, stageHeight - 88);
  const nextZoom = Math.min(1.12, Math.max(0.38, Math.min(availW / b.width, availH / b.height)));
  const centerX = (b.minX + b.maxX) / 2;
  const centerY = (b.minY + b.maxY) / 2;
  zoom.value = nextZoom;
  panX.value = -centerX * nextZoom;
  panY.value = -centerY * nextZoom + 14;
}

function zoomBy(factor: number, clientX?: number, clientY?: number): void {
  measureStage();
  const prev = zoom.value;
  const next = Math.min(1.85, Math.max(0.35, prev * factor));
  if (Math.abs(next - prev) < 0.0005) return;

  if (clientX !== undefined && clientY !== undefined && stageRef.value) {
    const rect = stageRef.value.getBoundingClientRect();
    const sx = clientX - rect.left - stageWidth / 2;
    const sy = clientY - rect.top - stageHeight / 2;
    const wx = (sx - panX.value) / prev;
    const wy = (sy - panY.value) / prev;
    panX.value = sx - wx * next;
    panY.value = sy - wy * next;
  }
  zoom.value = next;
}

function focusNode(nodeId: string): void {
  const card = layout.value.cards.find((c) => c.node.id === nodeId);
  if (!card) return;
  measureStage();
  const nextZoom = Math.max(zoom.value, 0.92);
  zoom.value = Math.min(1.25, nextZoom);
  panX.value = -card.x * zoom.value;
  panY.value = -card.y * zoom.value;
}

function handleWheel(e: WheelEvent): void {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
  zoomBy(factor, e.clientX, e.clientY);
}

function handlePointerDown(e: PointerEvent): void {
  if (e.button !== 0) return;
  const target = e.target as HTMLElement | null;
  if (target?.closest(".mm-card, .mm-hub, .mm-group-pill, .mm-group-strip")) return;
  dragging.value = true;
  didDragMove = false;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragOriginPanX = panX.value;
  dragOriginPanY = panY.value;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function handlePointerMove(e: PointerEvent): void {
  if (!dragging.value) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didDragMove = true;
  panX.value = dragOriginPanX + dx;
  panY.value = dragOriginPanY + dy;
}

function handlePointerUp(e: PointerEvent): void {
  if (!dragging.value) return;
  dragging.value = false;
  if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  }
  if (!didDragMove) {
    emit("clear-selection");
  }
}

function toggleGroupCollapse(group: string): void {
  const next = new Set(collapsedGroups.value);
  if (next.has(group)) next.delete(group);
  else next.add(group);
  collapsedGroups.value = next;
}

function selectGroupScope(group: string | null): void {
  focusedGroup.value = focusedGroup.value === group ? null : group;
  collapsedGroups.value = new Set();
  void nextTick(() => zoomToFit());
}

function handleCardHover(nodeId: string | null): void {
  localHoverId.value = nodeId;
  emit("hover-node", nodeId);
}

function isCardDimmed(node: GraphNode): boolean {
  if (props.impactTargetId) {
    return node.id !== props.impactTargetId && !props.impactHopsMap.has(node.id);
  }
  if (props.highlightedType) {
    return node.type !== props.highlightedType;
  }
  if (relatedNodeIds.value && !relatedNodeIds.value.has(node.id)) {
    return true;
  }
  return false;
}

function qualityLabel(level?: QualityLevel | null): string {
  if (level === "high") return "High";
  if (level === "medium") return "Med";
  if (level === "low") return "Low";
  return "";
}

function cardSnippet(node: GraphNode): string {
  if (node.summary) return node.summary;
  if (node.tags.length) return node.tags.map((t) => `#${t}`).join("  ");
  return node.path;
}

function cardSourceLabel(node: GraphNode): string {
  if (node.evidence_count && node.evidence_count > 0) {
    return `${node.evidence_count} ${node.evidence_count === 1 ? "source" : "sources"}`;
  }
  const deg = node.in_degree + node.out_degree;
  return `${deg} ${deg === 1 ? "link" : "links"}`;
}

watch(
  () => [props.nodes.length, props.rootTitle],
  () => {
    if (
      focusedGroup.value &&
      !props.nodes.some((n) => (n.group || "root") === focusedGroup.value)
    ) {
      focusedGroup.value = null;
    }
    void nextTick(() => zoomToFit());
  }
);

onMounted(() => {
  measureStage();
  void nextTick(() => zoomToFit());
  if (stageRef.value && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      measureStage();
    });
    resizeObserver.observe(stageRef.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

defineExpose({
  zoomToFit,
  zoomBy,
  focusNode,
});
</script>

<template>
  <div
    ref="stageRef"
    class="mindmap-stage"
    :class="{ 'is-dragging': dragging, 'hide-grid': showGrid === false }"
    @wheel="handleWheel"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
  >
    <!-- Top-left compact workspace group filter pills -->
    <div v-if="layout.allGroupNames.length > 1" class="mm-group-strip">
      <button
        type="button"
        class="mm-scope-pill"
        :class="{ active: focusedGroup === null }"
        @click="selectGroupScope(null)"
      >
        <span>All groups</span>
        <span class="mm-scope-count tabular">{{ nodes.length }}</span>
      </button>
      <button
        v-for="item in layout.allGroupNames"
        :key="item.group"
        type="button"
        class="mm-scope-pill"
        :class="{ active: focusedGroup === item.group }"
        @click="selectGroupScope(item.group)"
      >
        <span>{{ item.group }}</span>
        <span class="mm-scope-count tabular">{{ item.count }}</span>
      </button>
    </div>

    <!-- Pan & zoom world layer -->
    <div class="mm-world" :style="{ transform: worldTransform }">
      <!-- Smooth Bezier connections -->
      <svg class="mm-curves-svg" :viewBox="svgViewBox" :style="svgStyle" aria-hidden="true">
        <path
          v-for="curve in layout.curves"
          :key="curve.id"
          :d="curve.d"
          class="mm-curve"
          :class="{
            'is-branch': curve.kind === 'branch',
            'is-active':
              curve.targetId &&
              (curve.targetId === activeFocusId || relatedNodeIds?.has(curve.targetId)),
          }"
        />
        <path
          v-for="link in activeCrossLinks"
          :key="link.id"
          :d="link.d"
          class="mm-curve is-cross-link"
        />
      </svg>

      <!-- Center Workspace Hub Pill -->
      <button
        type="button"
        class="mm-hub"
        :style="{
          left: `${layout.hub.x - layout.hub.width / 2}px`,
          top: `${layout.hub.y - layout.hub.height / 2}px`,
          width: `${layout.hub.width}px`,
          height: `${layout.hub.height}px`,
        }"
        :title="focusedGroup ? 'Click to show all workspace groups' : 'Click to fit view'"
        @click="focusedGroup ? selectGroupScope(null) : zoomToFit()"
      >
        <svg class="mm-folder-ico" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4l1.6 1.8H16A1.5 1.5 0 0 1 17.5 7.3v7.2A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9Z"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
        <span class="mm-hub-label">{{ layout.hub.label }}</span>
        <span class="mm-hub-count tabular">{{ layout.hub.count }}</span>
      </button>

      <!-- Group Branch Pills (multi-group workspace view) -->
      <button
        v-for="grp in layout.groups"
        :key="grp.group"
        type="button"
        class="mm-group-pill"
        :class="{ 'is-collapsed': grp.collapsed }"
        :style="{
          left: `${grp.x - grp.width / 2}px`,
          top: `${grp.y - grp.height / 2}px`,
          width: `${grp.width}px`,
          height: `${grp.height}px`,
        }"
        title="Click to collapse/expand · Double-click to focus group"
        @click="toggleGroupCollapse(grp.group)"
        @dblclick.stop="selectGroupScope(grp.group)"
      >
        <svg class="mm-folder-ico sm" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4l1.6 1.8H16A1.5 1.5 0 0 1 17.5 7.3v7.2A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9Z"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
        <span class="mm-group-label">{{ grp.label }}</span>
        <span class="mm-group-count tabular">{{ grp.count }}</span>
      </button>

      <!-- Structured OKF Memory Cards -->
      <article
        v-for="item in layout.cards"
        :key="item.node.id"
        class="mm-card"
        :class="{
          'is-selected': selectedNodeId === item.node.id,
          'is-impact-target': impactTargetId === item.node.id,
          'is-impact-hop': impactHopsMap.has(item.node.id),
          'is-dimmed': isCardDimmed(item.node),
        }"
        :style="{
          left: `${item.x - item.width / 2}px`,
          top: `${item.y - item.height / 2}px`,
          width: `${item.width}px`,
          height: `${item.height}px`,
        }"
        @mouseenter="handleCardHover(item.node.id)"
        @mouseleave="handleCardHover(null)"
        @click.stop="emit('select-node', item.node.id, { fromCanvas: true })"
      >
        <div class="mm-card-top">
          <span class="mm-card-kind">
            <span
              class="mm-kind-bar"
              :style="{ background: colorForType(item.node.type, theme) }"
            ></span>
            <span>{{ item.node.group || "memory" }}</span>
          </span>
          <span class="mm-card-type">{{ item.node.type }}</span>
        </div>

        <h3 class="mm-card-title" :title="item.node.label">{{ item.node.label }}</h3>
        <p class="mm-card-summary">{{ cardSnippet(item.node) }}</p>

        <div class="mm-card-badges">
          <span
            v-if="item.node.importance"
            class="mm-meta-pill"
            :class="`tone-${item.node.importance}`"
            :title="`Importance: ${item.node.importance}`"
          >
            <svg class="mm-mini-ico" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M3 12V9M8 12V6M13 12V3"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
            </svg>
            <span>Imp {{ qualityLabel(item.node.importance) }}</span>
          </span>
          <span
            v-if="item.node.confidence"
            class="mm-meta-pill"
            :class="`tone-${item.node.confidence}`"
            :title="`Confidence: ${item.node.confidence}`"
          >
            <svg class="mm-mini-ico" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.4" />
              <path
                d="M5.7 8.1 7.3 9.7 10.6 6.4"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>Conf {{ qualityLabel(item.node.confidence) }}</span>
          </span>
          <span
            v-if="item.node.code_refs && item.node.code_refs.length"
            class="mm-meta-pill tone-code"
            :title="item.node.code_refs.join(', ')"
          >
            <span>{{ item.node.code_refs.length }} code</span>
          </span>
          <span
            v-if="item.node.conflict_count && item.node.conflict_count > 0"
            class="mm-meta-pill tone-conflict"
            :title="`${item.node.conflict_count} conflict(s) or pending review proposal(s)`"
          >
            <span>{{ item.node.conflict_count }} conflict</span>
          </span>
        </div>

        <div class="mm-card-foot">
          <span class="mm-card-date tabular">{{ item.node.updated_at || "—" }}</span>
          <span class="mm-card-sources tabular">{{ cardSourceLabel(item.node) }}</span>
        </div>
      </article>
    </div>

    <div v-if="!nodes.length" class="mm-empty">No matching memory cards</div>
  </div>
</template>
