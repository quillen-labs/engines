import { center, rawBounds, inside, transform } from './geometry.js'
import { bounds, extent } from './core.js'
export function handles(box, z) {
  const [l, t, r, b] = box,
    [x, y] = center(box),
    pad = 5 / z
  return [
    [x, t - pad - 25 / z, 'rotate'],
    [l - pad, t - pad, 'nw'],
    [r + pad, t - pad, 'ne'],
    [r + pad, b + pad, 'se'],
    [l - pad, b + pad, 'sw'],
    ...(r - l > 28 / z
      ? [
          [x, t - pad, 'n'],
          [x, b + pad, 's'],
        ]
      : []),
    ...(b - t > 28 / z
      ? [
          [l - pad, y, 'w'],
          [r + pad, y, 'e'],
        ]
      : []),
  ]
}
export function findHandle(box, point, z, touch) {
  return handles(box, z).find(
    ([x, y]) => Math.hypot(x - point[0], y - point[1]) * z <= (touch ? 12 : 7),
  )?.[2]
}
export function drawSelection(ctx, items, z, locked, readOnly) {
  const box = extent(items),
    [l, t, r, b] = box,
    m = 5 / z
  ctx.strokeStyle = locked ? '#cb8034' : '#6355e9'
  ctx.lineWidth = 1.5 / z
  if (items.length > 1 && items.length <= 100) {
    ctx.save()
    ctx.globalAlpha = 0.4
    for (const e of items) {
      const [x, y, a, b] = bounds(e)
      ctx.strokeRect(x, y, a - x, b - y)
    }
    ctx.restore()
  }
  ctx.strokeRect(l - m, t - m, r - l + 2 * m, b - t + 2 * m)
  if (locked || readOnly) return
  ctx.fillStyle = 'white'
  for (const [x, y, key] of handles(box, z)) {
    ctx.beginPath()
    if (key === 'rotate') {
      ctx.moveTo(x, t - m)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, 5 / z, 0, Math.PI * 2)
    } else ctx.rect(x - 4 / z, y - 4 / z, 8 / z, 8 / z)
    ctx.fill()
    ctx.stroke()
  }
}
export function paintGuides(ctx, drag, z, view, W, H) {
  if (!drag) return
  ctx.save()
  ctx.setLineDash([5 / z, 4 / z])
  ctx.lineWidth = 1.2 / z
  if (drag.type === 'marquee') {
    ctx.fillStyle = '#6653e616'
    ctx.strokeStyle = '#6355e9'
    ctx.beginPath()
    if (drag.lasso) {
      for (const p of drag.path) ctx.lineTo(...p)
      ctx.closePath()
    } else ctx.rect(...drag.point, drag.end[0] - drag.point[0], drag.end[1] - drag.point[1])
    ctx.fill()
    ctx.stroke()
  }
  ctx.strokeStyle = '#ec427b'
  for (const [axis, n] of drag.guides ?? []) {
    ctx.beginPath()
    if (axis === 0) {
      ctx.moveTo(n, -view.y / z)
      ctx.lineTo(n, (H - view.y) / z)
    } else {
      ctx.moveTo(-view.x / z, n)
      ctx.lineTo((W - view.x) / z, n)
    }
    ctx.stroke()
  }
  ctx.restore()
}
export function enclosed(d, index) {
  const box = rawBounds(d.lasso ? d.path : [d.point, d.end])
  return index
    .query(box)
    .filter((e) => {
      const [l, t, r, b] = bounds(e)
      return (
        !e.hidden &&
        (d.lasso
          ? inside(center([l, t, r, b]), d.path)
          : l >= box[0] && t >= box[1] && r <= box[2] && b <= box[3])
      )
    })
    .map((e) => e.id)
}
// Targets are sorted once per gesture. Moving an object never snaps to itself.
const anchors = (box, i) => [box[i], (box[i] + box[i + 2]) / 2, box[i + 2]]
export function targets(items, excluded) {
  const skip = new Set(excluded),
    result = [new Set(), new Set()]
  for (const e of items)
    if (!skip.has(e.id) && !e.hidden)
      for (const i of [0, 1]) for (const v of anchors(bounds(e), i)) result[i].add(v)
  return result.map((set) => [...set].sort((a, b) => a - b))
}
export function snap(d, point, z, mode, bypass, box) {
  d.guides = []
  if (bypass || mode === 'off') return point
  return point.map((n, i) => {
    const coords = box ? anchors(box, i).map((a) => a + n - d.point[i]) : [n]
    let best = Infinity,
      guide
    if (mode === 'grid') {
      const gap = gridStep(z)
      guide = Math.round(coords[0] / gap) * gap
      best = guide - coords[0]
    } else {
      const list = d.targets?.[i] || []
      for (const v of coords) {
        let lo = 0,
          hi = list.length
        while (lo < hi) {
          const m = (lo + hi) >> 1
          if (list[m] < v) lo = m + 1
          else hi = m
        }
        for (const target of [list[lo - 1], list[lo]])
          if (Math.abs(target - v) < Math.abs(best) && Math.abs(target - v) * z <= 6) {
            best = target - v
            guide = target
          }
      }
    }
    if (guide === undefined) return n
    d.guides.push([i, guide])
    return n + best
  })
}
export function gridStep(z) {
  let gap = 24
  while (gap * z < 14) gap *= 2
  while (gap * z > 36) gap /= 2
  return gap
}
export function manipulation(d, q, shift, alt) {
  const { box, handle } = d,
    [x, y] = center(box)
  if (handle === 'rotate') {
    let angle = Math.atan2(q[1] - y, q[0] - x) - Math.atan2(d.point[1] - y, d.point[0] - x)
    if (shift) angle = (Math.round((angle * 12) / Math.PI) * Math.PI) / 12
    return { pivot: [x, y], angle }
  }
  const axes = [
    handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0,
    handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0,
  ]
  const pivot = axes.map((a, i) => (!a || alt ? [x, y][i] : box[i + (a < 0 ? 2 : 0)]))
  const scale = axes.map((a, i) => {
    if (!a) return 1
    const span = box[i + (a > 0 ? 2 : 0)] - pivot[i]
    if (!span) return 1
    const v = 1 + (q[i] - d.point[i]) / span
    return (v < 0 ? -1 : 1) * Math.max(0.01, Math.abs(v))
  })
  if (shift) {
    const value = Math.abs(scale[0] - 1) > Math.abs(scale[1] - 1) ? scale[0] : scale[1]
    for (const i of [0, 1]) scale[i] = Math.sign(scale[i]) * Math.abs(value)
  }
  return { pivot, sx: scale[0], sy: scale[1] }
}
export const transformed = (items, operation) => items.map((e) => transform(e, operation))
