import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_GRAPH } from "@/data/demoBrain";
import { getApiBase, sanitizeApiBase, setRuntimeApiBase } from "@/services/api";
import { useGraphStore } from "@/stores/graphStore";
import { emitEmbedEvent, isValidEmbedCommand, parseEmbedOptions } from "@/utils/embedBridge";
import { escapeHtmlAttr, sanitizeHtml } from "@/utils/sanitizeHtml";

describe("embed mode query parsing, URL validation, and postMessage bridge", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    setRuntimeApiBase(null);
  });

  afterEach(() => {
    setRuntimeApiBase(null);
  });

  it("parses embed query params from both search and hash URLs", () => {
    const opts1 = parseEmbedOptions(
      "?embed=1&theme=light&mode=3d&sidebar=1&node=metrics/active_users&api=http://127.0.0.1:8765"
    );
    expect(opts1.embed).toBe(true);
    expect(opts1.theme).toBe("light");
    expect(opts1.mode).toBe("3d");
    expect(opts1.sidebar).toBe(true);
    expect(opts1.node).toBe("metrics/active_users");
    expect(opts1.apiBase).toBe("http://127.0.0.1:8765");

    const opts2 = parseEmbedOptions("", "#/?embed=true&preset=personal&sidebar=0&mode=cards");
    expect(opts2.embed).toBe(true);
    expect(opts2.preset).toBe("personal");
    expect(opts2.sidebar).toBe(false);
    expect(opts2.mode).toBe("cards");
  });

  it("rejects unsafe API URL schemes and untrusted external runtime origins", () => {
    expect(sanitizeApiBase("javascript:alert(1)")).toBe("");
    expect(sanitizeApiBase("https://evil.example.com")).toBe("");
    expect(sanitizeApiBase("http://127.0.0.1:8765/")).toBe("http://127.0.0.1:8765");
    expect(sanitizeApiBase("http://localhost:8765/")).toBe("http://localhost:8765");
    setRuntimeApiBase("http://127.0.0.1:8765/");
    expect(getApiBase()).toBe("http://127.0.0.1:8765");
    setRuntimeApiBase("https://evil.example.com");
    expect(getApiBase()).toBe("");
    setRuntimeApiBase("javascript:evil()");
    expect(getApiBase()).toBe("");
  });

  it("sanitizes dangerous HTML/XSS payloads while preserving safe Markdown and wiki-links", () => {
    const dirty =
      '<p>Hello <a class="wiki-link" data-node="projects/okf">okf</a></p>' +
      "<script>alert(1)</script>" +
      '<img src="x" onerror="alert(2)">' +
      '<a href="javascript:alert(3)">bad</a>' +
      '<svg onload="alert(4)"></svg>';
    const clean = sanitizeHtml(dirty);
    expect(clean).toContain('data-node="projects/okf"');
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("<svg");
    expect(escapeHtmlAttr('a" onclick="x')).toBe("a&quot; onclick=&quot;x");
  });

  it("validates inbound postMessage commands and emits outbound events", () => {
    expect(isValidEmbedCommand({ type: "okf-graph:select-node", nodeId: "index" })).toBe(true);
    expect(isValidEmbedCommand({ type: "okf-graph:set-theme", theme: "light" })).toBe(true);
    expect(isValidEmbedCommand({ type: "okf-graph:set-mode", mode: "3d" })).toBe(true);
    expect(isValidEmbedCommand({ type: "okf-graph:set-mode", mode: "cards" })).toBe(true);
    expect(isValidEmbedCommand({ type: "okf-graph:load-graph", graph: DEMO_GRAPH })).toBe(true);
    expect(isValidEmbedCommand({ type: "okf-graph:set-theme", theme: "neon" })).toBe(false);
    expect(isValidEmbedCommand({ type: "unrelated:msg" })).toBe(false);

    const mockParent = { postMessage: vi.fn() };
    const sent = emitEmbedEvent(
      { type: "okf-graph:theme-changed", theme: "light" },
      "https://host.example.com",
      mockParent
    );
    expect(sent).toBe(true);
    expect(mockParent.postMessage).toHaveBeenCalledWith(
      { type: "okf-graph:theme-changed", theme: "light" },
      "https://host.example.com"
    );
  });

  it("connects cleanly to a live okf serve API backend via connectApi()", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/graph")) {
        return new Response(JSON.stringify(DEMO_GRAPH), { status: 200 });
      }
      if (url.includes("/api/lint")) {
        return new Response(
          JSON.stringify({
            root: "live",
            files_checked: 6,
            error_count: 0,
            warning_count: 0,
            errors: [],
            warnings: [],
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    });

    try {
      const store = useGraphStore();
      const mode = await store.connectApi("http://127.0.0.1:8765");
      expect(mode).toBe("api");
      expect(store.sourceMode).toBe("api");
      expect(store.rawGraph?.nodes.length).toBe(DEMO_GRAPH.nodes.length);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
