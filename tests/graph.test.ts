import fs from "node:fs";
import path from "node:path";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computeLocalImpact, DEMO_GRAPH } from "@/data/demoBrain";
import { useGraphStore } from "@/stores/graphStore";
import type { GraphExport } from "@/types/graph";
import { colorForType, endpointId, resolveLinkColor, resolveNodeColor } from "@/utils/graphHelpers";

describe("graph helpers and local impact analysis", () => {
  it("computes deterministic colors and endpoint ids", () => {
    expect(colorForType("index")).toBe("#38bdf8");
    expect(colorForType("custom_kind")).toBe(colorForType("custom_kind"));
    expect(endpointId("a/b")).toBe("a/b");
    expect(endpointId(DEMO_GRAPH.nodes[0])).toBe("index");
  });

  it("highlights target and hop nodes during blast radius mode", () => {
    const hops = new Map<string, number>([
      ["runbooks/deploy", 1],
      ["architecture/overview", 2],
    ]);
    const targetNode = DEMO_GRAPH.nodes.find((n) => n.id === "gotchas/db_pool")!;
    const hop1Node = DEMO_GRAPH.nodes.find((n) => n.id === "runbooks/deploy")!;
    const unrelatedNode = DEMO_GRAPH.nodes.find((n) => n.id === "tables/session_events")!;

    expect(resolveNodeColor(targetNode, null, "gotchas/db_pool", hops)).toBe("#ef4444");
    expect(resolveNodeColor(hop1Node, null, "gotchas/db_pool", hops)).toBe("#f97316");
    expect(resolveNodeColor(unrelatedNode, null, "gotchas/db_pool", hops)).toBe("#334155");

    const activeLink = DEMO_GRAPH.links.find((l) => endpointId(l.target) === "gotchas/db_pool")!;
    expect(resolveLinkColor(activeLink, null, "gotchas/db_pool", hops)).toContain("249, 115, 22");
  });

  it("traces N-hop downstream backlinks accurately", () => {
    const hop1 = computeLocalImpact(DEMO_GRAPH, "tables/session_events", 1);
    expect(hop1.impacted.map((i) => i.id)).toContain("metrics/active_users");

    const hop2 = computeLocalImpact(DEMO_GRAPH, "tables/session_events", 2);
    expect(hop2.impacted.map((i) => i.id)).toContain("runbooks/deploy");
  });
});

describe("Pinia graph store & sample datasets", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("loads demo brain, filters by type, selects, edits, and computes impact", async () => {
    const store = useGraphStore();
    store.loadPreset("sample");
    expect(store.sourceMode).toBe("demo");
    expect(store.filteredGraph.nodes.length).toBe(DEMO_GRAPH.nodes.length);

    store.toggleType("table");
    expect(store.filteredGraph.nodes.some((n) => n.type === "table")).toBe(false);
    store.resetFilters();
    expect(store.filteredGraph.nodes.length).toBe(DEMO_GRAPH.nodes.length);

    await store.selectNode("gotchas/db_pool");
    expect(store.activeDetail?.id).toBe("gotchas/db_pool");
    expect(store.activeDetail?.inbound.length).toBeGreaterThan(0);

    await store.saveActiveNode("# Updated\nNew pool note.\n");
    expect(store.activeDetail?.content).toContain("New pool note.");

    await store.runImpact(2);
    expect(store.impactTargetId).toBe("gotchas/db_pool");
    expect(store.impactItems.length).toBeGreaterThan(0);
  });

  it("validates bundled example Graph JSON v0.1.0 datasets", () => {
    const examplesDir = path.resolve(process.cwd(), "examples");
    const files = fs.readdirSync(examplesDir).filter((f) => f.endsWith(".graph.json"));
    expect(files.length).toBeGreaterThanOrEqual(2);

    const store = useGraphStore();
    for (const file of files) {
      const parsed = JSON.parse(
        fs.readFileSync(path.join(examplesDir, file), "utf-8")
      ) as GraphExport;
      expect(parsed.schema_version).toBe("0.1.0");
      expect(parsed.nodes.length).toBe(parsed.stats.node_count);
      expect(parsed.links.length).toBe(parsed.stats.edge_count);

      const nodeIds = new Set(parsed.nodes.map((n) => n.id));
      for (const link of parsed.links) {
        expect(nodeIds.has(endpointId(link.source))).toBe(true);
        expect(nodeIds.has(endpointId(link.target))).toBe(true);
      }

      store.importGraphJson(parsed);
      expect(store.sourceMode).toBe("imported");
      expect(store.filteredGraph.nodes.length).toBe(parsed.nodes.length);
    }
  });
});
