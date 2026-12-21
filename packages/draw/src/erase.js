import { uid, bounds } from './core.js'
import { nibPoints, nibDiameter } from './ink.js'

// Intersect the interval of the stroke segment AB with the swept disk CD.
// In CD coordinates the capsule is a rectangle and two circular caps.
function interval(a, b, c, d, radius) {
  const size = Math.hypot(d[0] - c[0], d[1] - c[1])
  const u = size ? (d[0] - c[0]) / size : 1,
    v = size ? (d[1] - c[1]) / size : 0
  const x = (a[0] - c[0]) * u + (a[1] - c[1]) * v
  const y = (a[1] - c[1]) * u - (a[0] - c[0]) * v
  const dx = (b[0] - a[0]) * u + (b[1] - a[1]) * v
  const dy = (b[1] - a[1]) * u - (b[0] - a[0]) * v
  let lo = 1,
    hi = 0
  function include(l, h) {
    if (h < 0 || l > 1 || h < l) return
    lo = Math.min(lo, Math.max(l, 0))
    hi = Math.max(hi, Math.min(h, 1))
  }
  function slab(p, vel, low, high) {
    if (!vel) return p >= low && p <= high ? [0, 1] : [1, 0]
    const s = (low - p) / vel,
      t = (high - p) / vel
    return [Math.min(s, t), Math.max(s, t)]
  }
  const [l, r] = slab(x, dx, 0, size),
    [top, bottom] = slab(y, dy, -radius, radius)
  include(Math.max(l, top), Math.min(r, bottom))
  const len2 = dx * dx + dy * dy
  for (const cap of [0, size]) {
    const offset = x - cap
    if (!len2) {
      if (Math.hypot(offset, y) <= radius) include(0, 1)
      continue
    }
    const projection = -(offset * dx + y * dy) / len2
    const square = (radius ** 2 - (offset * dy - y * dx) ** 2 / len2) / len2
    if (square >= 0) include(projection - Math.sqrt(square), projection + Math.sqrt(square))
  }
  return hi > lo ? [lo, hi] : null
}

function interpolate(a, b, t) {
  if (t === 0) return a
  if (t === 1) return b
  const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  if (a.length > 2 || b.length > 2) p.push((a[2] ?? 0.5) * (1 - t) + (b[2] ?? 0.5) * t)
  return p
}

const geometry = new WeakMap()
export function cutStroke(e, from, to, radius) {
  if (!geometry.has(e)) geometry.set(e, nibPoints(e))
  const vertices = geometry.get(e)
  const diameter = nibDiameter(e)
  const pad = radius + diameter / 2
  const x0 = Math.min(from[0], to[0]) - pad,
    x1 = Math.max(from[0], to[0]) + pad
  const y0 = Math.min(from[1], to[1]) - pad,
    y1 = Math.max(from[1], to[1]) + pad
  // Cut on the rendered centerline. Keep the surviving radii so taper is not applied twice.
  const source =
    e.strokeVersion === 2
      ? vertices.map(([x, y, r]) => [x, y, Math.min(1, (2 * r) / diameter)])
      : e.points
  const pieces = []
  let current = [source[0]],
    changed = false
  if (vertices.length === 1)
    return interval(vertices[0], vertices[0], from, to, radius + vertices[0][2]) ? [] : [e]
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1],
      b = vertices[i]
    // A cut creates round end caps. Reserve their maximum radius consistently
    // across the sweep so abrupt pressure changes cannot leave detached slivers.
    const cut =
      Math.min(a[0], b[0]) <= x1 &&
      Math.max(a[0], b[0]) >= x0 &&
      Math.min(a[1], b[1]) <= y1 &&
      Math.max(a[1], b[1]) >= y0 &&
      interval(a, b, from, to, e.strokeVersion === 2 ? radius + Math.max(a[2], b[2]) : pad)
    if (!cut) {
      if (!current.length) current.push(source[i - 1])
      current.push(source[i])
      continue
    }
    changed = true
    if (cut[0] > 0) current.push(interpolate(source[i - 1], source[i], cut[0]))
    if (current.length > 1) pieces.push(current)
    current = cut[1] < 1 ? [interpolate(source[i - 1], source[i], cut[1]), source[i]] : []
  }
  if (!changed) return [e]
  if (current.length > 1) pieces.push(current)
  return pieces.map((points, i) => ({
    ...e,
    ...(e.strokeVersion === 2 ? { fragment: true } : {}),
    id: i ? uid() : e.id,
    points,
  }))
}

// Track changes against original IDs so a gesture commits once or can be discarded.
export function sweep(drag, to, index, hit) {
  const { last: from, radius, fragments } = drag
  const box = [
    Math.min(from[0], to[0]) - radius,
    Math.min(from[1], to[1]) - radius,
    Math.max(from[0], to[0]) + radius,
    Math.max(from[1], to[1]) + radius,
  ]
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / radius))
  for (const e of index.query(box)) {
    if (e.locked || e.hidden) continue
    if (drag.partial && e.type === 'pen') {
      const parts = fragments.get(e.id) ?? [e]
      const next = parts.flatMap((part) => {
        const [l, t, r, b] = bounds(part)
        if (l > box[2] || t > box[3] || r < box[0] || b < box[1]) return [part]
        return cutStroke(part, from, to, radius)
      })
      if (next.length !== parts.length || next.some((part, i) => part !== parts[i]))
        fragments.set(e.id, next)
    } else if (!drag.partial && !fragments.has(e.id)) {
      for (let i = 0; i <= steps; i++) {
        if (hit(e, interpolate(from, to, i / steps), radius)) {
          fragments.set(e.id, [])
          break
        }
      }
    }
  }
  drag.last = to
}
