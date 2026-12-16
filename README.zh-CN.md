# okf-graph

[English](./README.md) | **中文**

[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Pure Canvas 2D & 3D](https://img.shields.io/badge/Canvas-零依赖%202D%20%26%203D-2563eb.svg)](#核心特性)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0ea5e9.svg)](https://choococo.github.io/okf-graph/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)

基于 **Vue 3 + TypeScript + Vite + Pinia + Vue Router（Hash 模式）+ Element Plus** 与 **零依赖纯 HTML5 Canvas 2D / 3D 引擎** 构建的纯前端 **OKF 知识图谱工作台**。

`okf-graph` 直接消费 [`okf-memory`](https://github.com/choococo/okf-memory)（`okf graph`）导出的标准 Graph JSON v0.1.0（或任意兼容 OKF 契约的后端服务），提供类似 Obsidian 的产品级交互体验：2D/3D 无缝切换、`⌘K` 快速跳转、Local Graph 局部子图、N-hop 变更影响高亮、可点击 `[[双链]]`、Markdown 预览编辑与 Lint 体检视图。

---

## 界面预览

### 2D 知识图谱与节点检查器

![OKF Graph 2D 视图与节点检查器](./docs/images/graph-2d-inspector.png)

### N-hop 变更影响分析（Blast Radius）

![OKF Graph 影响分析视图](./docs/images/graph-impact.png)

### 3D 纯 Canvas 空间视图（零 Three.js 依赖）

![OKF Graph 3D 空间视图](./docs/images/graph-3d.png)

### Obsidian Prism 浅色模式与显示配置面板

![OKF Graph Obsidian Prism 浅色模式](./docs/images/graph-light-prism.png)

### 卡片导图视图（结构化记忆白板）

![OKF Graph 卡片导图视图](./docs/images/graph-cards-mindmap.png)

---

## 核心特性

- **零依赖纯 HTML5 Canvas 2D / 3D 引擎**：彻底移除 Three.js / WebGL / `force-graph`，自研 `SpatialCanvas2D` 与 `SpatialCanvas3D` 引擎——基于 SoA 紧凑型 TypedArray 内存布局、零 GC 扁平链表 O(N) 空间哈希网格、分桶批处理 `ctx.stroke()`、视口裁剪与按需渲染（静止 0% CPU），可流畅承载 **5,000–10,000+ 节点**。
- **Obsidian 级交互与美化控制**：
  - `⌘K` Quick Switcher 快速检索（`↑/↓/↵/Esc`）、节点检查器 `←/→` 历史回溯与面包屑、可折叠 `Properties`、`Backlinks`/`Outgoing` 双向悬停高亮联动；
  - 支持 **Local Graph**（快捷键 `L`，`1/2/3`-hop 局部隔离）、无抖动 **Force / Radial / Tree** 布局、**Replay layout** 生长动画与左下角实时悬停节点读数；
  - 可折叠 **Settings** 面板（`Display`：`Filename/Title`、强调色切换、`Arrows`、`Dot Grid` / `Spatial Guides`、`Text Fade`、`Node Size`、`Link Thickness`；`Forces` 力学调优；`Filters & Types` 分组悬停聚光）。
- **石墨暗色 & Obsidian Prism 浅色双主题**：防刺眼低饱和蓝灰画布（`#e8eef5` + `#2563eb` Prism Blue 主轴）搭配专属高对比度浅/暗节点色阶。
- **零后端即开即用 + 实时 API 双模式**：
  - 未连接后端时自动加载内置 22 节点企业示例大脑（并支持一键切换 10 节点个人开发记忆示例）；
  - 点击右上角 **Import JSON** 直接离线导入 `okf graph . --format json` 导出的任意图谱；
  - 配置 `VITE_API_BASE`（或开发代理）即可无缝对接实时后端读写 `.md`。
- **变更影响分析 & 体检视图**：支持 1-hop / 2-hop Blast Radius 高亮；独立 `#/lint` 页面展示所有告警并一键跳转聚焦节点。
- **卡片导图视图（`2D | 3D | Cards`）**：新增双侧平衡记忆白板（`MindmapCanvas`），支持工作区总览与单分组聚焦放射布局；卡片直显 `importance`（重要性）、`confidence`（置信度）、`evidence_count`（来源证据数）、`code_refs` 代码绑定数与摘要，悬停高亮 `[[双链]]` 跨组关联弧线，适合个人/团队本地大脑快速扫卡审阅。
- **可嵌入复用**：通过 `src/index.ts` 导出 `GraphCanvas`、`MindmapCanvas`、`NodeInspector` 与 `useGraphStore`，方便直接集成到其他 Vue Web 平台或插件中。

---

## 快速开始

需要 **Node.js 20+**：

```bash
git clone https://github.com/choococo/okf-graph.git
cd okf-graph
npm install
npm run dev
```

浏览器打开 `http://localhost:5173` 即可预览内置示例图谱。

也可以点击顶栏 **Import JSON** 直接导入仓库自带的示例数据（[`examples/`](./examples/)）：
- `examples/enterprise-brain.graph.json`：22 节点多领域企业知识图谱示例
- `examples/personal-coding-memory.graph.json`：10 节点个人开发记忆图谱示例

### 对接实时后端（`okf serve`）

**推荐方式（同源托管，零 CORS、无需 `?api=` 参数）**：构建一次 `okf-graph`（`npm run build`）后，直接由 [`okf-memory`](https://github.com/choococo/okf-memory) 在同一回环端口同时托管前端与 API：

```bash
okf serve /path/to/your-okf-repo --port 8765 --static-dir /path/to/okf-graph/dist
# 浏览器直接访问：http://127.0.0.1:8765/?mode=cards
```

`okf-graph` 启动时会自动探测同源 `/api/health` 并实时连库，避免暴露任何跨域接口。

**本地前后端分离开发**：在 `okf serve` 显式指定 `--allow-origin http://127.0.0.1:5173`（默认已禁用通配 `CORS: *`），或在 `.env.local` 中配置 `VITE_API_PROXY`。运行时 `?api=` 仅允许本机回环（`127.0.0.1` / `localhost` / `[::1]`）或同源地址，且所有 Markdown 预览均经过 XSS 净化。

后端接口契约：
- `GET /api/graph`：返回 OKF Graph JSON v0.1.0
- `GET /api/node?id=<id>` / `PUT /api/node`：读取与保存节点 Markdown
- `GET /api/impact?id=<id>&hops=2`：N-hop 下游影响范围分析
- `GET /api/lint`：全库 Lint 健康报告

### 框架无关嵌入模式（`?embed=1` + `postMessage`）

可通过标准 `iframe` 无缝嵌入任意宿主插件、IDE Webview 或企业控制面，彻底避免前端框架冲突：

```html
<iframe
  id="okf-graph-frame"
  src="https://choococo.github.io/okf-graph/?embed=1&theme=dark&mode=2d&api=http://127.0.0.1:8765"
  style="width: 100%; height: 640px; border: 0;"
></iframe>
```

- **支持的 URL 参数**：`embed=1`、`theme=dark|light`、`mode=2d|3d|cards`、`sidebar=0|1`、`node=<id>`、`preset=enterprise|personal`、`api=<http(s)://...>`、`origin=<host-origin>`
- **入站指令（宿主 → iframe）**：`okf-graph:load-graph`、`okf-graph:select-node`、`okf-graph:set-theme`、`okf-graph:set-mode`、`okf-graph:run-impact`、`okf-graph:set-sidebar`、`okf-graph:set-api-base`
- **出站事件（iframe → 宿主）**：`okf-graph:ready`、`okf-graph:node-selected`、`okf-graph:impact-computed`、`okf-graph:theme-changed`、`okf-graph:graph-loaded`、`okf-graph:node-saved`

---

## 代码质量检查与构建

```bash
npm run check         # ESLint + Prettier 格式检查 + vue-tsc 类型检查
npm test              # 运行 Vitest 单元测试与示例 JSON 契约校验
npm run lint:fix      # 自动修复 ESLint 问题
npm run format        # Prettier 自动格式化
npm run build         # 类型检查 + 生产构建（输出到 dist/）
```

## 参考链接

- [Open Knowledge Format (OKF) 官方规范](https://github.com/open-knowledge-format/open-knowledge-format)
- [okf-memory](https://github.com/choococo/okf-memory)
- [okf-harness](https://github.com/choococo/okf-harness)
- [okf-skill](https://github.com/choococo/okf-skill)

## 开源协议

MIT — 详见 [LICENSE](./LICENSE)。
