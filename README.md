# okf-graph

**English** | [中文](./README.zh-CN.md)

[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Pure Canvas 2D & 3D](https://img.shields.io/badge/Canvas-Zero--Dep%202D%20%26%203D-2563eb.svg)](#features)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)

Pure frontend **2D & 3D Knowledge Graph Studio** for **Open Knowledge Format (OKF)** built with **Vue 3 + TypeScript + Vite + Pinia + Vue Router (Hash) + Element Plus** and a **zero-dependency HTML5 Canvas 2D & 3D engine**.

`okf-graph` consumes the standard Graph JSON v0.1.0 contract exported by [`okf-memory`](https://github.com/choococo/okf-memory) (`okf graph`) (or any compatible OKF backend API) and provides an Obsidian-inspired 2D/3D spatial graph studio with `⌘K` Quick Switcher, Local Graph ego isolation, N-hop Blast Radius highlighting, clickable `[[wiki-links]]`, Markdown preview/editing, and lint diagnostics.

---

## Screenshots

### 2D Knowledge Graph & Node Inspector

![OKF Graph 2D View & Node Inspector](./docs/images/graph-2d-inspector.png)

### N-hop Blast Radius (Impact Analysis)

![OKF Graph Blast Radius Impact](./docs/images/graph-impact.png)

### 3D Pure-Canvas Spatial View (Zero Three.js)

![OKF Graph 3D Spatial View](./docs/images/graph-3d.png)

### Obsidian Prism Light Mode & Display Settings

![OKF Graph Obsidian Prism Light Mode](./docs/images/graph-light-prism.png)

---

## Features

- **Zero-Dependency Pure Canvas 2D & 3D Engine**: No Three.js, WebGL, or `force-graph` bloat — both 2D (`SpatialCanvas2D`) and perspective 3D (`SpatialCanvas3D`) run on Structure-of-Arrays (`Float32Array` / `Uint32Array` / `Int32Array`) buffers, zero-GC flat linked-list O(N) spatial hash grids, batched `ctx.stroke()` edge rendering, frustum culling, and demand-driven `requestAnimationFrame` (0% idle CPU) to scale smoothly to **5,000–10,000+ nodes**.
- **Obsidian-Grade Navigation & Controls**:
  - `⌘K` Quick Switcher modal (`↑/↓/↵/Esc`), Inspector `←/→` history & breadcrumbs, collapsible `Properties`, `Backlinks`/`Outgoing` tabs with live canvas hover-sync;
  - **Local Graph** (`L` shortcut, `1/2/3`-hop ego isolation), **Force / Radial / Tree** cycle-safe layouts, **Replay layout** timelapse animation, and live bottom-left hover readout;
  - Collapsible **Settings** panel (`Display`: `Filename/Title`, accent swatches, `Arrows`, `Dot Grid` / `Spatial Guides`, `Text Fade`, `Node Size`, `Link Thickness`; `Forces`: `Center`, `Repel`, `Link Force`, `Link Distance`; `Filters & Types` with group hover spotlight).
- **Graphite Dark & Obsidian Prism Light Themes**: Anti-glare blue-slate light palette (`#e8eef5` canvas, `#2563eb` Prism Blue hubs) paired with dedicated high-contrast light/dark node palettes.
- **Zero-Backend Ready + Live API Support**:
  - Loads a built-in 22-node Enterprise Brain (and 10-node Personal Memory preset) automatically when no backend is attached;
  - Click **Import JSON** to open any `okf graph . --format json` export offline;
  - Set `VITE_API_BASE` (or Vite `/api` proxy) to connect a live OKF backend for real-time Markdown editing and lint checks.
- **Blast Radius & Lint Diagnostics**: Highlight 1-hop / 2-hop downstream dependents directly on the graph; inspect all lint errors/warnings in `#/lint` with one-click locate.
- **Embeddable Components**: Reusable `GraphCanvas`, `NodeInspector`, and `useGraphStore` exported from `src/index.ts`.

---

## Getting Started

Requires **Node.js 20+**:

```bash
git clone https://github.com/choococo/okf-graph.git
cd okf-graph
npm install
npm run dev
```

Open `http://localhost:5173` — the built-in sample graph loads immediately.

You can also click **Import JSON** in the top bar and open the bundled sample datasets in [`examples/`](./examples/):
- `examples/enterprise-brain.graph.json` — 22-node multi-domain enterprise knowledge graph
- `examples/personal-coding-memory.graph.json` — 10-node personal developer memory graph

### Connecting a Live Backend (Optional)

Configure `VITE_API_BASE` in `.env.local` (or `VITE_API_PROXY` during dev) pointing to any service exposing:
- `GET /api/graph` — OKF Graph JSON v0.1.0
- `GET /api/node?id=<id>` / `PUT /api/node` — Read & update Markdown node
- `GET /api/impact?id=<id>&hops=2` — N-hop blast radius report
- `GET /api/lint` — OKF lint report

---

## Code Quality & Build

```bash
npm run check         # ESLint + Prettier check + vue-tsc typecheck
npm test              # Run Vitest unit & schema validation tests
npm run lint:fix      # Auto-fix ESLint issues
npm run format        # Format with Prettier
npm run build         # Typecheck + production build to dist/
```

## References

- [Open Knowledge Format (OKF) Specification](https://github.com/open-knowledge-format/open-knowledge-format)
- [okf-memory](https://github.com/choococo/okf-memory)
- [okf-skill](https://github.com/choococo/okf-skill)

## License

MIT — see [LICENSE](./LICENSE).
