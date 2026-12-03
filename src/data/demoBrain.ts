import type { GraphExport, ImpactItem, ImpactReport, LintReport } from "@/types/graph";
import { endpointId } from "@/utils/graphHelpers";

export const DEMO_MARKDOWN: Record<string, string> = {
  index: `---
type: index
title: OKF Sample Brain
owner: platform-team
updated_at: 2026-12-03
tags: [okf, root]
---
# OKF Sample Brain

Deterministic index map for Agent Prompt Caching:

- [[architecture/overview]] — System layered architecture
- [[architecture/auth]] — Token & RBAC boundary
- [[runbooks/deploy]] — Production release checklist
- [[metrics/active_users]] — Core WAU metric definition
- [[gotchas/db_pool]] — Staging connection pool gotcha
- [[policies/memory_hygiene]] — Two-stage memory write policy
`,
  "architecture/overview": `---
type: architecture
title: Layered Architecture
owner: platform-team
updated_at: 2026-12-03
tags: [architecture, core]
---
# Layered Architecture

All services follow strict contract boundaries:

1. Core format engine: \`okf-core\`
2. Multi-layer agent memory: \`okf-memory\` (see [[policies/memory_hygiene]])
3. Auth & RBAC enforcement: [[architecture/auth]]
4. Release pipeline: [[runbooks/deploy]]
`,
  "architecture/auth": `---
type: architecture
title: Auth & RBAC Boundary
owner: security-team
updated_at: 2026-12-03
tags: [security, rbac]
---
# Auth & RBAC Boundary

- Every multi-tenant query filters nodes by \`org_id\` and \`workspace_id\`.
- Read-only L0 company layer blocks direct agent writes.
- Always check [[gotchas/db_pool]] when tuning session middleware.
`,
  "runbooks/deploy": `---
type: runbook
title: Production Deploy Runbook
owner: sre-team
updated_at: 2026-12-03
tags: [ops, deploy]
---
# Production Deploy Runbook

1. Run static lint and test suite before tagging.
2. Verify [[architecture/auth]] secrets are mounted.
3. Confirm [[gotchas/db_pool]] timeout thresholds on staging.
4. Watch [[metrics/active_users]] dashboard for 15 minutes post-deploy.
`,
  "metrics/active_users": `---
type: metric
title: Weekly Active Users (WAU)
owner: data-eng
updated_at: 2026-12-03
tags: [kpi, analytics]
---
# Weekly Active Users (WAU)

- Count distinct authenticated users with >= 1 successful session in trailing 7 days.
- Excludes internal QA bots defined in [[architecture/auth]].
- Backed by [[tables/session_events]].
`,
  "tables/session_events": `---
type: table
title: dwd_session_events
owner: data-eng
updated_at: 2026-12-03
tags: [warehouse, sql]
---
# dwd_session_events

Partitioned daily by \`dt\`. Primary upstream table for [[metrics/active_users]].
`,
  "gotchas/db_pool": `---
type: gotcha
title: Connection Pool Timeout
owner: backend-team
updated_at: 2026-12-03
tags: [postgres, gotcha]
---
# Connection Pool Timeout

Staging PostgreSQL closes idle connections after 300s.
Always enable \`pool_pre_ping=True\` and reference [[runbooks/deploy]] before rolling out workers.
`,
  "policies/memory_hygiene": `---
type: policy
title: Two-Stage Memory Hygiene
owner: ai-platform
updated_at: 2026-12-03
tags: [okf, memory]
---
# Two-Stage Memory Hygiene

- Stage 1: Capture high-signal findings into \`journals/YYYY-MM.md\`.
- Stage 2: Consolidate & dedup-promote into formal concept files (<200 lines).
- See [[architecture/overview]] for overlay layer precedence.
`,
};

export const DEMO_GRAPH: GraphExport = {
  schema_version: "0.1.0",
  generated_at: "2026-12-03T10:00:00Z",
  root: "demo://okf-sample-brain",
  stats: {
    node_count: 8,
    edge_count: 14,
    orphan_count: 0,
    broken_link_count: 0,
  },
  nodes: [
    {
      id: "index",
      label: "OKF Sample Brain",
      type: "index",
      group: "root",
      path: "index.md",
      owner: "platform-team",
      updated_at: "2026-12-03",
      tags: ["okf", "root"],
      in_degree: 0,
      out_degree: 6,
      val: 7,
    },
    {
      id: "architecture/overview",
      label: "Layered Architecture",
      type: "architecture",
      group: "architecture",
      path: "architecture/overview.md",
      owner: "platform-team",
      updated_at: "2026-12-03",
      tags: ["architecture", "core"],
      in_degree: 2,
      out_degree: 3,
      val: 6,
    },
    {
      id: "architecture/auth",
      label: "Auth & RBAC Boundary",
      type: "architecture",
      group: "architecture",
      path: "architecture/auth.md",
      owner: "security-team",
      updated_at: "2026-12-03",
      tags: ["security", "rbac"],
      in_degree: 4,
      out_degree: 1,
      val: 6,
    },
    {
      id: "runbooks/deploy",
      label: "Production Deploy Runbook",
      type: "runbook",
      group: "runbooks",
      path: "runbooks/deploy.md",
      owner: "sre-team",
      updated_at: "2026-12-03",
      tags: ["ops", "deploy"],
      in_degree: 3,
      out_degree: 3,
      val: 6,
    },
    {
      id: "metrics/active_users",
      label: "Weekly Active Users (WAU)",
      type: "metric",
      group: "metrics",
      path: "metrics/active_users.md",
      owner: "data-eng",
      updated_at: "2026-12-03",
      tags: ["kpi", "analytics"],
      in_degree: 3,
      out_degree: 2,
      val: 5,
    },
    {
      id: "tables/session_events",
      label: "dwd_session_events",
      type: "table",
      group: "tables",
      path: "tables/session_events.md",
      owner: "data-eng",
      updated_at: "2026-12-03",
      tags: ["warehouse", "sql"],
      in_degree: 1,
      out_degree: 1,
      val: 3,
    },
    {
      id: "gotchas/db_pool",
      label: "Connection Pool Timeout",
      type: "gotcha",
      group: "gotchas",
      path: "gotchas/db_pool.md",
      owner: "backend-team",
      updated_at: "2026-12-03",
      tags: ["postgres", "gotcha"],
      in_degree: 3,
      out_degree: 1,
      val: 5,
    },
    {
      id: "policies/memory_hygiene",
      label: "Two-Stage Memory Hygiene",
      type: "policy",
      group: "policies",
      path: "policies/memory_hygiene.md",
      owner: "ai-platform",
      updated_at: "2026-12-03",
      tags: ["okf", "memory"],
      in_degree: 2,
      out_degree: 1,
      val: 4,
    },
  ],
  links: [
    { source: "index", target: "architecture/overview", relation: "hierarchy", weight: 1 },
    { source: "index", target: "architecture/auth", relation: "hierarchy", weight: 1 },
    { source: "index", target: "runbooks/deploy", relation: "hierarchy", weight: 1 },
    { source: "index", target: "metrics/active_users", relation: "hierarchy", weight: 1 },
    { source: "index", target: "gotchas/db_pool", relation: "hierarchy", weight: 1 },
    { source: "index", target: "policies/memory_hygiene", relation: "hierarchy", weight: 1 },
    {
      source: "architecture/overview",
      target: "policies/memory_hygiene",
      relation: "link",
      weight: 1,
    },
    { source: "architecture/overview", target: "architecture/auth", relation: "link", weight: 1 },
    { source: "architecture/overview", target: "runbooks/deploy", relation: "link", weight: 1 },
    { source: "architecture/auth", target: "gotchas/db_pool", relation: "link", weight: 1 },
    { source: "runbooks/deploy", target: "architecture/auth", relation: "link", weight: 1 },
    { source: "runbooks/deploy", target: "gotchas/db_pool", relation: "link", weight: 1 },
    { source: "runbooks/deploy", target: "metrics/active_users", relation: "link", weight: 1 },
    {
      source: "metrics/active_users",
      target: "tables/session_events",
      relation: "citation",
      weight: 1,
    },
  ],
};

export const DEMO_LINT: LintReport = {
  root: "demo://okf-sample-brain",
  files_checked: 8,
  error_count: 0,
  warning_count: 1,
  errors: [],
  warnings: [
    {
      severity: "warning",
      file: "tables/session_events.md",
      line: 1,
      code: "OKF_LOW_DETAIL",
      message: "Sample warning: consider adding column schema details or owner contact.",
    },
  ],
};

/**
 * Pure client-side N-hop backlink impact computation for Demo / Imported JSON modes.
 */
export function computeLocalImpact(
  graph: GraphExport,
  targetId: string,
  maxHops: number
): ImpactReport {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const reverseAdj = new Map<string, Array<{ source: string; relation: "link" | "citation" }>>();

  for (const edge of graph.links) {
    const src = endpointId(edge.source);
    const dst = endpointId(edge.target);
    const rel: "link" | "citation" = edge.relation === "citation" ? "citation" : "link";
    const list = reverseAdj.get(dst) ?? [];
    list.push({ source: src, relation: rel });
    reverseAdj.set(dst, list);
  }

  const visited = new Set<string>([targetId]);
  const queue: Array<{ id: string; hop: number }> = [{ id: targetId, hop: 0 }];
  const impacted: ImpactItem[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.hop >= maxHops) continue;
    for (const edge of reverseAdj.get(current.id) ?? []) {
      if (visited.has(edge.source)) continue;
      visited.add(edge.source);
      const nextHop = current.hop + 1;
      const meta = nodeMap.get(edge.source);
      impacted.push({
        id: edge.source,
        hop: nextHop,
        relation: edge.relation,
        path: meta?.path ?? `${edge.source}.md`,
        owner: meta?.owner ?? "",
        label: meta?.label ?? edge.source,
      });
      queue.push({ id: edge.source, hop: nextHop });
    }
  }

  return {
    target: targetId,
    hops: maxHops,
    impacted_count: impacted.length,
    impacted,
  };
}
