# okf-graph

**English** | [中文](./README.zh-CN.md)

[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Pure Canvas 2D & 3D](https://img.shields.io/badge/Canvas-Zero--Dep%202D%20%26%203D-2563eb.svg)](#features)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0ea5e9.svg)](https://choococo.github.io/okf-graph/)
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

### Card Mindmap View (Structured Memory Canvas)

![OKF Graph Card Mindmap View](./docs/images/graph-cards-mindmap.png)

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
- **Card Mindmap View (`2D | 3D | Cards`)**: Bilateral workspace whiteboard (`MindmapCanvas`) fanning out structured OKF memory cards from a central workspace/group hub, displaying `importance`, `confidence`, `evidence_count` (sources), `code_refs` bindings, and live `[[wiki-link]]` cross-link arcs on hover — ideal for quick visual scanning of personal/team memory vaults.
- **Embeddable Components**: Reusable `GraphCanvas`, `MindmapCanvas`, `NodeInspector`, and `useGraphStore` exported from `src/index.ts`.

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

### Connecting a Live Backend (`okf serve`)

**Recommended (Same-Origin, Zero CORS & No `?api=` Param):** build `okf-graph` once (`npm run build`) and let [`okf-memory`](https://github.com/choococo/okf-memory) serve both the UI and API on the same loopback origin:

```bash
okf serve /path/to/your-okf-repo --port 8765 --static-dir /path/to/okf-graph/dist
# Then open directly: http://127.0.0.1:8765/?mode=cards
```

`okf-graph` automatically probes same-origin `/api/health` and connects live with zero cross-origin exposure.

**Local Dev Mode (separate Vite port):** pass `--allow-origin http://127.0.0.1:5173` on `okf serve` (wildcard `CORS: *` is disabled by default) or configure Vite's `VITE_API_PROXY` in `.env.local`. Runtime `?api=` is strictly restricted to loopback (`127.0.0.1` / `localhost` / `[::1]`) or same-origin URLs, and all Markdown previews are HTML-sanitized against XSS.

Required backend endpoints:
- `GET /api/graph` — OKF Graph JSON v0.1.0
- `GET /api/node?id=<id>` / `PUT /api/node` — Read & update Markdown node
- `GET /api/impact?id=<id>&hops=2` — N-hop blast radius report
- `GET /api/lint` — OKF lint report

### Framework-Agnostic Embed Mode (`?embed=1` + `postMessage`)

Embed `okf-graph` cleanly inside any host plugin, IDE webview, or enterprise Control Plane via iframe without framework conflicts:

```html
<iframe
  id="okf-graph-frame"
  src="https://choococo.github.io/okf-graph/?embed=1&theme=dark&mode=2d&api=http://127.0.0.1:8765"
  style="width: 100%; height: 640px; border: 0;"
></iframe>
```

- **Supported URL query parameters**: `embed=1`, `theme=dark|light`, `mode=2d|3d|cards`, `sidebar=0|1`, `node=<id>`, `preset=enterprise|personal`, `api=<http(s)://...>`, `origin=<host-origin>`
- **Inbound commands (Host → iframe)**: `okf-graph:load-graph`, `okf-graph:select-node`, `okf-graph:set-theme`, `okf-graph:set-mode`, `okf-graph:run-impact`, `okf-graph:set-sidebar`, `okf-graph:set-api-base`
- **Outbound events (iframe → Host)**: `okf-graph:ready`, `okf-graph:node-selected`, `okf-graph:impact-computed`, `okf-graph:theme-changed`, `okf-graph:graph-loaded`, `okf-graph:node-saved`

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
- [okf-harness](https://github.com/choococo/okf-harness)
- [okf-skill](https://github.com/choococo/okf-skill)

## License

MIT — see [LICENSE](./LICENSE).
