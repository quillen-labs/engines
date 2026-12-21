import { labelPoint } from './routing.js';
import { containers, ports } from './core.js';
import { storySymbols } from './extensions.js';

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const extent = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);

export function camera(value) {
  return {
    x: finite(value?.x, 0),
    y: finite(value?.y, 0),
    zoom: clamp(extent(value?.zoom, 1), 0.025, 3),
  };
}

// A port and its wire always use the same normalized point on the shape.
function portOffset(shape, side, fraction) {
  const horizontal = side === 'top' || side === 'bottom';
  const t = Math.abs(fraction * 2 - 1);
  let inset = 0;
  if (['decision', 'diamond'].includes(shape)) inset = t / 2;
  if (['ellipse', 'circle', 'connector', 'junction'].includes(shape))
    inset = (1 - Math.sqrt(1 - t * t)) / 2;
  if (shape === 'triangle') inset = horizontal ? (side === 'top' ? t : 0) : (1 - fraction) / 2;
  if (shape === 'io' && !horizontal) inset = 0.12 * (side === 'left' ? 1 - fraction : fraction);
  if (shape === 'manual' && !horizontal) inset = 0.16 * fraction;
  if (shape === 'manualinput' && side === 'top') inset = 0.23 * (1 - fraction);
  if (shape === 'storage' && side === 'right') inset = 0.135 * (1 - t * t);
  if (shape === 'callout' && side === 'bottom') inset = 0.22;
  if (['document', 'documents'].includes(shape) && side === 'bottom') inset = 0.12;
  if (shape === 'documents' && side === 'right') inset = 0.14;
  if (shape === 'database' && horizontal) inset = 0.15 * (1 - Math.sqrt(1 - t * t));
  if (['preparation', 'hexagon'].includes(shape) && !horizontal) inset = 0.14 * t;
  const distance = side === 'right' || side === 'bottom' ? 1 - inset : inset;
  return horizontal ? { x: fraction, y: distance } : { x: distance, y: fraction };
}

export function anchors(node, classic) {
  const kind = node.type ?? 'process';
  const shape =
    classic && !containers.includes(kind) && kind !== 'text'
      ? Object.hasOwn(storySymbols, kind)
        ? storySymbols[kind]
        : kind
      : '';
  const list = ports(node);
  const counts = new Map(),
    offsets = new Map();
  for (const { side } of list) counts.set(side, (counts.get(side) ?? 0) + 1);
  return list.map((p) => {
    const index = (offsets.get(p.side) ?? 0) + 1;
    offsets.set(p.side, index);
    return { ...p, ...portOffset(shape, p.side, index / (counts.get(p.side) + 1)) };
  });
}

// Display nodes are already in parent-first order. Saved positions stay relative.
export function rectangles(nodes) {
  const map = new Map();
  for (const n of nodes) {
    const parent = map.get(n.parentId);
    const x = n.position.x + (parent?.x ?? 0),
      y = n.position.y + (parent?.y ?? 0);
    const width = extent(n.style.width, extent(n.width, 192));
    const height = extent(n.style.height, extent(n.height, 86));
    if (![x, y, x + width, y + height].every(Number.isFinite))
      throw new TypeError('Invalid display bounds');
    map.set(n.id, {
      node: n,
      x,
      y,
      width,
      height,
      hidden: n.hidden || !!parent?.hidden,
      handles: new Map(
        n.data.handles.map((p) => [
          p.id,
          {
            ...p,
            nodeId: n.id,
            position: p.side,
            type: p.direction === 'in' ? 'target' : 'source',
            x: x + p.x * width,
            y: y + p.y * height,
          },
        ]),
      ),
    });
  }
  return map;
}

export function bounds(boxes) {
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const b of boxes) {
    if (!b || b.hidden) continue;
    x = Math.min(x, b.x);
    y = Math.min(y, b.y);
    right = Math.max(right, b.x + b.width);
    bottom = Math.max(bottom, b.y + b.height);
  }
  return x === Infinity
    ? { x: 0, y: 0, width: 0, height: 0 }
    : { x, y, width: right - x, height: bottom - y };
}

export function frame(b, w, h, { maxZoom = 1.1, padding = 0.16 } = {}) {
  const scale = Math.min(w / b.width, h / b.height) / (1 + padding);
  const zoom = clamp(Math.min(maxZoom, scale), 0.025, 3);
  return camera({
    x: (w - b.width * zoom) / 2 - b.x * zoom,
    y: (h - b.height * zoom) / 2 - b.y * zoom,
    zoom,
  });
}

export function resize(box, grip, dx, dy) {
  const left = grip.includes('w'),
    top = grip.includes('n');
  const horizontal = left || grip.includes('e'),
    vertical = top || grip.includes('s');
  let width = Math.max(box.minWidth, box.width + (horizontal ? (left ? -dx : dx) : 0));
  let height = Math.max(box.minHeight, box.height + (vertical ? (top ? -dy : dy) : 0));
  if (box.aspect) {
    const useX = !vertical || (horizontal && Math.abs(dx) >= Math.abs(dy));
    const scale = Math.max(
      box.minWidth / box.width,
      box.minHeight / box.height,
      useX ? width / box.width : height / box.height,
    );
    width = box.width * scale;
    height = box.height * scale;
  }
  return {
    width,
    height,
    x: box.x + (left ? box.width - width : 0),
    y: box.y + (top ? box.height - height : 0),
  };
}

const vectors = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const extend = (p, side, d) => ({
  x: p.x + vectors[side][0] * d,
  y: p.y + vectors[side][1] * d,
});
const xy = (p) => p.x + ' ' + p.y;
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const toward = (a, b, d) => {
  const t = d / length(a, b);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
};

export function wire(a, b, route) {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (route === 'straight') return ['M' + xy(a) + 'L' + xy(b), mid.x, mid.y];
  if (route === 'curve' || route === 'simplebezier' || route === 'default') {
    const reach = clamp(length(a, b) * (route === 'simplebezier' ? 0.3 : 0.46), 24, 260);
    const c = extend(a, a.side, reach),
      d = extend(b, b.side, reach);
    return [
      'M' + xy(a) + 'C' + xy(c) + ' ' + xy(d) + ' ' + xy(b),
      (a.x + b.x + 3 * (c.x + d.x)) / 8,
      (a.y + b.y + 3 * (c.y + d.y)) / 8,
    ];
  }
  const u = extend(a, a.side, 16),
    v = extend(b, b.side, 16);
  const alongX = !!vectors[a.side][0],
    alongEndX = !!vectors[b.side][0];
  const points = [a, u];
  if (alongX !== alongEndX) {
    points.push(alongX ? { x: v.x, y: u.y } : { x: u.x, y: v.y });
  } else {
    const axis = alongX ? 'x' : 'y';
    const direction = vectors[a.side][alongX ? 0 : 1];
    if (a.side === b.side) {
      const turn = direction * Math.max(direction * u[axis], direction * v[axis]);
      points.push({ ...u, [axis]: turn }, { ...v, [axis]: turn });
    } else if (direction * (v[axis] - u[axis]) < 0) {
      const cross = alongX ? 'y' : 'x';
      const turn = mid[cross] + (Math.abs(u[cross] - v[cross]) < 24 ? 60 : 0);
      points.push({ ...u, [cross]: turn }, { ...v, [cross]: turn });
    } else points.push({ ...u, [axis]: mid[axis] }, { ...v, [axis]: mid[axis] });
  }
  points.push(v, b);
  const line = [];
  for (const p of points) {
    const last = line.at(-1),
      prev = line.at(-2);
    if (last && !length(last, p)) continue;
    if (
      prev &&
      ((prev.x === last.x && last.x === p.x && (last.y - prev.y) * (p.y - last.y) >= 0) ||
        (prev.y === last.y && last.y === p.y && (last.x - prev.x) * (p.x - last.x) >= 0))
    )
      line.pop();
    line.push(p);
  }
  let path = 'M' + xy(a);
  for (let i = 1; i < line.length - 1; i++) {
    const p = line[i],
      before = line[i - 1],
      after = line[i + 1];
    const radius = Math.min(7, length(before, p) / 2, length(p, after) / 2);
    path +=
      route === 'step'
        ? 'L' + xy(p)
        : 'L' + xy(toward(p, before, radius)) + 'Q' + xy(p) + ' ' + xy(toward(p, after, radius));
  }
  const label = labelPoint(line);
  return [path + 'L' + xy(b), label.x, label.y];
}
