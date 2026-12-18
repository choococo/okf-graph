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
  Search,
  VideoPlay,
} from "@element-plus/icons-vue";
import GraphCanvas from "@/components/GraphCanvas.vue";
import MindmapCanvas from "@/components/MindmapCanvas.vue";
import NodeInspector from "@/components/NodeInspector.vue";
import { useGraphStore } from "@/stores/graphStore";
import type { GraphNode } from "@/types/graph";
import {
  ACCENT_PRESETS,
  colorForType,
  endpointId,
  resolveDisplayLabel,
} from "@/utils/graphHelpers";

const store = useGraphStore();
const route = useRoute();
const router = useRouter();
const canvasRef = ref<InstanceType<typeof GraphCanvas> | null>(null);
const mindmapRef = ref<InstanceType<typeof MindmapCanvas> | null>(null);
const activePreset = computed<"enterprise" | "personal">(() =>
  store.rawGraph?.root?.includes("personal") ? "personal" : "enterprise"
);
const canvasHoverId = ref<string | null>(null);
const explorerFilter = ref("");
const collapsedGroups = ref<Set<string>>(new Set());

const sections = reactive({
  display: true,
  forces: false,
  filters: true,
});

const explorerGroups = computed(() => {
  const q = explorerFilter.value.trim().toLowerCase();
  const map = new Map<string, GraphNode[]>();
  for (const node of store.filteredGraph.nodes) {
    if (
      q &&
      !node.id.toLowerCase().includes(q) &&
      !node.label.toLowerCase().includes(q) &&
      !node.type.toLowerCase().includes(q) &&
      !node.tags.some((t) => t.toLowerCase().includes(q))
    ) {
      continue;
    }
    const group = node.group || "root";
    const list = map.get(group) ?? [];
    list.push(node);
    map.set(group, list);
  }
  return [...map.entries()]
    .map(([group, nodes]) => ({
      group,
      nodes: nodes.sort((a, b) => {
        if (a.type === "index" && b.type !== "index") return -1;
        if (b.type === "index" && a.type !== "index") return 1;
        return a.id.localeCompare(b.id);
      }),
    }))
    .sort((a, b) => {
      if (a.group === "root") return -1;
      if (b.group === "root") return 1;
      return a.group.localeCompare(b.group);
    });
});

function toggleGroup(group: string): void {
  const next = new Set(collapsedGroups.value);
  if (next.has(group)) next.delete(group);
  else next.add(group);
  collapsedGroups.value = next;
}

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

async function handleSelectNode(nodeId: string, opts?: { fromCanvas?: boolean }): Promise<void> {
  try {
    await store.selectNode(nodeId);
    if (route.query.node !== nodeId) {
      void router.replace({ path: "/", query: { ...route.query, node: nodeId } });
    }
    if (store.viewMode === "cards") {
      mindmapRef.value?.focusNode(nodeId);
    } else {
      canvasRef.value?.focusNode(nodeId, Boolean(opts?.fromCanvas));
    }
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

async function handleToggleImpactStrong(): Promise<void> {
  const nextStrong = !store.impactStrongOnly;
  store.impactStrongOnly = nextStrong;
  if (store.impactTargetId && store.impactHops) {
    try {
      await store.runImpact(store.impactHops, nextStrong);
    } catch (err) {
      ElMessage.error(
        `Impact analysis failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
}

function fitView(): void {
  if (store.viewMode === "cards") {
    mindmapRef.value?.zoomToFit();
  } else {
    canvasRef.value?.zoomToFit();
  }
}

function replayGraph(): void {
  canvasRef.value?.replayAnimation();
}

function selectPreset(preset: "enterprise" | "personal"): void {
  store.loadPreset(preset);
}

function handleClearSelection(): void {
  store.clearSelection();
  if (route.query.node) {
    const rest = { ...route.query };
    delete rest.node;
    void router.replace({ path: "/", query: rest });
  }
}

async function handleBack(): Promise<void> {
  const id = await store.goBack();
  if (id) {
    void router.replace({ path: "/", query: { ...route.query, node: id } });
    if (store.viewMode === "cards") mindmapRef.value?.focusNode(id);
    else canvasRef.value?.focusNode(id, false);
  }
}

async function handleForward(): Promise<void> {
  const id = await store.goForward();
  if (id) {
    void router.replace({ path: "/", query: { ...route.query, node: id } });
    if (store.viewMode === "cards") mindmapRef.value?.focusNode(id);
    else canvasRef.value?.focusNode(id, false);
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
    if (store.showSettings) {
      store.showSettings = false;
    } else if (store.impactTargetId) {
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
      if (store.viewMode === "cards") {
        mindmapRef.value?.zoomBy(1.18);
      } else {
        canvasRef.value?.zoomBy(1.18);
      }
    } else if (e.key === "-") {
      e.preventDefault();
      if (store.viewMode === "cards") {
        mindmapRef.value?.zoomBy(1 / 1.18);
      } else {
        canvasRef.value?.zoomBy(1 / 1.18);
      }
    }
  }
}

watch(
  () => route.query.node,
  (nodeParam) => {
    if (typeof nodeParam === "string" && nodeParam && nodeParam !== store.selectedNodeId) {
      void handleSelectNode(nodeParam);
    } else if (!nodeParam && store.selectedNodeId) {
      store.clearSelection();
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
  <div class="workbench">
    <div class="workbench-main">
      <!-- Left collapsible Vault Explorer (Obsidian / IDE file tree) -->
      <aside v-if="store.showSidebar" class="vault-rail">
        <div class="vault-rail-header">
          <div v-if="store.sourceMode === 'demo'" class="vault-switcher">
            <button
              type="button"
              class="vault-tab"
              :class="{ active: activePreset === 'enterprise' }"
              @click="selectPreset('enterprise')"
            >
              Enterprise
            </button>
            <button
              type="button"
              class="vault-tab"
              :class="{ active: activePreset === 'personal' }"
              @click="selectPreset('personal')"
            >
              Personal
            </button>
          </div>
          <div v-else class="vault-name-row">
            <span class="vault-dot" :class="{ live: store.sourceMode === 'api' }"></span>
            <span class="vault-name">{{ store.vaultTitle }}</span>
          </div>

          <div class="rail-filter-wrap">
            <el-icon class="rail-filter-icon"><Search /></el-icon>
            <input
              v-model="explorerFilter"
              type="text"
              class="rail-filter-input"
              placeholder="Filter notes"
            />
          </div>
        </div>

        <div class="vault-tree">
          <div v-for="entry in explorerGroups" :key="entry.group" class="tree-group">
            <button type="button" class="tree-group-header" @click="toggleGroup(entry.group)">
              <span class="tree-group-left">
                <el-icon class="tree-chevron">
                  <ArrowRight v-if="collapsedGroups.has(entry.group)" />
                  <ArrowDown v-else />
                </el-icon>
                <span class="tree-group-name">{{ entry.group }}</span>
              </span>
              <span class="tree-group-count tabular">{{ entry.nodes.length }}</span>
            </button>

            <div v-if="!collapsedGroups.has(entry.group)" class="tree-group-items">
              <button
                v-for="node in entry.nodes"
                :key="node.id"
                type="button"
                class="tree-node-row"
                :class="{
                  active: store.selectedNodeId === node.id,
                  'is-index': node.type === 'index',
                }"
                :title="node.path"
                @mouseenter="store.externalHoverNodeId = node.id"
                @mouseleave="store.externalHoverNodeId = null"
                @click="handleSelectNode(node.id)"
              >
                <span
                  class="tree-node-dot"
                  :class="{ 'is-index': node.type === 'index' }"
                  :style="{ background: colorForType(node.type, store.theme) }"
                ></span>
                <span class="tree-node-label">{{
                  resolveDisplayLabel(node, store.labelMode)
                }}</span>
              </button>
            </div>
          </div>

          <div v-if="!explorerGroups.length" class="tree-empty">No matching notes</div>
        </div>

        <div v-if="store.impactTargetId" class="rail-impact-box">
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
      </aside>

      <!-- Center pure Canvas 2D / 3D viewport or Card Mindmap whiteboard -->
      <div class="stage-column">
        <MindmapCanvas
          v-if="store.viewMode === 'cards'"
          ref="mindmapRef"
          :nodes="store.filteredGraph.nodes"
          :links="store.filteredGraph.links"
          :root-title="store.vaultTitle"
          :theme="store.theme"
          :show-grid="true"
          :selected-node-id="store.selectedNodeId"
          :external-hover-node-id="store.externalHoverNodeId"
          :highlighted-type="store.highlightedType"
          :impact-target-id="store.impactTargetId"
          :impact-hops-map="store.impactHopsMap"
          @select-node="handleSelectNode"
          @hover-node="(id) => (canvasHoverId = id)"
          @clear-selection="handleClearSelection"
        />
        <GraphCanvas
          v-else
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
          :has-inspector="false"
          :selected-node-id="store.selectedNodeId"
          :external-hover-node-id="store.externalHoverNodeId"
          :highlighted-type="store.highlightedType"
          :impact-target-id="store.impactTargetId"
          :impact-hops-map="store.impactHopsMap"
          @select-node="handleSelectNode"
          @hover-node="(id) => (canvasHoverId = id)"
          @clear-selection="handleClearSelection"
        />

        <!-- Contextual Local Graph strip (only visible when isolated) -->
        <Transition name="hud-pop">
          <div v-if="store.localGraphRootId" class="local-graph-bar">
            <span class="local-badge">Local</span>
            <span class="local-root">[[{{ store.localGraphRootId }}]]</span>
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

        <!-- Display & Forces popover anchored cleanly to bottom-right of canvas -->
        <Transition name="hud-pop">
          <aside v-if="store.showSettings" class="settings-popover">
            <div class="hud-panel-header">
              <span class="hud-panel-title">Graph settings</span>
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
                  title="Close settings"
                  @click="store.showSettings = false"
                >
                  <el-icon><Close /></el-icon>
                </button>
              </div>
            </div>

            <div class="hud-panel-scroll">
              <div class="acc-section">
                <button
                  type="button"
                  class="acc-header"
                  @click="sections.display = !sections.display"
                >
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
                    <span class="control-label">Dot grid</span>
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
                    <span class="control-label">Spatial guides</span>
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
                      <span>Text fade</span>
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
                      <span>Node size</span>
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
                      <span>Link thickness</span>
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

              <div class="acc-section">
                <button
                  type="button"
                  class="acc-header"
                  @click="sections.forces = !sections.forces"
                >
                  <span>Forces</span>
                  <el-icon><ArrowDown v-if="sections.forces" /><ArrowRight v-else /></el-icon>
                </button>

                <div v-if="sections.forces" class="acc-body">
                  <div class="slider-row">
                    <div class="slider-label">
                      <span>Center force</span>
                      <span class="muted-text tabular">{{
                        Math.round(store.centerForce * 1000)
                      }}</span>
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
                      <span>Repel force</span>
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
                      <span>Link force</span>
                      <span class="muted-text tabular">{{
                        Math.round(store.linkForce * 1000)
                      }}</span>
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
                      <span>Link distance</span>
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

              <div class="acc-section">
                <button
                  type="button"
                  class="acc-header"
                  @click="sections.filters = !sections.filters"
                >
                  <span>Filters &amp; types</span>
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
                    <span class="control-label">Hierarchy edges</span>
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
            </div>
          </aside>
        </Transition>
      </div>

      <!-- Docked full-height right Concept Sheet (real flex sibling, zero canvas overlap) -->
      <NodeInspector
        v-if="store.activeDetail"
        class="docked-inspector"
        :detail="store.activeDetail"
        :saving="store.saving"
        :theme="store.theme"
        :has-impact="Boolean(store.impactTargetId)"
        :active-impact-hops="store.impactHops"
        :impact-strong-only="store.impactStrongOnly"
        :is-local-root="store.localGraphRootId === store.selectedNodeId"
        :can-go-back="store.canGoBack"
        :can-go-forward="store.canGoForward"
        :all-nodes="store.rawGraph?.nodes ?? []"
        @close="handleClearSelection"
        @navigate="handleSelectNode"
        @hover-node="(id) => (store.externalHoverNodeId = id)"
        @save="handleSaveNode"
        @impact="handleImpact"
        @toggle-impact-strong="handleToggleImpactStrong"
        @clear-impact="store.clearImpact"
        @toggle-local="handleToggleLocal"
        @back="handleBack"
        @forward="handleForward"
      />
    </div>

    <!-- Anchored IDE-style bottom status & canvas bar -->
    <footer class="status-bar">
      <div class="status-left">
        <span class="vault-dot" :class="{ live: store.sourceMode === 'api' }"></span>
        <span class="status-item tabular">
          <strong>{{ store.filteredGraph.nodes.length }}</strong> notes
        </span>
        <span class="hud-sep">·</span>
        <span class="status-item tabular">
          <strong>{{ store.filteredGraph.links.length }}</strong> links
        </span>
        <template v-if="(store.rawGraph?.stats.orphan_count ?? 0) > 0">
          <span class="hud-sep">·</span>
          <span class="status-item muted tabular"
            >{{ store.rawGraph?.stats.orphan_count }} orphans</span
          >
        </template>
        <template v-if="(store.rawGraph?.stats.broken_link_count ?? 0) > 0">
          <span class="hud-sep">·</span>
          <span class="status-item danger tabular"
            >{{ store.rawGraph?.stats.broken_link_count }} broken</span
          >
        </template>

        <template v-if="hoveredMeta">
          <span class="status-divider"></span>
          <span class="status-hover">
            <span
              class="legend-swatch"
              :style="{ background: colorForType(hoveredMeta.type, store.theme) }"
            ></span>
            <span class="status-hover-title">{{ hoveredMeta.label }}</span>
            <span class="status-hover-meta">{{ hoveredMeta.type }}</span>
            <span class="status-hover-meta tabular">{{ hoveredMeta.degree }} links</span>
          </span>
        </template>
        <template v-else-if="store.viewMode === 'cards'">
          <span class="status-divider status-hint-only"></span>
          <span class="status-hint status-hint-only">
            Drag to pan · Scroll to zoom · Click card to inspect · Double-click group to isolate
          </span>
        </template>
        <template v-else-if="store.viewMode === '3d'">
          <span class="status-divider status-hint-only"></span>
          <span class="status-hint status-hint-only">
            Drag to orbit · Right-drag to pan · Space toggle orbit
          </span>
        </template>
      </div>

      <div class="status-right">
        <div class="seg-group compact">
          <button
            type="button"
            class="seg-btn compact"
            :class="{ active: store.viewMode === '2d' }"
            @click="store.viewMode = '2d'"
          >
            2D
          </button>
          <button
            type="button"
            class="seg-btn compact"
            :class="{ active: store.viewMode === '3d' }"
            @click="store.viewMode = '3d'"
          >
            3D
          </button>
          <button
            type="button"
            class="seg-btn compact"
            :class="{ active: store.viewMode === 'cards' }"
            @click="store.viewMode = 'cards'"
          >
            Cards
          </button>
        </div>

        <template v-if="store.viewMode !== 'cards'">
          <span class="dock-divider"></span>

          <div class="seg-group compact">
            <button
              type="button"
              class="seg-btn compact"
              :class="{ active: store.layoutMode === 'force' }"
              @click="store.layoutMode = 'force'"
            >
              Force
            </button>
            <button
              type="button"
              class="seg-btn compact"
              :class="{ active: store.layoutMode === 'radial' }"
              @click="store.layoutMode = 'radial'"
            >
              Radial
            </button>
            <button
              type="button"
              class="seg-btn compact"
              :class="{ active: store.layoutMode === 'tree' }"
              @click="store.layoutMode = 'tree'"
            >
              Tree
            </button>
          </div>
        </template>

        <template v-if="store.viewMode === '3d'">
          <span class="dock-divider"></span>
          <button
            type="button"
            class="status-btn"
            :class="{ active: store.autoRotate }"
            title="Toggle 3D orbit (Space)"
            @click="store.autoRotate = !store.autoRotate"
          >
            Orbit
          </button>
        </template>

        <span class="dock-divider"></span>

        <button
          v-if="store.viewMode !== 'cards'"
          type="button"
          class="status-btn"
          title="Replay layout"
          @click="replayGraph"
        >
          <el-icon><VideoPlay /></el-icon>
        </button>
        <button type="button" class="status-btn" title="Fit graph to viewport (F)" @click="fitView">
          <el-icon><Aim /></el-icon>
          <span>Fit</span>
        </button>
        <button
          type="button"
          class="status-btn"
          :class="{ active: store.showSettings }"
          title="Open Graph Settings & Display"
          @click="store.showSettings = !store.showSettings"
        >
          <el-icon><Operation /></el-icon>
          <span>Display</span>
        </button>
      </div>
    </footer>
  </div>
</template>
