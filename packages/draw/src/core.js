import { validLink } from './links.js'
import { validateCrop, validateRaster } from './raster.js'
import { followBindings } from './anchors.js'
import { textDefaults, validateText, textCorners } from './text.js'
import {
  frameChain,
  boxes,
  outline,
  rawBounds,
  center,
  top,
  checkShape,
  transform,
  expand,
  units,
  styleKeys,
} from './geometry.js'
import { checkInk, nibDiameter } from './ink.js'
/** @typedef {{x:number,y:number,zoom:number}} Viewport
 * @typedef {[number,number,number?]} Point
 * @typedef {{id:string,type:string,points:Point[],stroke:string,fill:string,width:number}} Shape
 * Coordinates are world-space. Pen samples may carry pressure and an optional ink profile.
 */
export const types = ['pen', 'text', 'line', 'arrow', 'curve', 'polyline', 'polygon', ...boxes]
export const emptyScene = () => ({
  type: 'quillendraw',
  quillenDrawVersion: 1,
  elements: [],
  files: {},
  appState: {},
  layers: [],
  extensions: {},
})
export const world = ([x, y], v) => [(x - v.x) / v.zoom, (y - v.y) / v.zoom]
export const screen = ([x, y], v) => [x * v.zoom + v.x, y * v.zoom + v.y]
export const color = (x) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x)
export const uid = () => crypto.randomUUID()
const check = (v, reason) => {
  if (!v) throw new Error(reason)
}
const object = (value) => value && typeof value === 'object' && !Array.isArray(value)
export const limit = 16 * 1024 * 1024
export function validate(e) {
  check(
    object(e) &&
      typeof e.id === 'string' &&
      e.id.length &&
      e.id.length <= 128 &&
      (types.includes(e.type) || e.type === 'image'),
    'Unsupported element',
  )
  check(
    color(e.stroke) &&
      (color(e.fill) || e.fill === 'none') &&
      Number.isFinite(e.width) &&
      e.width > 0 &&
      e.width <= 128,
    'Invalid drawing style',
  )
  check(
    Array.isArray(e.points) &&
      e.points.length >= (e.type === 'polygon' ? 3 : 1) &&
      (['pen', 'polygon'].includes(e.type) ||
        (e.type === 'arrow' && e.points.length >= 2) ||
        (e.type === 'polyline' ? e.points.length >= 2 : e.points.length === 2)),
    'Invalid geometry',
  )
  if (e.legacyFrame !== undefined)
    check(
      e.legacyFrame === true &&
        e.type === 'frame' &&
        (e.frameName === null || (typeof e.frameName === 'string' && e.frameName.length <= 1024)) &&
        !e.label,
      'Invalid legacy frame',
    )
  if (e.frameId !== undefined)
    check(typeof e.frameId === 'string' && e.frameId.length > 0, 'Invalid frame ID')
  if (e.link != null) check(validLink(e.link), 'Invalid drawing link')
  if (e.labelLink != null) check(e.legacyLabelId && validLink(e.labelLink), 'Invalid label link')
  if (e.noStroke !== undefined)
    check(
      e.noStroke === true && ['ellipse', 'diamond', 'rectangle'].includes(e.type),
      'Invalid transparent outline',
    )
  if (e.crop !== undefined) check(e.type === 'image', 'Invalid crop owner')
  if (e.type === 'image') {
    validateCrop(e.crop)
    check(
      typeof e.fileId === 'string' &&
        e.fileId.length > 0 &&
        (e.scale === undefined ||
          (Array.isArray(e.scale) &&
            e.scale.length === 2 &&
            e.scale.every((n) => n === 1 || n === -1))),
      'Invalid image',
    )
  }
  if (e.bindings !== undefined)
    check(
      e.type === 'arrow' &&
        object(e.bindings) &&
        Object.entries(e.bindings).every(
          ([end, id]) => ['start', 'end'].includes(end) && typeof id === 'string' && id.length > 0,
        ),
      'Invalid connector bindings',
    )
  if (e.strokeVersion !== undefined)
    check(e.type === 'pen' && e.strokeVersion === 2 && e.ink, 'Unsupported stroke version')
  if (e.fragment !== undefined)
    check(
      e.fragment === true && e.strokeVersion === 2 && e.points.every((p) => p?.length === 3),
      'Invalid fragment',
    )
  if (e.type === 'pen' && e.ink !== undefined) checkInk(e.ink)
  for (const p of e.points)
    check(
      Array.isArray(p) &&
        (p.length === 2 || p.length === 3) &&
        p.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e7) &&
        (p.length < 3 || (p[2] >= 0 && p[2] <= 1)),
      'Invalid point',
    )
  check(!e.angle && !e.isDeleted, 'Unsupported transformation or deletion')
  validateText(e)
  checkShape(e)
  return e
}
export function readScene(input) {
  const raw = typeof input === 'string' ? input : JSON.stringify(input)
  check(
    raw && raw.length <= limit && new TextEncoder().encode(raw).length <= limit,
    'Document exceeds 16 MiB',
  )
  const s = JSON.parse(raw)
  check(
    s?.type === 'quillendraw' && s.quillenDrawVersion === 1 && Array.isArray(s.elements),
    'Open a QuillenDraw version 1 document',
  )
  check(
    object(s.appState) &&
      object(s.files) &&
      object(s.extensions) &&
      Array.isArray(s.layers) &&
      !s.layers.length,
    'Unsupported layers or media. Keep the original file.',
  )
  check(s.elements.length <= 20000, 'Scene limit exceeded')
  if (s.extensions.legacy) {
    if (s.appState.viewBackgroundColor !== undefined)
      check(color(s.appState.viewBackgroundColor), 'Invalid drawing background')
    if (s.appState.exportBackground !== undefined)
      check(typeof s.appState.exportBackground === 'boolean', 'Invalid export background')
  }
  for (const [id, file] of Object.entries(s.files)) validateRaster(id, file)
  let points = 0
  const frames = new Map(s.elements.filter((e) => e?.legacyFrame).map((e) => [e.id, e]))
  const ids = new Set(),
    parents = new Map()
  for (const e of s.elements) {
    if (Array.isArray(e?.points)) points += e.points.length
    check(points <= 400000, 'Scene limit exceeded')
    // Only native V1 records with an omitted face get the local default.
    // Unknown names stay invalid. Work on the parsed copy, never the input.
    const style = e?.type === 'text' ? e : e?.label
    if (style?.textVersion === 1 && !Object.hasOwn(style, 'font'))
      style.font = textDefaults.font
    validate(e)
    if (e.frameId) frameChain(e, frames)
    if (e.type === 'image') check(Object.hasOwn(s.files, e.fileId), 'Missing image file')
    check(!ids.has(e.id), 'Duplicate element id')
    ids.add(e.id)
    e.groupIds?.forEach((group, i) => {
      const parent = e.groupIds[i + 1] ?? null
      check(!parents.has(group) || parents.get(group) === parent, 'Conflicting group ancestry')
      parents.set(group, parent)
    })
  }
  return s
}
const cache = new WeakMap()
export function bounds(e) {
  if (!e.label && cache.has(e)) return cache.get(e)
  // Common untransformed boxes already store their extrema.
  const direct =
    !e.edge &&
    (e.type === 'ellipse' || e.type === 'rectangle' || (e.type === 'diamond' && !e.radius))
  let [l, t, r, b] = rawBounds(direct ? e.points : outline(e))
  if (e.label && globalThis.document) {
    ;[l, t, r, b] = rawBounds([[l, t], [r, b], ...textCorners(e)])
  }
  const m =
    (e.markers
      ? Math.max(14, e.width * 3.4) + e.width / 2
      : e.type === 'arrow'
        ? Math.max(12, e.width * 3) + e.width / 2
        : e.ink?.legacyNib
          ? Math.ceil(nibDiameter(e) / 2)
          : e.width / 2) + (e.finish === 'sketch' ? (e.roughness ?? 1) * 1.5 : 0)
  const box = [l - m, t - m - (e.legacyFrame && e.frameName ? 22 : 0), r + m, b + m]
  cache.set(e, box)
  return box
}
export function extent(elements) {
  return elements.reduce(
    ([l, t, r, b], e) => {
      const a = bounds(e)
      return [Math.min(l, a[0]), Math.min(t, a[1]), Math.max(r, a[2]), Math.max(b, a[3])]
    },
    [Infinity, Infinity, -Infinity, -Infinity],
  )
}
export const move = (e, dx, dy) => ({
  ...e,
  points: e.points.map(([x, y, ...rest]) => [x + dx, y + dy, ...rest]),
})
const cell = (n) => Math.floor(n / 192)
function buckets(box, visit) {
  const [l, t, r, b] = box.map(cell)
  if ((r - l + 1) * (b - t + 1) > 128) return false
  for (let x = l; x <= r; x++) for (let y = t; y <= b; y++) visit(x + ',' + y)
  return true
}
/** Wide objects bypass bucket expansion. Query order always matches painter order. */
export class SpatialIndex {
  constructor(elements) {
    this.elements = elements
    this.frames = new Map()
    this.cells = new Map()
    this.wide = []
    elements.forEach((e, i) => {
      if (e.legacyFrame) this.frames.set(e.id, e)
      if (
        !buckets(bounds(e), (k) => {
          if (!this.cells.has(k)) this.cells.set(k, [])
          this.cells.get(k).push(i)
        })
      )
        this.wide.push(i)
    })
  }
  query(box) {
    const hits = new Set(this.wide)
    const small = buckets(box, (k) => this.cells.get(k)?.forEach((i) => hits.add(i)))
    const items = small
      ? [...hits].sort((a, b) => a - b).map((i) => this.elements[i])
      : this.elements
    return items.filter((e) => {
      const [l, t, r, b] = bounds(e)
      return l <= box[2] && r >= box[0] && t <= box[3] && b >= box[1]
    })
  }
}
export function copies(elements, dx = 18, dy = 18) {
  const groups = new Map()
  const ids = new Map(elements.map((e) => [e.id, uid()]))
  return elements.map((e) => {
    const copy = { ...move(e, dx, dy), id: ids.get(e.id), locked: false }
    if (e.frameId && ids.has(e.frameId)) copy.frameId = ids.get(e.frameId)
    if (e.bindings)
      copy.bindings = Object.fromEntries(
        Object.entries(e.bindings)
          .filter(([, id]) => ids.has(id))
          .map(([end, id]) => [end, ids.get(id)]),
      )
    if (e.finish === 'sketch') copy.seed = e.seed ?? e.id
    if (e.groupIds)
      copy.groupIds = e.groupIds.map((g) => {
        if (!groups.has(g)) groups.set(g, uid())
        return groups.get(g)
      })
    return copy
  })
}

function arrange(items, chosen, action) {
  const axis = action.axis === 'y' ? 1 : 0
  if (!['x', 'y'].includes(action.axis)) throw Error('Choose an axis')
  const rows = units(chosen).map((group) => ({ group, box: extent(group) }))
  if (rows.length < (action.type === 'align' ? 2 : 3)) return items
  const offsets = new Map()
  const shift = (row, d) => row.group.forEach((e) => offsets.set(e, d))
  if (action.type === 'align') {
    const anchor = (box) => [box[axis], center(box)[axis], box[axis + 2]][action.anchor]
    const target = anchor(extent(chosen))
    if (!Number.isFinite(target)) throw Error('Choose an alignment')
    for (const row of rows) shift(row, target - anchor(row.box))
  } else {
    rows.sort((a, b) => a.box[axis] - b.box[axis])
    const span = (r) => r.box[axis + 2] - r.box[axis]
    const gap =
      (rows.at(-1).box[axis + 2] - rows[0].box[axis] - rows.reduce((s, r) => s + span(r), 0)) /
      (rows.length - 1)
    let cursor = rows[0].box[axis] + span(rows[0]) + gap
    for (const row of rows.slice(1, -1)) {
      shift(row, cursor - row.box[axis])
      cursor += span(row) + gap
    }
  }
  return items.map((e) =>
    offsets.get(e) ? move(e, axis ? 0 : offsets.get(e), axis ? offsets.get(e) : 0) : e,
  )
}
function order(items, ids, where) {
  const blocks = units(items)
  const yes = (block) => ids.has(block[0].id)
  if (where === 'front' || where === 'back') {
    const chosen = blocks.filter(yes),
      rest = blocks.filter((u) => !yes(u))
    return (where === 'front' ? [...rest, ...chosen] : [...chosen, ...rest]).flat()
  }
  if (!['forward', 'backward'].includes(where)) throw Error('Unknown order')
  if (where === 'backward') blocks.reverse()
  for (let i = blocks.length - 2; i >= 0; i--)
    if (yes(blocks[i]) && !yes(blocks[i + 1]))
      [blocks[i], blocks[i + 1]] = [blocks[i + 1], blocks[i]]
  return (where === 'backward' ? blocks.reverse() : blocks).flat()
}
export function command(scene, action) {
  const items = scene.elements
  const ids = new Set(expand(items, action.ids))
  const chosen = items.filter((e) => ids.has(e.id))
  if (
    chosen.some((e) => e.locked) &&
    ![
      'unlock',
      'unlockAll',
      'showAll',
      'replace',
      'add',
      'paste',
      'duplicate',
      'clear',
      'erase',
    ].includes(action.type)
  )
    return scene
  let next,
    files = scene.files
  switch (action.type) {
    case 'add':
      next = [...items, ...structuredClone(action.elements)]
      break
    case 'link': {
      const value = action.link
      check(value === null || validLink(value), 'Enter an HTTP, HTTPS, mail or fragment link')
      const target = items.find((e) => e.id === action.id)
      if (!target || target.hidden || target.locked) return scene
      if (action.label) check(target.legacyLabelId && target.label, 'Missing imported label')
      next = items.map((e) =>
        e === target ? { ...e, [action.label ? 'labelLink' : 'link']: value } : e,
      )
      break
    }
    case 'text':
      // Clearing text removes just that record, even inside a group.
      if (
        action.record === null &&
        items.some((e) => e.id === action.id && e.type === 'text' && !e.locked && !e.hidden)
      ) {
        next = items.filter((e) => e.id !== action.id)
        break
      }
      next = items.map((e) => {
        if (e.id !== action.id || e.hidden || e.locked) return e
        if (e.type === 'text') {
          const { text, font, size, align, opacity, stroke, wrapWidth, points, edge } =
            action.record
          return structuredClone({
            ...e,
            text,
            font,
            size,
            align,
            opacity,
            stroke,
            wrapWidth,
            points,
            edge,
          })
        }
        const copy = { ...e }
        if (action.record) copy.label = structuredClone(action.record)
        else delete copy.label
        return copy
      })
      break
    case 'vertices':
      next = items.map((e) =>
        e.id === action.id && !e.locked && !e.hidden && ['polygon', 'polyline'].includes(e.type)
          ? { ...e, points: structuredClone(action.points) }
          : e,
      )
      break
    case 'paste': {
      const pasted = readScene(action.scene)
      for (const [id, f] of Object.entries(pasted.files))
        check(!Object.hasOwn(files, id) || files[id].dataURL === f.dataURL, 'Image id conflict')
      // Keep the source file order and original metadata on same-document paste.
      files = { ...files, ...pasted.files, ...files }
      next = [...items, ...copies(pasted.elements, action.dx, action.dy)]
      break
    }
    case 'align':
    case 'distribute':
      next = arrange(items, chosen, action)
      break
    case 'order':
      next = order(items, ids, action.where)
      break
    case 'group': {
      if (units(chosen).length < 2) return scene
      const group = uid()
      const grouped = chosen.map((e) => ({ ...e, groupIds: [...(e.groupIds || []), group] }))
      next = items.flatMap((e) => (e === chosen.at(-1) ? grouped : ids.has(e.id) ? [] : [e]))
      break
    }
    case 'ungroup':
      next = items.map((e) =>
        ids.has(e.id) && top(e) ? { ...e, groupIds: e.groupIds.slice(0, -1) } : e,
      )
      break
    case 'lock':
    case 'unlock':
      next = items.map((e) => (ids.has(e.id) ? { ...e, locked: action.type === 'lock' } : e))
      break
    case 'hide':
      next = items.map((e) => (ids.has(e.id) ? { ...e, hidden: true } : e))
      break
    case 'showAll':
      next = items.map((e) => (e.hidden ? { ...e, hidden: false } : e))
      break
    case 'unlockAll':
      next = items.map((e) => (e.locked ? { ...e, locked: false } : e))
      break
    case 'transform':
      if (!chosen.length) return scene
      next = items.map((e) =>
        ids.has(e.id)
          ? transform(e, { ...action, pivot: action.pivot ?? center(extent(chosen)) })
          : e,
      )
      break
    case 'erase':
      next = items.flatMap((e) =>
        !e.locked && !e.hidden && action.fragments.has(e.id)
          ? structuredClone(action.fragments.get(e.id))
          : [e],
      )
      break
    case 'replace':
      next = structuredClone(action.elements)
      break
    case 'delete':
      next = items.filter((e) => !ids.has(e.id))
      break
    case 'clear':
      next = items.filter((e) => e.locked || e.hidden)
      break
    case 'duplicate':
      next = [...items, ...copies(chosen)]
      break
    case 'move':
      next = items.map((e) => (ids.has(e.id) ? move(e, action.dx, action.dy) : e))
      break
    case 'style':
      next = items.map((e) => {
        if (!ids.has(e.id)) return e
        const copy = { ...e }
        for (const k of styleKeys)
          if (k in action.style && (e.type !== 'pen' || ['stroke', 'width', 'fill'].includes(k)))
            copy[k] = action.style[k]
        if (action.style.stroke) delete copy.noStroke
        if (e.type === 'pen' && action.style.ink) copy.ink = { ...action.style.ink }
        return copy
      })
      break
    default:
      throw Error('Unsupported command')
  }
  if (['move', 'transform', 'align', 'distribute', 'text'].includes(action.type))
    next = followBindings(items, next)
  const result = { ...scene, files, elements: next }
  const data = JSON.stringify(result)
  if (data === JSON.stringify(scene)) return scene
  for (const e of next) validate(e)
  readScene(data)
  return result
}
/** Reversible commands share unchanged shape objects. Bound both retained entries and bytes. */
export function history(initial, { maxSteps = 80, maxBytes = 48000000 } = {}) {
  let current = readScene(initial)
  const past = [],
    future = []
  let total = 0
  const push = (stack, scene) => {
    const bytes = JSON.stringify(scene).length * 2
    stack.push({ scene, bytes })
    total += bytes
    while (stack.length > 1 && (stack.length > maxSteps || total > maxBytes))
      total -= stack.shift().bytes
  }
  const pop = (stack) => {
    const x = stack.pop()
    total -= x.bytes
    return x.scene
  }
  return {
    get value() {
      return current
    },
    get canUndo() {
      return !!past.length
    },
    get canRedo() {
      return !!future.length
    },
    execute(action) {
      const next = command(current, action)
      if (next === current) return false
      while (future.length) pop(future)
      push(past, current)
      current = next
      return true
    },
    undo() {
      if (!past.length) return false
      push(future, current)
      current = pop(past)
      return true
    },
    redo() {
      if (!future.length) return false
      push(past, current)
      current = pop(future)
      return true
    },
  }
}
