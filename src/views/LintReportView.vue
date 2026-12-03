<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import { useGraphStore } from "@/stores/graphStore";
import type { LintIssue } from "@/types/graph";

const store = useGraphStore();
const router = useRouter();

const issues = computed<LintIssue[]>(() => {
  if (!store.lintReport) return [];
  return [...store.lintReport.errors, ...store.lintReport.warnings];
});

function locateNode(issue: LintIssue): void {
  const nodeId = issue.file.replace(/\.md$/, "");
  void router.push({ path: "/", query: { node: nodeId } });
}
</script>

<template>
  <div class="page-container">
    <div class="page-header">
      <div>
        <h2>OKF Lint Health Report</h2>
        <p class="muted-text">
          Root: {{ store.lintReport?.root ?? "N/A" }} · Files checked:
          {{ store.lintReport?.files_checked ?? 0 }}
        </p>
      </div>
      <div class="header-tags">
        <el-tag type="danger">Errors: {{ store.lintReport?.error_count ?? 0 }}</el-tag>
        <el-tag type="warning">Warnings: {{ store.lintReport?.warning_count ?? 0 }}</el-tag>
      </div>
    </div>

    <el-empty v-if="!issues.length" description="All OKF health checks passed with zero issues." />

    <el-table v-else :data="issues" stripe border style="width: 100%" @row-click="locateNode">
      <el-table-column prop="severity" label="Severity" width="110">
        <template #default="{ row }">
          <el-tag :type="row.severity === 'error' ? 'danger' : 'warning'" size="small">
            {{ row.severity.toUpperCase() }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="code" label="Code" width="190" />
      <el-table-column prop="file" label="File" width="240" />
      <el-table-column prop="line" label="Line" width="80" />
      <el-table-column prop="message" label="Message" />
      <el-table-column label="Action" width="110">
        <template #default="{ row }">
          <el-button type="primary" link size="small" @click.stop="locateNode(row)">
            Locate
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>
