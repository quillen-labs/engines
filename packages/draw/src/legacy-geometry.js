import { rawBounds, side } from './geometry.js'

export class LegacyConversionError extends Error {
  constructor(unsupported) {
    super(unsupported.map((i) => (i.id ? i.id + ' • ' : '') + i.message).join('\n'))
    this.name = 'LegacyConversionError'
    this.unsupported = unsupported
  }
}
export function requireLegacy(ok, code, message, id) {
  if (!ok) throw new LegacyConversionError([{ code, message, ...(id ? { id } : {}) }])
}
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const finite = (n) => Number.isFinite(n) && Math.abs(n) <= 1e7
export const vector = (p) => Array.isArray(p) && p.length === 2 && p.every(finite)
export const rotate = ([x, y], a) => [
  Math.cos(a) * x - Math.sin(a) * y,
  Math.sin(a) * x + Math.cos(a) * y,
]
const center = (points) => {
  const [x, y, r, b] = rawBounds(points)
  return [(x + r) / 2, (y + b) / 2]
}
export const isPath = (e) => ['line', 'polyline', 'arrow', 'pen'].includes(e.type)
export function geometry(e, linear) {
  const { x, y, width: w, height: h, angle = 0 } = e
  const raw = linear
    ? e.points
    : [
        [0, 0],
        [w, h],
      ]
  const [cx, cy] = center(raw)
  const points = raw.map(([a, b]) => {
    const [u, v] = rotate([a - cx, b - cy], angle)
    return [x + cx + u, y + cy + v]
  })
  return linear ? { points } : { points, edge: rotate([w, 0], angle) }
}
export function boxGeometry(e) {
  const [[x, y], [r, b]] = e.points,
    [u, v] = side(e),
    s = r - x - u,
    t = b - y - v
  const width = Math.hypot(u, v),
    height = Math.hypot(s, t)
  requireLegacy(
    width > 0 && height > 0 && Math.abs(u * s + v * t) < 1e-6 * width * height,
    'shear',
    'Cannot encode collapsed or skewed axes',
    e.id,
  )
  const reflected = u * t - v * s < 0
  requireLegacy(!reflected || e.type !== 'text', 'reflection', 'Cannot reflect legacy text', e.id)
  const value = {
    x: (x + r - width) / 2,
    y: (y + b - height) / 2,
    width,
    height,
    angle: Math.atan2(v, u),
  }
  if (e.type === 'image')
    value.scale = [e.scale?.[0] ?? 1, (e.scale?.[1] ?? 1) * (reflected ? -1 : 1)]
  return value
}
export function pathGeometry(e, angle = 0) {
  // Preserve the local rotation, including negative offsets on left-facing lines.
  const local = e.points.map((p) => rotate(p, -angle))
  const [cx, cy] = center(local),
    [x, y] = rotate([cx, cy], angle)
  const [l, t, r, b] = rawBounds(local)
  const [u, v] = local[0]
  const points = local.map(([a, b]) => [a - u, b - v])
  return { x: x + u - cx, y: y + v - cy, width: r - l, height: b - t, angle, points }
}
export const patterns = {
  solid: 'solid',
  hachure: 'hatch',
  'cross-hatch': 'cross',
  zigzag: 'zigzag',
}
export const families = new Map([
  [1, 'Caveat'],
  [2, 'Inter'],
  [3, 'JetBrains Mono'],
  [5, 'Caveat'],
  [6, 'Inter'],
  [7, 'Inter'],
  [8, 'JetBrains Mono'],
  [9, 'Inter'],
])
export const fontCode = (font) => ({ Caveat: 5, Inter: 2, 'JetBrains Mono': 3 })[font]
export function normalColor(value, id) {
  requireLegacy(
    typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value),
    'color',
    'Unsupported color',
    id,
  )
  return value.length === 4 ? '#' + [...value.slice(1)].map((c) => c + c).join('') : value
}
