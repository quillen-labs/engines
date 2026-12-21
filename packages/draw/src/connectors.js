export const markerNames = new Set([
  'arrow',
  'bar',
  'dot',
  'circle',
  'circle_outline',
  'triangle',
  'triangle_outline',
  'diamond',
  'diamond_outline',
  'crowfoot_one',
  'crowfoot_many',
  'crowfoot_one_or_many',
])

export function orthogonal(points) {
  return points.every(
    ([x, y], i) =>
      !i || Math.abs(points[i - 1][0] - x) < 1e-6 !== Math.abs(points[i - 1][1] - y) < 1e-6,
  )
}

// Preserve interior turns. Only adjust the segments adjacent to moved anchors.
export function elbowPoints(before, points) {
  const first = points[0],
    last = points.at(-1)
  const dx = first[0] - before[0][0],
    dy = first[1] - before[0][1]
  if (
    Math.abs(last[0] - before.at(-1)[0] - dx) < 1e-6 &&
    Math.abs(last[1] - before.at(-1)[1] - dy) < 1e-6
  ) {
    return before.map(([x, y]) => [x + dx, y + dy])
  }
  const horizontal = (a, b) => Math.abs(a[1] - b[1]) < 1e-6
  if (points.length === 2) {
    if (orthogonal(points)) return points
    const axis = horizontal(...before) ? 0 : 1
    const mid = (first[axis] + last[axis]) / 2
    const a = first.slice(),
      b = last.slice()
    a[axis] = b[axis] = mid
    return [first, a, b, last]
  }
  const route = points.map((p) => p.slice())
  const startAxis = horizontal(before[0], before[1]) ? 1 : 0
  const endAxis = horizontal(before.at(-1), before.at(-2)) ? 1 : 0
  route[1][startAxis] = first[startAxis]
  route.at(-2)[endAxis] = last[endAxis]
  return route
}

export function pathCenter(points) {
  const k = Math.floor(points.length / 2)
  if (points.length % 2) return points[k].slice(0, 2)
  return [0, 1].map((i) => (points[k - 1][i] + points[k][i]) / 2)
}

// Sample a path through every stored vertex. Keep points editable and use
// exactly the same outline for display, selection, clipping and PNG output.
export function curvedPath(points, elbows) {
  const out = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1] ?? b
    if (elbows) {
      if (i === points.length - 1) {
        out.push(b)
        break
      }
      const r = Math.min(
        12,
        Math.hypot(b[0] - a[0], b[1] - a[1]) / 2,
        Math.hypot(c[0] - b[0], c[1] - b[1]) / 2,
      )
      const u = a.map((v, k) => Math.sign(v - b[k]) * r),
        v = c.map((n, k) => Math.sign(n - b[k]) * r)
      for (let j = 0; j <= 6; j++) {
        const t = j / 6
        out.push(b.map((n, k) => n + u[k] * (1 - t) ** 2 + v[k] * t * t))
      }
    } else {
      const prev = points[i - 2] ?? a
      for (let j = 1; j <= 12; j++) {
        const t = j / 12,
          f = t * t * (3 - 2 * t)
        out.push(
          [0, 1].map(
            (k) =>
              a[k] +
              (b[k] - a[k]) * f +
              (t * (1 - t) * ((1 - t) * (b[k] - prev[k]) - t * (c[k] - a[k]))) / 2,
          ),
        )
      }
    }
  }
  return out
}

const cache = new WeakMap()
export function markerPaths(e, createPath) {
  if (!e.markers) return []
  if (!createPath && cache.has(e)) return cache.get(e)
  const paths = []
  for (const which of ['start', 'end']) {
    if (e.heads !== 'both' && (e.heads ?? 'end') !== which) continue
    const kind = e.markers[which] ?? 'arrow'
    const first = which === 'start'
    const [x, y] = e.points.at(first ? 0 : -1),
      [u, v] = e.points.at(first ? 1 : -2)
    const length = Math.hypot(u - x, v - y)
    if (!length) continue
    const r = Math.min(length * 0.48, Math.max(12, e.width * 3))
    const a = ((u - x) * r) / length,
      b = ((v - y) * r) / length
    const p = createPath ? createPath() : new Path2D()
    const at = (i, j) => [x + a * i - b * j, y + b * i + a * j]
    const line = (i, j, k, l) => {
      p.moveTo(...at(i, j))
      p.lineTo(...at(k, l))
    }
    let fill = false
    if (kind === 'arrow') {
      line(1, -0.46, 0, 0)
      p.lineTo(...at(1, 0.46))
    } else if (kind === 'bar') line(0, -0.55, 0, 0.55)
    else if (kind.startsWith('crowfoot')) {
      if (kind.includes('one')) line(0.9, -0.45, 0.9, 0.45)
      if (kind.includes('many')) {
        line(0, -0.5, 0.75, 0)
        p.lineTo(...at(0, 0.5))
      }
    } else {
      fill = !kind.endsWith('_outline')
      if (kind === 'dot' || kind.startsWith('circle')) p.arc(...at(0.4, 0), r * 0.4, 0, 2 * Math.PI)
      else {
        p.moveTo(x, y)
        if (kind.startsWith('diamond')) {
          p.lineTo(...at(0.55, -0.4))
          p.lineTo(...at(1.1, 0))
          p.lineTo(...at(0.55, 0.4))
        } else {
          p.lineTo(...at(1, -0.46))
          p.lineTo(...at(1, 0.46))
        }
        p.closePath()
      }
    }
    paths.push({ path: p, fill, hollow: kind.endsWith('_outline') })
  }
  if (!createPath) cache.set(e, paths)
  return paths
}
