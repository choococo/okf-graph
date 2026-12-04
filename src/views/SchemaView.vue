<script setup lang="ts">
import { ElMessage } from "element-plus";
import { CopyDocument } from "@element-plus/icons-vue";

const sampleJson = `{
  "schema_version": "0.1.0",
  "generated_at": "2026-12-03T10:00:00Z",
  "root": "/path/to/okf-brain",
  "stats": {
    "node_count": 42,
    "edge_count": 68,
    "orphan_count": 0,
    "broken_link_count": 0
  },
  "nodes": [
    {
      "id": "analytics/metrics/active_users",
      "label": "Weekly Active Users (WAU)",
      "type": "metric",
      "group": "analytics/metrics",
      "path": "analytics/metrics/active_users.md",
      "owner": "data-eng",
      "updated_at": "2026-12-03",
      "tags": ["kpi", "core"],
      "in_degree": 5,
      "out_degree": 2,
      "val": 7
    }
  ],
  "links": [
    {
      "source": "analytics/metrics/active_users",
      "target": "analytics/tables/session_events",
      "relation": "citation",
      "weight": 1
    }
  ]
}`;

async function copySample(): Promise<void> {
  await navigator.clipboard.writeText(sampleJson);
  ElMessage.success("Copied OKF Graph JSON v0.1.0 sample");
}
</script>

<template>
  <div class="page-container">
    <div class="page-inner">
      <div class="page-header">
        <div>
          <h2>Graph JSON schema</h2>
          <p class="muted-text">
            Export with <code>okf graph . --format json</code> and import from the top bar, or
            connect a live backend via <code>VITE_API_BASE</code>
          </p>
        </div>
        <button type="button" class="ghost-btn accent" @click="copySample">
          <el-icon><CopyDocument /></el-icon>
          <span>Copy sample</span>
        </button>
      </div>

      <pre class="schema-pre"><code>{{ sampleJson }}</code></pre>
    </div>
  </div>
</template>
