import { readGraph, check, node, containers, remove } from './core.js';
export function size(n) {
  const dim = (key, d) =>
    [n.style?.[key], n[key], n.measured?.[key]].find((x) => Number.isFinite(x) && x > 0) ?? d;
  return { w: dim('width', 200), h: dim('height', 100) };
}
// Iterative Kosaraju keeps long chains off the call stack.
export function components(ids, out, back) {
  const order = [],
    seen = new Set(),
    parts = [];
  for (const root of ids) {
    if (seen.has(root)) continue;
    const stack = [[root, 0]];
    seen.add(root);
    while (stack.length) {
      const frame = stack.at(-1),
        id = frame[0],
        links = out.get(id);
      if (frame[1] === links.length) {
        order.push(id);
        stack.pop();
        continue;
      }
      const target = links[frame[1]++];
      if (!seen.has(target)) {
        seen.add(target);
        stack.push([target, 0]);
      }
    }
  }
  seen.clear();
  for (const root of order.reverse()) {
    if (seen.has(root)) continue;
    const group = [root];
    seen.add(root);
    for (const id of group)
      for (const source of back.get(id))
        if (!seen.has(source)) {
          group.push(source);
          seen.add(source);
        }
    parts.push(group);
  }
  return parts;
}
function orderedLayers(ids, out, back, tree) {
  const scc = components(ids, out, back),
    owner = new Map();
  scc.forEach((group, i) => group.forEach((id) => owner.set(id, i)));
  const next = scc.map(() => new Set()),
    degrees = scc.map(() => 0),
    rank = scc.map(() => 0);
  for (const id of ids)
    for (const target of out.get(id)) {
      const a = owner.get(id),
        b = owner.get(target);
      if (a !== b && !next[a].has(b)) {
        next[a].add(b);
        degrees[b]++;
      }
    }
  const queue = scc.map((_, i) => i).filter((i) => !degrees[i]);
  // Lay members of a loop in a short sequence, with the return edge outside.
  for (const i of queue)
    for (const j of next[i]) {
      const d = rank[i] + scc[i].length;
      rank[j] = tree && rank[j] ? Math.min(rank[j], d) : Math.max(rank[j], d);
      if (!--degrees[j]) queue.push(j);
    }
  const layers = [],
    offset = scc.map(() => 0);
  for (const id of ids) {
    const i = owner.get(id),
      level = rank[i] + offset[i]++;
    (layers[level] ??= []).push(id);
  }
  const rows = layers.filter(Boolean),
    positions = new Map();
  function sweep(groups, adj) {
    for (const row of groups) {
      const mean = new Map();
      row.forEach((id, index) => {
        const neighbours = adj.get(id).filter((other) => positions.has(other));
        mean.set(
          id,
          neighbours.length
            ? neighbours.reduce((v, k) => v + positions.get(k), 0) / neighbours.length
            : index,
        );
      });
      row.sort((a, b) => mean.get(a) - mean.get(b));
      row.forEach((id, i) => positions.set(id, i));
    }
  }
  sweep(rows, back);
  sweep([...rows].reverse(), out);
  sweep(rows, back);
  return rows;
}
export function layout(
  input,
  { start, direction = 'right', mode = 'layered', column = 88, row = 44, recursive = false } = {},
) {
  const g = readGraph(input);
  check(
    [column, row].every((v) => Number.isFinite(v) && v >= 0),
    'Invalid spacing',
  );
  check(['right', 'left', 'up', 'down'].includes(direction), 'Invalid direction');
  if (direction === 'up' || direction === 'down') [column, row] = [row, column];
  const map = new Map(g.nodes.map((n) => [n.id, n])),
    groups = new Map(),
    edges = new Map(),
    fixed = new Set();
  const vertical = direction === 'down' || direction === 'up',
    reverse = direction === 'left' || direction === 'up';
  for (const n of g.nodes) {
    const p = n.parentId ?? null;
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(n.id);
    if (n.data?.locked) for (let k = n; k; k = map.get(k.parentId)) fixed.add(k.id);
  }
  if (start) check(map.has(start) && !map.get(start).parentId, 'Invalid layout root');
  // Index every edge at its deepest common container once.
  const paths = new Map();
  function path(id) {
    if (!paths.has(id)) {
      const a = [];
      for (let n = map.get(id); n; n = map.get(n.parentId)) a.unshift(n.id);
      paths.set(id, a);
    }
    return paths.get(id);
  }
  for (const e of g.edges) {
    const a = path(e.source),
      b = path(e.target);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (i === a.length || i === b.length) continue;
    const p = a[i - 1] ?? null;
    if (!edges.has(p)) edges.set(p, []);
    edges.get(p).push([a[i], b[i]]);
  }
  function arrange(parent) {
    const children = groups.get(parent);
    if (!children?.length) return;
    if (recursive) for (const id of children) if (!map.get(id).data?.locked) arrange(id);
    const out = new Map(children.map((id) => [id, []])),
      back = new Map(children.map((id) => [id, []]));
    for (const [a, b] of edges.get(parent) ?? []) {
      out.get(a).push(b);
      back.get(b).push(a);
    }
    const pinned = children
      .filter((k) => fixed.has(k))
      .map((k) => ({ ...map.get(k).position, ...size(map.get(k)) }));
    const seen = new Set(),
      pad = parent ? 32 : 0;
    let base = pad + (vertical ? 0 : pad);
    for (const root of !parent && start ? [start, ...children] : children) {
      if (seen.has(root)) continue;
      const ids = [root];
      seen.add(root);
      for (const id of ids)
        for (const list of [out.get(id), back.get(id)])
          for (const k of list)
            if (!seen.has(k)) {
              ids.push(k);
              seen.add(k);
            }
      const layers = orderedLayers(ids, out, back, mode === 'tree');
      const spans = layers.map((layer) =>
        layer.reduce((n, k) => n + size(map.get(k))[vertical ? 'w' : 'h'] + row, -row),
      );
      const max = Math.max(...spans);
      let major = pad + (vertical ? pad : 0),
        end = base;
      if (reverse) {
        layers.reverse();
        spans.reverse();
      }
      layers.forEach((layer, i) => {
        let minor = base + (max - spans[i]) / 2,
          depth = 0;
        for (const id of layer) {
          const n = map.get(id),
            { w, h } = size(n);
          depth = Math.max(depth, vertical ? h : w);
          if (fixed.has(id)) continue;
          let x, y;
          for (;;) {
            x = vertical ? minor : major;
            y = vertical ? major : minor;
            const hit = pinned.find(
              (b) =>
                x < b.x + b.w + row &&
                x + w + row > b.x &&
                y < b.y + b.h + row &&
                y + h + row > b.y,
            );
            if (!hit) break;
            minor = vertical ? hit.x + hit.w + row : hit.y + hit.h + row;
          }
          n.position = { x, y };
          minor += (vertical ? w : h) + row;
          end = Math.max(end, minor);
        }
        major += depth + column;
      });
      base = end + row;
    }
    if (parent && !fixed.has(parent)) {
      const p = map.get(parent);
      const width =
        Math.max(...children.map((id) => map.get(id).position.x + size(map.get(id)).w)) + 32;
      const height =
        Math.max(...children.map((id) => map.get(id).position.y + size(map.get(id)).h)) + 32;
      Object.assign(p, { width, height, style: { ...p.style, width, height } });
    }
  }
  arrange(null);
  return g;
}
export function editSelection(input, ids, action) {
  const g = readGraph(input),
    selected = new Set(ids),
    items = g.nodes.filter((n) => selected.has(n.id));
  check(items.length, 'Select a node first');
  if (action === 'lock') {
    const locked = items.some((n) => !n.data?.locked);
    for (const n of items) n.data = { ...n.data, locked };
    return g;
  }
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  function anchored(n) {
    for (let k = n; k; k = byId.get(k.parentId)) if (k.data?.locked) return true;
    return false;
  }
  check(!items.some(anchored), 'Unlock the selection first');
  const parent = items[0].parentId ?? null;
  check(
    items.every((n) => (n.parentId ?? null) === parent),
    'Select siblings in one group',
  );
  if (action === 'ungroup') {
    const drop = items.filter((n) => containers.includes(n.type)).map((n) => n.id);
    check(drop.length, 'Select a group first');
    check(
      !g.edges.some((e) => drop.includes(e.source) || drop.includes(e.target)),
      'Reconnect group links before ungrouping',
    );
    for (const n of g.nodes)
      if (drop.includes(n.parentId)) {
        const p = byId.get(n.parentId);
        n.position = { x: n.position.x + p.position.x, y: n.position.y + p.position.y };
        if (parent) n.parentId = parent;
        else delete n.parentId;
      }
    return remove(g, drop);
  }
  check(items.length >= 2, 'Select two or more nodes');
  const minX = Math.min(...items.map((n) => n.position.x)),
    minY = Math.min(...items.map((n) => n.position.y));
  const maxX = Math.max(...items.map((n) => n.position.x + size(n).w)),
    maxY = Math.max(...items.map((n) => n.position.y + size(n).h));
  if (action === 'group') {
    const p = node('group', { x: minX - 24, y: minY - 52 }, 'Group');
    if (parent) p.parentId = parent;
    p.style = { width: maxX - minX + 48, height: maxY - minY + 76 };
    for (const n of items) {
      n.position = { x: n.position.x - p.position.x, y: n.position.y - p.position.y };
      n.parentId = p.id;
    }
    g.nodes.push(p);
  } else if (action === 'horizontal' || action === 'vertical') {
    const hor = action === 'horizontal',
      axis = hor ? 'x' : 'y',
      dim = hor ? 'w' : 'h';
    items.sort((a, b) => a.position[axis] - b.position[axis]);
    const gap =
      ((hor ? maxX - minX : maxY - minY) - items.reduce((v, n) => v + size(n)[dim], 0)) /
      (items.length - 1);
    let pos = items[0].position[axis];
    for (const n of items) {
      n.position[axis] = pos;
      pos += size(n)[dim] + Math.max(0, gap);
    }
  } else
    for (const n of items) {
      const { w, h } = size(n),
        p = n.position;
      if (action === 'left') p.x = minX;
      if (action === 'center') p.x = (minX + maxX - w) / 2;
      if (action === 'right') p.x = maxX - w;
      if (action === 'top') p.y = minY;
      if (action === 'middle') p.y = (minY + maxY - h) / 2;
      if (action === 'bottom') p.y = maxY - h;
      if (action === 'size') {
        const { w: width, h: height } = size(items[0]);
        Object.assign(n, { width, height, style: { ...n.style, width, height } });
      }
    }
  return g;
}
