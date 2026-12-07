<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { Search } from "@element-plus/icons-vue";
import type { GraphNode } from "@/types/graph";
import { colorForType, resolveDisplayLabel } from "@/utils/graphHelpers";

const props = defineProps<{
  open: boolean;
  nodes: GraphNode[];
  theme?: "dark" | "light";
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "select", nodeId: string): void;
}>();

const query = ref("");
const activeIndex = ref(0);
const inputRef = ref<HTMLInputElement | null>(null);

const results = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) {
    // Show highest-connectivity hub concepts by default (Obsidian Quick Switcher feel)
    return [...props.nodes].sort((a, b) => (b.val || 0) - (a.val || 0)).slice(0, 10);
  }
  return props.nodes
    .filter(
      (n) =>
        n.id.toLowerCase().includes(q) ||
        n.label.toLowerCase().includes(q) ||
        n.type.toLowerCase().includes(q) ||
        n.owner.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    )
    .sort((a, b) => {
      const aName = resolveDisplayLabel(a, "filename").toLowerCase();
      const bName = resolveDisplayLabel(b, "filename").toLowerCase();
      const aExact = aName.startsWith(q) ? 1 : 0;
      const bExact = bName.startsWith(q) ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return (b.val || 0) - (a.val || 0);
    })
    .slice(0, 12);
});

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      query.value = "";
      activeIndex.value = 0;
      await nextTick();
      inputRef.value?.focus();
    }
  }
);

watch(query, () => {
  activeIndex.value = 0;
});

function choose(node: GraphNode | undefined): void {
  if (!node) return;
  emit("select", node.id);
  emit("close");
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    e.preventDefault();
    emit("close");
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (results.value.length) {
      activeIndex.value = (activeIndex.value + 1) % results.value.length;
    }
    return;
  }
  if (e.key === "ArrowUp") {
    e.preventDefault();
    if (results.value.length) {
      activeIndex.value = (activeIndex.value - 1 + results.value.length) % results.value.length;
    }
    return;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    choose(results.value[activeIndex.value]);
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="cmd-fade">
      <div v-if="open" class="cmd-backdrop" @click.self="emit('close')">
        <div class="cmd-modal" role="dialog" aria-modal="true" aria-label="Quick Switcher">
          <div class="cmd-input-row">
            <el-icon class="cmd-search-icon"><Search /></el-icon>
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              class="cmd-input"
              placeholder="Search concepts, tags, or owners"
              @keydown="handleKeydown"
            />
            <kbd class="kbd-hint">Esc</kbd>
          </div>

          <div class="cmd-list">
            <div v-if="!results.length" class="cmd-empty">No matching concepts</div>
            <button
              v-for="(node, idx) in results"
              :key="node.id"
              type="button"
              class="cmd-item"
              :class="{ active: idx === activeIndex }"
              @mouseenter="activeIndex = idx"
              @click="choose(node)"
            >
              <span class="cmd-item-left">
                <span
                  class="cmd-dot"
                  :style="{ background: colorForType(node.type, props.theme ?? 'dark') }"
                ></span>
                <span class="cmd-title">{{ node.label }}</span>
                <span class="cmd-path">{{ node.id }}</span>
              </span>
              <span class="cmd-type">{{ node.type }}</span>
            </button>
          </div>

          <div class="cmd-footer">
            <span><kbd class="kbd-hint">↑↓</kbd> Navigate</span>
            <span><kbd class="kbd-hint">↵</kbd> Open</span>
            <span><kbd class="kbd-hint">L</kbd> Local Graph</span>
            <span><kbd class="kbd-hint">F</kbd> Fit</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
