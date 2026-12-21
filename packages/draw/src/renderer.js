export { fontFamilyFor } from './font-source.js'
import { markerPaths } from './connectors.js'
export { markerPaths }
import { decodeImages, paintImage } from './raster.js'
import { paintText, textCorners, fontsReady } from './text.js'
import { inside, frameChain } from './geometry.js'
export { frameChain }
import { closed, outline, boxPoint } from './geometry.js'
import { nibPath, nibPoints } from './ink.js'
import { extent, readScene } from './core.js'
import { scenePalette } from './theme.js'
export { decodeImages, fontsReady, boxPoint, closed }
export { layout } from './text.js'
const paths = new WeakMap()
export function pathFor(e, createPath) {
  if (!createPath && paths.has(e)) return paths.get(e)
  if (e.type === 'pen' && e.ink) {
    const path = nibPath(nibPoints(e), e.strokeVersion === 2, createPath?.())
    if (!createPath) paths.set(e, path)
    return path
  }
  const p = createPath ? createPath() : new Path2D()
  if (e.type === 'ellipse' && !e.edge && e.finish !== 'sketch') {
    const [[a, b], [u, v]] = e.points
    p.ellipse(
      (u + a) / 2,
      (b + v) / 2,
      Math.abs((u - a) / 2),
      Math.abs((v - b) / 2),
      0,
      0,
      Math.PI * 2,
    )
  } else {
    const points = outline(e)
    const [x, y] = points[0]
    p.moveTo(x, y)
    if (points.length === 1) p.lineTo(x + 0.001, y)
    let seed = 2179
    for (const c of String(e.seed ?? e.id)) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0
    const random = () =>
      ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5) * 2
    const sketch = e.type !== 'pen' && e.finish === 'sketch' ? (e.roughness ?? 1) : 0
    const end = points.length + (closed(e) ? 1 : 0)
    for (let i = 1; i < end; i++) {
      const [a, b] = points[i - 1],
        [u, v] = points[i % points.length]
      if (!sketch) {
        p.lineTo(u, v)
        continue
      }
      const count = Math.min(64, Math.max(1, Math.ceil(Math.hypot(u - a, v - b) / 32)))
      for (let j = 1; j <= count; j++) {
        const d = i === end - 1 && j === count ? 0 : sketch
        p.lineTo(a + ((u - a) * j) / count + d * random(), b + ((v - b) * j) / count + d * random())
      }
    }
    if (closed(e)) p.closePath()
    if (e.type === 'arrow' && !e.markers) {
      const head = ([a, b], [u, v]) => {
        const angle = Math.atan2(v - b, u - a),
          r = Math.min(Math.hypot(v - b, u - a) * 0.45, Math.max(11, e.width * 3))
        for (const d of [-0.52, 0.52]) {
          p.moveTo(u, v)
          p.lineTo(u - r * Math.cos(angle + d), v - r * Math.sin(angle + d))
        }
      }
      if (!e.heads || ['end', 'both'].includes(e.heads)) head(e.points.at(-2), e.points.at(-1))
      if (['start', 'both'].includes(e.heads)) head(e.points[1], e.points[0])
    }
  }
  if (!createPath) paths.set(e, p)
  return p
}
const tiles = new Map()
function fillPaint(ctx, e, display) {
  const fill = display
    ? e.pattern && e.pattern !== 'solid'
      ? display.ink(e.fill)
      : display.fill(e.fill)
    : e.fill
  if (!e.pattern || e.pattern === 'solid') return fill
  const key = e.pattern + fill
  if (!tiles.has(key)) {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const g = c.getContext('2d')
    g.scale(4, 4)
    g.lineWidth = 1.35
    g.strokeStyle = fill
    g.beginPath()
    if (e.pattern === 'zigzag') {
      g.moveTo(-4, 6)
      g.lineTo(0, 2)
      g.lineTo(4, 6)
      g.lineTo(8, 2)
      g.lineTo(12, 6)
    } else {
      for (const i of [0, 8, 16]) {
        g.moveTo(i - 10, 10)
        g.lineTo(i + 2, -2)
        if (e.pattern === 'cross') {
          g.moveTo(18 - i, 10)
          g.lineTo(6 - i, -2)
        }
      }
    }
    g.stroke()
    if (tiles.size >= 64) tiles.delete(tiles.keys().next().value)
    tiles.set(key, c)
  }
  const pattern = ctx.createPattern(tiles.get(key), 'repeat')
  pattern.setTransform(new DOMMatrix().scale(0.25))
  return pattern
}
export function paint(ctx, e, images, frames, display) {
  if (!e.frameId) return paintBody(ctx, e, images, display)
  const chain = frameChain(e, frames)
  if (chain.some((f) => f.hidden)) return
  ctx.save()
  try {
    for (const frame of chain) ctx.clip(pathFor(frame))
    paintBody(ctx, e, images, display)
  } finally {
    ctx.restore()
  }
}
function paintBody(ctx, e, images, display) {
  if (e.hidden) return
  if (e.type === 'image') return paintImage(ctx, e, images)
  if (e.type === 'text') return paintText(ctx, e, display)
  const stroke = display ? display.ink(e.stroke) : e.stroke
  const path = pathFor(e)
  if (e.type === 'pen' && e.ink) {
    ctx.save()
    ctx.globalAlpha *= e.ink.opacity
    ctx.fillStyle = stroke
    ctx.fill(path)
    ctx.restore()
    return
  }
  ctx.save()
  ctx.globalAlpha *= e.opacity ?? 1
  if (e.dash === 'dashed') ctx.setLineDash([e.width * 3 + 5, e.width * 2 + 4])
  if (e.dash === 'dotted') ctx.setLineDash([0.01, e.width * 2 + 3])
  ctx.strokeStyle = stroke
  ctx.lineWidth = e.width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (e.fill !== 'none' && closed(e)) {
    ctx.fillStyle = fillPaint(ctx, e, display)
    ctx.fill(path)
  }
  if (!e.noStroke) ctx.stroke(path)
  if (e.markers) {
    ctx.setLineDash([])
    for (const { path, fill, hollow } of markerPaths(e)) {
      if (fill || hollow) {
        ctx.fillStyle = fill ? stroke : (display?.paper ?? '#ffffff')
        ctx.fill(path)
      }
      ctx.stroke(path)
    }
  }
  if (e.legacyFrame && e.frameName) {
    const [[x, y], [right]] = e.points
    ctx.fillStyle = stroke
    ctx.font = '14px Inter, sans-serif'
    ctx.textBaseline = 'bottom'
    ctx.fillText(e.frameName, x, y - 4, Math.abs(right - x))
  }
  if (e.type === 'note') {
    ctx.beginPath()
    ctx.moveTo(...boxPoint(e, [1, 0.72]))
    ctx.lineTo(...boxPoint(e, [0.72, 0.72]))
    ctx.lineTo(...boxPoint(e, [0.72, 1]))
    ctx.stroke()
  }
  ctx.restore()
  if (e.label) paintText(ctx, e, display)
}
export function hit(ctx, e, [x, y], tolerance, frames) {
  if (e.frameId) {
    if (!frames || frameChain(e, frames).some((f) => f.hidden || !inside([x, y], outline(f))))
      return false
  }
  if (e.hidden) return false
  if ((e.label || e.type === 'text') && inside([x, y], textCorners(e))) return true
  const path = pathFor(e)
  ctx.save()
  ctx.resetTransform()
  const ink = e.type === 'pen' && e.ink
  ctx.lineWidth = (ink ? 0 : e.width) + Math.max(0.001, tolerance * 2)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const yes =
    (e.markers &&
      markerPaths(e).some(
        (m) =>
          ctx.isPointInStroke(m.path, x, y) ||
          ((m.fill || m.hollow) && ctx.isPointInPath(m.path, x, y)),
      )) ||
    ctx.isPointInStroke(path, x, y) ||
    ((ink || (closed(e) && !e.legacyFrame)) && ctx.isPointInPath(path, x, y))
  ctx.restore()
  return yes
}
function checkDimensions(scale, padding) {
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(padding) || padding < 0)
    throw Error('Invalid PNG scale or padding')
}
/** Render the full scene independently of the visible viewport. */
export async function exportPNG(input, { scale = 2, background, padding = 24 } = {}) {
  checkDimensions(scale, padding)
  if (background != null && typeof background !== 'string') throw Error('Invalid PNG background')
  const scene = readScene(input)
  if (background === undefined)
    background =
      scene.extensions.legacy && scene.appState.exportBackground === false
        ? null
        : (scene.extensions.legacy && scene.appState.viewBackgroundColor) || '#ffffff'
  return rasterPNG(scene, scale, padding, background)
}

/** Opaque UI preview. The editor's paper and ink palette never enter saved exports. */
export async function renderPreviewPNG(input, { theme = 'light', scale = 2, padding = 24 } = {}) {
  checkDimensions(scale, padding)
  const scene = readScene(input)
  const display = scenePalette(scene, theme)
  return rasterPNG(scene, scale, padding, display.paper, display)
}

async function rasterPNG(scene, scale, padding, background, display) {
  const elements = scene.elements.filter((e) => !e.hidden)
  const frames = new Map(scene.elements.filter((e) => e.legacyFrame).map((e) => [e.id, e]))
  const roots = elements.filter((e) => !e.frameId)
  if (!roots.length) throw Error('Draw something before exporting.')
  if (elements.some((e) => e.label || e.frameName || e.type === 'text')) await fontsReady()
  const [l, t, r, b] = extent(roots)
  const width = Math.ceil((r - l + 2 * padding) * scale),
    height = Math.ceil((b - t + 2 * padding) * scale)
  if (!(width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 24000000))
    throw Error('Drawing is too large to export at this scale.')
  // Reject empty and oversized output before decoding embedded assets.
  const images = await decodeImages(scene)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('PNG rendering is unavailable')
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
  }
  ctx.scale(scale, scale)
  ctx.translate(padding - l, padding - t)
  for (const e of elements) paint(ctx, e, images, frames, display)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG encoding failed')))),
  )
}
