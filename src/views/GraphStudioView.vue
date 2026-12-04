<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  Aim,
  ArrowDown,
  ArrowRight,
  Close,
  Operation,
  RefreshLeft,
  VideoPlay,
} from "@element-plus/icons-vue";
import GraphCanvas from "@/components/GraphCanvas.vue";
import NodeInspector from "@/components/NodeInspector.vue";
import { useGraphStore } from "@/stores/graphStore";
import { ACCENT_PRESETS, colorForType, endpointId } from "@/utils/graphHelpers";

const store = useGraphStore();
const route = useRoute();
const router = useRouter();
const canvasRef = ref<InstanceType<typeof GraphCanvas> | null>(null);
const activePreset = ref<"enterprise" | "personal">("enterprise");
const canvasHoverId = ref<string | null>(null);

const hoveredMeta = computed(() => {
  if (!canvasHoverId.value) return null;
  const node = store.filteredGraph.nodes.find((n) => n.id === canvasHoverId.value);
  if (!node) return null;
  let degree = 0;
  for (const l of store.filteredGraph.links) {
    if (endpointId(l.source) === node.id || endpointId(l.target) === node.id) {
      degree++;
    }
  }
  return { id: node.id, label: node.label, type: node.type, degree };
});

const sections = reactive({
  display: true,
  forces: false,
  filters: true,
});

async function handleSelectNode(nodeId: string, opts?: { fromCanvas?: boolean }): Promise<void> {
  try {
    await store.selectNode(nodeId);
    if (route.query.node !== nodeId) {
      void router.replace({ path: "/", query: { node: nodeId } });
    }
    canvasRef.value?.focusNode(nodeId, Boolean(opts?.fromCanvas));
  } catch (err) {
    ElMessage.error(`Failed to load node: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function handleSaveNode(content: string): Promise<void> {
  try {
    const res = await store.saveActiveNode(content);
    ElMessage.success(`Saved (${res.errors} errors, ${res.warnings} warnings)`);
  } catch (err) {
    ElMessage.error(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function handleImpact(hops: number): Promise<void> {
  try {
    await store.runImpact(hops);
  } catch (err) {
    ElMessage.error(`Impact analysis failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function fitView(): void {
  canvasRef.value?.zoomToFit();
}

function replayGraph(): void {
  canvasRef.value?.replayAnimation();
}

function selectPreset(preset: "enterprise" | "personal"): void {
  activePreset.value = preset;
  store.loadPreset(preset);
}

function handleClearSelection(): void {
  store.clearSelection();
  if (route.query.node) {
    void router.replace({ path: "/" });
  }
}

async function handleBack(): Promise<void> {
  const id = await store.goBack();
  if (id) {
    void router.replace({ path: "/", query: { node: id } });
    canvasRef.value?.focusNode(id, false);
  }
}

async function handleForward(): Promise<void> {
  const id = await store.goForward();
  if (id) {
    void router.replace({ path: "/", query: { node: id } });
    canvasRef.value?.focusNode(id, false);
  }
}

function handleToggleLocal(): void {
  if (!store.selectedNodeId) return;
  if (store.localGraphRootId === store.selectedNodeId) {
    store.exitLocalGraph();
  } else {
    store.enterLocalGraph(store.selectedNodeId, store.localGraphDepth);
  }
}

function handleStudioKeydown(e: KeyboardEvent): void {
  const tag = (e.target as HTMLElement | null)?.tagName;
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  if (e.key === "Escape") {
    if (store.impactTargetId) {
      store.clearImpact();
    } else if (store.selectedNodeId) {
      handleClearSelection();
    } else if (store.localGraphRootId) {
      store.exitLocalGraph();
    }
    return;
  }
  if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const key = e.key.toLowerCase();
    if (key === "f") {
      e.preventDefault();
      fitView();
    } else if (key === "l" && store.selectedNodeId) {
      e.preventDefault();
      handleToggleLocal();
    } else if (e.code === "Space" && store.viewMode === "3d") {
      e.preventDefault();
      store.autoRotate = !store.autoRotate;
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      canvasRef.value?.zoomBy(1.18);
    } else if (e.key === "-") {
      e.preventDefault();
      canvasRef.value?.zoomBy(1 / 1.18);
    }
  }
}

watch(
  () => route.query.node,
  (nodeParam) => {
    if (typeof nodeParam === "string" && nodeParam && nodeParam !== store.selectedNodeId) {
      void handleSelectNode(nodeParam);
    }
  }
);

onMounted(() => {
  window.addEventListener("keydown", handleStudioKeydown);
  const nodeParam = route.query.node;
  if (typeof nodeParam === "string" && nodeParam) {
    window.setTimeout(() => void handleSelectNode(nodeParam), 250);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleStudioKeydown);
});
</script>

<template>
  <div class="workspace full-bleed">
    <!-- Full-bleed zero-dependency pure Canvas 2D / 3D stage -->
    <GraphCanvas
      ref="canvasRef"
      :nodes="store.filteredGraph.nodes"
      :links="store.filteredGraph.links"
      :mode="store.viewMode"
      :theme="store.theme"
      :accent-preset="store.accentPreset"
      :label-mode="store.labelMode"
      :layout-mode="store.layoutMode"
      :repulsion="store.repulsion"
      :link-distance="store.linkDistance"
      :center-force="store.centerForce"
      :link-force="store.linkForce"
      :node-scale="store.nodeScale"
      :link-thickness="store.linkThickness"
      :text-fade="store.textFade"
      :show-arrows="store.showArrows"
      :show-grid="store.showGrid"
      :show-guides="store.showGuides"
      :auto-rotate="store.autoRotate"
      :has-inspector="Boolean(store.activeDetail)"
      :selected-node-id="store.selectedNodeId"
      :external-hover-node-id="store.externalHoverNodeId"
      :highlighted-type="store.highlightedType"
      :impact-target-id="store.impactTargetId"
      :impact-hops-map="store.impactHopsMap"
      @select-node="handleSelectNode"
      @hover-node="(id) => (canvasHoverId = id)"
      @clear-selection="handleClearSelection"
    />

    <!-- Top-center Obsidian Local Graph banner when isolated -->
    <Transition name="hud-pop">
      <div
        v-if="store.localGraphRootId"
        class="local-graph-pill"
        :class="{ 'with-inspector': Boolean(store.activeDetail) }"
      >
        <span class="local-badge">Local</span>
        <span class="local-root">{{ store.localGraphRootId }}</span>
        <span class="dock-divider"></span>
        <div class="seg-group">
          <button
            v-for="d in [1, 2, 3] as const"
            :key="d"
            type="button"
            class="seg-btn"
            :class="{ active: store.localGraphDepth === d }"
            @click="store.setLocalGraphDepth(d)"
          >
            {{ d }}-hop
          </button>
        </div>
        <button type="button" class="text-link-btn" @click="store.exitLocalGraph">Exit</button>
      </div>
    </Transition>

    <!-- Top-left floating compact stats & status pill -->
    <div class="hud-stats-pill">
      <span class="hud-dot" :class="{ live: store.sourceMode === 'api' }"></span>
      <span class="hud-stat">
        <strong>{{ store.filteredGraph.nodes.length }}</strong> nodes
      </span>
      <span class="hud-sep">·</span>
      <span class="hud-stat">
        <strong>{{ store.filteredGraph.links.length }}</strong> edges
      </span>
      <template v-if="(store.rawGraph?.stats.orphan_count ?? 0) > 0">
        <span class="hud-sep">·</span>
        <span class="hud-stat muted">{{ store.rawGraph?.stats.orphan_count }} orphans</span>
      </template>
      <template v-if="(store.rawGraph?.stats.broken_link_count ?? 0) > 0">
        <span class="hud-sep">·</span>
        <span class="hud-stat danger">{{ store.rawGraph?.stats.broken_link_count }} broken</span>
      </template>
    </div>

    <!-- Top-left collapsible Obsidian-style Graph Settings & Beautify popover -->
    <button
      v-if="!store.showSettings"
      type="button"
      class="hud-settings-trigger hud-icon-btn"
      title="Open Graph Settings & Display"
      @click="store.showSettings = true"
    >
      <el-icon><Operation /></el-icon>
    </button>

    <Transition name="hud-pop">
      <aside v-if="store.showSettings" class="hud-settings-panel">
        <div class="hud-panel-header">
          <span class="hud-panel-title">Settings</span>
          <div class="hud-header-actions">
            <button
              type="button"
              class="icon-btn compact"
              title="Replay layout"
              @click="replayGraph"
            >
              <el-icon><VideoPlay /></el-icon>
            </button>
            <button
              type="button"
              class="icon-btn compact"
              title="Reset defaults"
              @click="store.resetDisplayDefaults"
            >
              <el-icon><RefreshLeft /></el-icon>
            </button>
            <button
              type="button"
              class="icon-btn compact"
              title="Close panel"
              @click="store.showSettings = false"
            >
              <el-icon><Close /></el-icon>
            </button>
          </div>
        </div>

        <div class="hud-panel-scroll">
          <!-- Display & Beautify Accordion (Obsidian-style) -->
          <div class="acc-section">
            <button type="button" class="acc-header" @click="sections.display = !sections.display">
              <span>Display</span>
              <el-icon><ArrowDown v-if="sections.display" /><ArrowRight v-else /></el-icon>
            </button>

            <div v-if="sections.display" class="acc-body">
              <div class="seg-group" style="width: 100%">
                <button
                  type="button"
                  class="seg-btn"
                  style="flex: 1; justify-content: center"
                  :class="{ active: store.labelMode === 'filename' }"
                  @click="store.labelMode = 'filename'"
                >
                  Filename
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  style="flex: 1; justify-content: center"
                  :class="{ active: store.labelMode === 'title' }"
                  @click="store.labelMode = 'title'"
                >
                  Title
                </button>
              </div>

              <div class="swatch-row">
                <span class="control-label">Accent</span>
                <div class="swatch-group">
                  <button
                    v-for="preset in ACCENT_PRESETS"
                    :key="preset.id"
                    type="button"
                    class="swatch-dot"
                    :class="{ active: store.accentPreset === preset.id }"
                    :style="{ background: preset.swatch }"
                    :title="preset.label"
                    @click="store.accentPreset = preset.id"
                  />
                </div>
              </div>

              <label class="switch-row">
                <span class="control-label">Arrows</span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="store.showArrows"
                  class="obs-switch"
                  :class="{ on: store.showArrows }"
                  @click="store.showArrows = !store.showArrows"
                >
                  <span class="obs-switch-thumb"></span>
                </button>
              </label>

              <label v-if="store.viewMode === '2d'" class="switch-row">
                <span class="control-label">Dot Grid</span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="store.showGrid"
                  class="obs-switch"
                  :class="{ on: store.showGrid }"
                  @click="store.showGrid = !store.showGrid"
                >
                  <span class="obs-switch-thumb"></span>
                </button>
              </label>

              <label v-else class="switch-row">
                <span class="control-label">Spatial Guides</span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="store.showGuides"
                  class="obs-switch"
                  :class="{ on: store.showGuides }"
                  @click="store.showGuides = !store.showGuides"
                >
                  <span class="obs-switch-thumb"></span>
                </button>
              </label>

              <div class="slider-row">
                <div class="slider-label">
                  <span>Text Fade</span>
                  <span class="muted-text tabular">{{ store.textFade.toFixed(2) }}</span>
                </div>
                <input
                  v-model.number="store.textFade"
                  type="range"
                  class="obs-slider"
                  min="0.3"
                  max="1.6"
                  step="0.05"
                />
              </div>

              <div class="slider-row">
                <div class="slider-label">
                  <span>Node Size</span>
                  <span class="muted-text tabular">{{ store.nodeScale.toFixed(1) }}×</span>
                </div>
                <input
                  v-model.number="store.nodeScale"
                  type="range"
                  class="obs-slider"
                  min="0.6"
                  max="1.7"
                  step="0.1"
                />
              </div>

              <div class="slider-row">
                <div class="slider-label">
                  <span>Link Thickness</span>
                  <span class="muted-text tabular">{{ store.linkThickness.toFixed(1) }}×</span>
                </div>
                <input
                  v-model.number="store.linkThickness"
                  type="range"
                  class="obs-slider"
                  min="0.5"
                  max="2.2"
                  step="0.1"
                />
              </div>
            </div>
          </div>

          <!-- Forces Accordion (Obsidian-style) -->
          <div class="acc-section">
            <button type="button" class="acc-header" @click="sections.forces = !sections.forces">
              <span>Forces</span>
              <el-icon><ArrowDown v-if="sections.forces" /><ArrowRight v-else /></el-icon>
            </button>

            <div v-if="sections.forces" class="acc-body">
              <div class="slider-row">
                <div class="slider-label">
                  <span>Center Force</span>
                  <span class="muted-text tabular">{{ Math.round(store.centerForce * 1000) }}</span>
                </div>
                <input
                  v-model.number="store.centerForce"
                  type="range"
                  class="obs-slider"
                  min="0.01"
                  max="0.12"
                  step="0.005"
                />
              </div>
              <div class="slider-row">
                <div class="slider-label">
                  <span>Repel Force</span>
                  <span class="muted-text tabular">{{ store.repulsion }}</span>
                </div>
                <input
                  v-model.number="store.repulsion"
                  type="range"
                  class="obs-slider"
                  min="80"
                  max="600"
                  step="20"
                />
              </div>
              <div class="slider-row">
                <div class="slider-label">
                  <span>Link Force</span>
                  <span class="muted-text tabular">{{ Math.round(store.linkForce * 1000) }}</span>
                </div>
                <input
                  v-model.number="store.linkForce"
                  type="range"
                  class="obs-slider"
                  min="0.02"
                  max="0.14"
                  step="0.005"
                />
              </div>
              <div class="slider-row">
                <div class="slider-label">
                  <span>Link Distance</span>
                  <span class="muted-text tabular">{{ store.linkDistance }}</span>
                </div>
                <input
                  v-model.number="store.linkDistance"
                  type="range"
                  class="obs-slider"
                  min="36"
                  max="160"
                  step="6"
                />
              </div>
            </div>
          </div>

          <!-- Filters & Node Types Accordion -->
          <div class="acc-section">
            <button type="button" class="acc-header" @click="sections.filters = !sections.filters">
              <span>Filters &amp; Types</span>
              <el-icon><ArrowDown v-if="sections.filters" /><ArrowRight v-else /></el-icon>
            </button>

            <div v-if="sections.filters" class="acc-body">
              <label class="switch-row">
                <span class="control-label">Orphans</span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="store.showOrphans"
                  class="obs-switch"
                  :class="{ on: store.showOrphans }"
                  @click="store.showOrphans = !store.showOrphans"
                >
                  <span class="obs-switch-thumb"></span>
                </button>
              </label>
              <label class="switch-row">
                <span class="control-label">Hierarchy Edges</span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="store.showHierarchy"
                  class="obs-switch"
                  :class="{ on: store.showHierarchy }"
                  @click="store.showHierarchy = !store.showHierarchy"
                >
                  <span class="obs-switch-thumb"></span>
                </button>
              </label>
              <template v-if="store.sourceMode === 'api'">
                <label class="switch-row">
                  <span class="control-label">Sources</span>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="store.includeSources"
                    class="obs-switch"
                    :class="{ on: store.includeSources }"
                    @click="
                      store.includeSources = !store.includeSources;
                      store.refreshFromApi();
                    "
                  >
                    <span class="obs-switch-thumb"></span>
                  </button>
                </label>
                <label class="switch-row">
                  <span class="control-label">Journals</span>
                  <button
                    type="button"
                    role="switch"
                    :aria-checked="store.includeJournals"
                    class="obs-switch"
                    :class="{ on: store.includeJournals }"
                    @click="
                      store.includeJournals = !store.includeJournals;
                      store.refreshFromApi();
                    "
                  >
                    <span class="obs-switch-thumb"></span>
                  </button>
                </label>
              </template>

              <div class="legend-header">
                <span class="control-label">Groups</span>
                <button
                  v-if="store.hiddenTypes.size"
                  type="button"
                  class="text-link-btn"
                  @click="store.resetFilters"
                >
                  Show all
                </button>
              </div>
              <div class="legend-list">
                <div
                  v-for="[type, count] in store.typeCounts"
                  :key="type"
                  class="legend-item"
                  :class="{
                    dimmed: store.hiddenTypes.has(type),
                    highlighted: store.highlightedType === type,
                  }"
                  @mouseenter="store.highlightedType = type"
                  @mouseleave="store.highlightedType = null"
                  @click="store.toggleType(type)"
                >
                  <span class="legend-left">
                    <span
                      class="legend-swatch"
                      :style="{ background: colorForType(type, store.theme) }"
                    ></span>
                    <span>{{ type }}</span>
                  </span>
                  <span class="muted-text tabular">{{ count }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="store.impactTargetId" class="acc-section">
            <div class="section-title">
              <span>Impact</span>
              <button type="button" class="text-link-btn danger" @click="store.clearImpact">
                Clear
              </button>
            </div>
            <p class="impact-summary">{{ store.impactSummary }}</p>
            <div class="chip-list">
              <button
                v-for="item in store.impactItems"
                :key="item.id"
                type="button"
                class="chip-btn"
                @click="handleSelectNode(item.id)"
              >
                {{ item.id }} ({{ item.hop }}h)
              </button>
            </div>
          </div>
        </div>

        <div class="hud-panel-footer">
          <div class="seg-group" style="width: 100%">
            <button
              type="button"
              class="seg-btn"
              style="flex: 1; justify-content: center"
              :class="{ active: store.sourceMode === 'demo' && activePreset === 'enterprise' }"
              @click="selectPreset('enterprise')"
            >
              Enterprise
            </button>
            <button
              type="button"
              class="seg-btn"
              style="flex: 1; justify-content: center"
              :class="{ active: store.sourceMode === 'demo' && activePreset === 'personal' }"
              @click="selectPreset('personal')"
            >
              Personal
            </button>
          </div>
        </div>
      </aside>
    </Transition>

    <!-- Bottom-center floating dock (2D/3D + Layout + Orbit + Animate + Fit) -->
    <div class="hud-bottom-dock" :class="{ 'with-inspector': Boolean(store.activeDetail) }">
      <div class="seg-group">
        <button
          type="button"
          class="seg-btn"
          :class="{ active: store.viewMode === '2d' }"
          @click="store.viewMode = '2d'"
        >
          2D
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: store.viewMode === '3d' }"
          @click="store.viewMode = '3d'"
        >
          3D
        </button>
      </div>
      <span class="dock-divider"></span>
      <div class="seg-group">
        <button
          type="button"
          class="seg-btn"
          :class="{ active: store.layoutMode === 'force' }"
          @click="store.layoutMode = 'force'"
        >
          Force
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: store.layoutMode === 'radial' }"
          @click="store.layoutMode = 'radial'"
        >
          Radial
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: store.layoutMode === 'tree' }"
          @click="store.layoutMode = 'tree'"
        >
          Tree
        </button>
      </div>
      <template v-if="store.viewMode === '3d'">
        <span class="dock-divider"></span>
        <button
          type="button"
          class="dock-action"
          :class="{ active: store.autoRotate }"
          @click="store.autoRotate = !store.autoRotate"
        >
          Orbit
        </button>
      </template>
      <span class="dock-divider"></span>
      <button type="button" class="dock-action" title="Replay layout" @click="replayGraph">
        <el-icon><VideoPlay /></el-icon>
      </button>
      <button type="button" class="dock-action" title="Fit graph to viewport (F)" @click="fitView">
        <el-icon><Aim /></el-icon>
        <span>Fit</span>
      </button>
    </div>

    <!-- Subtle bottom-left hover readout or 3D gesture hint -->
    <div v-if="hoveredMeta" class="hud-hover-readout">
      <span
        class="legend-swatch"
        :style="{ background: colorForType(hoveredMeta.type, store.theme) }"
      ></span>
      <span class="hover-readout-title">{{ hoveredMeta.label }}</span>
      <span class="hud-sep">·</span>
      <span class="hover-readout-meta">{{ hoveredMeta.type }}</span>
      <span class="hud-sep">·</span>
      <span class="hover-readout-meta tabular">{{ hoveredMeta.degree }} links</span>
    </div>
    <div v-else-if="store.viewMode === '3d'" class="hud-gesture-hint">
      Drag to orbit · Right-drag to pan · Space orbit · Scroll to zoom
    </div>

    <!-- Right floating node inspector with smooth Obsidian drawer transition -->
    <Transition name="drawer-slide">
      <NodeInspector
        v-if="store.activeDetail"
        class="floating-inspector"
        :detail="store.activeDetail"
        :saving="store.saving"
        :has-impact="Boolean(store.impactTargetId)"
        :is-local-root="store.localGraphRootId === store.selectedNodeId"
        :can-go-back="store.canGoBack"
        :can-go-forward="store.canGoForward"
        :all-nodes="store.rawGraph?.nodes ?? []"
        @close="handleClearSelection"
        @navigate="handleSelectNode"
        @hover-node="(id) => (store.externalHoverNodeId = id)"
        @save="handleSaveNode"
        @impact="handleImpact"
        @clear-impact="store.clearImpact"
        @toggle-local="handleToggleLocal"
        @back="handleBack"
        @forward="handleForward"
      />
    </Transition>
  </div>
</template>
