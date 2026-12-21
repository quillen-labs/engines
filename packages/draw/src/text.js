import { displayFont } from './font-source.js'
import { pathCenter } from './connectors.js'
import { boxes, boxPoint, rawBounds, side } from './geometry.js'

export const fonts = ['Caveat', 'Inter', 'JetBrains Mono']
export const textDefaults = {
  font: fonts[0],
  size: 24,
  align: 'left',
  stroke: '#292844',
  opacity: 1,
}
export const labelable = (type) => boxes.includes(type) || type === 'arrow' || type === 'polygon'
export const fontCSS = (s, meta) =>
  s.size +
  'px "' +
  displayFont(s, meta) +
  '", ' +
  (s.font === fonts[2] ? 'monospace' : 'system-ui, sans-serif')
export function typography(source, base = textDefaults) {
  const values = { ...base }
  for (const key of Object.keys(textDefaults))
    if (Object.hasOwn(source, key)) values[key] = source[key]
  if (
    !fonts.includes(values.font) ||
    !['left', 'center', 'right'].includes(values.align) ||
    !Number.isFinite(values.size) ||
    values.size < 6 ||
    values.size > 512 ||
    !Number.isFinite(values.opacity) ||
    values.opacity <= 0 ||
    values.opacity > 1 ||
    typeof values.stroke !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(values.stroke)
  )
    throw Error('Invalid text style')
  return values
}

export function validateText(e) {
  if (e.label !== undefined && !labelable(e.type)) throw Error('Invalid label parent')
  for (const meta of [e.legacyLayout, e.labelBox]) {
    if (meta === undefined) continue
    if (
      !meta ||
      typeof meta.display !== 'string' ||
      !meta.display.trim() ||
      meta.display.length > 16000 ||
      typeof meta.text !== 'string' ||
      !fonts.includes(meta.font) ||
      !Number.isFinite(meta.size) ||
      !Number.isFinite(meta.lineHeight) ||
      meta.lineHeight < 0.5 ||
      meta.lineHeight > 5 ||
      ![meta.width, meta.height].every((n) => Number.isFinite(n) && n > 0 && n <= 1e7)
    )
      throw Error('Invalid imported text metrics')
  }
  if (
    e.labelBox &&
    (![e.labelBox.dx, e.labelBox.dy, e.labelBox.rotation].every(
      (n) => Number.isFinite(n) && Math.abs(n) < 1e8,
    ) ||
      !['top', 'middle', 'bottom'].includes(e.labelBox.vertical))
  )
    throw Error('Invalid label placement')
  const s = e.type === 'text' ? e : e.label
  if (s === undefined) return
  if (
    s?.textVersion !== 1 ||
    typeof s.text !== 'string' ||
    !s.text.trim() ||
    s.text.length > 16000 ||
    Object.keys(textDefaults).some((k) => !Object.hasOwn(s, k))
  )
    throw Error('Invalid text record')
  typography(s)
  if (
    s.wrapWidth != null &&
    (!Number.isFinite(s.wrapWidth) || s.wrapWidth <= 0 || s.wrapWidth > 1e7)
  )
    throw Error('Invalid text width')
}

let meter
let layouts = new WeakMap()
export function invalidateText() {
  layouts = new WeakMap()
}
export async function fontsReady() {
  if (!globalThis.document?.fonts) return
  // Stylesheet media changes can replace the FontFace objects. Load every
  // declared subset, including characters absent from the initial document.
  const faces = [...document.fonts].filter((f) => fonts.includes(f.family.replace(/["']/g, '')))
  await Promise.all(faces.map((face) => face.load()))
  await document.fonts.ready
  invalidateText()
}

const graphemes =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null
export function wrapLines(value, width, measure) {
  const lines = []
  for (const paragraph of value.split(/\r\n?|\n/)) {
    if (!width || measure(paragraph) <= width) {
      lines.push(paragraph)
      continue
    }
    let line = ''
    for (const word of paragraph.match(/\S+\s*|\s+/gu) ?? []) {
      if (line && measure((line + word).trimEnd()) > width) {
        lines.push(line.trimEnd())
        line = ''
      }
      if (measure(word.trimEnd()) > width) {
        for (const part of graphemes?.segment(word) ?? word) {
          const g = part.segment ?? part
          if (line && measure(line + g) > width) {
            lines.push(line)
            line = ''
          }
          line += g
        }
      } else line += word
    }
    lines.push(line)
  }
  return lines
}
const matches = (s, m) =>
  m && s.font === m.font && s.size === m.size && s.text === m.text && s.wrapWidth === m.wrapWidth
function metrics(s, wrap, saved = s.legacyLayout) {
  meter ??= document.createElement('canvas').getContext('2d')
  meter.font = fontCSS(s, saved)
  const measure = (t) => meter.measureText(t).width
  const lines = matches(s, saved)
    ? saved.display.split(/\r\n?|\n/)
    : wrapLines(s.text, wrap, measure)
  const width = Math.max(wrap || 0, s.size * 0.45, ...lines.map(measure))
  const lineHeight = s.size * (saved?.lineHeight ?? 1.3)
  return { lines, width, height: lines.length * lineHeight, lineHeight }
}

// Standalone text has a local layout rectangle and two world-space axes.
// Reflow preserves the existing object's transform, including rotation and flips.
export function reflow(record, before) {
  const { width, height } = metrics(record, record.wrapWidth)
  const [x, y] = record.points[0]
  const [a, b, c, d] = before ? layout(before).matrix : [1, 0, 0, 1]
  return {
    ...record,
    edge: [a * width, b * width],
    points: [
      [x, y],
      [x + a * width + c * height, y + b * width + d * height],
    ],
  }
}

// Offsets are measured in the owner's local axes. Arrow labels remain upright.
export function labelPlacement(e, width, height) {
  const m = e.labelBox
  const arrow = e.type === 'arrow'
  const a = arrow || !m ? 0.5 : { left: 0, center: 0.5, right: 1 }[e.label.align]
  const b = arrow ? 0.5 : { top: 0, middle: 0.5, bottom: 1 }[m?.vertical ?? 'middle']
  const [x, y] = arrow ? pathCenter(e.points) : boxPoint(e, [a, b])
  const [u, v] = arrow ? [1, 0] : side(e)
  const angle = Math.atan2(v, u),
    cos = Math.cos(angle),
    sin = Math.sin(angle)
  const dx = (0.5 - a) * width + (m?.dx ?? 0),
    dy = (0.5 - b) * height + (m?.dy ?? 0)
  return {
    x: x + cos * dx - sin * dy,
    y: y + sin * dx + cos * dy,
    angle: angle + (m?.rotation ?? 0),
  }
}
function labelLayout(e, s) {
  if (e.labelBox) {
    const saved = e.labelBox
    const m = metrics(s, saved.width, saved)
    const w = matches(s, saved) ? saved.width : m.width,
      h = matches(s, saved) ? saved.height : m.height
    const { x, y, angle } = labelPlacement(e, w, h)
    const a = Math.cos(angle),
      b = Math.sin(angle)
    return {
      ...m,
      matrix: [
        (a * w) / m.width,
        (b * w) / m.width,
        (-b * h) / m.height,
        (a * h) / m.height,
        x - (a * w - b * h) / 2,
        y - (b * w + a * h) / 2,
      ],
    }
  }
  let x, y, w, h, angle
  if (e.type === 'polygon') {
    const [l, t, r, b] = rawBounds(e.points)
    x = (l + r) / 2
    y = (t + b) / 2
    w = (r - l) * 0.7
    h = (b - t) * 0.7
    angle = Math.atan2(e.points[1][1] - e.points[0][1], e.points[1][0] - e.points[0][0])
  } else {
    const arrow = e.type === 'arrow'
    const [[l, t], [r, b]] = e.points
    const [u, v] = arrow ? [r - l, b - t] : side(e)
    angle = Math.atan2(v, u)
    const inset = ['ellipse', 'diamond', 'star', 'triangle', 'hexagon'].includes(e.type)
      ? 0.62
      : 0.84
    w = arrow ? Math.max(72, Math.hypot(u, v) * 0.68) : Math.hypot(u, v) * inset
    h = arrow ? Infinity : Math.hypot(r - l - u, b - t - v) * inset
    ;[x, y] = boxPoint(e, [0.5, e.type === 'bubble' ? 0.38 : e.type === 'triangle' ? 0.64 : 0.5])
  }
  if (e.type === 'arrow' && e.points.length > 2) [x, y] = pathCenter(e.points)
  if (Math.cos(angle) < 0) angle += Math.PI
  const m = metrics(s, Math.max(1, w))
  if (e.type === 'arrow' && m.lines.length === 1 && s.align === 'center')
    m.width = metrics(s, null).width
  const scale = Math.max(0.01, Math.min(1, h / m.height, w / m.width))
  const a = Math.cos(angle) * scale,
    b = Math.sin(angle) * scale
  return {
    ...m,
    matrix: [
      a,
      b,
      -b,
      a,
      x - (a * m.width - b * m.height) / 2,
      y - (b * m.width + a * m.height) / 2,
    ],
  }
}

export function layout(e) {
  if (layouts.has(e)) return layouts.get(e)
  let result
  if (e.type === 'text') {
    const m = metrics(e, e.wrapWidth)
    const [[x, y], [r, b]] = e.points
    const [u, v] = side(e)
    result = {
      ...m,
      matrix: [u / m.width, v / m.width, (r - x - u) / m.height, (b - y - v) / m.height, x, y],
    }
  } else result = labelLayout(e, e.label)
  layouts.set(e, result)
  return result
}

export function textCorners(e) {
  const {
    width: w,
    height: h,
    matrix: [a, b, c, d, x, y],
  } = layout(e)
  const p = e.type === 'arrow' ? 4 : 0
  return [
    [-p, -p],
    [w + p, -p],
    [w + p, h + p],
    [-p, h + p],
  ].map(([u, v]) => [x + a * u + c * v, y + b * u + d * v])
}
export function paintText(ctx, e, display) {
  const s = e.type === 'text' ? e : e.label
  const { matrix, width, height, lineHeight, lines } = layout(e)
  ctx.save()
  ctx.transform(...matrix)
  if (e.type === 'arrow') {
    ctx.fillStyle = display?.paper ?? '#fff'
    ctx.fillRect(-4, -4, width + 8, height + 8)
  }
  ctx.globalAlpha *= s.opacity
  ctx.font = fontCSS(s, e.labelBox)
  ctx.textAlign = s.align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = display ? display.ink(s.stroke) : s.stroke
  const x = s.align === 'center' ? width / 2 : s.align === 'right' ? width : 0
  lines.forEach((line, i) => ctx.fillText(line, x, (i + 0.5) * lineHeight))
  ctx.restore()
}
