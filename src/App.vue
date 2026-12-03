<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  DataAnalysis,
  Document,
  Moon,
  Search,
  Sunny,
  Upload,
  Warning,
} from "@element-plus/icons-vue";
import { useGraphStore } from "@/stores/graphStore";
import type { GraphExport } from "@/types/graph";

const store = useGraphStore();
const route = useRoute();
const router = useRouter();

const searchText = ref("");
const fileInputRef = ref<HTMLInputElement | null>(null);

interface SearchSuggestion {
  value: string;
  id: string;
  type: string;
}

function querySearch(queryString: string, cb: (results: SearchSuggestion[]) => void): void {
  const q = queryString.trim().toLowerCase();
  const nodes = store.rawGraph?.nodes ?? [];
  const matches = nodes
    .filter(
      (n) =>
        !q ||
        n.id.toLowerCase().includes(q) ||
        n.label.toLowerCase().includes(q) ||
        n.owner.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    )
    .slice(0, 12)
    .map((n) => ({ value: n.label, id: n.id, type: n.type }));
  cb(matches);
}

function handleSearchSelect(item: Record<string, unknown>): void {
  const id = String(item.id || "");
  searchText.value = "";
  if (!id) return;
  void router.push({ path: "/", query: { node: id } });
}

function triggerImport(): void {
  fileInputRef.value?.click();
}

async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text()) as GraphExport;
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.links)) {
      throw new Error("Invalid OKF Graph JSON (missing nodes/links)");
    }
    store.importGraphJson(parsed);
    await router.push("/");
    ElMessage.success(`Imported ${parsed.nodes.length} nodes from ${file.name}`);
  } catch (err) {
    ElMessage.error(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    input.value = "";
  }
}

onMounted(async () => {
  store.applyTheme(store.theme);
  await store.initGraph();
});
</script>

<template>
  <div class="studio-shell">
    <header class="topbar">
      <div class="brand" @click="router.push('/')">
        <svg class="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <line
            x1="6"
            y1="7"
            x2="18"
            y2="7"
            stroke="currentColor"
            stroke-width="1.6"
            opacity="0.5"
          />
          <line
            x1="6"
            y1="7"
            x2="12"
            y2="17"
            stroke="currentColor"
            stroke-width="1.6"
            opacity="0.5"
          />
          <line
            x1="18"
            y1="7"
            x2="12"
            y2="17"
            stroke="currentColor"
            stroke-width="1.6"
            opacity="0.5"
          />
          <circle cx="6" cy="7" r="2.7" fill="currentColor" />
          <circle cx="18" cy="7" r="2.7" fill="currentColor" opacity="0.75" />
          <circle cx="12" cy="17" r="2.7" fill="currentColor" opacity="0.9" />
        </svg>
        <span class="brand-title">OKF Graph</span>
        <nav class="nav-links">
          <el-button
            :type="route.path === '/' ? 'primary' : 'default'"
            :plain="route.path !== '/'"
            size="small"
            :icon="DataAnalysis"
            @click.stop="router.push('/')"
          >
            Graph
          </el-button>
          <el-button
            :type="route.path === '/lint' ? 'primary' : 'default'"
            :plain="route.path !== '/lint'"
            size="small"
            :icon="Warning"
            @click.stop="router.push('/lint')"
          >
            Lint ({{ store.lintTotal }})
          </el-button>
          <el-button
            :type="route.path === '/schema' ? 'primary' : 'default'"
            :plain="route.path !== '/schema'"
            size="small"
            :icon="Document"
            @click.stop="router.push('/schema')"
          >
            Schema
          </el-button>
        </nav>
      </div>

      <div class="toolbar-center">
        <el-autocomplete
          v-model="searchText"
          :fetch-suggestions="querySearch"
          placeholder="Search nodes by title, id, tag, owner..."
          size="small"
          clearable
          style="width: 300px"
          @select="handleSearchSelect"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
          <template #default="{ item }">
            <div class="ac-row">
              <span>{{ item.value }}</span>
              <span class="ac-id">{{ item.id }}</span>
            </div>
          </template>
        </el-autocomplete>

        <el-radio-group v-model="store.viewMode" size="small">
          <el-radio-button value="2d">2D</el-radio-button>
          <el-radio-button value="3d">3D</el-radio-button>
        </el-radio-group>
      </div>

      <div class="toolbar-right">
        <input ref="fileInputRef" type="file" accept=".json" hidden @change="handleFileChange" />
        <el-button size="small" :icon="Upload" @click="triggerImport">Import JSON</el-button>
        <el-button
          size="small"
          circle
          :icon="store.theme === 'dark' ? Sunny : Moon"
          @click="store.toggleTheme"
        />
      </div>
    </header>

    <main class="view-host">
      <router-view />
    </main>
  </div>
</template>
