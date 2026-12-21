import { loadedLegacyFont } from './font-source.js'
import { validLink } from './links.js'
import { labelPlacement } from './text.js'
import { markerNames, orthogonal } from './connectors.js'
import { emptyScene, limit, readScene, validate } from './core.js'
import { dynamicInk } from './curves.js'
import { validateRaster, decodeImages } from './raster.js'
import {
  LegacyConversionError,
  requireLegacy,
  finite,
  record,
  vector,
  geometry,
  rotate,
  normalColor,
  patterns,
  families,
} from './legacy-geometry.js'
import { writeLegacy } from './legacy-write.js'

export { LegacyConversionError }
const supported = new Set([
  'frame',
  'rectangle',
  'diamond',
  'ellipse',
  'text',
  'image',
  'line',
  'arrow',
  'freedraw',
])
const targets = new Set(['rectangle', 'ellipse', 'diamond', 'image', 'text'])
const idOk = (id) => typeof id === 'string' && id.length > 0 && id.length <= 128
const fail = (code, message, id) => requireLegacy(false, code, message, id)
function parse(input) {
  // Reject the envelope before JSON serialization can drop an undefined tag.
  if (record(input) && 'type' in input)
    fail('format', 'Expected an untyped vault drawing. Keep the original for recovery.')
  const serialized =
    typeof input === 'string'
      ? input
      : JSON.stringify(input, function (key, v) {
          // Live reference elements use undefined for absent optional properties.
          if (v === undefined && key && !Array.isArray(this)) return undefined
          requireLegacy(
            v !== undefined &&
              typeof v !== 'function' &&
              typeof v !== 'symbol' &&
              (typeof v !== 'number' || Number.isFinite(v)),
            'json',
            'Expected a JSON document',
          )
          return v
        })
  requireLegacy(
    serialized &&
      serialized.length <= limit &&
      new TextEncoder().encode(serialized).length <= limit,
    'size',
    'Invalid or oversized drawing',
  )
  const s = JSON.parse(serialized)
  requireLegacy(
    record(s) &&
      Array.isArray(s.elements) &&
      !Object.hasOwn(s, 'type') &&
      (s.version === undefined || s.version === 1 || s.version === 2) &&
      (s.appState === undefined || record(s.appState)) &&
      (s.files === undefined || record(s.files)),
    'format',
    'Expected an untyped vault drawing with elements. Keep the original for recovery.',
  )
  requireLegacy(s.elements.length <= 20000, 'size', 'Too many elements')
  return s
}

// Revision guard for accidental application to a different source. Hosts still
// own conflict checks and the exact original bytes.
function revision(doc) {
  const raw = JSON.stringify(doc)
  let a = 2166136261,
    b = 0
  for (let i = 0; i < raw.length; i++) {
    const k = raw.charCodeAt(i)
    a = Math.imul(a ^ k, 16777619)
    b = (Math.imul(b, 31) + k) | 0
  }
  return [1, raw.length, a, b]
}
function convert(e, scene, source, warn) {
  const { id, type } = e
  const check = (v, code, msg) => requireLegacy(v, code, msg, id)
  check(supported.has(type), 'element', 'Unsupported element ' + type)
  check(
    (e.frameId == null || idOk(e.frameId)) &&
      (e.crop == null || type === 'image') &&
      (e.fixedSegments == null ||
        (Array.isArray(e.fixedSegments) && (!e.fixedSegments.length || e.elbowed === true))) &&
      !e.startIsSpecial &&
      !e.endIsSpecial,
    'feature',
    'Frame or constrained connector requires legacy editing',
  )
  check(
    [e.x, e.y, e.width, e.height, e.angle ?? 0].every(finite),
    'geometry',
    'Missing or invalid bounds',
  )
  const linear = ['line', 'arrow', 'freedraw'].includes(type)
  if (linear) {
    check(
      Array.isArray(e.points) &&
        e.points.length >= (type === 'freedraw' ? 1 : 2) &&
        e.points.every(vector),
      'points',
      'Invalid relative samples',
    )
  } else check(e.width > 0 && e.height > 0, 'geometry', 'Collapsed box')
  if (e.elbowed)
    check(type === 'arrow' && !e.angle && orthogonal(e.points), 'route', 'Invalid elbow route')
  const fill = e.backgroundColor ?? 'transparent'
  const transparent = e.strokeColor === 'transparent'
  check(
    !transparent ||
      type === 'image' ||
      type === 'frame' ||
      (['ellipse', 'diamond', 'rectangle'].includes(type) && fill !== 'transparent'),
    'color',
    'Unsupported invisible stroke',
  )
  const shape = {
    id,
    type,
    legacyId: id,
    ...geometry(e, linear),
    stroke: normalColor(transparent ? '#000000' : (e.strokeColor ?? '#1e1e1e'), id),
    width: e.strokeWidth ?? 1,
    fill: fill === 'transparent' ? 'none' : normalColor(fill, id),
    opacity: (e.opacity ?? 100) / 100,
    groupIds: e.groupIds ?? [],
    locked: e.locked ?? false,
  }
  if (e.frameId != null) shape.frameId = e.frameId
  if (e.link != null) {
    check(validLink(e.link), 'link', 'Unsupported or unsafe link')
    shape.link = e.link
  }
  if (type === 'frame') {
    check(
      !e.angle &&
        (e.name == null || (typeof e.name === 'string' && e.name.length <= 1024)) &&
        shape.fill === 'none',
      'frame',
      'Unsupported frame geometry or styling',
    )
    warn('frame', 'Native frame outline, title and clipping', id)
    return {
      ...shape,
      legacyFrame: true,
      frameName: e.name ?? null,
      stroke: transparent ? '#a1a1aa' : shape.stroke,
    }
  }
  if (transparent && type !== 'image') shape.noStroke = true
  if (type === 'image') {
    const f = source.files?.[e.fileId]
    check(
      idOk(e.fileId) && Object.hasOwn(source.files ?? {}, e.fileId) && e.status !== 'error',
      'asset',
      'Missing image file',
    )
    if (!Object.hasOwn(scene.files, e.fileId)) {
      try {
        validateRaster(e.fileId, f)
      } catch {
        fail('asset', 'Invalid or unsupported embedded image', id)
      }
      Object.defineProperty(scene.files, e.fileId, {
        value: f,
        enumerable: true,
        configurable: true,
      })
    }
    return {
      ...shape,
      fileId: e.fileId,
      scale: e.scale ?? [1, 1],
      ...(e.crop != null ? { crop: e.crop } : {}),
    }
  }
  if (type === 'text') {
    check(
      e.originalText == null ||
        (typeof e.originalText === 'string' && e.originalText.trim().length > 0),
      'text',
      'Invalid original text',
    )
    const family = e.fontFamily ?? 5
    check(families.has(family), 'font', 'Unknown font family')
    check(
      typeof e.text === 'string' && (e.originalText == null || typeof e.originalText === 'string'),
      'text',
      'Missing text',
    )
    if (!loadedLegacyFont(family)) warn('font', 'Local font substitution', id)
    else warn('loadedFont', 'Using original font supplied by host', id)
    check(
      ['top', 'middle', 'bottom'].includes(e.verticalAlign ?? 'middle'),
      'label',
      'Invalid vertical alignment',
    )
    const text = e.originalText ?? e.text
    check(
      text.replace(/\s/gu, '') === e.text.replace(/\s/gu, ''),
      'text',
      'Original and displayed text disagree',
    )
    const wrap = e.autoResize === false || text !== e.text ? { wrapWidth: e.width } : {}
    return {
      ...shape,
      textVersion: 1,
      text,
      font: families.get(family),
      size: e.fontSize ?? 20,
      align: e.textAlign ?? 'left',
      ...wrap,
      legacyLayout: {
        family,
        text,
        display: e.text,
        width: e.width,
        height: e.height,
        font: families.get(family),
        size: e.fontSize ?? 20,
        lineHeight: e.lineHeight ?? 1.3,
        ...wrap,
      },
    }
  }
  if (type === 'freedraw') {
    check(shape.fill === 'none', 'fill', 'Filled freehand paths require legacy editing')
    const pressures = e.pressures ?? []
    check(
      Array.isArray(pressures) &&
        (!pressures.length || pressures.length === e.points.length) &&
        pressures.every((n) => n >= 0 && n <= 1 && Number.isFinite(n)) &&
        (e.simulatePressure !== false || pressures.length === e.points.length),
      'pressure',
      'Incomplete freehand pressure samples',
    )
    check(
      e.simulatePressure == null || typeof e.simulatePressure === 'boolean',
      'pressure',
      'Invalid pressure simulation',
    )
    warn('ink', 'Native nib approximation, original samples retained', id)
    const ink = {
      ...dynamicInk,
      opacity: shape.opacity,
      taper: 0,
      pressure: 1,
      minimum: 0,
      legacyNib: e.simulatePressure || !pressures.length ? 'spacing' : 'pressure',
    }
    const points = shape.points.map(([x, y], i) =>
      pressures.length ? [x, y, pressures[i]] : [x, y],
    )
    return { ...shape, type: 'pen', strokeVersion: 2, points, ink }
  }
  const roughness = e.roughness ?? 0
  if (roughness || (fill !== 'transparent' && e.fillStyle !== 'solid'))
    warn('style', 'Native roughness or pattern rendering', id)
  check(Object.hasOwn(patterns, e.fillStyle ?? 'solid'), 'pattern', 'Unsupported fill pattern')
  Object.assign(shape, {
    finish: roughness ? 'sketch' : 'precise',
    roughness,
    seed: e.seed ?? id,
    dash: e.strokeStyle ?? 'solid',
    pattern: patterns[e.fillStyle ?? 'solid'],
  })
  if (e.roundness) {
    if (type === 'rectangle')
      shape.radius = Math.min(
        0.5,
        (e.roundness.value ?? Math.min(32, Math.min(e.width, e.height) * 0.25)) /
          Math.min(e.width, e.height),
      )
    else if (linear && e.points.length > 2) shape.route = 'curve'
    else if (type === 'diamond') shape.radius = 0.15
  }
  if (e.elbowed) {
    shape.route = 'elbow'
    if (e.fixedSegments?.length) {
      const ids = new Set()
      for (const segment of e.fixedSegments) {
        const i = segment?.index
        const same = (p, q) => vector(p) && p.every((v, k) => Math.abs(v - q[k]) < 1e-6)
        check(
          Number.isInteger(i) &&
            i >= 2 &&
            i < e.points.length - 1 &&
            !ids.has(i) &&
            same(segment.start, e.points[i - 1]) &&
            same(segment.end, e.points[i]),
          'route',
          'Invalid fixed segment',
        )
        ids.add(i)
      }
      shape.fixedSegments = [...ids]
    }
  }
  if (shape.route) warn('route', 'Native path interpolation, original vertices retained', id)
  if (type === 'line') {
    check(!e.startBinding && !e.endBinding, 'line', 'Bound lines require legacy editing')
    check(shape.fill === 'none', 'fill', 'Filled line paths require legacy editing')
    if (e.points.length > 2) shape.type = 'polyline'
  }
  if (
    type === 'arrow' ||
    (type === 'line' && (e.startArrowhead != null || e.endArrowhead != null))
  ) {
    check(shape.fill === 'none', 'fill', 'Filled arrows require legacy editing')
    const start = e.startArrowhead,
      end = e.endArrowhead === undefined && type === 'arrow' ? 'arrow' : e.endArrowhead
    check(
      [start, end].every((h) => h == null || markerNames.has(h)),
      'arrowhead',
      'Unsupported arrowhead',
    )
    shape.heads = start ? (end ? 'both' : 'start') : end ? 'end' : 'none'
    if (type === 'line' || [start, end].some((v) => v != null && v !== 'arrow')) {
      shape.markers = { start: start ?? null, end: end ?? null }
      warn('marker', 'Native arrowhead styling', id)
    }
    for (const side of ['start', 'end']) {
      const binding = e[side + 'Binding']
      if (binding != null) {
        check(
          record(binding) &&
            idOk(binding.elementId) &&
            [binding.focus ?? 0, binding.gap ?? 0].every(finite) &&
            (binding.fixedPoint == null ? !e.elbowed : vector(binding.fixedPoint)),
          'binding',
          'Malformed binding',
        )
        ;(shape.bindings ??= {})[side] = binding.elementId
      }
    }
  }
  return shape
}

function analyze(input) {
  const unsupported = [],
    warnings = []
  const warn = (code, message, id) => warnings.push({ code, message, id })
  const capture = (error, id) => {
    if (error instanceof LegacyConversionError) unsupported.push(...error.unsupported)
    else unsupported.push({ code: 'invalid', message: error.message, id })
  }
  const scene = emptyScene()
  let source
  try {
    source = parse(input)
    const state = source.appState ?? {}
    if (state.frameRendering && source.elements.some((e) => e?.type === 'frame' && !e.isDeleted)) {
      const style = state.frameRendering
      requireLegacy(
        record(style) && !['enabled', 'clip', 'name', 'outline'].some((k) => style[k] === false),
        'frame',
        'Custom frame rendering requires legacy editing',
      )
    }
    if (state.viewBackgroundColor != null)
      scene.appState.viewBackgroundColor = normalColor(state.viewBackgroundColor)
    if (state.exportBackground != null) {
      requireLegacy(
        typeof state.exportBackground === 'boolean',
        'background',
        'Invalid background setting',
      )
      scene.appState.exportBackground = state.exportBackground
    }
    scene.extensions.legacy = revision(source)
    const seen = new Set(),
      live = new Map(),
      native = new Map()
    let count = 0
    for (const e of source.elements) {
      if (!record(e) || !idOk(e.id) || seen.has(e.id)) {
        unsupported.push({ code: 'id', message: 'Missing or duplicate element ID', id: e?.id })
        continue
      }
      seen.add(e.id)
      if (e.isDeleted === true) continue
      live.set(e.id, e)
      count += Array.isArray(e.points) ? e.points.length : 2
      requireLegacy(count <= 400000, 'size', 'Point limit exceeded')
      try {
        requireLegacy(
          e.isDeleted == null || e.isDeleted === false,
          'deleted',
          'Invalid deletion flag',
          e.id,
        )
        requireLegacy(
          e.boundElements == null || Array.isArray(e.boundElements),
          'binding',
          'Invalid binding references',
          e.id,
        )
        requireLegacy(
          e.boundElementIds == null ||
            (Array.isArray(e.boundElementIds) && !e.boundElementIds.length),
          'binding',
          'Older binding list requires legacy editing',
          e.id,
        )
        requireLegacy(
          e.version == null || (Number.isSafeInteger(e.version) && e.version >= 0),
          'version',
          'Invalid revision counter',
          e.id,
        )
        const item = convert(e, scene, source, warn)
        validate(item)
        native.set(e.id, item)
        if (e.containerId == null) scene.elements.push(item)
      } catch (error) {
        capture(error, e.id)
      }
    }
    for (const [id, item] of native) {
      const e = live.get(id)
      try {
        const check = (v, message) => requireLegacy(v, 'binding', message, id)
        if (item.frameId) check(native.get(item.frameId)?.legacyFrame, 'Missing frame')
        if (e.containerId != null) {
          const parent = native.get(e.containerId)
          check(
            item.type === 'text' &&
              ['rectangle', 'diamond', 'ellipse', 'arrow'].includes(parent?.type) &&
              !parent.label,
            'Missing, duplicate or unsupported label owner',
          )

          check(parent.frameId === item.frameId, 'Label and container use different frames')
          check(!item.locked || parent.locked, 'Independent label lock')
          const { textVersion, text, size, font, align, stroke, opacity } = item
          parent.label = { textVersion, text, size, font, align, stroke, opacity }
          parent.legacyLabelId = id
          if (item.link) parent.labelLink = item.link
          const meta = (parent.labelBox = {
            ...item.legacyLayout,
            vertical: e.verticalAlign ?? 'middle',
            dx: 0,
            dy: 0,
            rotation: 0,
          })
          delete meta.wrapWidth
          const a = labelPlacement(parent, e.width, e.height)
          ;[meta.dx, meta.dy] = rotate(
            [e.x + e.width / 2 - a.x, e.y + e.height / 2 - a.y],
            -a.angle,
          )
          meta.rotation = (e.angle ?? 0) - a.angle
          warn('label', 'Original label box retained, native metrics on reflow', id)
        }
        for (const target of Object.values(item.bindings ?? {})) {
          check(
            targets.has(native.get(target)?.type) && live.get(target).containerId == null,
            'Dangling or unsupported arrow target',
          )
        }
        const refs = new Set()
        for (const ref of e.boundElements ?? []) {
          const child = live.get(ref?.id)
          check(
            child &&
              !refs.has(ref.id) &&
              child.type === ref.type &&
              ((ref.type === 'text' && child.containerId === id) ||
                (ref.type === 'arrow' &&
                  [child.startBinding?.elementId, child.endBinding?.elementId].includes(id))),
            'Broken reverse binding',
          )
          refs.add(ref.id)
        }
      } catch (error) {
        capture(error, id)
      }
    }
    if (!unsupported.length) readScene(scene)
  } catch (error) {
    capture(error)
  }
  return { source, scene, report: { supported: !unsupported.length, unsupported, warnings } }
}
export function inspectLegacy(input) {
  return analyze(input).report
}
function checked(input) {
  const result = analyze(input)
  if (!result.report.supported) throw new LegacyConversionError(result.report.unsupported)
  return result
}
export function importLegacy(input) {
  return checked(input).scene
}
export async function prepareLegacy(input) {
  const scene = importLegacy(input)
  await decodeImages(scene)
  return scene
}
export function exportLegacy(scene, original, options = {}) {
  const { scene: base, source } = checked(original)
  try {
    const output = writeLegacy(readScene(scene), base, source, options)
    if (output !== source) checked(output)
    return output
  } catch (error) {
    if (error instanceof LegacyConversionError) throw error
    fail('edit', error.message)
  }
}
export function serializeLegacy(scene, original, options) {
  const output = exportLegacy(scene, original, options)
  const json = JSON.stringify(output)
  return typeof original === 'string' && JSON.stringify(JSON.parse(original)) === json
    ? original
    : json
}
