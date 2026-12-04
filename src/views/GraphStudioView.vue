<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import { Aim, Refresh } from "@element-plus/icons-vue";
import GraphCanvas from "@/components/GraphCanvas.vue";
import NodeInspector from "@/components/NodeInspector.vue";
import { useGraphStore } from "@/stores/graphStore";
import { colorForType } from "@/utils/graphHelpers";

const store = useGraphStore();
const route = useRoute();
const canvasRef = ref<InstanceType<typeof GraphCanvas> | null>(null);

async function handleSelectNode(nodeId: string): Promise<void> {
  try {
    await store.selectNode(nodeId);
    canvasRef.value?.focusNode(nodeId);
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

watch(
  () => route.query.node,
  (nodeParam) => {
    if (typeof nodeParam === "string" && nodeParam) {
      void handleSelectNode(nodeParam);
    }
  }
);

onMounted(() => {
  const nodeParam = route.query.node;
  if (typeof nodeParam === "string" && nodeParam) {
    window.setTimeout(() => void handleSelectNode(nodeParam), 250);
  }
});
</script>

<template>
  <div class="workspace">
    <aside class="left-rail">
      <div class="left-rail-scroll">
        <div class="panel-section">
          <div class="section-title">
            <span>Overview</span>
            <el-tag size="small" :type="store.sourceMode === 'api' ? 'success' : 'info'">
              {{ store.sourceMode.toUpperCase() }}
            </el-tag>
          </div>
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-val">{{ store.rawGraph?.stats.node_count ?? 0 }}</div>
              <div class="stat-lbl">Nodes</div>
            </div>
            <div class="stat-card">
              <div class="stat-val">{{ store.rawGraph?.stats.edge_count ?? 0 }}</div>
              <div class="stat-lbl">Edges</div>
            </div>
            <div class="stat-card">
              <div class="stat-val">{{ store.rawGraph?.stats.orphan_count ?? 0 }}</div>
              <div class="stat-lbl">Orphans</div>
            </div>
            <div class="stat-card">
              <div class="stat-val">{{ store.rawGraph?.stats.broken_link_count ?? 0 }}</div>
              <div class="stat-lbl">Broken</div>
            </div>
          </div>
        </div>

        <div class="panel-section">
          <div class="section-title">Display</div>
          <div class="checkbox-col" style="gap: 8px">
            <el-radio-group v-model="store.labelMode" size="small" style="width: 100%">
              <el-radio-button value="filename" style="flex: 1">Filename</el-radio-button>
              <el-radio-button value="title" style="flex: 1">Title</el-radio-button>
            </el-radio-group>
            <el-checkbox v-model="store.showHierarchy">Hierarchy Edges</el-checkbox>
          </div>
        </div>

        <div v-if="store.sourceMode === 'api'" class="panel-section">
          <div class="section-title">Visibility</div>
          <div class="checkbox-col">
            <el-checkbox v-model="store.includeSources" @change="store.refreshFromApi">
              Include Sources
            </el-checkbox>
            <el-checkbox v-model="store.includeJournals" @change="store.refreshFromApi">
              Include Journals
            </el-checkbox>
          </div>
        </div>

        <div class="panel-section">
          <div class="section-title">
            <span>Node Types</span>
            <el-button
              v-if="store.hiddenTypes.size"
              link
              type="primary"
              size="small"
              @click="store.resetFilters"
            >
              Reset
            </el-button>
          </div>
          <div class="legend-list">
            <div
              v-for="[type, count] in store.typeCounts"
              :key="type"
              class="legend-item"
              :class="{ dimmed: store.hiddenTypes.has(type) }"
              @click="store.toggleType(type)"
            >
              <span class="legend-left">
                <span class="legend-swatch" :style="{ background: colorForType(type) }"></span>
                <span>{{ type }}</span>
              </span>
              <span class="muted-text">{{ count }}</span>
            </div>
          </div>
        </div>

        <div v-if="store.impactTargetId" class="panel-section">
          <div class="section-title">
            <span>Blast Radius</span>
            <el-button link type="danger" size="small" @click="store.clearImpact">Clear</el-button>
          </div>
          <p class="impact-summary">{{ store.impactSummary }}</p>
          <div class="chip-list">
            <el-button
              v-for="item in store.impactItems"
              :key="item.id"
              size="small"
              plain
              @click="handleSelectNode(item.id)"
            >
              {{ item.id }} ({{ item.hop }}h)
            </el-button>
          </div>
        </div>
      </div>

      <div class="panel-footer">
        <el-button size="small" :icon="Aim" style="width: 100%" @click="fitView">
          Fit Camera
        </el-button>
        <div class="preset-row">
          <el-button size="small" style="flex: 1" @click="store.loadPreset('enterprise')">
            Enterprise
          </el-button>
          <el-button
            size="small"
            :icon="Refresh"
            style="flex: 1"
            @click="store.loadPreset('personal')"
          >
            Personal
          </el-button>
        </div>
      </div>
    </aside>

    <GraphCanvas
      ref="canvasRef"
      :nodes="store.filteredGraph.nodes"
      :links="store.filteredGraph.links"
      :mode="store.viewMode"
      :theme="store.theme"
      :label-mode="store.labelMode"
      :selected-node-id="store.selectedNodeId"
      :impact-target-id="store.impactTargetId"
      :impact-hops-map="store.impactHopsMap"
      @select-node="handleSelectNode"
    />

    <NodeInspector
      v-if="store.activeDetail"
      :detail="store.activeDetail"
      :saving="store.saving"
      @close="store.clearSelection"
      @navigate="handleSelectNode"
      @save="handleSaveNode"
      @impact="handleImpact"
    />
  </div>
</template>
