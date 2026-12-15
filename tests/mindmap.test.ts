import { describe, expect, it } from "vitest";
import personalSample from "../examples/personal-coding-memory.graph.json";
import type { GraphExport } from "@/types/graph";
import { computeMindmapLayout } from "@/utils/mindmapLayout";

const sample = personalSample as unknown as GraphExport;

describe("Card Mindmap bilateral layout engine", () => {
  it("lays out multi-group workspace symmetrically around central hub with non-overlapping cards", () => {
    const res = computeMindmapLayout({
      nodes: sample.nodes,
      links: sample.links,
      rootTitle: "personal-coding-memory",
      focusedGroup: null,
    });

    expect(res.hub.label).toBe("personal-coding-memory");
    expect(res.hub.count).toBe(sample.nodes.length);
    expect(res.groups.length).toBeGreaterThan(1);
    expect(res.cards.length).toBe(sample.nodes.length);
    expect(res.groups.some((g) => g.side === -1)).toBe(true);
    expect(res.groups.some((g) => g.side === 1)).toBe(true);
    expect(res.crossLinks.length).toBeGreaterThan(0);

    // Ensure no two cards overlap
    for (let i = 0; i < res.cards.length; i++) {
      for (let j = i + 1; j < res.cards.length; j++) {
        const a = res.cards[i];
        const b = res.cards[j];
        const overlapX = Math.abs(a.x - b.x) < (a.width + b.width) / 2;
        const overlapY = Math.abs(a.y - b.y) < (a.height + b.height) / 2;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it("fans cards directly left and right in single-group focus mode", () => {
    const res = computeMindmapLayout({
      nodes: sample.nodes,
      links: sample.links,
      rootTitle: "personal-coding-memory",
      focusedGroup: "projects",
    });

    expect(res.hub.label).toBe("projects");
    expect(res.groups.length).toBe(0);
    expect(res.cards.length).toBe(3);
    expect(res.cards.some((c) => c.side === -1)).toBe(true);
    expect(res.cards.some((c) => c.side === 1)).toBe(true);
    // High-importance cards sort ahead of lower importance
    const highCards = res.cards.filter((c) => c.node.importance === "high");
    expect(highCards.length).toBe(2);
  });

  it("hides cards for collapsed groups while preserving group pills", () => {
    const res = computeMindmapLayout({
      nodes: sample.nodes,
      links: sample.links,
      rootTitle: "personal-coding-memory",
      focusedGroup: null,
      collapsedGroups: new Set(["projects"]),
    });

    const projectsGroup = res.groups.find((g) => g.group === "projects");
    expect(projectsGroup?.collapsed).toBe(true);
    expect(res.cards.some((c) => c.group === "projects")).toBe(false);
  });
});
