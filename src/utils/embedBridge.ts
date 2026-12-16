import { sanitizeApiBase } from "@/services/api";
import type { DataSourceMode, GraphExport, ViewMode } from "@/types/graph";

export const OKF_GRAPH_PROTOCOL_VERSION = "0.1.0";

export interface EmbedOptions {
  embed: boolean;
  theme?: "dark" | "light";
  mode?: ViewMode;
  sidebar?: boolean;
  node?: string;
  preset?: "enterprise" | "personal";
  apiBase?: string;
  targetOrigin: string;
}

export type EmbedInboundMessage =
  | { type: "okf-graph:load-graph"; graph: GraphExport }
  | { type: "okf-graph:select-node"; nodeId: string | null }
  | { type: "okf-graph:set-theme"; theme: "dark" | "light" }
  | { type: "okf-graph:set-mode"; mode: ViewMode }
  | { type: "okf-graph:run-impact"; nodeId?: string; hops?: number }
  | { type: "okf-graph:set-sidebar"; open: boolean }
  | { type: "okf-graph:set-api-base"; apiBase: string };

export type EmbedOutboundMessage =
  | {
      type: "okf-graph:ready";
      version: string;
      embed: boolean;
      sourceMode: DataSourceMode;
      nodeCount: number;
      edgeCount: number;
    }
  | {
      type: "okf-graph:node-selected";
      nodeId: string | null;
      node?: { id: string; label: string; type: string; path: string; group: string };
    }
  | {
      type: "okf-graph:impact-computed";
      target: string;
      hops: number;
      impactedCount: number;
    }
  | { type: "okf-graph:theme-changed"; theme: "dark" | "light" }
  | {
      type: "okf-graph:graph-loaded";
      sourceMode: DataSourceMode;
      nodeCount: number;
      edgeCount: number;
    }
  | {
      type: "okf-graph:node-saved";
      nodeId: string;
      errors: number;
      warnings: number;
    };

function mergeQueryParams(search: string, hash: string): URLSearchParams {
  const merged = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const hashQueryIdx = hash.indexOf("?");
  if (hashQueryIdx >= 0) {
    const hashParams = new URLSearchParams(hash.slice(hashQueryIdx + 1));
    for (const [k, v] of hashParams.entries()) {
      if (!merged.has(k)) merged.set(k, v);
    }
  }
  return merged;
}

export function parseEmbedOptions(search: string, hash = ""): EmbedOptions {
  const params = mergeQueryParams(search, hash);
  const embedRaw = (params.get("embed") ?? "").toLowerCase();
  const embed = embedRaw === "1" || embedRaw === "true";

  const themeRaw = (params.get("theme") ?? "").toLowerCase();
  const theme = themeRaw === "dark" || themeRaw === "light" ? themeRaw : undefined;

  const modeRaw = (params.get("mode") ?? "").toLowerCase();
  const mode: ViewMode | undefined =
    modeRaw === "2d" || modeRaw === "3d" || modeRaw === "cards" ? modeRaw : undefined;

  const sidebarRaw = params.get("sidebar");
  const sidebar =
    sidebarRaw === "1" || sidebarRaw === "true"
      ? true
      : sidebarRaw === "0" || sidebarRaw === "false"
        ? false
        : undefined;

  const presetRaw = (params.get("preset") ?? "").toLowerCase();
  const preset = presetRaw === "enterprise" || presetRaw === "personal" ? presetRaw : undefined;

  const node = params.get("node")?.trim() || undefined;
  const apiBase = sanitizeApiBase(params.get("api")) || undefined;
  const targetOrigin = sanitizeApiBase(params.get("origin"), { allowExternal: true }) || "*";

  return { embed, theme, mode, sidebar, node, preset, apiBase, targetOrigin };
}

export function isValidEmbedCommand(data: unknown): data is EmbedInboundMessage {
  if (!data || typeof data !== "object") return false;
  const record = data as Record<string, unknown>;
  if (typeof record.type !== "string" || !record.type.startsWith("okf-graph:")) return false;

  switch (record.type) {
    case "okf-graph:load-graph":
      return (
        typeof record.graph === "object" &&
        record.graph !== null &&
        Array.isArray((record.graph as Record<string, unknown>).nodes) &&
        Array.isArray((record.graph as Record<string, unknown>).links)
      );
    case "okf-graph:select-node":
      return record.nodeId === null || typeof record.nodeId === "string";
    case "okf-graph:set-theme":
      return record.theme === "dark" || record.theme === "light";
    case "okf-graph:set-mode":
      return record.mode === "2d" || record.mode === "3d" || record.mode === "cards";
    case "okf-graph:run-impact":
      return (
        (record.nodeId === undefined || typeof record.nodeId === "string") &&
        (record.hops === undefined || typeof record.hops === "number")
      );
    case "okf-graph:set-sidebar":
      return typeof record.open === "boolean";
    case "okf-graph:set-api-base":
      return typeof record.apiBase === "string";
    default:
      return false;
  }
}

export function emitEmbedEvent(
  payload: EmbedOutboundMessage,
  targetOrigin = "*",
  targetWindow?: Pick<Window, "postMessage"> | null
): boolean {
  const host =
    targetWindow ??
    (typeof window !== "undefined" && window.parent && window.parent !== window
      ? window.parent
      : null);
  if (!host) return false;
  host.postMessage(payload, targetOrigin);
  return true;
}
