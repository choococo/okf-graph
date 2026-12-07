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
        <div v-if="!issues.length" class="empty-state">No lint issues found</div>

        <table v-else class="okf-table">
          <thead>
            <tr>
              <th style="width: 100px">Severity</th>
              <th style="width: 180px">Code</th>
              <th style="width: 220px">File</th>
              <th style="width: 72px">Line</th>
              <th>Message</th>
              <th style="width: 96px; text-align: right">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, idx) in issues"
              :key="`${row.file}-${row.line}-${idx}`"
              @click="locateNode(row)"
            >
              <td>
                <span class="meta-chip" :class="row.severity === 'error' ? 'danger' : 'neutral'">
                  {{ row.severity === "error" ? "Error" : "Warning" }}
                </span>
              </td>
              <td class="mono-cell">{{ row.code }}</td>
              <td class="mono-cell">{{ row.file }}</td>
              <td class="mono-cell tabular">{{ row.line }}</td>
              <td>{{ row.message }}</td>
              <td style="text-align: right">
                <button type="button" class="chip-btn" @click.stop="locateNode(row)">Locate</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
