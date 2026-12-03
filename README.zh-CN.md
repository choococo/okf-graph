# okf-graph

[English](./README.md) | **中文**

[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000.svg)](https://threejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)

基于 **Vue 3 + TypeScript + Vite + Pinia + Vue Router（Hash 模式）+ Element Plus + Three.js** 构建的纯前端 **OKF 2D / 3D 知识图谱工作台**。

`okf-graph` 直接消费 [`okf-core`](https://github.com/choococo/okf-core) 导出的标准 Graph JSON v0.1.0（或任意兼容 OKF 契约的后端服务），提供 2D/3D 无缝切换、N-hop 变更影响高亮、可点击 `[[双链]]`、Markdown 预览编辑与 Lint 体检视图。

---

## 界面预览

### 2D 知识图谱与节点检查器

![OKF Graph 2D 视图与节点检查器](./docs/images/graph-2d-inspector.png)

### N-hop 变更影响分析（Blast Radius）

![OKF Graph 影响分析视图](./docs/images/graph-impact.png)

### 3D WebGL 立体图谱（Three.js）

![OKF Graph 3D WebGL 视图](./docs/images/graph-3d.png)

---

## 核心特性

- **纯前端现代 Vue 3 工程**：采用 Pinia 状态管理、Vue Router（Hash 路由：`#/`、`#/lint`、`#/schema`）、Element Plus + Icons 与原生深浅双主题联动。
- **2D / 3D 交互式知识图谱**：高性能 2D Canvas（`force-graph`）与 Three.js WebGL 3D（`3d-force-graph` + 自定义发光球体、选中光环与 3D 悬浮文字 Sprite 标签）一键切换。
- **零后端即开即用 + 实时 API 双模式**：
  - 未连接后端时自动加载内置 OKF 示例大脑；
  - 点击右上角 **Import JSON** 直接离线导入 `okf graph . --format json` 导出的任意图谱；
  - 配置 `VITE_API_BASE`（或开发代理）即可无缝对接实时后端读写 `.md`。
- **变更影响分析 & 体检视图**：支持 1-hop / 2-hop Blast Radius 高亮；独立 `#/lint` 页面展示所有告警并一键跳转聚焦节点。
- **可嵌入复用**：通过 `src/index.ts` 导出 `GraphCanvas`、`NodeInspector` 与 `useGraphStore`，方便直接集成到其他 Vue Web 平台或插件中。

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

### 对接实时后端（可选）

在 `.env.local` 中配置 `VITE_API_BASE`（或开发态 `VITE_API_PROXY`），对接任意实现以下接口的后端即可：
- `GET /api/graph`：返回 OKF Graph JSON v0.1.0
- `GET /api/node?id=<id>` / `PUT /api/node`：读取与保存节点 Markdown
- `GET /api/impact?id=<id>&hops=2`：N-hop 下游影响范围分析
- `GET /api/lint`：全库 Lint 健康报告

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
- [okf-core](https://github.com/choococo/okf-core)
- [okf-memory](https://github.com/choococo/okf-memory)
- [okf-skill](https://github.com/choococo/okf-skill)

## 开源协议

MIT — 详见 [LICENSE](./LICENSE)。
