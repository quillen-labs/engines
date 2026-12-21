import {
  boxGeometry,
  equal,
  fontCode,
  isPath,
  pathGeometry,
  patterns,
  requireLegacy,
} from './legacy-geometry.js'
import { followPoint } from './anchors.js'
import { layout, labelPlacement } from './text.js'

function freshLabelId(id, taken) {
  const stem = id.slice(0, 110) + '-label'
  let name = stem,
    i = 0
  while (taken.has(name)) name = stem + '-' + ++i
  taken.add(name)
  return name
}
const shapeTypes = {
  frame: 'frame',
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  diamond: 'diamond',
  text: 'text',
  line: 'line',
  polyline: 'line',
  arrow: 'arrow',
  pen: 'freedraw',
  image: 'image',
}
const fields = new Set([
  'type',
  'link',
  'labelLink',
  'frameId',
  'id',
  'points',
  'edge',
  'groupIds',
  'width',
  'stroke',
  'fill',
  'opacity',
  'locked',
  'seed',
  'finish',
  'roughness',
  'pattern',
  'radius',
  'dash',
  'heads',
  'bindings',
  'label',
  'fileId',
  'crop',
  'scale',
  'strokeVersion',
  'ink',
  'font',
  'size',
  'align',
  'text',
  'wrapWidth',
  'textVersion',
  'legacyId',
  'legacyLabelId',
  'noStroke',
])
const typography = [
  'text',
  'font',
  'align',
  'size',
  'stroke',
  'opacity',
  'wrapWidth',
  'textVersion',
]
const changes = (a, b) => Object.keys({ ...a, ...b }).filter((k) => !equal(a?.[k], b?.[k]))
const near = (a, b) => Math.abs(a - b) < 1e-6
const ensure = (test, id, message) => requireLegacy(test, 'edit', message, id)
function bump(e) {
  const version = (e.version ?? 0) + 1
  ensure(Number.isSafeInteger(version), e.id, 'Invalid element version')
  return {
    ...e,
    version,
    versionNonce: crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff,
    updated: Date.now(),
  }
}
function blank(id, type) {
  return {
    id,
    type,
    isDeleted: false,
    locked: false,
    groupIds: [],
    frameId: null,
    roundness: null,
    link: null,
    boundElements: null,
    angle: 0,
    seed: 1,
    strokeColor: '#1e1e1e',
    strokeStyle: 'solid',
    strokeWidth: 1,
    roughness: 0,
    fillStyle: 'solid',
    backgroundColor: 'transparent',
    opacity: 100,
  }
}
function setText(out, e, prev) {
  if (
    !prev ||
    e.text !== prev.text ||
    e.wrapWidth !== prev.wrapWidth ||
    e.size !== prev.size ||
    e.font !== prev.font
  ) {
    out.text = e.text
    out.originalText = e.text
    if (e.type === 'text' && e.wrapWidth != null && globalThis.document)
      out.text = layout(e).lines.join('\n')
  }
  if (!prev || e.size !== prev.size) out.fontSize = e.size
  if (!prev || e.font !== prev.font) out.fontFamily = fontCode(e.font)
  if (!prev || e.align !== prev.align) out.textAlign = e.align
  if (!prev || e.stroke !== prev.stroke) out.strokeColor = e.stroke
  if (!prev || e.opacity !== prev.opacity) out.opacity = e.opacity * 100
  if (!prev || e.wrapWidth !== prev.wrapWidth) out.autoResize = e.wrapWidth == null
  if (!prev) {
    out.containerId = null
    out.verticalAlign = 'top'
    out.lineHeight = 1.3
  }
}
function setGeometry(out, e, prev) {
  if (
    prev &&
    equal(e.points, prev.points) &&
    equal(e.edge, prev.edge) &&
    equal(e.scale, prev.scale)
  )
    return
  if (
    prev &&
    equal(e.edge, prev.edge) &&
    equal(e.scale, prev.scale) &&
    e.points.length === prev.points.length
  ) {
    const dx = e.points[0][0] - prev.points[0][0],
      dy = e.points[0][1] - prev.points[0][1]
    if (
      e.points.every(
        ([x, y], i) => near(x - prev.points[i][0], dx) && near(y - prev.points[i][1], dy),
      )
    ) {
      out.x += dx
      out.y += dy
      return
    }
  }
  Object.assign(out, isPath(e) ? pathGeometry(e, out.angle) : boxGeometry(e))
  if (out.lastCommittedPoint != null) out.lastCommittedPoint = out.points.at(-1)
}
function update(e, prev, source, options) {
  const id = e.id
  const type = shapeTypes[e.type]
  ensure(
    type && !e.hidden && !e.fragment,
    id,
    'Unsupported native shape, hidden object or partial erasure',
  )
  ensure(!prev || prev.type === e.type, id, 'Element type changed')
  const keys = changes(e, prev)
  if (prev)
    for (const key of Object.keys(prev)) {
      const canRemove =
        key === 'label' || key === 'wrapWidth' || (key === 'noStroke' && e.stroke !== prev.stroke)
      ensure(canRemove || Object.hasOwn(e, key), id, 'Missing source field ' + key)
    }
  for (const key of keys)
    ensure(
      fields.has(key) ||
        (['bend', 'sides'].includes(key) && !prev && e[key] === (key === 'bend' ? 0.35 : 6)),
      id,
      'Unsupported edited field ' + key,
    )
  ensure(
    !prev || (e.legacyId === prev.legacyId && e.legacyLabelId === prev.legacyLabelId),
    id,
    'Missing source identity',
  )
  const out = source ? { ...source, id } : blank(id, type)
  const changed = (k) => !prev || keys.includes(k)
  setGeometry(out, e, prev)
  if (keys.includes('link')) out.link = e.link
  if (keys.includes('labelLink'))
    ensure(prev?.legacyLabelId && e.label, id, 'Invalid label link edit')
  if (e.fixedSegments && !equal(e.points, prev?.points)) {
    ensure(out.points.length === prev.points.length, id, 'Fixed connector topology changed')
    out.fixedSegments = source.fixedSegments.map((s) => ({
      ...s,
      start: out.points[s.index - 1],
      end: out.points[s.index],
    }))
  }
  if (type === 'frame')
    ensure(
      prev?.legacyFrame &&
        !out.angle &&
        !e.label &&
        !keys.some(
          (k) => !['points', 'edge', 'id', 'groupIds', 'locked', 'frameId', 'link'].includes(k),
        ),
      id,
      'Unsupported frame edit',
    )
  if (keys.includes('frameId')) out.frameId = e.frameId
  if (changed('groupIds')) out.groupIds = e.groupIds ?? []
  if (changed('locked')) out.locked = !!e.locked
  if (type === 'image') {
    ensure(
      source && out.fileId === e.fileId,
      id,
      'New or replaced image requires a host asset transaction',
    )
    ensure(
      !keys.some((k) =>
        ['stroke', 'width', 'fill', 'dash', 'pattern', 'radius', 'finish', 'roughness'].includes(k),
      ),
      id,
      'Raster style is not representable',
    )
    if (changed('crop')) {
      ensure(
        e.crop &&
          source.crop &&
          source.crop.naturalWidth === e.crop.naturalWidth &&
          source.crop.naturalHeight === e.crop.naturalHeight,
        id,
        'Unsupported image crop replacement',
      )
      out.crop = { ...source.crop, ...e.crop }
    }
    if (changed('opacity')) out.opacity = (e.opacity ?? 1) * 100
    return out
  }
  if (changed('stroke') || changed('noStroke'))
    out.strokeColor = e.noStroke ? 'transparent' : e.stroke
  if (changed('width')) out.strokeWidth = e.width
  if (changed('fill')) out.backgroundColor = e.fill === 'none' ? 'transparent' : e.fill
  if (changed('opacity')) out.opacity = (e.opacity ?? 1) * 100
  if (type === 'text') {
    ensure(
      !keys.some((k) => ['radius', 'pattern', 'roughness', 'finish', 'dash', 'heads'].includes(k)),
      id,
      'Unsupported text decoration',
    )
    setText(out, e, prev)
    return out
  }
  if (type === 'freedraw') {
    ensure(!prev || !changed('opacity'), id, 'Ink opacity must match the brush')
    ensure(e.strokeVersion === 2 && e.ink, id, 'Unsupported native ink record')
    ensure(
      !prev || equal(e.ink, prev.ink) || options.allowApproximateInk === true,
      id,
      'Ink profile changes require native storage or explicit legacy nib acceptance',
    )
    ensure(
      !prev ||
        (e.points.length === prev.points.length &&
          (options.allowApproximateInk === true ||
            equal(
              e.points.map((p) => p.slice(2)),
              prev.points.map((p) => p.slice(2)),
            ))),
      id,
      'Incomplete or changed freehand samples',
    )
    ensure(
      prev || options.allowApproximateInk === true,
      id,
      'New ink requires explicit acceptance of legacy nib rendering',
    )
    const different =
      !prev ||
      !equal(prev.ink, e.ink) ||
      !equal(
        prev.points.map((p) => p[2]),
        e.points.map((p) => p[2]),
      )
    if (different) {
      ensure(
        e.points.every((p) => p.length === 3) || e.points.every((p) => p.length === 2),
        id,
        'Incomplete pressure samples',
      )
      out.pressures = e.points[0].length === 3 ? e.points.map((p) => p[2]) : []
      out.simulatePressure = !out.pressures.length
      out.lastCommittedPoint = null
      out.opacity = e.ink.opacity * 100
    }
    return out
  }
  ensure(
    !prev ||
      !keys.some((k) =>
        [
          'fileId',
          'scale',
          'ink',
          'strokeVersion',
          'font',
          'size',
          'align',
          'text',
          'wrapWidth',
          'textVersion',
        ].includes(k),
      ),
    id,
    'Unrepresentable shape data',
  )
  ensure(
    !prev || type === 'arrow' || e.markers || !changed('heads'),
    id,
    'Unsupported arrow decoration',
  )
  if (changed('dash')) out.strokeStyle = e.dash ?? 'solid'
  if (changed('seed') && Number.isFinite(e.seed)) out.seed = e.seed
  if (changed('roughness') || changed('finish'))
    out.roughness = e.finish === 'sketch' ? (e.roughness ?? 1) : 0
  if (changed('pattern'))
    out.fillStyle = Object.keys(patterns).find((k) => patterns[k] === (e.pattern ?? 'solid'))
  if (changed('radius')) {
    ensure(!e.radius || type === 'rectangle', id, 'Unsupported rounded corners')
    out.roundness = e.radius ? { type: 3, value: e.radius * Math.min(out.width, out.height) } : null
  }
  if (type === 'arrow' || e.markers) {
    if (changed('heads')) {
      out.startArrowhead = ['both', 'start'].includes(e.heads)
        ? (e.markers?.start ?? 'arrow')
        : null
      out.endArrowhead = ['both', 'end'].includes(e.heads ?? 'end')
        ? (e.markers?.end ?? 'arrow')
        : null
    }
    for (const end of ['start', 'end']) {
      const key = end + 'Binding',
        target = e.bindings?.[end]
      if (!target) {
        ensure(!out[key] || source?.id !== id, id, 'Missing connector binding')
        if (out[key]) out[key] = null
      } else {
        ensure(out[key] && prev?.bindings?.[end], id, 'Cannot create a connector binding')
        out[key] = { ...out[key], elementId: target }
      }
    }
  }
  return out
}

function labelRecord(e, prev, source, id) {
  const value = e.label,
    prior = prev?.label
  ensure(
    changes(value, prior).every((k) => typography.includes(k)) && value.wrapWidth == null,
    id,
    'Unsupported label attributes',
  )
  const out = source ? { ...source, id } : blank(id, 'text')
  setText(out, value, prior)
  out.containerId = e.id
  if (e.labelLink !== prev?.labelLink) out.link = e.labelLink
  if (e.frameId) out.frameId = e.frameId
  if (!prior || !equal(e.groupIds, prev.groupIds)) out.groupIds = e.groupIds ?? []
  if (!prior) out.verticalAlign = 'middle'
  if (
    prior &&
    e.points.length === prev.points.length &&
    equal(value, prior) &&
    equal(e.edge, prev.edge)
  ) {
    const dx = e.points[0][0] - prev.points[0][0],
      dy = e.points[0][1] - prev.points[0][1]
    if (
      e.points.every(
        ([x, y], i) => near(x - prev.points[i][0], dx) && near(y - prev.points[i][1], dy),
      )
    ) {
      out.x += dx
      out.y += dy
      return out
    }
  }
  if (
    !prior ||
    !equal(value, prior) ||
    !equal(e.points, prev.points) ||
    !equal(e.edge, prev.edge)
  ) {
    if (!prior || ['text', 'size', 'font'].some((k) => value[k] !== prior[k])) {
      if (globalThis.document) {
        const m = layout(e)
        out.width = m.width
        out.height = m.height
        out.text = m.lines.join('\n')
      } else {
        // A headless host lacks font metrics. Preserve the existing layout box.
        ensure(prior, id, 'Adding a label requires browser font metrics')
      }
    }
    const placement = labelPlacement(e, out.width, out.height)
    out.x = placement.x - out.width / 2
    out.y = placement.y - out.height / 2
    out.angle = placement.angle
  }
  return out
}

function checkAnchors(items, old) {
  const current = new Map(items.map((e) => [e.id, e]))
  for (const e of items) {
    if (!e.bindings) continue
    const prior = old.get(e.legacyId)
    for (const [end, target] of Object.entries(e.bindings)) {
      const parent = current.get(target),
        base = old.get(prior?.bindings?.[end])
      ensure(
        base && parent && parent.legacyId === base.id,
        e.id,
        'Missing or changed binding target',
      )
      const k = end === 'start' ? 0 : -1
      const expected = followPoint(prior.points.at(k), base, parent)
      ensure(
        expected.every((v, i) => near(v, e.points.at(k)[i])),
        e.id,
        'Endpoint does not follow its target',
      )
    }
  }
}
function rebuildReferences(active) {
  const links = new Map()
  for (const e of active) {
    for (const id of new Set([e.containerId, e.startBinding?.elementId, e.endBinding?.elementId])) {
      if (!id) continue
      if (!links.has(id)) links.set(id, new Map())
      links.get(id).set(e.id, { id: e.id, type: e.type })
    }
  }
  for (const e of active) {
    const refs = links.get(e.id) ?? new Map()
    const next = []
    for (const ref of e.boundElements ?? []) if (refs.delete(ref.id)) next.push(ref)
    next.push(...refs.values())
    if (!equal(e.boundElements ?? [], next)) e.boundElements = next
  }
}

export function writeLegacy(scene, base, source, options) {
  for (const key of changes(scene, base)) {
    requireLegacy(
      ['elements', 'appState'].includes(key),
      'source',
      'Different original, files or unsupported document change',
    )
  }
  const before = new Map(base.elements.map((e) => [e.id, e]))
  const originals = new Map(source.elements.map((e) => [e.id, e]))
  const current = new Map(scene.elements.map((e) => [e.id, e]))
  const deletions = new Set(options.deletedIds ?? [])
  for (const e of base.elements) {
    const next = current.get(e.id)
    if (!next) ensure(deletions.delete(e.id), e.id, 'Missing element. Confirm intentional deletion')
    else if (e.label && !next.label)
      ensure(deletions.delete(e.legacyLabelId), e.id, 'Missing label. Confirm intentional deletion')
  }
  ensure(!deletions.size, undefined, 'Unmatched deletion confirmation')
  if (equal(scene, base)) return source
  checkAnchors(scene.elements, before)
  const output = { ...source }
  if (!equal(base.appState, scene.appState)) {
    const diff = changes(base.appState, scene.appState)
    ensure(
      diff.every(
        (k) =>
          ['viewBackgroundColor', 'exportBackground'].includes(k) &&
          Object.hasOwn(scene.appState, k),
      ),
      undefined,
      'Unsupported app state change',
    )
    output.appState = { ...source.appState, ...scene.appState }
  }
  const active = [],
    taken = new Set([...originals.keys(), ...current.keys()])
  for (const e of scene.elements) {
    const prev = before.get(e.id) ?? before.get(e.legacyId)
    ensure(!e.legacyId || prev, e.id, 'Unknown source element')
    ensure(!originals.has(e.id) || before.has(e.id), e.id, 'Reserved ID')
    const prior = prev ? originals.get(prev.id) : undefined
    if (e.frameId)
      ensure(
        prev?.frameId &&
          current.get(e.frameId)?.legacyId === prev.frameId &&
          (e.id !== prev.id || e.frameId === prev.frameId),
        e.id,
        'Changed frame owner',
      )
    const item = update(e, prev, prior, options)
    active.push(item)
    if (e.label) {
      const labelId =
        e.id === prev?.id && prev.legacyLabelId ? prev.legacyLabelId : freshLabelId(e.id, taken)
      const label = labelRecord(e, prev, originals.get(prev?.legacyLabelId), labelId)
      active.push(label)
    }
  }
  rebuildReferences(active)
  const next = new Map(active.map((e) => [e.id, e]))
  ensure(next.size === active.length, undefined, 'Duplicate output IDs')
  const sameOrder =
    equal(
      scene.elements.map((e) => e.id),
      base.elements.map((e) => e.id),
    ) && active.every((e) => originals.has(e.id))
  const originalOrder = source.elements.filter((e) => next.has(e.id)).map((e) => e.id)
  const appendOnly = originalOrder.every((id, i) => active[i]?.id === id)
  const preserved = source.elements.map(
    (e) => next.get(e.id) ?? (e.isDeleted ? e : { ...e, isDeleted: true }),
  )
  const list =
    sameOrder || appendOnly
      ? [...preserved, ...active.filter((e) => !originals.has(e.id))]
      : [...active, ...preserved.filter((e) => !next.has(e.id))]
  output.elements = list.map((e) => {
    const prior = originals.get(e.id)
    const result = { ...e }
    if (!result.isDeleted && (!prior || (!sameOrder && !appendOnly)) && result.index != null)
      result.index = null
    if (!prior) {
      delete result.version
      delete result.versionNonce
    }
    return equal(prior, result) ? prior : bump(result)
  })
  return output
}
