import type { GraphExport, ImpactReport, LintReport, NodeDetail } from "@/types/graph";

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "";

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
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

export async function fetchImpactApi(nodeId: string, hops: number): Promise<ImpactReport> {
  const res = await fetch(apiUrl(`/api/impact?id=${encodeURIComponent(nodeId)}&hops=${hops}`));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as ImpactReport;
}

export async function fetchLintApi(): Promise<LintReport> {
  const res = await fetch(apiUrl("/api/lint"));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as LintReport;
}
