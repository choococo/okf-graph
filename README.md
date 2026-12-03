# okf-graph

**English** | [中文](./README.zh-CN.md)

[![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000.svg)](https://threejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)

Pure frontend **2D & 3D Knowledge Graph Studio** for **Open Knowledge Format (OKF)** built with **Vue 3 + TypeScript + Vite + Pinia + Vue Router (Hash) + Element Plus + Three.js**.

`okf-graph` consumes the standard Graph JSON v0.1.0 contract exported by [`okf-core`](https://github.com/choococo/okf-core) (or any compatible OKF backend API) and provides an interactive 2D/3D knowledge graph explorer with N-hop Blast Radius highlighting, clickable `[[wiki-links]]`, Markdown preview/editing, and lint diagnostics.

---

## Screenshots

### 2D Knowledge Graph & Node Inspector

![OKF Graph 2D View & Node Inspector](./docs/images/graph-2d-inspector.png)

### N-hop Blast Radius (Impact Analysis)

![OKF Graph Blast Radius Impact](./docs/images/graph-impact.png)

### 3D WebGL View (Three.js)

![OKF Graph 3D WebGL View](./docs/images/graph-3d.png)

---

## Features

- **Pure Vue 3 + TypeScript Architecture**: Powered by Pinia state management, Vue Router (Hash mode: `#/`, `#/lint`, `#/schema`), and Element Plus + Icons with native dark/light theme sync.
- **2D & 3D Interactive Graph**: Toggle seamlessly between 2D Canvas (`force-graph`) and Three.js WebGL 3D (`3d-force-graph` + custom glowing spheres, selection halos, and 3D floating label sprites).
- **Zero-Backend Ready + Live API Support**:
  - Loads a built-in OKF Sample Brain automatically when no backend is attached;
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
- [okf-core](https://github.com/choococo/okf-core)
- [okf-memory](https://github.com/choococo/okf-memory)
- [okf-skill](https://github.com/choococo/okf-skill)

## License

MIT — see [LICENSE](./LICENSE).
