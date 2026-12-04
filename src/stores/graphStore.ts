import { computed, ref } from "vue";
import { defineStore } from "pinia";
import enterpriseSample from "../../examples/enterprise-brain.graph.json";
import personalSample from "../../examples/personal-coding-memory.graph.json";
import { computeLocalImpact, DEMO_GRAPH, DEMO_LINT, DEMO_MARKDOWN } from "@/data/demoBrain";
import {
  fetchGraphApi,
  fetchImpactApi,
  fetchLintApi,
  fetchNodeApi,
  updateNodeApi,
} from "@/services/api";
import type {
  DataSourceMode,
  GraphEdge,
  GraphExport,
  GraphNode,
  ImpactItem,
  LintReport,
  NodeDetail,
} from "@/types/graph";
import { endpointId, type LabelMode } from "@/utils/graphHelpers";

export const useGraphStore = defineStore("okf-graph", () => {
  const rawGraph = ref<GraphExport | null>(null);
  const sourceMode = ref<DataSourceMode>("demo");
  const viewMode = ref<"2d" | "3d">("2d");
  const theme = ref<"dark" | "light">("dark");
  const labelMode = ref<LabelMode>("filename");
  const showHierarchy = ref(true);

  const includeSources = ref(false);
  const includeJournals = ref(false);
  const hiddenTypes = ref<Set<string>>(new Set());

  const selectedNodeId = ref<string | null>(null);
  const activeDetail = ref<NodeDetail | null>(null);
  const saving = ref(false);

  const impactTargetId = ref<string | null>(null);
  const impactHopsMap = ref<Map<string, number>>(new Map());
  const impactItems = ref<ImpactItem[]>([]);
  const impactSummary = ref("");

  const lintReport = ref<LintReport | null>(null);
  const demoDrafts = ref<Record<string, string>>({ ...DEMO_MARKDOWN });

  const filteredGraph = computed<{ nodes: GraphNode[]; links: GraphEdge[] }>(() => {
    if (!rawGraph.value) return { nodes: [], links: [] };
    const nodes = rawGraph.value.nodes.filter((n) => !hiddenTypes.value.has(n.type));
    const visibleIds = new Set(nodes.map((n) => n.id));
    const links = rawGraph.value.links.filter(
      (l) =>
        (showHierarchy.value || l.relation !== "hierarchy") &&
        visibleIds.has(endpointId(l.source)) &&
        visibleIds.has(endpointId(l.target))
    );
    return { nodes, links };
  });

  const typeCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const n of rawGraph.value?.nodes ?? []) {
      counts.set(n.type, (counts.get(n.type) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  });

  const lintTotal = computed(() =>
    lintReport.value ? lintReport.value.error_count + lintReport.value.warning_count : 0
  );

  function applyTheme(next: "dark" | "light"): void {
    theme.value = next;
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.setAttribute("data-theme", next);
  }

  function toggleTheme(): void {
    applyTheme(theme.value === "dark" ? "light" : "dark");
  }

  function toggleType(type: string): void {
    const next = new Set(hiddenTypes.value);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    hiddenTypes.value = next;
  }

  function resetFilters(): void {
    hiddenTypes.value = new Set();
  }

  function clearImpact(): void {
    impactTargetId.value = null;
    impactHopsMap.value = new Map();
    impactItems.value = [];
    impactSummary.value = "";
  }

  function clearSelection(): void {
    selectedNodeId.value = null;
    activeDetail.value = null;
  }

  async function initGraph(): Promise<DataSourceMode> {
    const apiBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim();
    if (apiBase) {
      try {
        rawGraph.value = await fetchGraphApi(includeSources.value, includeJournals.value);
        sourceMode.value = "api";
        lintReport.value = await fetchLintApi().catch(() => null);
        return "api";
      } catch {
        // Fall through to bundled demo dataset
      }
    }
    rawGraph.value = structuredClone(enterpriseSample as unknown as GraphExport);
    sourceMode.value = "demo";
    lintReport.value = {
      root: rawGraph.value.root,
      files_checked: rawGraph.value.stats.node_count,
      error_count: 0,
      warning_count: 1,
      errors: [],
      warnings: DEMO_LINT.warnings,
    };
    return "demo";
  }

  async function refreshFromApi(): Promise<void> {
    if (sourceMode.value !== "api") return;
    rawGraph.value = await fetchGraphApi(includeSources.value, includeJournals.value);
    lintReport.value = await fetchLintApi().catch(() => lintReport.value);
  }

  function loadPreset(preset: "sample" | "enterprise" | "personal"): void {
    if (preset === "enterprise") {
      rawGraph.value = structuredClone(enterpriseSample as unknown as GraphExport);
      sourceMode.value = "demo";
      lintReport.value = {
        root: rawGraph.value.root,
        files_checked: rawGraph.value.stats.node_count,
        error_count: 0,
        warning_count: 1,
        errors: [],
        warnings: DEMO_LINT.warnings,
      };
    } else if (preset === "personal") {
      rawGraph.value = structuredClone(personalSample as unknown as GraphExport);
      sourceMode.value = "demo";
      lintReport.value = {
        root: rawGraph.value.root,
        files_checked: rawGraph.value.stats.node_count,
        error_count: 0,
        warning_count: 0,
        errors: [],
        warnings: [],
      };
    } else {
      rawGraph.value = structuredClone(DEMO_GRAPH);
      lintReport.value = structuredClone(DEMO_LINT);
      sourceMode.value = "demo";
    }
    clearSelection();
    clearImpact();
  }

  function loadDemo(): void {
    loadPreset("enterprise");
  }

  function importGraphJson(parsed: GraphExport): void {
    rawGraph.value = parsed;
    sourceMode.value = "imported";
    lintReport.value = {
      root: parsed.root || "imported.json",
      files_checked: parsed.stats.node_count,
      error_count: parsed.stats.broken_link_count,
      warning_count: parsed.stats.orphan_count,
      errors: [],
      warnings: [],
    };
    clearSelection();
    clearImpact();
  }

  async function selectNode(nodeId: string): Promise<void> {
    selectedNodeId.value = nodeId;
    if (sourceMode.value === "api") {
      activeDetail.value = await fetchNodeApi(nodeId);
      return;
    }

    const node = rawGraph.value?.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const fallbackMd = [
      `---`,
      `type: ${node.type}`,
      `title: ${node.label}`,
      `owner: ${node.owner || "team"}`,
      `updated_at: ${node.updated_at || "2026-12-03"}`,
      `tags: [${node.tags.join(", ")}]`,
      `---`,
      `# ${node.label}`,
      ``,
      `Concept node \`${node.id}\` in group **${node.group}**.`,
      ``,
      `## Related Links`,
      ...(rawGraph.value?.links ?? [])
        .filter((l) => endpointId(l.source) === node.id)
        .map((l) => `- [[${endpointId(l.target)}]]`),
    ].join("\n");
    const content =
      sourceMode.value === "demo"
        ? (demoDrafts.value[node.id] ?? fallbackMd)
        : `# ${node.label}\n\n_Imported Graph JSON mode (read-only). Connect to an OKF API backend to edit Markdown live._`;

    activeDetail.value = {
      id: node.id,
      path: node.path,
      title: node.label,
      type: node.type,
      group: node.group,
      owner: node.owner,
      updated_at: node.updated_at,
      tags: node.tags,
      content,
      line_count: content.split("\n").length,
      inbound: (rawGraph.value?.links ?? [])
        .filter((l) => endpointId(l.target) === node.id)
        .map((l) => endpointId(l.source)),
      outbound: (rawGraph.value?.links ?? [])
        .filter((l) => endpointId(l.source) === node.id)
        .map((l) => endpointId(l.target)),
      readonly: sourceMode.value === "imported",
    };
  }

  async function saveActiveNode(content: string): Promise<{ errors: number; warnings: number }> {
    if (!activeDetail.value || activeDetail.value.readonly) {
      throw new Error("Node is read-only");
    }
    saving.value = true;
    try {
      if (sourceMode.value === "demo") {
        demoDrafts.value[activeDetail.value.id] = content;
        activeDetail.value = {
          ...activeDetail.value,
          content,
          line_count: content.split("\n").length,
        };
        return { errors: 0, warnings: 0 };
      }

      const result = await updateNodeApi(activeDetail.value.id, content);
      const id = activeDetail.value.id;
      await refreshFromApi();
      await selectNode(id);
      return { errors: result.lint_errors, warnings: result.lint_warnings };
    } finally {
      saving.value = false;
    }
  }

  async function runImpact(hops: number): Promise<void> {
    if (!selectedNodeId.value || !rawGraph.value) return;
    const report =
      sourceMode.value === "api"
        ? await fetchImpactApi(selectedNodeId.value, hops)
        : computeLocalImpact(rawGraph.value, selectedNodeId.value, hops);

    impactTargetId.value = report.target;
    impactHopsMap.value = new Map(report.impacted.map((i) => [i.id, i.hop]));
    impactItems.value = report.impacted;
    impactSummary.value = `"${report.target}" impacts ${report.impacted_count} downstream node(s) within ${report.hops}-hop.`;
  }

  return {
    rawGraph,
    sourceMode,
    viewMode,
    theme,
    labelMode,
    showHierarchy,
    includeSources,
    includeJournals,
    hiddenTypes,
    selectedNodeId,
    activeDetail,
    saving,
    impactTargetId,
    impactHopsMap,
    impactItems,
    impactSummary,
    lintReport,
    filteredGraph,
    typeCounts,
    lintTotal,
    applyTheme,
    toggleTheme,
    toggleType,
    resetFilters,
    clearImpact,
    clearSelection,
    initGraph,
    refreshFromApi,
    loadPreset,
    loadDemo,
    importGraphJson,
    selectNode,
    saveActiveNode,
    runImpact,
  };
});
