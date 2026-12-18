import type { GraphExport, ImpactItem, ImpactReport, LintReport } from "@/types/graph";
import { endpointId } from "@/utils/graphHelpers";

export const DEMO_MARKDOWN: Record<string, string> = {
  index: `---
type: index
title: Enterprise Knowledge Root
owner: platform-team
updated_at: 2026-12-03
tags: [root, okf]
---
# Enterprise Knowledge Root

Top-level deterministic map loaded once per session to maximize Prompt Cache reuse.

- [[architecture/index]] — Service topology, tenancy, and storage boundaries
- [[analytics/index]] — Verified KPI definitions and warehouse lineage
- [[runbooks/index]] — Production release, failover, and rollback procedures
- [[policies/index]] — Data privacy and schema review standards
- [[gotchas/pg_pool_timeout]] — Active staging/prod connection pool pitfall
`,
  "architecture/index": `---
type: index
title: Architecture Map
owner: platform-team
updated_at: 2026-12-03
tags: [architecture]
---
# Architecture Map

Core platform subsystems and cross-service invariants:

- [[architecture/gateway]] — Edge TLS termination, rate limits, and routing
- [[architecture/auth_rbac]] — Tenant boundary enforcement and token claims
- [[architecture/event_bus]] — Partitioned async event streaming
- [[architecture/storage_overlay]] — PostgreSQL + Redis layered persistence
`,
  "architecture/gateway": `---
type: architecture
title: API Gateway & Routing
owner: infra-team
updated_at: 2026-12-03
tags: [gateway, http]
---
# API Gateway & Routing

Edge Envoy fleet terminating HTTP/2 traffic before routing to upstream services.

- Enforces JWT verification via [[architecture/auth_rbac]] on every non-health route.
- Emits per-route latency histograms tracked by [[analytics/metrics/latency_p95]].
- Upstream timeout is capped at \`8s\`; retries are disabled on non-idempotent \`POST\` calls.
`,
  "architecture/auth_rbac": `---
type: architecture
title: Multi-Tenant Auth & RBAC
owner: security-team
updated_at: 2026-12-03
tags: [auth, rbac, security]
---
# Multi-Tenant Auth & RBAC

Every authenticated request carries a signed \`org_id\` and \`workspace_id\` claim validated at ingress.

- Tenant metadata and plan entitlements resolve from [[tables/dim_tenants]].
- Row-level isolation requirements are specified in [[sources/rfc_014_tenancy]].
- Service-to-service tokens rotate every 15 minutes with zero shared wildcard keys.
`,
  "architecture/event_bus": `---
type: architecture
title: Async Event Bus
owner: infra-team
updated_at: 2026-12-03
tags: [kafka, events]
---
# Async Event Bus

Domain events are published with an \`idempotency_key\` and partitioned by \`org_id\`.

- Session lifecycle events sink directly into [[tables/dwd_sessions]] every 5 minutes.
- Consumer groups must tolerate at-least-once delivery and schema evolution via Avro.
`,
  "architecture/storage_overlay": `---
type: architecture
title: Layered Storage Engine
owner: platform-team
updated_at: 2026-12-03
tags: [storage, postgres, redis]
---
# Layered Storage Engine

Primary state resides in PostgreSQL 16 with PgBouncer transaction pooling, fronted by Redis read-through caches.

- Connection lifetime tuning must follow [[gotchas/pg_pool_timeout]].
- Keyspace TTL and eviction settings must account for [[gotchas/redis_eviction]].
`,
  "analytics/index": `---
type: index
title: Analytics & Metrics
owner: data-eng
updated_at: 2026-12-03
tags: [analytics]
---
# Analytics & Metrics

Canonical business and reliability metrics backed by audited warehouse tables:

- [[analytics/metrics/wau]] — Weekly Active Users across paid & trial workspaces
- [[analytics/metrics/retention_d7]] — Day-7 cohort retention
- [[analytics/metrics/latency_p95]] — Edge API P95 response latency SLO
`,
  "analytics/metrics/wau": `---
type: metric
title: Weekly Active Users (WAU)
owner: data-eng
updated_at: 2026-12-03
tags: [kpi, growth]
---
# Weekly Active Users (WAU)

Distinct authenticated users with at least one billable interaction over the trailing 7 UTC days.

\`\`\`sql
SELECT COUNT(DISTINCT user_id) AS wau
FROM dwd_user_sessions
WHERE dt >= CURRENT_DATE - INTERVAL '7 days'
  AND is_internal_bot = FALSE;
\`\`\`

- Primary table: [[tables/dwd_sessions]]
- Internal QA bot exclusion list is governed by [[architecture/auth_rbac]].
`,
  "analytics/metrics/retention_d7": `---
type: metric
title: Day-7 Retention
owner: data-eng
updated_at: 2026-12-03
tags: [kpi, retention]
---
# Day-7 Retention

Share of newly activated accounts that record a verified session on day \`+7\` after signup.

- Derived from [[tables/dwd_sessions]] using the same active-user filter as [[analytics/metrics/wau]].
- Cohort window locks at \`02:00 UTC\` once late-arriving mobile events settle.
`,
  "analytics/metrics/latency_p95": `---
type: metric
title: API P95 Latency
owner: sre-team
updated_at: 2026-12-03
tags: [slo, latency]
---
# API P95 Latency

95th percentile gateway-to-origin response time for authenticated API traffic.

- **SLO Target**: \`<= 180 ms\` over a rolling 28-day window.
- Burn-rate alert pages on-call if 5-minute P95 exceeds \`350 ms\` on [[architecture/gateway]].
`,
  "tables/dwd_sessions": `---
type: table
title: dwd_user_sessions
owner: data-eng
updated_at: 2026-12-03
tags: [warehouse, sql]
---
# dwd_user_sessions

Daily partitioned detail table (\`dt\`) storing deduplicated user session spans.

- **Grain**: 1 row per \`(org_id, session_id)\`
- **Upstream**: ingested from [[architecture/event_bus]]
- **Retention**: 400 days online; PII fields hashed at ingest.
`,
  "tables/dim_tenants": `---
type: table
title: dim_enterprise_tenants
owner: data-eng
updated_at: 2026-12-03
tags: [warehouse, tenants]
---
# dim_enterprise_tenants

Slowly changing dimension (SCD Type 2) for workspace tiers, seats, and region residency.

- Referenced by [[architecture/auth_rbac]] to enforce regional data boundaries.
- Synced hourly from billing service; never mutate \`tenant_slug\` in place.
`,
  "runbooks/index": `---
type: index
title: Operations Runbooks
owner: sre-team
updated_at: 2026-12-03
tags: [ops]
---
# Operations Runbooks

Verified operational checklists for production changes and incident response:

- [[runbooks/deploy_prod]] — Standard canary release procedure
- [[runbooks/incident_db]] — Primary database failover playbook
- [[runbooks/rollback]] — Fast canary traffic drain & rollback
`,
  "runbooks/deploy_prod": `---
type: runbook
title: Production Release Runbook
owner: sre-team
updated_at: 2026-12-03
tags: [deploy, release]
---
# Production Release Runbook

1. Confirm all schema diffs passed [[policies/change_review]].
2. Verify PgBouncer pool settings against [[gotchas/pg_pool_timeout]].
3. Shift 5% canary traffic and observe error rate & P95 latency for 15 minutes.
4. If 5xx exceeds \`0.2%\`, immediately execute [[runbooks/rollback]].
`,
  "runbooks/incident_db": `---
type: runbook
title: DB Failover Incident Playbook
owner: sre-team
updated_at: 2026-12-03
tags: [incident, postgres]
---
# DB Failover Incident Playbook

Use when primary PostgreSQL write latency exceeds 2s for 3 consecutive minutes.

- Inspect active PgBouncer waiting clients first (see [[gotchas/pg_pool_timeout]]).
- Promote standby replica via \`pg_ctl promote\` only after fencing old primary.
- Flush stale application connection pools and announce recovery in \`#incident-ops\`.
`,
  "runbooks/rollback": `---
type: runbook
title: Canary Rollback Procedure
owner: sre-team
updated_at: 2026-12-03
tags: [rollback, canary]
---
# Canary Rollback Procedure

Revert canary weight to \`0%\` before investigating root cause.

\`\`\`bash
kubectl argo rollouts abort api-gateway -n prod
kubectl argo rollouts undo api-gateway -n prod
\`\`\`

Log timeline and linked PRs before reopening [[runbooks/deploy_prod]].
`,
  "policies/index": `---
type: index
title: Engineering Policies
owner: eng-leadership
updated_at: 2026-12-03
tags: [policy]
---
# Engineering Policies

Mandatory governance rules enforced across CI pipelines and agent workflows:

- [[policies/data_privacy]] — PII classification, masking, and retention windows
- [[policies/change_review]] — Required approvals for schema and infra changes
`,
  "policies/data_privacy": `---
type: policy
title: PII & Data Retention Policy
owner: security-team
updated_at: 2026-12-03
tags: [compliance, pii]
---
# PII & Data Retention Policy

- Raw email addresses and IP logs must never enter analytical tables unhashed.
- Cross-tenant export jobs require explicit approval under [[sources/rfc_014_tenancy]].
- Deletion requests propagate to warehouse partitions within 72 hours.
`,
  "policies/change_review": `---
type: policy
title: PR & Schema Change Review
owner: eng-leadership
updated_at: 2026-12-03
tags: [review, ci]
---
# PR & Schema Change Review

- Destructive SQL migrations require a two-phase expand/contract rollout.
- Any change touching auth, routing, or pool sizing requires 2 code-owner approvals before [[runbooks/deploy_prod]].
`,
  "gotchas/pg_pool_timeout": `---
type: gotcha
title: PostgreSQL Idle Pool Timeout
owner: backend-team
updated_at: 2026-12-03
tags: [postgres, timeout]
---
# PostgreSQL Idle Pool Timeout

PgBouncer terminates idle server connections after \`300s\`, causing burst \`502\` errors on low-traffic workers.

- Always set \`pool_pre_ping=True\` and \`pool_recycle=240\`.
- Validate worker concurrency before running [[runbooks/deploy_prod]].
`,
  "gotchas/redis_eviction": `---
type: gotcha
title: Redis Prefix Cache Eviction
owner: infra-team
updated_at: 2026-12-03
tags: [redis, cache]
---
# Redis Prefix Cache Eviction

Setting \`maxmemory-policy allkeys-lru\` evicts long-lived session prefix digests during bulk import spikes.

- Separate ephemeral rate-limit keys onto a dedicated Redis DB or use \`volatile-lru\`.
- Coordinate memory ceiling changes with [[architecture/storage_overlay]].
`,
  "sources/rfc_014_tenancy": `---
type: source
title: RFC-014 Multi-Tenant Isolation
owner: security-team
updated_at: 2026-11-20
tags: [rfc, source]
---
# RFC-014 Multi-Tenant Isolation

Approved architecture RFC establishing logical tenant boundaries across compute, cache, and warehouse layers.

- **Status**: Ratified (2026-11-20)
- **Key Rule**: Every SQL query and cache key must be prefixed by verified \`org_id\`.
`,
  "profile/preferences": `---
type: profile
title: Tooling & Style Preferences
owner: developer
updated_at: 2026-12-03
tags: [uv, ruff, vue3]
---
# Tooling & Style Preferences

- Python projects use \`uv\` + \`ruff\` + strict type annotations.
- Frontend tooling uses Vue 3 + TypeScript + Vite with zero unnecessary runtime dependencies.
- Release workflow follows [[playbooks/release_checklist]].
`,
  "profile/environment": `---
type: profile
title: macOS Local Environment
owner: developer
updated_at: 2026-12-03
tags: [macos, nvm]
---
# macOS Local Environment

- Apple Silicon arm64 workstation running Node 22 via \`nvm\` (see [[gotchas/nvm_node22]]).
- Python 3.13 managed via \`uv\`.
`,
  "projects/okf_core": `---
type: architecture
title: okf-core Core Engine
owner: developer
updated_at: 2026-12-03
tags: [python, okf]
---
# okf-core Core Engine

Deterministic Markdown parser, \`[[wiki-link]]\` graph builder, BM25F search, and lint validator.

- Watch [[gotchas/uv_editable_source]] when testing sibling packages locally.
`,
  "projects/okf_memory": `---
type: architecture
title: okf-memory Middleware
owner: developer
updated_at: 2026-12-03
tags: [mcp, memory]
---
# okf-memory Middleware

Three-layer overlay memory engine (L0 company / L1 project / L2 user) with MCP server and CLI.

- Vendors core parsing primitives from [[projects/okf_core]].
- Daily findings are captured into [[journals/2026-12]] before promotion.
`,
  "projects/okf_graph": `---
type: architecture
title: okf-graph Studio
owner: developer
updated_at: 2026-12-03
tags: [vue3, canvas]
---
# okf-graph Studio

Zero-dependency pure HTML5 Canvas 2D & 3D knowledge graph studio consuming Graph JSON v0.1.0 from [[projects/okf_core]].

- Requires Node 22 for Vite builds (see [[gotchas/nvm_node22]]).
`,
  "playbooks/release_checklist": `---
type: runbook
title: Release Checklist
owner: developer
updated_at: 2026-12-03
tags: [git, ci]
---
# Release Checklist

1. Run formatter, linter, typecheck, and full test suite.
2. Verify zero forbidden references or uncommitted scratch files.
3. Align conventions with [[profile/preferences]] before pushing \`main\`.
`,
  "gotchas/nvm_node22": `---
type: gotcha
title: Use Node 22 via nvm
owner: developer
updated_at: 2026-12-03
tags: [node, nvm]
---
# Use Node 22 via nvm

System default Node may lag behind Vite 6 requirements. Export \`$HOME/.nvm/versions/node/v22.22.0/bin\` before running \`npm run build\`.
`,
  "gotchas/uv_editable_source": `---
type: gotcha
title: Sibling Editable uv Sources
owner: developer
updated_at: 2026-12-03
tags: [uv, monorepo]
---
# Sibling Editable uv Sources

Avoid hardcoding relative \`../\` editable paths in published \`pyproject.toml\` files so every repo builds standalone.
`,
  "journals/2026-12": `---
type: journal
title: Journal 2026-12
owner: developer
updated_at: 2026-12-03
tags: [journal]
---
# Journal 2026-12

- \`2026-12-03\`: Replaced WebGL graph stack with pure HTML5 Canvas 2D/3D engine (-1.4 MB bundle, 0% idle CPU).
- \`2026-12-04\`: Added zero-GC flat linked-list spatial hash grid for 5,000–10,000+ node scalability.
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
      file: "tables/dwd_sessions.md",
      line: 1,
      code: "OKF_MISSING_SCHEMA",
      message: "Consider documenting partition retention SLA and column-level PII tags.",
    },
  ],
};

/**
 * Pure client-side N-hop backlink impact computation for Demo / Imported JSON modes.
 */
const STRONG_SEMANTICS = new Set(["depends_on", "constrains", "supersedes", "conflicts_with"]);

export function computeLocalImpact(
  graph: GraphExport,
  targetId: string,
  maxHops: number,
  strongOnly = false
): ImpactReport {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const reverseAdj = new Map<
    string,
    Array<{
      source: string;
      relation: "link" | "citation";
      semantic?: string | null;
      when?: string | null;
      why?: string | null;
    }>
  >();

  for (const edge of graph.links) {
    if (edge.relation === "hierarchy") continue;
    if (strongOnly && (!edge.semantic || !STRONG_SEMANTICS.has(edge.semantic))) {
      continue;
    }
    const src = endpointId(edge.source);
    const dst = endpointId(edge.target);
    const rel: "link" | "citation" = edge.relation === "citation" ? "citation" : "link";
    const list = reverseAdj.get(dst) ?? [];
    list.push({
      source: src,
      relation: rel,
      semantic: edge.semantic ?? null,
      when: edge.when ?? null,
      why: edge.why ?? null,
    });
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
        semantic: edge.semantic ?? null,
        when: edge.when ?? null,
        why: edge.why ?? null,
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
