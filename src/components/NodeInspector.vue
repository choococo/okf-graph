<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Close, Connection, DocumentChecked } from "@element-plus/icons-vue";
import { marked } from "marked";
import type { NodeDetail } from "@/types/graph";

const props = defineProps<{
  detail: NodeDetail;
  saving: boolean;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "navigate", nodeId: string): void;
  (e: "save", content: string): void;
  (e: "impact", hops: number): void;
}>();

const activeTab = ref<"preview" | "edit">("preview");
const draft = ref(props.detail.content);

watch(
  () => props.detail,
  (next) => {
    draft.value = next.content;
  }
);

const renderedHtml = computed(() => {
  const stripped = props.detail.content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  const withLinks = stripped.replace(
    /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g,
    (_m, target: string, alias?: string) => {
      const label = alias || target;
      return `<a class="wiki-link" data-node="${target.trim()}">${label}</a>`;
    }
  );
  return marked.parse(withLinks, { async: false }) as string;
});

function handlePreviewClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (target?.classList.contains("wiki-link") && target.dataset.node) {
    e.preventDefault();
    emit("navigate", target.dataset.node);
  }
}

function handleEditorKeydown(e: KeyboardEvent): void {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if (!props.detail.readonly && !props.saving) {
      emit("save", draft.value);
    }
  }
}
</script>

<template>
  <aside class="inspector">
    <div class="inspector-header">
      <div class="inspector-title-wrap">
        <el-tag size="small" effect="plain">{{ detail.type }}</el-tag>
        <h2>{{ detail.title }}</h2>
        <div class="inspector-path">{{ detail.path }} ({{ detail.line_count }} lines)</div>
      </div>
      <el-button :icon="Close" circle size="small" @click="emit('close')" />
    </div>

    <div class="inspector-meta">
      <el-tag v-if="detail.group" size="small" type="info">group: {{ detail.group }}</el-tag>
      <el-tag v-if="detail.owner" size="small" type="info">owner: {{ detail.owner }}</el-tag>
      <el-tag v-if="detail.updated_at" size="small" type="info">{{ detail.updated_at }}</el-tag>
      <el-tag v-for="tag in detail.tags" :key="tag" size="small" type="success">#{{ tag }}</el-tag>
    </div>

    <div class="inspector-actions">
      <el-radio-group v-model="activeTab" size="small">
        <el-radio-button value="preview">Preview</el-radio-button>
        <el-radio-button value="edit">Edit</el-radio-button>
      </el-radio-group>

      <div class="action-group">
        <el-button size="small" :icon="Connection" @click="emit('impact', 1)">1-hop</el-button>
        <el-button size="small" @click="emit('impact', 2)">2-hop</el-button>
      </div>
    </div>

    <div class="inspector-body">
      <div
        v-if="activeTab === 'preview'"
        class="md-preview"
        @click="handlePreviewClick"
        v-html="renderedHtml"
      ></div>
      <div v-else class="editor-pane">
        <textarea
          v-model="draft"
          class="code-editor"
          :disabled="detail.readonly"
          spellcheck="false"
          @keydown="handleEditorKeydown"
        ></textarea>
        <div class="editor-footer">
          <span class="muted-text">
            {{ detail.readonly ? "Read-only mode" : "Press ⌘S / Ctrl+S to save" }}
          </span>
          <el-button
            type="primary"
            size="small"
            :icon="DocumentChecked"
            :loading="saving"
            :disabled="detail.readonly"
            @click="emit('save', draft)"
          >
            Save
          </el-button>
        </div>
      </div>
    </div>

    <div class="inspector-links">
      <div>
        <strong>Outbound ({{ detail.outbound.length }})</strong>
        <div class="chip-list">
          <el-button
            v-for="id in detail.outbound"
            :key="`out-${id}`"
            size="small"
            plain
            @click="emit('navigate', id)"
          >
            {{ id }}
          </el-button>
          <span v-if="!detail.outbound.length" class="muted-text">None</span>
        </div>
      </div>
      <div style="margin-top: 8px">
        <strong>Inbound ({{ detail.inbound.length }})</strong>
        <div class="chip-list">
          <el-button
            v-for="id in detail.inbound"
            :key="`in-${id}`"
            size="small"
            plain
            @click="emit('navigate', id)"
          >
            {{ id }}
          </el-button>
          <span v-if="!detail.inbound.length" class="muted-text">None</span>
        </div>
      </div>
    </div>
  </aside>
</template>
