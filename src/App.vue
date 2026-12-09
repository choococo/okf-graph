<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { Expand, Fold, Moon, Search, Sunny, Upload } from "@element-plus/icons-vue";
import CommandPalette from "@/components/CommandPalette.vue";
import { setRuntimeApiBase } from "@/services/api";
import { useGraphStore } from "@/stores/graphStore";
import type { GraphExport } from "@/types/graph";
import {
  emitEmbedEvent,
  isValidEmbedCommand,
  OKF_GRAPH_PROTOCOL_VERSION,
  parseEmbedOptions,
} from "@/utils/embedBridge";

const store = useGraphStore();
const route = useRoute();
const router = useRouter();

const paletteOpen = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

function handlePaletteSelect(nodeId: string): void {
  if (!nodeId) return;
  void router.push({ path: "/", query: { ...route.query, node: nodeId } });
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

async function handleEmbedMessage(event: MessageEvent): Promise<void> {
  if (!isValidEmbedCommand(event.data)) return;
  const cmd = event.data;
  switch (cmd.type) {
    case "okf-graph:load-graph":
      store.importGraphJson(cmd.graph);
      break;
    case "okf-graph:select-node":
      if (cmd.nodeId) {
        await store.selectNode(cmd.nodeId);
        void router.replace({ path: "/", query: { ...route.query, node: cmd.nodeId } });
      } else {
        store.clearSelection();
      }
      break;
    case "okf-graph:set-theme":
      store.applyTheme(cmd.theme);
      break;
    case "okf-graph:set-mode":
      store.viewMode = cmd.mode;
      break;
    case "okf-graph:run-impact":
      if (cmd.nodeId) {
        await store.selectNode(cmd.nodeId);
      }
      await store.runImpact(cmd.hops ?? 2);
      break;
    case "okf-graph:set-sidebar":
      store.showSidebar = cmd.open;
      break;
    case "okf-graph:set-api-base":
      await store.connectApi(cmd.apiBase);
      break;
  }
}

onMounted(async () => {
  window.addEventListener("keydown", handleGlobalKeydown);
  window.addEventListener("message", handleEmbedMessage);

  const opts = parseEmbedOptions(window.location.search, window.location.hash);
  store.embedMode = opts.embed;
  store.embedTargetOrigin = opts.targetOrigin;
  if (opts.embed && opts.sidebar === undefined) {
    store.showSidebar = false;
  } else if (opts.sidebar !== undefined) {
    store.showSidebar = opts.sidebar;
  }
  if (opts.mode) {
    store.viewMode = opts.mode;
  }
  if (opts.apiBase) {
    setRuntimeApiBase(opts.apiBase);
  }

  store.applyTheme(opts.theme ?? store.theme);
  await store.initGraph(opts.preset ?? "enterprise");

  if (opts.node) {
    await store.selectNode(opts.node).catch(() => undefined);
  }

  emitEmbedEvent(
    {
      type: "okf-graph:ready",
      version: OKF_GRAPH_PROTOCOL_VERSION,
      embed: store.embedMode,
      sourceMode: store.sourceMode,
      nodeCount: store.rawGraph?.nodes.length ?? 0,
      edgeCount: store.rawGraph?.links.length ?? 0,
    },
    store.embedTargetOrigin
  );
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleGlobalKeydown);
  window.removeEventListener("message", handleEmbedMessage);
});
</script>

<template>
  <div class="studio-shell" :class="{ 'is-embed': store.embedMode }">
    <header v-if="!store.embedMode" class="topbar">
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
