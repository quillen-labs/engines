import { smoothPoints } from './curves.js'
// Width is the maximum diameter in world units. The other brush controls are ratios.
export const defaultInk = Object.freeze({
  minimum: 0.24,
  pressure: 0.9,
  smoothing: 0.45,
  stabilization: 0.25,
  taper: 0.15,
  opacity: 1,
})
export const brushes = {
  Fountain: { width: 6, ink: defaultInk },
  Fineliner: { width: 2, ink: { ...defaultInk, pressure: 0, taper: 0, smoothing: 0.3 } },
  Brush: {
    width: 14,
    ink: { ...defaultInk, minimum: 0.08, pressure: 1, taper: 0.65, stabilization: 0.6 },
  },
  Marker: { width: 22, ink: { ...defaultInk, opacity: 0.36, pressure: 0, taper: 0 } },
}
export function checkInk(ink) {
  if (!ink || typeof ink !== 'object' || Array.isArray(ink)) throw Error('Invalid pen settings')
  if (ink.legacyNib !== undefined && !['pressure', 'spacing'].includes(ink.legacyNib))
    throw Error('Invalid imported nib')
  for (const k of Object.keys(defaultInk)) {
    const n = ink[k]
    if (!Number.isFinite(n) || n < 0 || n > 1 || (k === 'opacity' && !n))
      throw Error('Invalid pen setting: ' + k)
  }
}

// Preserve raw device pressure and same-position pressure changes. A pointerup
// reports zero by convention even when a pen left the surface at full pressure.
export function samplePoint(points, xy, event, clock, zoom = 1) {
  const last = points.at(-1)
  const distance = last ? Math.hypot(xy[0] - last[0], xy[1] - last[1]) : 0
  let pressure = event.pressure
  const released = event.type === 'pointerup' && !pressure
  if (released && last) pressure = last[2]
  else if (
    event.pointerType === 'mouse' ||
    !Number.isFinite(pressure) ||
    (event.pointerType === 'touch' && (pressure === 0.5 || !pressure))
  ) {
    if (last && !distance) return
    const dt = Math.max(1, event.timeStamp - clock.time || 1)
    const target = 0.18 + 0.82 / (1 + (distance * zoom) / dt)
    pressure = last ? last[2] + (target - last[2]) * (1 - Math.exp((-distance * zoom) / 9)) : 0.65
  }
  pressure = Math.max(0, Math.min(1, pressure))
  if (event.pointerType === 'mouse') pressure = Math.round(pressure * 10000) / 10000
  if (last && !distance && last[2] === pressure) return
  clock.time = event.timeStamp
  points.push([...xy, pressure])
}

// Calibrated against constant-pressure and equal-spacing synthetic strokes.
// Legacy width is a weight, whereas native width is a diameter.
export const nibDiameter = (e) => e.width * (e.ink?.legacyNib ? 8.1 : 1)
function legacyStroke(e) {
  if (e.fragment) return smoothPoints({ ...e, width: nibDiameter(e) })
  let raw = e.points
  // Very short gestures still need enough positions to estimate velocity.
  // Interpolation only affects the display copy.
  if (raw.length === 2) {
    const [a, b] = raw
    raw = [
      a,
      ...[0.25, 0.5, 0.75, 1].map((t) => [
        a[0] + t * (b[0] - a[0]),
        a[1] + t * (b[1] - a[1]),
        (a[2] ?? 0.5) * (1 - t) + (b[2] ?? 0.5) * t,
      ]),
    ]
  }
  const simulated = e.ink.legacyNib === 'spacing'
  const scale = 4.25 * e.width
  const knots = []
  let x = raw[0][0],
    y = raw[0][1],
    travel = 0
  knots.push([x, y, raw[0][2] ?? 0.25, 0, 0])
  for (let i = 1; i < raw.length; i++) {
    const dx = 0.575 * (raw[i][0] - x),
      dy = 0.575 * (raw[i][1] - y)
    const length = Math.hypot(dx, dy)
    travel += length
    if (!length || (travel < scale && i < raw.length - 1)) continue
    x += dx
    y += dy
    knots.push([x, y, raw[i][2] ?? 0.5, Math.min(1, length / scale), travel])
  }
  // Estimate the opening force from a short window so an initial pointer-down
  // has no artificial bulge. Velocity depends on smoothed sample spacing.
  let force = knots[0][2]
  if (simulated) for (const k of knots.slice(0, 10)) force += 0.1375 * k[3] * (1 - k[3] - force)
  const controls = []
  for (let i = 0; i < knots.length; i++) {
    const [u, v, p, s, t] = knots[i]
    const end = i === knots.length - 1
    if (!end && travel - t < 3 && i) continue
    force = simulated ? force + 0.275 * s * (1 - s - force) : p
    const radius = scale * Math.sin(Math.PI * (0.1 + 0.3 * force))
    const last = controls.at(-1)
    if (i > 1 && !end && Math.hypot(u - last[0], v - last[1]) < scale / 2) continue
    controls.push([u, v, radius])
  }
  // Interpolate the filtered control polygon with midpoint quadratics.
  // The same samples drive both the nib outline and partial erasure.
  if (controls.length < 3) return controls
  const first = controls[0]
  const out = [first, first.map((n, k) => (n + controls[1][k]) / 2)]
  for (let i = 1; i < controls.length - 1; i++) {
    const a = out.at(-1),
      b = controls[i],
      c = controls[i + 1]
    const end = b.map((n, k) => (n + c[k]) / 2)
    const count = Math.max(
      2,
      Math.min(32, Math.ceil(Math.hypot(end[0] - a[0], end[1] - a[1]) / 1.5)),
    )
    for (let j = 1; j <= count; j++) {
      const t = j / count
      out.push(a.map((n, k) => n * (1 - t) ** 2 + 2 * t * (1 - t) * b[k] + end[k] * t * t))
    }
  }
  out.push(controls.at(-1))
  return out
}
// Compute display geometry from the recorded points, independent of screen zoom.
// A symmetric filter avoids pen lag. Limit its span near a turn or a pressure peak.
export function nibPoints(e) {
  if (e.strokeVersion === 2 && e.ink?.legacyNib) return legacyStroke(e)
  if (e.strokeVersion === 2) return smoothPoints(e)
  const raw = e.points
  if (!e.ink) return raw.map(([x, y]) => [x, y, e.width / 2])
  const { minimum, pressure, stabilization, smoothing, taper } = e.ink
  const out = []
  let length = 0
  for (let i = 0; i < raw.length; i++) {
    let [x, y, p = 0.5] = raw[i]
    if (i && i + 1 < raw.length) {
      const a = raw[i - 1],
        b = raw[i + 1]
      const dx = x - a[0],
        dy = y - a[1],
        ex = b[0] - x,
        ey = b[1] - y
      const dot = (dx * ex + dy * ey) / (Math.hypot(dx, dy) * Math.hypot(ex, ey) || 1)
      if (dot > 0.35) {
        const radius = Math.min(i, raw.length - i - 1, 1 + Math.round(4 * stabilization))
        let sx = 0,
          sy = 0,
          sum = 0
        for (let j = 1; j <= radius; j++) {
          const left = raw[i - j],
            right = raw[i + j]
          const w = radius + 1 - j
          sx += w * (left[0] + right[0] - 2 * x)
          sy += w * (left[1] + right[1] - 2 * y)
          sum += 2 * w
        }
        const blend = Math.min(
          ((smoothing * 0.55 + stabilization * 0.4) * Math.min(1, dot + 0.3)) / sum,
          (0.25 + stabilization * 2) / (Math.hypot(sx, sy) || 1),
        )
        x += sx * blend
        y += sy * blend
      }
    }
    const r = (e.width * Math.max(0.035, 1 - pressure * (1 - minimum) * (1 - p))) / 2
    if (i) length += Math.hypot(x - out[i - 1][0], y - out[i - 1][1])
    out.push([x, y, r, length])
  }
  if (length && taper) {
    const span = Math.min(length / 2, e.width * 4 * taper)
    for (const point of out)
      point[2] *= 1 - 0.94 * taper * (1 - Math.min(1, point[3] / span, (length - point[3]) / span))
  }
  return out
}

// One ribbon per smooth run. Consistent winding keeps overlaps opaque within a
// single fill, even for translucent markers. Break at sharp turns and round them.
export function nibPath(points, smooth = false, path = new Path2D()) {
  function cap([x, y, r]) {
    path.moveTo(x + r, y)
    path.arc(x, y, r, 0, Math.PI * 2)
    path.closePath()
  }
  let nx = 0,
    ny = 0
  const side = []
  let prev
  function edge([x, y, r], u, v) {
    if (!side.length) path.moveTo(x - u * r, y - v * r)
    else if (smooth)
      path.quadraticCurveTo(...prev, (prev[0] + x - u * r) / 2, (prev[1] + y - v * r) / 2)
    else path.lineTo(x - u * r, y - v * r)
    if (smooth) prev = [x - u * r, y - v * r]
    side.push(x + u * r, y + v * r)
  }
  function finish(p) {
    if (side.length) {
      edge(p, nx, ny)
      if (smooth) path.lineTo(...prev)
      for (let i = side.length - 2; i >= 0; i -= 2) {
        if (smooth && i && i < side.length - 2)
          path.quadraticCurveTo(
            side[i],
            side[i + 1],
            (side[i] + side[i - 2]) / 2,
            (side[i + 1] + side[i - 1]) / 2,
          )
        else path.lineTo(side[i], side[i + 1])
      }
      path.closePath()
      side.length = 0
    }
    cap(p)
  }
  if (points.length > 1) cap(points[0])
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy)
    if (!length) {
      finish(a)
      cap(b)
      continue
    }
    const u = -dy / length,
      v = dx / length
    if (side.length && nx * u + ny * v < 0.92) finish(a)
    if (!side.length) edge(a, u, v)
    else {
      const norm = Math.hypot(nx + u, ny + v)
      edge(a, (nx + u) / norm, (ny + v) / norm)
    }
    nx = u
    ny = v
  }
  finish(points.at(-1))
  return path
}
