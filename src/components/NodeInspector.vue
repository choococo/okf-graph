<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Close,
  Connection,
  CopyDocument,
  DocumentChecked,
  Share,
} from "@element-plus/icons-vue";
import { marked } from "marked";
import type { EdgeSummary, GraphNode, NodeDetail } from "@/types/graph";
import { colorForType, resolveDisplayLabel } from "@/utils/graphHelpers";
import { escapeHtmlAttr, sanitizeHtml } from "@/utils/sanitizeHtml";

const props = defineProps<{
  detail: NodeDetail;
  saving: boolean;
  theme?: "dark" | "light";
  hasImpact?: boolean;
  activeImpactHops?: number | null;
  impactStrongOnly?: boolean;
  isLocalRoot?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  allNodes?: GraphNode[];
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "navigate", nodeId: string): void;
  (e: "hover-node", nodeId: string | null): void;
  (e: "save", content: string): void;
  (e: "impact", hops: number): void;
  (e: "toggle-impact-strong"): void;
  (e: "clear-impact"): void;
  (e: "toggle-local"): void;
  (e: "back"): void;
  (e: "forward"): void;
}>();

const activeTab = ref<"preview" | "edit">("preview");
const propsExpanded = ref(true);
const linksTab = ref<"inbound" | "outbound">("inbound");
const draft = ref(props.detail.content);

watch(
  () => props.detail,
  (next) => {
    draft.value = next.content;
    if (next.inbound.length === 0 && next.outbound.length > 0) {
      linksTab.value = "outbound";
    } else if (next.outbound.length === 0 && next.inbound.length > 0) {
      linksTab.value = "inbound";
    }
  }
);

const nodeMap = computed(() => new Map((props.allNodes ?? []).map((n) => [n.id, n])));

const inboundEntries = computed<EdgeSummary[]>(() => {
  if (props.detail.inbound_edges && props.detail.inbound_edges.length) {
    return props.detail.inbound_edges;
  }
  return props.detail.inbound.map((id) => ({ id, relation: "link" }));
});

const outboundEntries = computed<EdgeSummary[]>(() => {
  if (props.detail.outbound_edges && props.detail.outbound_edges.length) {
    return props.detail.outbound_edges;
  }
  return props.detail.outbound.map((id) => ({ id, relation: "link" }));
});

const breadcrumbParts = computed(() => {
  const parts = props.detail.id.split("/").filter(Boolean);
  return parts.length ? parts : [props.detail.id];
});

const renderedHtml = computed(() => {
  let stripped = props.detail.content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trimStart();
  // Avoid repeating an H1 that already appears as the sheet header title
  const h1Match = stripped.match(/^#\s+([^\r\n]+)\r?\n*/);
  if (h1Match && h1Match[1].trim().toLowerCase() === props.detail.title.trim().toLowerCase()) {
    stripped = stripped.slice(h1Match[0].length);
  }
  const withLinks = stripped.replace(
    /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g,
    (_m, target: string, alias?: string) => {
      const clean = escapeHtmlAttr(target.trim());
      const label = escapeHtmlAttr((alias || target).trim());
      return `<a class="wiki-link" data-node="${clean}">${label}</a>`;
    }
  );
  return sanitizeHtml(marked.parse(withLinks, { async: false }) as string);
});

function nodeMeta(id: string): { label: string; type: string } {
  const found = nodeMap.value.get(id);
  if (found) {
    return { label: found.label || resolveDisplayLabel(found, "filename"), type: found.type };
  }
  return { label: id.split("/").pop() || id, type: "concept" };
}

function handlePreviewClick(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (target?.classList.contains("wiki-link") && target.dataset.node) {
    e.preventDefault();
    emit("hover-node", null);
    emit("navigate", target.dataset.node);
  }
}

function handlePreviewMouseOver(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (target?.classList.contains("wiki-link") && target.dataset.node) {
    emit("hover-node", target.dataset.node);
  }
}

function handlePreviewMouseOut(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (target?.classList.contains("wiki-link")) {
    emit("hover-node", null);
  }
}

async function copyWikiLink(): Promise<void> {
  try {
    await navigator.clipboard.writeText(`[[${props.detail.id}]]`);
    ElMessage.success(`Copied [[${props.detail.id}]]`);
  } catch {
    ElMessage.info(`[[${props.detail.id}]]`);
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
    <!-- Obsidian-style top navigation & action bar -->
    <div class="inspector-nav">
      <div class="inspector-nav-left">
        <button
          type="button"
          class="icon-btn compact"
          :disabled="!canGoBack"
          title="Navigate back"
          @click="emit('back')"
        >
          <el-icon><ArrowLeft /></el-icon>
        </button>
        <button
          type="button"
          class="icon-btn compact"
          :disabled="!canGoForward"
          title="Navigate forward"
          @click="emit('forward')"
        >
          <el-icon><ArrowRight /></el-icon>
        </button>
        <div class="inspector-breadcrumb" :title="detail.path">
          <template v-for="(part, idx) in breadcrumbParts" :key="`${part}-${idx}`">
            <span v-if="idx > 0" class="crumb-sep">/</span>
            <span :class="{ 'crumb-leaf': idx === breadcrumbParts.length - 1 }">{{ part }}</span>
          </template>
        </div>
      </div>

      <div class="inspector-nav-right">
        <button
          type="button"
          class="icon-btn compact"
          :class="{ 'is-active': isLocalRoot }"
          title="Toggle Local Graph (L)"
          @click="emit('toggle-local')"
        >
          <el-icon><Share /></el-icon>
        </button>
        <button
          type="button"
          class="icon-btn compact"
          title="Copy [[wiki-link]]"
          @click="copyWikiLink"
        >
          <el-icon><CopyDocument /></el-icon>
        </button>
        <button
          type="button"
          class="icon-btn compact"
          title="Close inspector (Esc)"
          @click="emit('close')"
        >
          <el-icon><Close /></el-icon>
        </button>
      </div>
    </div>

    <div class="inspector-header">
      <div class="inspector-title-wrap">
        <div class="inspector-title-meta">
          <span class="type-pill">
            <span
              class="type-pill-dot"
              :style="{ background: colorForType(detail.type, props.theme ?? 'dark') }"
            ></span>
            <span>{{ detail.type }}</span>
          </span>
          <span class="inspector-lines">{{ detail.line_count }} lines</span>
        </div>
        <h2>{{ detail.title }}</h2>
      </div>
    </div>

    <!-- Collapsible Obsidian Properties block -->
    <div class="props-block">
      <button type="button" class="props-toggle" @click="propsExpanded = !propsExpanded">
        <el-icon><ArrowDown v-if="propsExpanded" /><ArrowRight v-else /></el-icon>
        <span>Properties</span>
      </button>
      <div v-if="propsExpanded" class="props-grid">
        <div v-if="detail.group" class="prop-row">
          <span class="prop-key">group</span>
          <span class="prop-val mono">{{ detail.group }}</span>
        </div>
        <div v-if="detail.owner" class="prop-row">
          <span class="prop-key">owner</span>
          <span class="prop-val">{{ detail.owner }}</span>
        </div>
        <div v-if="detail.updated_at" class="prop-row">
          <span class="prop-key">updated</span>
          <span class="prop-val mono">{{ detail.updated_at }}</span>
        </div>
        <div v-if="detail.importance" class="prop-row">
          <span class="prop-key">importance</span>
          <span class="prop-val">
            <span class="mm-meta-pill" :class="`tone-${detail.importance}`">{{
              detail.importance
            }}</span>
          </span>
        </div>
        <div v-if="detail.confidence" class="prop-row">
          <span class="prop-key">confidence</span>
          <span class="prop-val">
            <span class="mm-meta-pill" :class="`tone-${detail.confidence}`">{{
              detail.confidence
            }}</span>
          </span>
        </div>
        <div v-if="detail.evidence_count" class="prop-row">
          <span class="prop-key">evidence</span>
          <span class="prop-val mono">{{ detail.evidence_count }} source(s)</span>
        </div>
        <div v-if="detail.trust" class="prop-row">
          <span class="prop-key">trust</span>
          <span class="prop-val mono">{{ detail.trust }}</span>
        </div>
        <div v-if="detail.pending_proposals && detail.pending_proposals > 0" class="prop-row">
          <span class="prop-key">conflicts</span>
          <span class="prop-val">
            <span class="mm-meta-pill tone-conflict"
              >{{ detail.pending_proposals }} pending review</span
            >
          </span>
        </div>
        <div v-if="detail.code_refs && detail.code_refs.length" class="prop-row">
          <span class="prop-key">code_refs</span>
          <span class="prop-tags">
            <span v-for="refPath in detail.code_refs" :key="refPath" class="tag-token mono">{{
              refPath
            }}</span>
          </span>
        </div>
        <div v-if="detail.tags.length" class="prop-row">
          <span class="prop-key">tags</span>
          <span class="prop-tags">
            <span v-for="tag in detail.tags" :key="tag" class="tag-token">#{{ tag }}</span>
          </span>
        </div>
      </div>
    </div>

    <div class="inspector-actions">
      <div class="seg-group">
        <button
          type="button"
          class="seg-btn"
          :class="{ active: activeTab === 'preview' }"
          @click="activeTab = 'preview'"
        >
          Preview
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: activeTab === 'edit' }"
          @click="activeTab = 'edit'"
        >
          Edit
        </button>
      </div>

      <div class="action-group">
        <button
          type="button"
          class="ghost-btn compact"
          :class="{ active: hasImpact && activeImpactHops === 1 }"
          title="Trace 1-hop downstream blast radius"
          @click="emit('impact', 1)"
        >
          <el-icon><Connection /></el-icon>
          <span>1-hop</span>
        </button>
        <button
          type="button"
          class="ghost-btn compact"
          :class="{ active: hasImpact && activeImpactHops === 2 }"
          title="Trace 2-hop downstream blast radius"
          @click="emit('impact', 2)"
        >
          2-hop
        </button>
        <button
          type="button"
          class="ghost-btn compact"
          :class="{ active: Boolean(impactStrongOnly) }"
          title="Only trace strong OKF v0.4 contract edges (depends_on, constrains, supersedes, conflicts_with)"
          @click="emit('toggle-impact-strong')"
        >
          Strong
        </button>
        <button
          v-if="hasImpact"
          type="button"
          class="ghost-btn compact danger"
          @click="emit('clear-impact')"
        >
          Clear
        </button>
      </div>
    </div>

    <div class="inspector-body">
      <div
        v-if="activeTab === 'preview'"
        class="md-preview"
        @click="handlePreviewClick"
        @mouseover="handlePreviewMouseOver"
        @mouseout="handlePreviewMouseOut"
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
          <button
            type="button"
            class="primary-btn compact"
            :disabled="detail.readonly || saving"
            @click="emit('save', draft)"
          >
            <el-icon><DocumentChecked /></el-icon>
            <span>{{ saving ? "Saving" : "Save" }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Obsidian-style Linked Mentions & Outgoing Links with live canvas hover highlight -->
    <div class="inspector-links">
      <div class="links-tabs">
        <button
          type="button"
          class="links-tab"
          :class="{ active: linksTab === 'inbound' }"
          @click="linksTab = 'inbound'"
        >
          Backlinks <span class="links-count">{{ detail.inbound.length }}</span>
        </button>
        <button
          type="button"
          class="links-tab"
          :class="{ active: linksTab === 'outbound' }"
          @click="linksTab = 'outbound'"
        >
          Outgoing <span class="links-count">{{ detail.outbound.length }}</span>
        </button>
      </div>

      <div class="links-list">
        <template v-if="linksTab === 'inbound'">
          <button
            v-for="(edge, idx) in inboundEntries"
            :key="`in-${edge.id}-${edge.semantic || idx}`"
            type="button"
            class="link-row"
            :class="{ 'has-meta': Boolean(edge.semantic || edge.when || edge.why) }"
            @mouseenter="emit('hover-node', edge.id)"
            @mouseleave="emit('hover-node', null)"
            @click="
              emit('hover-node', null);
              emit('navigate', edge.id);
            "
          >
            <span class="link-row-top">
              <span class="link-row-left">
                <span
                  class="legend-swatch"
                  :style="{
                    background: colorForType(nodeMeta(edge.id).type, props.theme ?? 'dark'),
                  }"
                ></span>
                <span class="link-row-name">{{ nodeMeta(edge.id).label }}</span>
                <span
                  v-if="edge.semantic && edge.semantic !== 'related'"
                  class="sem-badge"
                  :class="`sem-${edge.semantic}`"
                  >{{ edge.semantic }}</span
                >
              </span>
              <span class="link-row-id">{{ edge.id }}</span>
            </span>
            <span v-if="edge.when || edge.why" class="link-row-meta">
              <span v-if="edge.when" class="link-meta-chip"
                ><strong>when:</strong> {{ edge.when }}</span
              >
              <span v-if="edge.why" class="link-meta-chip"
                ><strong>why:</strong> {{ edge.why }}</span
              >
            </span>
          </button>
          <div v-if="!inboundEntries.length" class="links-empty">No linked mentions yet</div>
        </template>

        <template v-else>
          <button
            v-for="(edge, idx) in outboundEntries"
            :key="`out-${edge.id}-${edge.semantic || idx}`"
            type="button"
            class="link-row"
            :class="{ 'has-meta': Boolean(edge.semantic || edge.when || edge.why) }"
            @mouseenter="emit('hover-node', edge.id)"
            @mouseleave="emit('hover-node', null)"
            @click="
              emit('hover-node', null);
              emit('navigate', edge.id);
            "
          >
            <span class="link-row-top">
              <span class="link-row-left">
                <span
                  class="legend-swatch"
                  :style="{
                    background: colorForType(nodeMeta(edge.id).type, props.theme ?? 'dark'),
                  }"
                ></span>
                <span class="link-row-name">{{ nodeMeta(edge.id).label }}</span>
                <span
                  v-if="edge.semantic && edge.semantic !== 'related'"
                  class="sem-badge"
                  :class="`sem-${edge.semantic}`"
                  >{{ edge.semantic }}</span
                >
              </span>
              <span class="link-row-id">{{ edge.id }}</span>
            </span>
            <span v-if="edge.when || edge.why" class="link-row-meta">
              <span v-if="edge.when" class="link-meta-chip"
                ><strong>when:</strong> {{ edge.when }}</span
              >
              <span v-if="edge.why" class="link-meta-chip"
                ><strong>why:</strong> {{ edge.why }}</span
              >
            </span>
          </button>
          <div v-if="!outboundEntries.length" class="links-empty">No outgoing links</div>
        </template>
      </div>
    </div>
  </aside>
</template>
