// Version 2. Capture every coalesced sample in world coordinates. Speed is in
// CSS pixels per millisecond, independent of the frame rate and canvas scale.
export const dynamicInk = Object.freeze({
  minimum: 0.2,
  pressure: 1,
  smoothing: 1,
  stabilization: 1,
  taper: 0.55,
  opacity: 1,
})
export const signatureWidths = Object.freeze([2.6, 5.2, 7.8, 11.7])
export const signatureInk = Object.freeze({ ...dynamicInk, minimum: 0.26 })
export const steadyInk = Object.freeze({
  ...dynamicInk,
  smoothing: 0.98,
  stabilization: 0.82,
  pressure: 0,
  taper: 0,
})

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
// Pool distance and elapsed time before converting speed to pressure. Express
// elapsed time as distance at the brush's half-pressure speed. This keeps
// repeated timestamps and very short intervals from dominating the estimate.
function simulatedPressure(clock, d, dt, width) {
  const elapsed = Math.max(0, dt) * 0.42
  const total = d + elapsed
  const motion = d / total
  const span = 15 + Math.min(2, width * 0.15)
  // A pause should not create a blob at the first point after resuming.
  const pause = dt > 64 && elapsed > 2 * d
  const resume = pause && !clock.paused
  clock.paused = pause
  if (resume) return clock.force
  // Estimate the opening speed over a short run instead of treating the
  // stationary dot as pressure input for the whole first downstroke.
  if (clock.starting) {
    clock.travel += d
    clock.elapsed += elapsed
    clock.motion = clock.travel / (clock.travel + clock.elapsed)
  } else {
    clock.motion ??= motion
    clock.motion += (motion - clock.motion) * (1 - Math.exp(-total / (2 * span)))
  }
  const slow = (1 - clock.motion) ** 2
  const target = slow / (slow + clock.motion ** 2)
  if (clock.starting) {
    const blend = Math.min(1, clock.travel / 12)
    clock.response = clock.force = 0.72 + (target - 0.72) * blend
    return clock.force
  }
  // Exact update of two cascaded low-pass filters over the traveled distance.
  // This rounds the onset of a width change without overshoot. Keep full
  // precision between events even though the scene stores four decimals.
  const delta = d / span
  const decay = Math.exp(-delta)
  clock.response ??= clock.force
  clock.force = target + (clock.force - target + delta * (clock.response - target)) * decay
  clock.response = target + (clock.response - target) * decay
  return clock.force
}
export function captureInk(points, xy, event, clock, zoom, width = 6) {
  const last = points.at(-1)
  const d = last ? distance(last, xy) * zoom : 0
  const time = event.timeStamp
  let p = event.pressure
  const stylus = event.pointerType === 'pen' && p > 0 && p <= 1
  if (stylus) clock.starting = false
  if (last && !d) {
    // Keep hardware changes, but never expand a stationary release to a blob.
    if (stylus && event.type !== 'pointerup') last[2] = p
    return
  }
  if (event.type === 'pointerup' && last) p = last[2]
  else if (!stylus) {
    if (!last) {
      clock.motion = undefined
      clock.starting = true
      clock.travel = clock.elapsed = 0
      clock.paused = false
      clock.response = clock.force = 0.72
      p = clock.force
    } else {
      clock.force ??= last[2]
      p = simulatedPressure(clock, d, time - clock.time || 0, width * zoom)
      if (clock.starting) {
        // Only simulated values can change. Keep raw positions and end the
        // opening estimate after at most 16 samples, even at very high zoom.
        const initial = Math.round(p * 10000) / 10000
        for (const point of points) point[2] = initial
        if (clock.travel >= 12 || points.length >= 16) clock.starting = false
      }
    }
  }
  points.push([...xy, Math.round(p * 10000) / 10000])
  clock.time = time
}

// A short distance-weighted filter removes mouse stair steps without averaging
// across a real turn. Both endpoints and the apex of a cusp stay anchored.
function knots(e) {
  const { smoothing, stabilization } = e.ink
  const span = 2 + 8 * stabilization
  const raw = e.points
  // Neighboring windows share segments. Measure each chord once even at high smoothing.
  const chords = new Float64Array(raw.length)
  for (let i = 1; i < raw.length; i++) chords[i] = distance(raw[i], raw[i - 1])
  const out = []
  for (let i = 0; i < raw.length; i++) {
    const [x, y, p = 0.5] = raw[i]
    const first = !i || i === raw.length - 1
    let l = i,
      r = i,
      sum = 1,
      dx = 0,
      dy = 0,
      dp = 0
    for (const step of [-1, 1]) {
      let length = 0
      for (let j = i + step; raw[j] && Math.abs(j - i) <= 12; j += step) {
        const a = raw[j]
        length += chords[step < 0 ? j + 1 : j]
        if (step < 0) l = j
        else r = j
        if (length >= span) break
        const w = 1 - length / span
        sum += w
        dx += (a[0] - x) * w
        dy += (a[1] - y) * w
        dp += ((a[2] ?? 0.5) - p) * w
      }
    }
    const turn = (a, b) =>
      ((x - a[0]) * (b[0] - x) + (y - a[1]) * (b[1] - y)) /
      (distance(a, raw[i]) * distance(raw[i], b) || 1)
    const corner = !first && turn(raw[l], raw[r]) < 0.42 && turn(raw[i - 1], raw[i + 1]) < 0.55
    const blend = first || corner ? 0 : smoothing / sum
    const point = [x + blend * dx, y + blend * dy, p + dp / sum, corner]
    const prev = out.at(-1)
    if (prev && !first && !corner && distance(prev, point) < 0.65 * smoothing) continue
    out.push(point)
  }
  return out
}

// Cubic Hermite segments with unit bisectors and chord-limited tangents.
// A reversal has zero tangent so the interpolant cannot overshoot the turn.
export function smoothPoints(e) {
  if (e.fragment) return e.points.map(([x, y, p]) => [x, y, (p * e.width) / 2])
  const { pressure, minimum, taper } = e.ink
  const p = knots(e)
  const out = []
  const tangent = (a, b, c) => {
    if (b[3]) return [0, 0]
    const u = distance(a, b) || 1,
      v = distance(b, c) || 1
    const x = (b[0] - a[0]) / u + (c[0] - b[0]) / v
    const y = (b[1] - a[1]) / u + (c[1] - b[1]) / v
    const n = Math.max(1, Math.hypot(x, y))
    return [x / n, y / n]
  }
  let length = 0
  function push(x, y, force) {
    if (out.length) length += Math.hypot(x - out.at(-1)[0], y - out.at(-1)[1])
    out.push([
      x,
      y,
      (e.width / 2) * Math.max(0.035, 1 - pressure * (1 - minimum) * (1 - force)),
      length,
    ])
  }
  push(...p[0])
  let start = tangent(p[0], p[0], p[1] || p[0])
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      d = distance(a, b)
    const end = tangent(a, b, p[i + 1] || b)
    const count = Math.min(32, Math.max(1, Math.ceil(d / 2)))
    for (let j = 1; j < count; j++) {
      const t = j / count,
        mix = t * t * (3 - 2 * t),
        w = d * t * (1 - t)
      const coord = (k) => a[k] + (b[k] - a[k]) * mix + w * ((1 - t) * start[k] - t * end[k])
      push(coord(0), coord(1), a[2] + mix * (b[2] - a[2]))
    }
    push(...b)
    start = end
  }
  if (taper && length) {
    const span = Math.min(length / 2, 4 + e.width * 5 * taper)
    for (const v of out) {
      const t = Math.min(1, v[3] / span, (length - v[3]) / span)
      v[2] *= 1 - taper * (1 - t * t * (3 - 2 * t))
    }
  }
  return out
}
