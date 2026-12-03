import { createRouter, createWebHashHistory } from "vue-router";
import GraphStudioView from "@/views/GraphStudioView.vue";
import LintReportView from "@/views/LintReportView.vue";
import SchemaView from "@/views/SchemaView.vue";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: "/",
      name: "studio",
      component: GraphStudioView,
    },
    {
      path: "/lint",
      name: "lint",
      component: LintReportView,
    },
    {
      path: "/schema",
      name: "schema",
      component: SchemaView,
    },
  ],
});

export default router;
