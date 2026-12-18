import { describe, expect, it } from "vitest";
import { computeLocalImpact } from "@/data/demoBrain";
import type { GraphExport } from "@/types/graph";

const SAMPLE_TYPED_GRAPH: GraphExport = {
  schema_version: "0.1.0",
  generated_at: "2026-12-17T00:00:00Z",
  root: "typed-demo",
  stats: { node_count: 3, edge_count: 2, orphan_count: 0, broken_link_count: 0 },
  nodes: [
    {
      id: "core/quota",
      label: "Quota Rule",
      type: "rule",
      group: "core",
      path: "core/quota.md",
      owner: "inventory",
      updated_at: "2026-12-17",
      tags: ["quota"],
      in_degree: 2,
      out_degree: 0,
      val: 2,
    },
    {
      id: "core/checkout",
      label: "Checkout Engine",
      type: "architecture",
      group: "core",
      path: "core/checkout.md",
      owner: "trade",
      updated_at: "2026-12-17",
      tags: ["checkout"],
      in_degree: 0,
      out_degree: 1,
      val: 1,
    },
    {
      id: "notes/faq",
      label: "Casual FAQ",
      type: "note",
      group: "notes",
      path: "notes/faq.md",
      owner: "ops",
      updated_at: "2026-12-17",
      tags: ["faq"],
      in_degree: 0,
      out_degree: 1,
      val: 1,
    },
  ],
  links: [
    {
      source: "core/checkout",
      target: "core/quota",
      relation: "link",
      weight: 2,
      semantic: "depends_on",
      when: "Flash sale checkout",
      why: "Prevents overselling",
    },
    {
      source: "notes/faq",
      target: "core/quota",
      relation: "link",
      weight: 1,
    },
  ],
};

describe("OKF v0.4 typed relations impact filtering", () => {
  it("returns all dependents by default and filters to strong contracts when strongOnly=true", () => {
    const all = computeLocalImpact(SAMPLE_TYPED_GRAPH, "core/quota", 2, false);
    expect(all.impacted.map((i) => i.id).sort()).toEqual(["core/checkout", "notes/faq"]);

    const strong = computeLocalImpact(SAMPLE_TYPED_GRAPH, "core/quota", 2, true);
    expect(strong.impacted).toHaveLength(1);
    expect(strong.impacted[0].id).toBe("core/checkout");
    expect(strong.impacted[0].semantic).toBe("depends_on");
    expect(strong.impacted[0].when).toBe("Flash sale checkout");
    expect(strong.impacted[0].why).toBe("Prevents overselling");
  });
});
