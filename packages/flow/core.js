import { symbols } from './extensions.js';
import { parseDocument } from './input.js';
export const sides = ['left', 'right', 'top', 'bottom'];
export const containers = ['group', 'frame', 'lane', 'verticalLane'];
export const newId = () => crypto.randomUUID();
export const clone = (value) => structuredClone(value);
export const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const validId = (v) =>
  typeof v === 'string' &&
  v.trim() !== '' &&
  !['__proto__', 'prototype', 'constructor'].includes(v);
export function check(ok, msg) {
  if (!ok) throw new TypeError(msg);
}
export function safe(value, depth = 0, budget = { remaining: 2_000_000 }) {
  check(--budget.remaining >= 0, 'Document contains too many values');
  check(depth < 80, 'Document nested too deeply');
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    Number.isFinite(value)
  )
    return;
  check(
    Array.isArray(value) ||
      (record(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))),
    'Invalid JSON value',
  );
  if (Array.isArray(value)) check(value.length <= budget.remaining, 'Array is too large');
  for (const k in value) {
    if (!Object.hasOwn(value, k)) continue;
    check(!['__proto__', 'prototype', 'constructor'].includes(k), 'Unsafe property');
    safe(value[k], depth + 1, budget);
  }
}
export function ports(node) {
  const list = node.data?.ports ?? sides;
  check(Array.isArray(list), 'Invalid ports');
  return list.map((p) =>
    typeof p === 'string' ? { id: p, side: sides.includes(p) ? p : 'right' } : p,
  );
}
export function readGraph(input) {
  const text = typeof input === 'string';
  const source = text ? parseDocument(input) : input;
  safe(source);
  const g = text ? source : clone(source);
  check(record(g) && Array.isArray(g.nodes), 'Invalid graph');
  check(
    g.quillenFlowVersion === undefined || [1, 2].includes(g.quillenFlowVersion),
    'Unknown graph version',
  );
  if (g.edges == null) g.edges = [];
  check(Array.isArray(g.edges), 'Invalid edges');
  const nodes = new Map(),
    edges = new Set(),
    handles = new Map();
  for (const n of g.nodes) {
    check(validId(n?.id) && !nodes.has(n.id), 'Missing or duplicate node');
    check(
      ['width', 'height'].every((k) => n[k] == null || (Number.isFinite(n[k]) && n[k] > 0)),
      'Invalid dimensions',
    );
    check(
      Number.isFinite(n.position?.x) && Number.isFinite(n.position?.y),
      'Invalid node coordinates',
    );
    check(
      (n.data == null || record(n.data)) && (n.type == null || validId(n.type)),
      'Invalid node data',
    );
    const ids = new Map();
    for (const p of ports(n)) {
      check(
        validId(p?.id) &&
          !ids.has(p.id) &&
          sides.includes(p.side) &&
          (!p.direction || ['in', 'out', 'both'].includes(p.direction)),
        'Invalid port',
      );
      ids.set(p.id, p);
    }
    handles.set(n.id, ids);
    nodes.set(n.id, n);
  }
  for (const n of g.nodes) {
    const seen = new Set([n.id]);
    for (let key = n.parentId; key != null; key = nodes.get(key).parentId) {
      check(nodes.has(key) && !seen.has(key) && seen.size <= 64, 'Broken or recursive group');
      seen.add(key);
    }
  }
  for (const e of g.edges) {
    check(validId(e?.id) && !edges.has(e.id), 'Missing or duplicate edge');
    check(nodes.has(e.source) && nodes.has(e.target), 'Broken connection');
    check(e.data == null || record(e.data), 'Invalid edge data');
    for (const end of ['source', 'target']) {
      const h = e[end + 'Handle'];
      if (h == null) continue;
      const port = handles.get(e[end]).get(h);
      check(
        port && port.direction !== (end === 'source' ? 'in' : 'out'),
        'Invalid ' + end + ' port on ' + e.id,
      );
    }
    const pts = e.data?.points;
    check(
      pts == null ||
        (Array.isArray(pts) && pts.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))),
      'Invalid waypoints',
    );
    edges.add(e.id);
  }
  return g;
}
export function project(kind = 'diagram', title = 'Untitled diagram') {
  return {
    quillenFlowVersion: 2,
    id: newId(),
    revision: 0,
    kind,
    metadata: { title },
    nodes: [],
    edges: [],
    extensions: {},
    resources: {},
    ...(kind === 'scenario' ? { scenario: { variables: {}, inventory: {} } } : {}),
  };
}
export function node(type, position, label = type) {
  return {
    id: newId(),
    type,
    position,
    data: { label },
    ...(containers.includes(type)
      ? {
          style:
            type === 'verticalLane' ? { width: 270, height: 550 } : { width: 480, height: 280 },
        }
      : Object.hasOwn(symbols, type)
        ? { style: { width: symbols[type].width, height: symbols[type].height } }
        : {}),
  };
}
export function absolute(n, byId) {
  let { x, y } = n.position;
  while (n.parentId) {
    n = byId.get(n.parentId);
    x += n.position.x;
    y += n.position.y;
  }
  return { x, y };
}
export function remove(g, ids, links = []) {
  const drop = new Set(ids),
    map = new Map(g.nodes.map((n) => [n.id, n]));
  return {
    ...g,
    nodes: g.nodes
      .filter((n) => !drop.has(n.id))
      .map((n) => {
        if (!drop.has(n.parentId)) return n;
        const copy = { ...n, position: absolute(n, map) };
        delete copy.parentId;
        return copy;
      }),
    edges: g.edges.filter(
      (e) => !drop.has(e.source) && !drop.has(e.target) && !links.includes(e.id),
    ),
  };
}
export function fragment(g, ids) {
  const selected = new Set(ids),
    byId = new Map(g.nodes.map((n) => [n.id, n]));
  const nodes = g.nodes.filter((n) => {
    while (n) {
      if (selected.has(n.id)) return true;
      n = byId.get(n.parentId);
    }
    return false;
  });
  const keep = new Set(nodes.map((n) => n.id));
  return {
    nodes: nodes.map((n) => {
      if (!n.parentId || keep.has(n.parentId)) return n;
      const c = { ...n, position: absolute(n, byId) };
      delete c.parentId;
      return c;
    }),
    edges: g.edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
  };
}
export function paste(g, part, offset = { x: 48, y: 48 }) {
  const ids = new Map(part.nodes.map((n) => [n.id, newId()]));
  const nodes = part.nodes.map((n) => ({
    ...n,
    id: ids.get(n.id),
    ...(n.parentId
      ? { parentId: ids.get(n.parentId) }
      : { position: { x: n.position.x + offset.x, y: n.position.y + offset.y } }),
  }));
  const edges = part.edges.map((e) => ({
    ...e,
    id: newId(),
    source: ids.get(e.source),
    target: ids.get(e.target),
  }));
  return { ...g, nodes: g.nodes.concat(nodes), edges: g.edges.concat(edges) };
}
export function history(initial, limit = 80) {
  let current = readGraph(initial),
    past = [],
    future = [],
    lastKey = null,
    lastTime = 0;
  return {
    get value() {
      return current;
    },
    get canUndo() {
      return !!past.length;
    },
    get canRedo() {
      return !!future.length;
    },
    commit(next, key = null) {
      const checked = readGraph(next),
        now = Date.now();
      const attachments = Object.values(current.extensions?.quillenFlowMedia?.clips ?? {}).reduce(
        (size, c) => size + (typeof c?.data === 'string' ? c.data.length : 0),
        0,
      );
      const elements = [
        current,
        ...(Array.isArray(current.extensions?.quillenFlowChapters?.items)
          ? current.extensions.quillenFlowChapters.items
          : []),
      ].reduce((count, part) => count + (part?.nodes?.length ?? 0) + (part?.edges?.length ?? 0), 0);
      const depth = Math.max(
        1,
        Math.min(
          limit,
          Math.floor(60000 / Math.max(1, elements)),
          Math.floor((48 * 1024 * 1024) / Math.max(1, attachments)),
        ),
      );
      if (!key || key !== lastKey || now - lastTime > 700) past = [...past, current].slice(-depth);
      lastKey = key;
      lastTime = now;
      future = [];
      current = checked;
      return current;
    },
    undo() {
      lastKey = null;
      if (past.length) {
        future.push(current);
        current = past.pop();
      }
      return current;
    },
    redo() {
      lastKey = null;
      if (future.length) {
        past.push(current);
        current = future.pop();
      }
      return current;
    },
  };
}

// All insertion paths use the same label policy. Never overwrite an authored label.
export function branchLabel(graph, source) {
  if (graph.kind === 'scenario') return 'Continue';
  if (!graph.nodes.some((n) => n.id === source && n.type === 'decision')) return '';
  const used = graph.edges.filter((e) => e.source === source);
  if (used.length >= 2) return '';
  return ['Yes', 'No'].find((s) => !used.some((e) => e.label === s)) ?? '';
}

// Keep bends in travel order when editing the middle of a polyline.
function midpoint(n, nodes) {
  const pos = absolute(n, nodes);
  return {
    x: pos.x + (n.width ?? n.style?.width ?? 192) / 2,
    y: pos.y + (n.height ?? n.style?.height ?? 86) / 2,
  };
}
function splitPath(graph, edge, pos) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const steps = [
    midpoint(nodes.get(edge.source), nodes),
    ...(edge.data?.points ?? []),
    midpoint(nodes.get(edge.target), nodes),
  ];
  let nearest = Infinity,
    at = 0;
  for (let i = 0; i < steps.length - 1; i++) {
    const a = steps[i],
      b = steps[i + 1];
    const x = b.x - a.x,
      y = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((pos.x - a.x) * x + (pos.y - a.y) * y) / (x * x + y * y || 1)),
    );
    const distance = Math.hypot(pos.x - a.x - x * t, pos.y - a.y - y * t);
    if (distance < nearest) {
      nearest = distance;
      at = i;
    }
  }
  const side = (p, fallback) => {
    const dx = p.x - pos.x,
      dy = p.y - pos.y;
    if (!dx && !dy) return fallback;
    return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom';
  };
  return { at, from: side(steps[at], 'left'), to: side(steps[at + 1], 'right') };
}
export function insertWaypoint(graph, edge, pos) {
  const points = [...(edge.data?.points ?? [])];
  const i = points.length ? splitPath(graph, edge, pos).at : 0;
  points.splice(i, 0, pos);
  return points;
}

// A split is one undoable diagram edit. Story waypoints stay on the original edge.
export function splitConnection(graph, id, block) {
  const edge = graph.edges.find((e) => e.id === id);
  check(graph.kind !== 'scenario' && !graph.scenario && edge, 'Choose a diagram connection');
  const data = edge.data ?? {};
  const { at, from, to } = splitPath(graph, edge, midpoint(block));
  const points = data.points ?? [];
  const incoming = {
    ...edge,
    data: {
      ...data,
      points: points.slice(0, at),
      arrow: block.type !== 'junction' && data.arrow !== false,
    },
    target: block.id,
    targetHandle: from,
  };
  const outgoing = {
    ...edge,
    id: newId(),
    source: block.id,
    sourceHandle: to,
    label: '',
    data: { ...data, points: points.slice(at), arrowStart: false },
  };
  return readGraph({
    ...graph,
    nodes: [...graph.nodes, block],
    edges: [...graph.edges.map((e) => (e.id === id ? incoming : e)), outgoing],
  });
}
