export type QualityLevel = "low" | "medium" | "high";
export type ViewMode = "2d" | "3d" | "cards";
export type RelationType =
  "depends_on" | "constrains" | "supersedes" | "conflicts_with" | "evidenced_by" | "related";

export interface OKFRelation {
  target: string;
  type: RelationType | string;
  when?: string | null;
  why?: string | null;
}

export interface EdgeSummary {
  id: string;
  relation: "link" | "hierarchy" | "citation";
  semantic?: RelationType | string | null;
  when?: string | null;
  why?: string | null;
}

export interface GraphNode {
  id: string;
  label: string;
  type: string;
  group: string;
  path: string;
  owner: string;
  updated_at: string;
  tags: string[];
  in_degree: number;
  out_degree: number;
  val: number;
  importance?: QualityLevel | null;
  confidence?: QualityLevel | null;
  evidence_count?: number;
  trust?: "verified" | "generated" | null;
  status?: string | null;
  code_refs?: string[];
  summary?: string;
  conflict_count?: number;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

export interface GraphEdge {
  source: string | GraphNode;
  target: string | GraphNode;
  relation: "link" | "hierarchy" | "citation";
  weight: number;
  semantic?: RelationType | string | null;
  when?: string | null;
  why?: string | null;
}

export interface GraphStats {
  node_count: number;
  edge_count: number;
  orphan_count: number;
  broken_link_count: number;
}

export interface GraphExport {
  schema_version: string;
  generated_at: string;
  root: string;
  stats: GraphStats;
  nodes: GraphNode[];
  links: GraphEdge[];
}

export interface NodeDetail {
  id: string;
  path: string;
  title: string;
  type: string;
  group: string;
  owner: string;
  updated_at: string;
  tags: string[];
  importance?: QualityLevel | null;
  confidence?: QualityLevel | null;
  evidence_count?: number;
  trust?: "verified" | "generated" | null;
  status?: string | null;
  code_refs?: string[];
  relations?: OKFRelation[];
  content: string;
  line_count: number;
  inbound: string[];
  outbound: string[];
  inbound_edges?: EdgeSummary[];
  outbound_edges?: EdgeSummary[];
  pending_proposals?: number;
  readonly: boolean;
}

export interface ImpactItem {
  id: string;
  hop: number;
  relation: "link" | "citation";
  semantic?: RelationType | string | null;
  when?: string | null;
  why?: string | null;
  path: string;
  owner: string;
  label: string;
}

export interface ImpactReport {
  target: string;
  hops: number;
  impacted_count: number;
  impacted: ImpactItem[];
}

export interface LintIssue {
  severity: "error" | "warning";
  file: string;
  line: number;
  code: string;
  message: string;
}

export interface LintReport {
  root: string;
  files_checked: number;
  error_count: number;
  warning_count: number;
  errors: LintIssue[];
  warnings: LintIssue[];
}

export type DataSourceMode = "api" | "demo" | "imported";
