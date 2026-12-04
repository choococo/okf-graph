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
    <div class="page-inner">
      <div class="page-header">
        <div>
          <h2>Lint</h2>
          <p class="muted-text tabular">
            {{ store.lintReport?.root ?? "N/A" }} · {{ store.lintReport?.files_checked ?? 0 }} files
            checked
          </p>
        </div>
        <div class="header-tags">
          <span class="meta-chip danger tabular"
            >Errors {{ store.lintReport?.error_count ?? 0 }}</span
          >
          <span class="meta-chip accent tabular">
            Warnings {{ store.lintReport?.warning_count ?? 0 }}
          </span>
        </div>
      </div>

      <div class="surface-card">
        <el-empty v-if="!issues.length" description="No lint issues found" />

        <el-table v-else :data="issues" stripe style="width: 100%" @row-click="locateNode">
          <el-table-column prop="severity" label="Severity" width="110">
            <template #default="{ row }">
              <span class="meta-chip" :class="row.severity === 'error' ? 'danger' : 'accent'">
                {{ row.severity === "error" ? "Error" : "Warning" }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="code" label="Code" width="190" />
          <el-table-column prop="file" label="File" width="240" />
          <el-table-column prop="line" label="Line" width="80" />
          <el-table-column prop="message" label="Message" />
          <el-table-column label="Action" width="110">
            <template #default="{ row }">
              <button type="button" class="chip-btn" @click.stop="locateNode(row)">Locate</button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>
  </div>
</template>
