<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { Expand, Fold, Moon, Search, Sunny, Upload } from "@element-plus/icons-vue";
import CommandPalette from "@/components/CommandPalette.vue";
import { useGraphStore } from "@/stores/graphStore";
import type { GraphExport } from "@/types/graph";

const store = useGraphStore();
const route = useRoute();
const router = useRouter();

const paletteOpen = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

function handlePaletteSelect(nodeId: string): void {
  if (!nodeId) return;
  void router.push({ path: "/", query: { node: nodeId } });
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

function handleGlobalKeydown(e: KeyboardEvent): void {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    paletteOpen.value = !paletteOpen.value;
  } else if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
    e.preventDefault();
    store.showSidebar = !store.showSidebar;
  }
}

onMounted(async () => {
  window.addEventListener("keydown", handleGlobalKeydown);
  store.applyTheme(store.theme);
  await store.initGraph();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleGlobalKeydown);
});
</script>

<template>
  <div class="studio-shell">
    <header class="topbar">
      <div class="topbar-left">
        <button
          v-if="route.path === '/'"
          type="button"
          class="icon-btn compact"
          :class="{ 'is-active': store.showSidebar }"
          title="Toggle Vault Explorer (⌘\)"
          @click="store.showSidebar = !store.showSidebar"
        >
          <el-icon><Fold v-if="store.showSidebar" /><Expand v-else /></el-icon>
        </button>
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
            <circle cx="6" cy="7" r="2.6" fill="currentColor" />
            <circle cx="18" cy="7" r="2.6" fill="currentColor" opacity="0.72" />
            <circle cx="12" cy="17" r="2.6" fill="currentColor" opacity="0.9" />
          </svg>
          <span class="brand-title">OKF Graph</span>
        </div>
        <span class="topbar-sep"></span>
        <nav class="nav-pills">
          <button
            type="button"
            class="nav-pill"
            :class="{ active: route.path === '/' }"
            @click.stop="router.push('/')"
          >
            Graph
          </button>
          <button
            type="button"
            class="nav-pill"
            :class="{ active: route.path === '/lint' }"
            @click.stop="router.push('/lint')"
          >
            Lint
            <span v-if="store.lintTotal > 0" class="pill-badge">{{ store.lintTotal }}</span>
          </button>
          <button
            type="button"
            class="nav-pill"
            :class="{ active: route.path === '/schema' }"
            @click.stop="router.push('/schema')"
          >
            Schema
          </button>
        </nav>
      </div>

      <div class="toolbar-center">
        <button
          type="button"
          class="search-trigger"
          title="Search (⌘K)"
          @click="paletteOpen = true"
        >
          <el-icon><Search /></el-icon>
          <span class="search-trigger-text">Search</span>
          <kbd class="kbd-hint">⌘K</kbd>
        </button>
      </div>

      <div class="toolbar-right">
        <input ref="fileInputRef" type="file" accept=".json" hidden @change="handleFileChange" />
        <button type="button" class="ghost-btn" @click="triggerImport">
          <el-icon><Upload /></el-icon>
          <span>Import JSON</span>
        </button>
        <button
          type="button"
          class="icon-btn"
          :title="store.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'"
          @click="store.toggleTheme"
        >
          <el-icon><Sunny v-if="store.theme === 'dark'" /><Moon v-else /></el-icon>
        </button>
      </div>
    </header>

    <main class="view-host">
      <router-view />
    </main>

    <CommandPalette
      :open="paletteOpen"
      :nodes="store.rawGraph?.nodes ?? []"
      :theme="store.theme"
      @close="paletteOpen = false"
      @select="handlePaletteSelect"
    />
  </div>
</template>
