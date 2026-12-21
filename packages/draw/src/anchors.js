import { elbowPoints } from './connectors.js'
import { side } from './geometry.js'

// Carry the actual endpoint in the target's local axes. The caller retains
// focus, gap and fixedPoint metadata for the legacy writer.
export function followPoint(point, before, after) {
  const [[x, y], [r, b]] = before.points,
    [u, v] = side(before)
  const w = r - x - u,
    h = b - y - v
  const det = u * h - v * w
  if (Math.abs(det) < 1e-10) throw Error('Collapsed binding target')
  const a = ((point[0] - x) * h - (point[1] - y) * w) / det
  const c = ((point[1] - y) * u - (point[0] - x) * v) / det
  const [[l, t], [right, bottom]] = after.points,
    [i, j] = side(after)
  return [l + a * i + c * (right - l - i), t + a * j + c * (bottom - t - j)]
}
export function followBindings(before, after) {
  if (!before.some((e) => e.bindings)) return after
  const old = new Map(before.map((e) => [e.id, e])),
    current = new Map(after.map((e) => [e.id, e]))
  return after.map((e) => {
    const prior = old.get(e.id)
    if (!e.bindings || !prior) return e
    let points
    for (const [end, id] of Object.entries(e.bindings)) {
      const a = old.get(id),
        b = current.get(id)
      if (!a || !b || a === b || a.points === b.points) continue
      const k = end === 'start' ? 0 : e.points.length - 1
      points ??= e.points.slice()
      points[k] = followPoint(prior.points[k], a, b)
    }
    return points
      ? { ...e, points: e.route === 'elbow' ? elbowPoints(prior.points, points) : points }
      : e
  })
}
