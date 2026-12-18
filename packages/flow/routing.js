// Rectilinear visibility grid, with an explicit turn cost.
function search(a, b, boxes, lane) {
  const obstacles = boxes.map((r) => ({
    l: r.x - 12,
    r: r.x + r.w + 12,
    t: r.y - 12,
    b: r.y + r.h + 12,
  }));
  const clear = (p, q) =>
    !obstacles.some(
      (r) =>
        Math.min(p.x, q.x) < r.r &&
        Math.max(p.x, q.x) > r.l &&
        Math.min(p.y, q.y) < r.b &&
        Math.max(p.y, q.y) > r.t,
    );
  const x = (a.x + b.x) / 2 + lane,
    y = (a.y + b.y) / 2 + lane;
  for (const path of [
    [a, { x, y: a.y }, { x, y: b.y }, b],
    [a, { x: a.x, y }, { x: b.x, y }, b],
  ])
    if (path.slice(1).every((p, i) => clear(path[i], p))) return path;
  const near = obstacles.filter(
    (r) =>
      r.l < Math.max(a.x, b.x) + 200 &&
      r.r > Math.min(a.x, b.x) - 200 &&
      r.t < Math.max(a.y, b.y) + 200 &&
      r.b > Math.min(a.y, b.y) - 200,
  );
  const xs = new Set([a.x, b.x]),
    ys = new Set([a.y, b.y]);
  for (const r of near) {
    xs.add(r.l);
    xs.add(r.r);
    ys.add(r.t);
    ys.add(r.b);
  }
  const dist = (u, v) => Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
  if (xs.size * ys.size > 40000) return null;
  const open = [{ p: a, cost: 0, score: 0, path: [a] }],
    best = new Map();
  for (let count = 0; open.length && count < 600; count++) {
    open.sort((u, v) => v.score - u.score);
    const { p, cost, path, axis } = open.pop();
    if (!dist(p, b)) return path;
    for (const [key, values] of [
      ['x', xs],
      ['y', ys],
    ]) {
      if (axis === key) continue;
      for (const value of values) {
        const q = { ...p, [key]: value },
          id = [q.x, q.y, key].join(',');
        const price = cost + dist(p, q) + 22;
        if (value === p[key] || price >= (best.get(id) ?? Infinity) || !clear(p, q)) continue;
        best.set(id, price);
        open.push({ p: q, cost: price, score: price + dist(q, b), axis: key, path: [...path, q] });
      }
    }
  }
  return null;
}

const vectors = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
function extend(point, side, d) {
  const [dx, dy] = vectors[side] ?? [0, 0];
  return { x: point.x + dx * d, y: point.y + dy * d };
}
function simplify(path) {
  const result = [];
  for (const p of path) {
    const q = result.at(-1),
      r = result.at(-2);
    if (p.x === q?.x && p.y === q.y) continue;
    if (
      r &&
      ((p.x === q.x && q.x === r.x && (p.y - q.y) * (q.y - r.y) > 0) ||
        (p.y === q.y && q.y === r.y && (p.x - q.x) * (q.x - r.x) > 0))
    )
      result.pop();
    result.push(p);
  }
  return result;
}
export function route(a, b, boxes = [], lane = 0, { from, to, self = false } = {}) {
  const gap = 18 + Math.min(Math.abs(lane) / 4, 8);
  if (a.x === b.x && a.y === b.y) {
    const side = from || 'right',
      cross = ['left', 'right'].includes(side)
        ? lane < 0
          ? 'bottom'
          : 'top'
        : lane < 0
          ? 'left'
          : 'right';
    const turn = extend(a, side, 48 + gap);
    return [a, turn, extend(turn, cross, 34 + gap), extend(a, cross, 34 + gap), b];
  }
  if (self && !boxes.length && from && to && from !== to) {
    // A headless caller can omit boxes. Keep a return path outside opposite ports.
    if (
      (from === 'left' && to === 'right') ||
      (from === 'right' && to === 'left') ||
      (from === 'top' && to === 'bottom') ||
      (from === 'bottom' && to === 'top')
    ) {
      const s = extend(a, from, gap),
        t = extend(b, to, gap);
      if (s.y === t.y) {
        const y = s.y + (lane < 0 ? 1 : -1) * (68 + Math.abs(lane));
        return [a, s, { x: s.x, y }, { x: t.x, y }, t, b];
      }
      if (s.x === t.x) {
        const x = s.x + (lane < 0 ? 1 : -1) * (120 + Math.abs(lane));
        return [a, s, { x, y: s.y }, { x, y: t.y }, t, b];
      }
    }
  }
  const source = extend(a, from, gap),
    target = extend(b, to, gap);
  // Separate parallel runs even when their endpoints have a common coordinate.
  const sameHorizontal = source.y === target.y;
  if (lane && (sameHorizontal || source.x === target.x)) {
    const shift = (p) => (sameHorizontal ? { x: p.x, y: p.y + lane } : { x: p.x + lane, y: p.y });
    const middle = search(shift(source), shift(target), boxes, 0);
    if (middle) return simplify([a, source, ...middle, target, b]);
  }
  const path = search(source, target, boxes, lane);
  if (path) return simplify([a, ...path, b]);
  // The caller can draw a stepped path if the bounded search was exhausted.
  return null;
}
export function labelPoint(points) {
  let best = 0,
    result = points[0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      score = Math.hypot(a.x - b.x, a.y - b.y) * (a.y === b.y ? 1.4 : 1);
    if (score > best) {
      result = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      best = score;
    }
  }
  return result;
}
export function lanes(edges) {
  const groups = new Map(),
    output = new Map();
  for (const e of edges) {
    const key = JSON.stringify([e.source, e.target].sort());
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  for (const list of groups.values())
    list.forEach((e, i) => output.set(e.id, (i - (list.length - 1) / 2) * 18));
  return output;
}
// A canvas owns its index and cache. Geometry in the search window is part of the key.
export function makeRouter(boxes, cache = new Map()) {
  const cells = new Map(),
    oversized = [],
    side = 320;
  function visit(x, y, w, h, fn) {
    const l = Math.floor(x / side),
      t = Math.floor(y / side),
      r = Math.floor((x + w) / side),
      b = Math.floor((y + h) / side);
    if (![l, t, r, b].every(Number.isSafeInteger) || (r - l + 1) * (b - t + 1) > 256) return false;
    for (let i = l; i <= r; i++) for (let j = t; j <= b; j++) fn(i + ',' + j);
    return true;
  }
  for (const box of boxes)
    if (
      !visit(box.x, box.y, box.w, box.h, (key) => {
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(box);
      })
    )
      oversized.push(box);
  return (id, a, b, lane, options) => {
    const found = new Set(oversized),
      margin = 240 + Math.abs(lane);
    const ok = visit(
      Math.min(a.x, b.x) - margin,
      Math.min(a.y, b.y) - margin,
      Math.abs(a.x - b.x) + margin * 2,
      Math.abs(a.y - b.y) + margin * 2,
      (key) => {
        for (const box of cells.get(key) ?? []) found.add(box);
      },
    );
    const nearby = ok ? [...found] : boxes;
    const signature = JSON.stringify([a, b, lane, options, nearby]);
    const old = cache.get(id);
    if (old?.signature === signature) return old.path;
    const path = route(a, b, nearby, lane, options);
    if (cache.size >= 10000) cache.clear();
    cache.set(id, { signature, path });
    return path;
  };
}
export function reroute(g, ids = null, reset = false) {
  const selected = ids && new Set(ids);
  return {
    ...g,
    edges: g.edges.map((e) => {
      if (
        (selected && !selected.has(e.id)) ||
        (!reset && (e.data?.points?.length || ['curve', 'straight'].includes(e.data?.route)))
      )
        return e;
      const data = { ...e.data, route: 'avoid' };
      if (reset) delete data.points;
      return { ...e, data };
    }),
  };
}
