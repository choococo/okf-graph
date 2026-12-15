import type { GraphEdge, GraphNode } from "@/types/graph";
import { endpointId } from "@/utils/graphHelpers";

export interface MindmapHub {
  id: string;
  label: string;
  count: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MindmapGroupPill {
  group: string;
  label: string;
  count: number;
  side: -1 | 1;
  collapsed: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MindmapCardPlacement {
  node: GraphNode;
  group: string;
  side: -1 | 1;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MindmapCurve {
  id: string;
  kind: "branch" | "card" | "link";
  sourceId?: string;
  targetId?: string;
  d: string;
}

export interface MindmapBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface MindmapLayoutResult {
  hub: MindmapHub;
  groups: MindmapGroupPill[];
  cards: MindmapCardPlacement[];
  curves: MindmapCurve[];
  crossLinks: MindmapCurve[];
  bounds: MindmapBounds;
  allGroupNames: Array<{ group: string; count: number }>;
}

export const HUB_WIDTH = 196;
export const HUB_HEIGHT = 44;
export const GROUP_WIDTH = 148;
export const GROUP_HEIGHT = 36;
export const CARD_WIDTH = 264;
export const CARD_HEIGHT = 142;

const CARD_GAP_Y = 18;
const GROUP_GAP_Y = 34;
const SINGLE_SIDE_X = 290;
const GROUP_OFFSET_X = 250;
const CARD_OFFSET_X = 560;

function cubicHorizontalPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.abs(x2 - x1);
  const ctrl = Math.max(36, dx * 0.48);
  const c1x = x1 + (x2 >= x1 ? ctrl : -ctrl);
  const c2x = x2 - (x2 >= x1 ? ctrl : -ctrl);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${y1.toFixed(1)}, ${c2x.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function sortNodesForCards(nodes: GraphNode[]): GraphNode[] {
  const impRank = (v?: string | null): number =>
    v === "high" ? 3 : v === "medium" ? 2 : v === "low" ? 1 : 0;
  return [...nodes].sort((a, b) => {
    if (a.type === "index" && b.type !== "index") return -1;
    if (b.type === "index" && a.type !== "index") return 1;
    const diff = impRank(b.importance) - impRank(a.importance);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Compute a balanced bilateral Card Mindmap layout around a central workspace hub.
 * - Single-group mode: Hub at (0,0) with cards fanned symmetrically Left & Right.
 * - Multi-group mode: Hub at (0,0) -> balanced Left/Right Group pills -> Memory Cards.
 */
export function computeMindmapLayout(params: {
  nodes: GraphNode[];
  links: GraphEdge[];
  rootTitle: string;
  focusedGroup: string | null;
  collapsedGroups?: Set<string>;
}): MindmapLayoutResult {
  const { nodes, links, rootTitle, focusedGroup } = params;
  const collapsed = params.collapsedGroups ?? new Set<string>();

  const groupedMap = new Map<string, GraphNode[]>();
  for (const node of nodes) {
    const g = node.group || "root";
    const list = groupedMap.get(g) ?? [];
    list.push(node);
    groupedMap.set(g, list);
  }

  const sortedGroups = [...groupedMap.entries()]
    .map(([group, list]) => ({ group, nodes: sortNodesForCards(list) }))
    .sort((a, b) => {
      if (a.group === "root") return -1;
      if (b.group === "root") return 1;
      return b.nodes.length - a.nodes.length || a.group.localeCompare(b.group);
    });

  const allGroupNames = sortedGroups.map((g) => ({ group: g.group, count: g.nodes.length }));
  const activeGroups =
    focusedGroup && groupedMap.has(focusedGroup)
      ? sortedGroups.filter((g) => g.group === focusedGroup)
      : sortedGroups;

  const visibleCount = activeGroups.reduce((sum, g) => sum + g.nodes.length, 0);
  const hub: MindmapHub = {
    id: focusedGroup ? `group:${focusedGroup}` : "workspace-hub",
    label: focusedGroup || rootTitle || "Workspace",
    count: visibleCount,
    x: 0,
    y: 0,
    width: HUB_WIDTH,
    height: HUB_HEIGHT,
  };

  const groups: MindmapGroupPill[] = [];
  const cards: MindmapCardPlacement[] = [];
  const curves: MindmapCurve[] = [];

  if (activeGroups.length === 1) {
    // Direct bilateral fan-out from Hub -> Cards (classic workspace memory canvas)
    const entry = activeGroups[0];
    const leftNodes: GraphNode[] = [];
    const rightNodes: GraphNode[] = [];
    entry.nodes.forEach((node, idx) => {
      if (idx % 2 === 0) leftNodes.push(node);
      else rightNodes.push(node);
    });

    const placeColumn = (col: GraphNode[], side: -1 | 1): void => {
      if (!col.length) return;
      const totalH = col.length * CARD_HEIGHT + (col.length - 1) * CARD_GAP_Y;
      let yCursor = -totalH / 2 + CARD_HEIGHT / 2;
      const cx = side * SINGLE_SIDE_X;
      for (const node of col) {
        cards.push({
          node,
          group: entry.group,
          side,
          x: cx,
          y: yCursor,
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
        });
        const hubEdgeX = side * (HUB_WIDTH / 2);
        const cardEdgeX = cx - side * (CARD_WIDTH / 2);
        curves.push({
          id: `hub-${node.id}`,
          kind: "card",
          targetId: node.id,
          d: cubicHorizontalPath(hubEdgeX, 0, cardEdgeX, yCursor),
        });
        yCursor += CARD_HEIGHT + CARD_GAP_Y;
      }
    };

    placeColumn(leftNodes, -1);
    placeColumn(rightNodes, 1);
  } else if (activeGroups.length > 1) {
    // Balance groups across Left & Right by total vertical height
    type GroupEntry = { group: string; nodes: GraphNode[]; blockHeight: number };
    const leftGroups: GroupEntry[] = [];
    const rightGroups: GroupEntry[] = [];
    let leftHeight = 0;
    let rightHeight = 0;

    for (const g of activeGroups) {
      const isCollapsed = collapsed.has(g.group);
      const count = isCollapsed ? 0 : g.nodes.length;
      const blockHeight = count > 0 ? count * CARD_HEIGHT + (count - 1) * CARD_GAP_Y : GROUP_HEIGHT;
      const item: GroupEntry = { group: g.group, nodes: g.nodes, blockHeight };
      if (leftHeight <= rightHeight) {
        leftGroups.push(item);
        leftHeight += blockHeight + GROUP_GAP_Y;
      } else {
        rightGroups.push(item);
        rightHeight += blockHeight + GROUP_GAP_Y;
      }
    }

    const placeSideGroups = (sideGroups: GroupEntry[], side: -1 | 1): void => {
      if (!sideGroups.length) return;
      const totalH =
        sideGroups.reduce((s, g) => s + g.blockHeight, 0) + (sideGroups.length - 1) * GROUP_GAP_Y;
      let topY = -totalH / 2;

      for (const g of sideGroups) {
        const isCollapsed = collapsed.has(g.group);
        const groupCenterY = topY + g.blockHeight / 2;
        const gx = side * GROUP_OFFSET_X;
        groups.push({
          group: g.group,
          label: g.group,
          count: g.nodes.length,
          side,
          collapsed: isCollapsed,
          x: gx,
          y: groupCenterY,
          width: GROUP_WIDTH,
          height: GROUP_HEIGHT,
        });

        const hubEdgeX = side * (HUB_WIDTH / 2);
        const groupInnerX = gx - side * (GROUP_WIDTH / 2);
        curves.push({
          id: `branch-${g.group}`,
          kind: "branch",
          d: cubicHorizontalPath(hubEdgeX, 0, groupInnerX, groupCenterY),
        });

        if (!isCollapsed) {
          let cardY = topY + CARD_HEIGHT / 2;
          const cx = side * CARD_OFFSET_X;
          const groupOuterX = gx + side * (GROUP_WIDTH / 2);
          const cardInnerX = cx - side * (CARD_WIDTH / 2);
          for (const node of g.nodes) {
            cards.push({
              node,
              group: g.group,
              side,
              x: cx,
              y: cardY,
              width: CARD_WIDTH,
              height: CARD_HEIGHT,
            });
            curves.push({
              id: `card-${g.group}-${node.id}`,
              kind: "card",
              sourceId: g.group,
              targetId: node.id,
              d: cubicHorizontalPath(groupOuterX, groupCenterY, cardInnerX, cardY),
            });
            cardY += CARD_HEIGHT + CARD_GAP_Y;
          }
        }

        topY += g.blockHeight + GROUP_GAP_Y;
      }
    };

    placeSideGroups(leftGroups, -1);
    placeSideGroups(rightGroups, 1);
  }

  // Compute explicit wiki-link / citation cross-link curves between visible cards
  const cardById = new Map(cards.map((c) => [c.node.id, c]));
  const crossLinks: MindmapCurve[] = [];
  const seenPairs = new Set<string>();
  for (const edge of links) {
    if (edge.relation === "hierarchy") continue;
    const sId = endpointId(edge.source);
    const tId = endpointId(edge.target);
    if (sId === tId) continue;
    const sc = cardById.get(sId);
    const tc = cardById.get(tId);
    if (!sc || !tc) continue;
    const key = `${sId}->${tId}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);

    // Connect outer/inner edges with a gentle sweeping arc
    let x1: number;
    let x2: number;
    if (sc.side === tc.side) {
      x1 = sc.x + sc.side * (sc.width / 2);
      x2 = tc.x + tc.side * (tc.width / 2);
      const bow = sc.side * Math.min(140, 48 + Math.abs(tc.y - sc.y) * 0.22);
      crossLinks.push({
        id: `xlink-${key}`,
        kind: "link",
        sourceId: sId,
        targetId: tId,
        d: `M ${x1.toFixed(1)} ${sc.y.toFixed(1)} C ${(x1 + bow).toFixed(1)} ${sc.y.toFixed(1)}, ${(x2 + bow).toFixed(1)} ${tc.y.toFixed(1)}, ${x2.toFixed(1)} ${tc.y.toFixed(1)}`,
      });
    } else {
      x1 = sc.x - sc.side * (sc.width / 2);
      x2 = tc.x - tc.side * (tc.width / 2);
      crossLinks.push({
        id: `xlink-${key}`,
        kind: "link",
        sourceId: sId,
        targetId: tId,
        d: cubicHorizontalPath(x1, sc.y, x2, tc.y),
      });
    }
  }

  let minX = -HUB_WIDTH / 2;
  let maxX = HUB_WIDTH / 2;
  let minY = -HUB_HEIGHT / 2;
  let maxY = HUB_HEIGHT / 2;

  for (const g of groups) {
    minX = Math.min(minX, g.x - g.width / 2);
    maxX = Math.max(maxX, g.x + g.width / 2);
    minY = Math.min(minY, g.y - g.height / 2);
    maxY = Math.max(maxY, g.y + g.height / 2);
  }
  for (const c of cards) {
    minX = Math.min(minX, c.x - c.width / 2);
    maxX = Math.max(maxX, c.x + c.width / 2);
    minY = Math.min(minY, c.y - c.height / 2);
    maxY = Math.max(maxY, c.y + c.height / 2);
  }

  const pad = 64;
  minX -= pad;
  maxX += pad;
  minY -= pad;
  maxY += pad;

  return {
    hub,
    groups,
    cards,
    curves,
    crossLinks,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
    allGroupNames,
  };
}
