import type { GraphExport, ImpactReport, LintReport, NodeDetail } from "@/types/graph";

const ENV_API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined)?.trim().replace(/\/$/, "") ?? "";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

let runtimeApiBase: string | null = null;
let sameOriginActive = false;

export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.trim().toLowerCase());
}

/**
 * Validate an API base URL.
 * Runtime URLs (`?api=` / postMessage) default to loopback or same-origin only
 * to prevent untrusted third-party backend injection via shared links.
 */
export function sanitizeApiBase(
  raw: string | null | undefined,
  opts?: { allowExternal?: boolean }
): string {
  const trimmed = (raw ?? "").trim().replace(/\/$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    if (!opts?.allowExternal) {
      const sameOrigin =
        typeof window !== "undefined" &&
        window.location?.origin &&
        parsed.origin === window.location.origin;
      if (!sameOrigin && !isLoopbackHostname(parsed.hostname)) {
        return "";
      }
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function setRuntimeApiBase(url: string | null): string {
  sameOriginActive = false;
  if (url === null) {
    runtimeApiBase = null;
    return getApiBase();
  }
  runtimeApiBase = sanitizeApiBase(url);
  return runtimeApiBase;
}

export function setSameOriginApiActive(active: boolean): void {
  sameOriginActive = active;
}

export function isSameOriginApiActive(): boolean {
  return sameOriginActive;
}

export function getApiBase(): string {
  if (runtimeApiBase !== null) return runtimeApiBase;
  if (sameOriginActive) return "";
  return sanitizeApiBase(ENV_API_BASE, { allowExternal: true });
}

export async function probeSameOriginApi(): Promise<boolean> {
  if (typeof window === "undefined" || typeof fetch === "undefined") return false;
  const proto = window.location?.protocol;
  if (proto !== "http:" && proto !== "https:") return false;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 1500) : null;
  try {
    const res = await fetch("/api/health", {
      signal: controller?.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return false;
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("application/json")) return false;
    const body = (await res.json()) as { status?: unknown };
    return body?.status === "ok";
  } catch {
    return false;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

function apiUrl(path: string): string {
  return `${getApiBase()}${path}`;
}

export async function fetchGraphApi(
  includeSources: boolean,
  includeJournals: boolean
): Promise<GraphExport> {
  const params = new URLSearchParams({
    include_sources: String(includeSources),
    include_journals: String(includeJournals),
  });
  const res = await fetch(apiUrl(`/api/graph?${params.toString()}`));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as GraphExport;
}

export async function fetchNodeApi(nodeId: string): Promise<NodeDetail> {
  const res = await fetch(apiUrl(`/api/node?id=${encodeURIComponent(nodeId)}`));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as NodeDetail;
}

export async function updateNodeApi(
  nodeId: string,
  content: string
): Promise<{ line_count: number; lint_errors: number; lint_warnings: number }> {
  const res = await fetch(apiUrl("/api/node"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: nodeId, content }),
  });
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as {
    line_count: number;
    lint_errors: number;
    lint_warnings: number;
  };
}

export async function fetchImpactApi(
  nodeId: string,
  hops: number,
  strongOnly = false
): Promise<ImpactReport> {
  const params = new URLSearchParams({
    id: nodeId,
    hops: String(hops),
  });
  if (strongOnly) {
    params.set("strong_only", "1");
  }
  const res = await fetch(apiUrl(`/api/impact?${params.toString()}`));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as ImpactReport;
}

export async function fetchLintApi(): Promise<LintReport> {
  const res = await fetch(apiUrl("/api/lint"));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as LintReport;
}
