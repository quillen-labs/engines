import { curvedPath, markerNames } from './connectors.js'
// A box has two opposite corners. After a general transform, edge stores the
// first side vector. The other side is the remaining part of the diagonal.
export const boxes = [
  'rectangle',
  'rounded',
  'ellipse',
  'diamond',
  'triangle',
  'star',
  'hexagon',
  'bubble',
  'callout',
  'note',
  'frame',
]
export const closed = (e) => boxes.includes(e.type) || e.type === 'image' || e.type === 'polygon'
export const styleDefaults = {
  finish: 'precise',
  roughness: 1,
  pattern: 'solid',
  dash: 'solid',
  opacity: 1,
  radius: 0,
  heads: 'end',
  sides: 6,
  bend: 0.35,
}
export const styleKeys = ['stroke', 'fill', 'width', ...Object.keys(styleDefaults)]
const valid = (n) => Number.isFinite(n) && Math.abs(n) <= 1e7
export function checkShape(e) {
  if (
    e.fixedSegments !== undefined &&
    (e.type !== 'arrow' ||
      e.route !== 'elbow' ||
      !Array.isArray(e.fixedSegments) ||
      e.fixedSegments.some((i) => !Number.isInteger(i) || i < 2 || i >= e.points.length - 1))
  )
    throw Error('Invalid fixed connector segment')
  if (e.route !== undefined || e.markers !== undefined) {
    if (
      !['arrow', 'line', 'polyline'].includes(e.type) ||
      (e.route !== undefined && !['curve', 'elbow'].includes(e.route)) ||
      (e.markers !== undefined &&
        (!e.markers ||
          typeof e.markers !== 'object' ||
          !['start', 'end'].every((k) => e.markers[k] === null || markerNames.has(e.markers[k]))))
    )
      throw Error('Invalid connector style')
  }
  const {
    finish = styleDefaults.finish,
    roughness = styleDefaults.roughness,
    pattern = styleDefaults.pattern,
    dash = styleDefaults.dash,
    opacity = styleDefaults.opacity,
    radius = styleDefaults.radius,
    heads = styleDefaults.heads,
    sides = styleDefaults.sides,
    bend = styleDefaults.bend,
  } = e
  if (
    !['precise', 'sketch'].includes(finish) ||
    !['solid', 'hatch', 'cross', 'zigzag'].includes(pattern) ||
    !['solid', 'dashed', 'dotted'].includes(dash) ||
    !['none', 'start', 'end', 'both'].includes(heads) ||
    !valid(roughness) ||
    roughness < 0 ||
    roughness > 3 ||
    !valid(opacity) ||
    opacity <= 0 ||
    opacity > 1 ||
    !valid(radius) ||
    radius < 0 ||
    radius > 0.5 ||
    !valid(bend) ||
    Math.abs(bend) > 1 ||
    !Number.isInteger(sides) ||
    sides < 3 ||
    sides > 24
  )
    throw Error('Invalid shape style')
  if (
    e.seed !== undefined &&
    !(typeof e.seed === 'string' && e.seed.length <= 128) &&
    !Number.isFinite(e.seed)
  )
    throw Error('Invalid seed')
  if (
    e.curvature !== undefined &&
    (e.type !== 'curve' ||
      !Array.isArray(e.curvature) ||
      e.curvature.length !== 2 ||
      !e.curvature.every(valid))
  )
    throw Error('Invalid curve direction')
  if (
    e.edge !== undefined &&
    (!(boxes.includes(e.type) || e.type === 'image' || e.type === 'text') ||
      !Array.isArray(e.edge) ||
      e.edge.length !== 2 ||
      !e.edge.every(valid))
  )
    throw Error('Invalid shape axis')
  if (
    e.groupIds !== undefined &&
    (!Array.isArray(e.groupIds) ||
      e.groupIds.length > 32 ||
      new Set(e.groupIds).size !== e.groupIds.length ||
      !e.groupIds.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 128))
  )
    throw Error('Invalid group path')
  for (const key of ['hidden', 'locked'])
    if (e[key] !== undefined && typeof e[key] !== 'boolean')
      throw Error('Invalid visibility or lock')
}
const unit = {
  rectangle: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  diamond: [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5],
  ],
  triangle: [
    [0.5, 0],
    [1, 1],
    [0, 1],
  ],
  bubble: [
    [0, 0],
    [1, 0],
    [1, 0.76],
    [0.46, 0.76],
    [0.16, 1],
    [0.24, 0.76],
    [0, 0.76],
  ],
  callout: [
    [0, 0.2],
    [0.66, 0.2],
    [0.66, 0],
    [1, 0.5],
    [0.66, 1],
    [0.66, 0.8],
    [0, 0.8],
  ],
  note: [
    [0, 0],
    [1, 0],
    [1, 0.72],
    [0.72, 1],
    [0, 1],
  ],
}
export const side = (e) => e.edge || [e.points[1][0] - e.points[0][0], 0]
export function boxPoint(e, [x, y]) {
  const [[a, b], [c, d]] = e.points,
    [u, v] = side(e)
  return [a + x * u + y * (c - a - u), b + x * v + y * (d - b - v)]
}
const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
function soften(points, r) {
  if (!r) return points
  const out = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      a = mix(p, points.at(i - 1), r),
      b = mix(p, points[(i + 1) % points.length], r)
    for (let n = 0; n <= 10; n++) {
      const t = n / 10
      out.push(mix(mix(a, p, t), mix(p, b, t), t))
    }
  }
  return out
}
function curveDirection(e) {
  const [a, b] = e.points
  return e.curvature ?? [b[1] - a[1], a[0] - b[0]]
}
export function outline(e) {
  if (e.route && e.points.length > 2) return curvedPath(e.points, e.route === 'elbow')
  if (e.type === 'curve') {
    const [a, b] = e.points,
      m = mix(a, b, 0.5),
      bend = e.bend ?? 0.35
    const [u, v] = curveDirection(e)
    const c = [m[0] + u * bend, m[1] + v * bend]
    return Array.from({ length: 49 }, (_, i) => mix(mix(a, c, i / 48), mix(c, b, i / 48), i / 48))
  }
  if (!boxes.includes(e.type) && e.type !== 'text' && e.type !== 'image') return e.points
  let vertices = unit[e.type] || unit.rectangle
  if (['ellipse', 'star', 'hexagon'].includes(e.type)) {
    const count = e.type === 'ellipse' ? 128 : e.type === 'star' ? 10 : (e.sides ?? 6)
    vertices = Array.from({ length: count }, (_, i) => {
      const a = (i * 2 * Math.PI) / count - Math.PI / 2,
        r = e.type === 'star' && i % 2 ? 0.215 : 0.5
      return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]
    })
  }
  const r =
    e.type === 'ellipse'
      ? 0
      : (e.radius ?? (e.type === 'rounded' ? 0.22 : e.type === 'bubble' ? 0.12 : 0))
  return soften(vertices, r).map((p) => boxPoint(e, p))
}
export function rawBounds(points) {
  let x = Infinity,
    y = Infinity,
    u = -Infinity,
    v = -Infinity
  for (const [a, b] of points) {
    x = Math.min(x, a)
    y = Math.min(y, b)
    u = Math.max(u, a)
    v = Math.max(v, b)
  }
  return [x, y, u, v]
}
export const center = ([x, y, u, v]) => [(x + u) / 2, (y + v) / 2]
export function transform(e, { pivot: [x, y], sx = 1, sy = 1, angle = 0 }) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const vector = ([a, b]) => [a * sx * c - b * sy * s, a * sx * s + b * sy * c]
  const points = e.points.map(([u, v, ...rest]) => {
    const [a, b] = vector([u - x, v - y])
    return [x + a, y + b, ...rest]
  })
  const result = { ...e, points }
  if (boxes.includes(e.type) || e.type === 'image' || e.type === 'text')
    result.edge = vector(side(e))
  if (e.type === 'curve') result.curvature = vector(curveDirection(e))
  return result
}
export const top = (e) => e.groupIds?.at(-1)
// Innermost first, including all clipping ancestors. A missing parent
// must never turn a clipped object into an unrestricted drawing.
export function frameChain(e, frames) {
  const chain = []
  while (e.frameId) {
    const f = frames?.get(e.frameId)
    if (!f?.legacyFrame || chain.includes(f) || chain.length >= 32)
      throw Error('Missing frame, cyclic frame or nesting too deep')
    chain.push(f)
    e = f
  }
  return chain
}
export function expand(items, ids) {
  const wanted = new Set(ids)
  const groups = new Set(
    items
      .filter((e) => wanted.has(e.id))
      .map(top)
      .filter(Boolean),
  )
  const children = new Map()
  for (const e of items) {
    if (groups.has(top(e))) wanted.add(e.id)
    if (e.frameId) {
      if (!children.has(e.frameId)) children.set(e.frameId, [])
      children.get(e.frameId).push(e.id)
    }
  }
  for (const id of wanted) for (const child of children.get(id) ?? []) wanted.add(child)
  return items.filter((e) => !e.hidden && wanted.has(e.id)).map((e) => e.id)
}
export function units(items) {
  const map = new Map()
  for (const e of items) {
    const key = top(e) ?? e
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(e)
  }
  return [...map.values()]
}
export function inside([x, y], polygon) {
  let contained = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i],
      [c, d] = polygon[j]
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) contained = !contained
  }
  return contained
}
