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
  getApiBase,
  probeSameOriginApi,
  setRuntimeApiBase,
  setSameOriginApiActive,
  updateNodeApi,
} from "@/services/api";
import { emitEmbedEvent } from "@/utils/embedBridge";
import type {
  DataSourceMode,
  GraphEdge,
  GraphExport,
  GraphNode,
  ImpactItem,
  LintReport,
  NodeDetail,
  ViewMode,
} from "@/types/graph";
import {
  endpointId,
  type AccentPreset,
  type LabelMode,
  type LayoutMode,
} from "@/utils/graphHelpers";

export const useGraphStore = defineStore("okf-graph", () => {
  const rawGraph = ref<GraphExport | null>(null);
  const sourceMode = ref<DataSourceMode>("demo");
  const viewMode = ref<ViewMode>("2d");
  const theme = ref<"dark" | "light">("dark");
  const accentPreset = ref<AccentPreset>("blue");
  const labelMode = ref<LabelMode>("filename");
  const layoutMode = ref<LayoutMode>("force");
  const showHierarchy = ref(true);
  const showOrphans = ref(true);
  const showArrows = ref(false);
  const showGrid = ref(false);
  const showGuides = ref(false);
  const nodeScale = ref(1.0);
  const linkThickness = ref(1.0);
  const textFade = ref(0.85);
  const centerForce = ref(0.028);
  const linkForce = ref(0.055);
  const repulsion = ref(420);
  const linkDistance = ref(108);
  const showSettings = ref(false);
  const showSidebar = ref(true);
  const autoRotate = ref(true);
  const embedMode = ref(false);
  const embedTargetOrigin = ref("*");

  // Obsidian product-grade navigation & local-graph state
  const localGraphRootId = ref<string | null>(null);
  const localGraphDepth = ref<1 | 2 | 3>(1);
  const externalHoverNodeId = ref<string | null>(null);
  const highlightedType = ref<string | null>(null);
  const navHistory = ref<string[]>([]);
  const navIndex = ref(-1);

  const includeSources = ref(false);
  const includeJournals = ref(false);
  const hiddenTypes = ref<Set<string>>(new Set());

  const selectedNodeId = ref<string | null>(null);
  const activeDetail = ref<NodeDetail | null>(null);
  const saving = ref(false);

  const impactTargetId = ref<string | null>(null);
  const impactHops = ref<number | null>(null);
  const impactStrongOnly = ref(false);
  const impactHopsMap = ref<Map<string, number>>(new Map());
  const impactItems = ref<ImpactItem[]>([]);
  const impactSummary = ref("");

  const lintReport = ref<LintReport | null>(null);
  const demoDrafts = ref<Record<string, string>>({ ...DEMO_MARKDOWN });

  const filteredGraph = computed<{ nodes: GraphNode[]; links: GraphEdge[] }>(() => {
    if (!rawGraph.value) return { nodes: [], links: [] };
    let nodes = rawGraph.value.nodes.filter((n) => !hiddenTypes.value.has(n.type));
    const visibleIds = new Set(nodes.map((n) => n.id));
    let links = rawGraph.value.links.filter(
      (l) =>
        (showHierarchy.value || l.relation !== "hierarchy") &&
        visibleIds.has(endpointId(l.source)) &&
        visibleIds.has(endpointId(l.target))
    );

    // Obsidian Local Graph ego-network isolation (1/2/3 hops around root)
    if (localGraphRootId.value && visibleIds.has(localGraphRootId.value)) {
      const adj = new Map<string, Set<string>>();
      for (const l of links) {
        const s = endpointId(l.source);
        const t = endpointId(l.target);
        if (!adj.has(s)) adj.set(s, new Set());
        if (!adj.has(t)) adj.set(t, new Set());
        adj.get(s)!.add(t);
        adj.get(t)!.add(s);
      }
      const keep = new Set<string>([localGraphRootId.value]);
      const queue: Array<{ id: string; depth: number }> = [
        { id: localGraphRootId.value, depth: 0 },
      ];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (curr.depth >= localGraphDepth.value) continue;
        for (const nb of adj.get(curr.id) ?? []) {
          if (!keep.has(nb)) {
            keep.add(nb);
            queue.push({ id: nb, depth: curr.depth + 1 });
          }
        }
      }
      nodes = nodes.filter((n) => keep.has(n.id));
      links = links.filter((l) => keep.has(endpointId(l.source)) && keep.has(endpointId(l.target)));
      return { nodes, links };
    }

    if (!showOrphans.value) {
      const connected = new Set<string>();
      for (const l of links) {
        connected.add(endpointId(l.source));
        connected.add(endpointId(l.target));
      }
      nodes = nodes.filter((n) => connected.has(n.id));
    }
    return { nodes, links };
  });

  const vaultTitle = computed(() => {
    const raw = rawGraph.value?.root || "enterprise-brain";
    const parts = raw
      .replace(/^demo:\/\//, "")
      .split("/")
      .filter(Boolean);
    return parts[parts.length - 1] || raw;
  });

  const canGoBack = computed(() => navIndex.value > 0);
  const canGoForward = computed(
    () => navIndex.value >= 0 && navIndex.value < navHistory.value.length - 1
  );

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
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", next === "dark");
      document.documentElement.setAttribute("data-theme", next);
    }
    if (embedMode.value) {
      emitEmbedEvent({ type: "okf-graph:theme-changed", theme: next }, embedTargetOrigin.value);
    }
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

  function resetDisplayDefaults(): void {
    accentPreset.value = "blue";
    labelMode.value = "filename";
    showHierarchy.value = true;
    showOrphans.value = true;
    showArrows.value = false;
    showGrid.value = false;
    showGuides.value = false;
    nodeScale.value = 1.0;
    linkThickness.value = 1.0;
    textFade.value = 0.85;
    centerForce.value = 0.028;
    linkForce.value = 0.055;
    repulsion.value = 420;
    linkDistance.value = 108;
    hiddenTypes.value = new Set();
  }

  function enterLocalGraph(nodeId: string, depth: 1 | 2 | 3 = 1): void {
    localGraphRootId.value = nodeId;
    localGraphDepth.value = depth;
  }

  function exitLocalGraph(): void {
    localGraphRootId.value = null;
  }

  function setLocalGraphDepth(depth: 1 | 2 | 3): void {
    localGraphDepth.value = depth;
  }

  function clearImpact(): void {
    impactTargetId.value = null;
    impactHops.value = null;
    impactHopsMap.value = new Map();
    impactItems.value = [];
    impactSummary.value = "";
  }

  function clearSelection(): void {
    selectedNodeId.value = null;
    activeDetail.value = null;
    if (embedMode.value) {
      emitEmbedEvent({ type: "okf-graph:node-selected", nodeId: null }, embedTargetOrigin.value);
    }
  }

  async function initGraph(
    defaultPreset: "enterprise" | "personal" = "enterprise"
  ): Promise<DataSourceMode> {
    const apiBase = getApiBase();
    const useSameOrigin = !apiBase && (await probeSameOriginApi());
    if (useSameOrigin) {
      setSameOriginApiActive(true);
    }
    if (apiBase || useSameOrigin) {
      try {
        rawGraph.value = await fetchGraphApi(includeSources.value, includeJournals.value);
        sourceMode.value = "api";
        lintReport.value = await fetchLintApi().catch(() => null);
        if (embedMode.value && rawGraph.value) {
          emitEmbedEvent(
            {
              type: "okf-graph:graph-loaded",
              sourceMode: "api",
              nodeCount: rawGraph.value.nodes.length,
              edgeCount: rawGraph.value.links.length,
            },
            embedTargetOrigin.value
          );
        }
        return "api";
      } catch {
        setSameOriginApiActive(false);
        // Fall through to bundled demo dataset
      }
    }
    loadPreset(defaultPreset);
    return "demo";
  }

  async function connectApi(apiBase: string): Promise<DataSourceMode> {
    setRuntimeApiBase(apiBase);
    clearSelection();
    clearImpact();
    exitLocalGraph();
    return initGraph();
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
    exitLocalGraph();
    navHistory.value = [];
    navIndex.value = -1;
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
    exitLocalGraph();
    navHistory.value = [];
    navIndex.value = -1;
    if (embedMode.value) {
      emitEmbedEvent(
        {
          type: "okf-graph:graph-loaded",
          sourceMode: "imported",
          nodeCount: parsed.nodes.length,
          edgeCount: parsed.links.length,
        },
        embedTargetOrigin.value
      );
    }
  }

  async function selectNode(nodeId: string, recordHistory = true): Promise<void> {
    selectedNodeId.value = nodeId;
    externalHoverNodeId.value = null;
    if (recordHistory) {
      const currentId = navHistory.value[navIndex.value];
      if (currentId !== nodeId) {
        const sliced = navHistory.value.slice(0, navIndex.value + 1);
        sliced.push(nodeId);
        navHistory.value = sliced.slice(-40);
        navIndex.value = navHistory.value.length - 1;
      }
    }
    if (sourceMode.value === "api") {
      activeDetail.value = await fetchNodeApi(nodeId);
      if (embedMode.value && activeDetail.value) {
        emitEmbedEvent(
          {
            type: "okf-graph:node-selected",
            nodeId,
            node: {
              id: activeDetail.value.id,
              label: activeDetail.value.title,
              type: activeDetail.value.type,
              path: activeDetail.value.path,
              group: activeDetail.value.group,
            },
          },
          embedTargetOrigin.value
        );
      }
      return;
    }

    const node = rawGraph.value?.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const outboundLines = (rawGraph.value?.links ?? [])
      .filter((l) => endpointId(l.source) === node.id)
      .map((l) => `- [[${endpointId(l.target)}]]`);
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
      ...(outboundLines.length ? [``, `## Related Links`, ...outboundLines] : []),
    ].join("\n");
    const content =
      sourceMode.value === "demo"
        ? (demoDrafts.value[node.id] ?? fallbackMd)
        : `# ${node.label}\n\n_Imported Graph JSON mode (read-only). Connect to an OKF API backend to edit Markdown live._`;

    const inboundEdges = (rawGraph.value?.links ?? [])
      .filter((l) => l.relation !== "hierarchy" && endpointId(l.target) === node.id)
      .map((l) => ({
        id: endpointId(l.source),
        relation: l.relation,
        semantic: l.semantic ?? null,
        when: l.when ?? null,
        why: l.why ?? null,
      }));
    const outboundEdges = (rawGraph.value?.links ?? [])
      .filter((l) => l.relation !== "hierarchy" && endpointId(l.source) === node.id)
      .map((l) => ({
        id: endpointId(l.target),
        relation: l.relation,
        semantic: l.semantic ?? null,
        when: l.when ?? null,
        why: l.why ?? null,
      }));

    activeDetail.value = {
      id: node.id,
      path: node.path,
      title: node.label,
      type: node.type,
      group: node.group,
      owner: node.owner,
      updated_at: node.updated_at,
      tags: node.tags,
      importance: node.importance ?? null,
      confidence: node.confidence ?? null,
      evidence_count: node.evidence_count ?? 0,
      trust: node.trust ?? null,
      status: node.status ?? null,
      code_refs: node.code_refs ?? [],
      content,
      line_count: content.split("\n").length,
      inbound: [...new Set(inboundEdges.map((e) => e.id))],
      outbound: [...new Set(outboundEdges.map((e) => e.id))],
      inbound_edges: inboundEdges,
      outbound_edges: outboundEdges,
      pending_proposals: node.conflict_count ?? 0,
      readonly: sourceMode.value === "imported",
    };
    if (embedMode.value) {
      emitEmbedEvent(
        {
          type: "okf-graph:node-selected",
          nodeId: node.id,
          node: {
            id: node.id,
            label: node.label,
            type: node.type,
            path: node.path,
            group: node.group,
          },
        },
        embedTargetOrigin.value
      );
    }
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
      if (embedMode.value) {
        emitEmbedEvent(
          {
            type: "okf-graph:node-saved",
            nodeId: id,
            errors: result.lint_errors,
            warnings: result.lint_warnings,
          },
          embedTargetOrigin.value
        );
      }
      return { errors: result.lint_errors, warnings: result.lint_warnings };
    } finally {
      saving.value = false;
    }
  }

  async function goBack(): Promise<string | null> {
    if (!canGoBack.value) return null;
    navIndex.value -= 1;
    const id = navHistory.value[navIndex.value];
    await selectNode(id, false);
    return id;
  }

  async function goForward(): Promise<string | null> {
    if (!canGoForward.value) return null;
    navIndex.value += 1;
    const id = navHistory.value[navIndex.value];
    await selectNode(id, false);
    return id;
  }

  async function runImpact(hops: number, strongOnly?: boolean): Promise<void> {
    if (!selectedNodeId.value || !rawGraph.value) return;
    const useStrong = strongOnly ?? impactStrongOnly.value;
    impactStrongOnly.value = useStrong;
    const report =
      sourceMode.value === "api"
        ? await fetchImpactApi(selectedNodeId.value, hops, useStrong)
        : computeLocalImpact(rawGraph.value, selectedNodeId.value, hops, useStrong);

    impactTargetId.value = report.target;
    impactHops.value = report.hops;
    impactHopsMap.value = new Map(report.impacted.map((i) => [i.id, i.hop]));
    impactItems.value = report.impacted;
    const scopeLabel = useStrong ? " (strong contracts only)" : "";
    impactSummary.value = `"${report.target}" impacts ${report.impacted_count} downstream node(s) within ${report.hops}-hop${scopeLabel}.`;
    if (embedMode.value) {
      emitEmbedEvent(
        {
          type: "okf-graph:impact-computed",
          target: report.target,
          hops: report.hops,
          impactedCount: report.impacted_count,
        },
        embedTargetOrigin.value
      );
    }
  }

  return {
    rawGraph,
    sourceMode,
    viewMode,
    theme,
    accentPreset,
    labelMode,
    layoutMode,
    showHierarchy,
    showOrphans,
    showArrows,
    showGrid,
    showGuides,
    nodeScale,
    linkThickness,
    textFade,
    centerForce,
    linkForce,
    repulsion,
    linkDistance,
    showSettings,
    showSidebar,
    embedMode,
    embedTargetOrigin,
    vaultTitle,
    autoRotate,
    localGraphRootId,
    localGraphDepth,
    externalHoverNodeId,
    highlightedType,
    canGoBack,
    canGoForward,
    enterLocalGraph,
    exitLocalGraph,
    setLocalGraphDepth,
    goBack,
    goForward,
    resetDisplayDefaults,
    includeSources,
    includeJournals,
    hiddenTypes,
    selectedNodeId,
    activeDetail,
    saving,
    impactTargetId,
    impactHops,
    impactStrongOnly,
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
    connectApi,
    refreshFromApi,
    loadPreset,
    loadDemo,
    importGraphJson,
    selectNode,
    saveActiveNode,
    runImpact,
  };
});
