import { checkTheme, scenePalette } from './theme.js'
import { decodeImages } from './raster.js'
import { fontsReady, invalidateText, labelable } from './text.js'
import { writing } from './writing.js'
import { boxes, expand, units, styleKeys, styleDefaults, checkShape, center } from './geometry.js'
import {
  gridStep,
  findHandle,
  drawSelection,
  paintGuides,
  enclosed,
  manipulation,
  transformed,
  snap,
  targets,
} from './manipulate.js'
import { clipboard } from './clipboard.js'
import {
  emptyScene,
  limit,
  history,
  extent,
  world,
  SpatialIndex,
  types,
  uid,
  move,
  color,
} from './core.js'
import { paint, hit, exportPNG } from './renderer.js'
import { captureInk, dynamicInk, signatureInk, signatureWidths, steadyInk } from './curves.js'
import { checkInk } from './ink.js'
import { sweep } from './erase.js'
import { toolbar } from './ui.js'

/** Mount an independent editor. The host owns storage and document replacement. */
export function createEditor(container, options = {}) {
  const root = document.createElement('section')
  root.className = 'qd'
  root.tabIndex = 0
  let hostTheme = checkTheme(options.theme === undefined ? 'light' : options.theme)
  let themeOverride = options.themeOverride == null ? null : checkTheme(options.themeOverride)
  root.dataset.theme = themeOverride ?? hostTheme
  root.setAttribute('aria-label', 'Drawing editor')
  const board = document.createElement('div')
  board.className = 'qd-board'
  root.append(board)
  const [grid, art, preview, overlay] = Array.from({ length: 4 }, () => {
    const c = document.createElement('canvas')
    board.append(c)
    return c.getContext('2d')
  })
  const surface = overlay.canvas
  surface.setAttribute('aria-label', 'Drawing canvas')
  const abort = new AbortController()
  const listen = (target, name, fn, opts = {}) =>
    target.addEventListener(name, fn, { ...opts, signal: abort.signal })
  let model = history(options.initial ?? emptyScene(), options.history)
  let index = new SpatialIndex(model.value.elements)
  let saved = model.value,
    saveQueue = Promise.resolve(),
    generation = 0,
    pending = 0
  let W = 1,
    H = 1,
    ratio = 1,
    frame = 0,
    baseDirty = true,
    space = false,
    disposed = false
  let readOnly = !!options.readOnly || options.preset === 'preview'
  const signature = options.preset === 'signature'
  let stylusOnly = !!options.stylusOnly
  let eraser = { size: 24, partial: false }
  const drawing = (name) => name === 'pen' || name === 'brush'
  function defaults(name) {
    return {
      stroke: signature ? '#000000' : '#292844',
      width: signature ? signatureWidths.at(-1) : 6,
      fill: 'none',
      ink: { ...(signature ? signatureInk : name === 'brush' ? dynamicInk : steadyInk) },
    }
  }
  const profiles = {}
  for (const name of ['pen', 'brush']) {
    const base = defaults(name)
    const custom = options.profiles?.[name] ?? options.brush
    const v = { ...base, ...custom, ink: { ...base.ink, ...custom?.ink } }
    checkInk(v.ink)
    if (!color(v.stroke) || !(v.width > 0 && v.width <= 128 && Number.isFinite(v.width)))
      throw Error('Invalid ink profile')
    profiles[name] = { width: v.width, stroke: v.stroke, fill: 'none', ink: v.ink }
  }
  let ink = profiles.pen.ink
  let tool = signature && !readOnly ? 'pen' : 'select',
    selection = [],
    drag = null,
    brush = { stroke: profiles.pen.stroke, width: profiles.pen.width, fill: 'none' }
  let shapeBrush = brush
  let view = { x: 0, y: 0, zoom: 1 },
    dots = true,
    autoFit = true
  let snapping = options.snapping ?? 'off'
  if (!['off', 'grid', 'objects'].includes(snapping)) throw Error('Unknown snapping mode')
  let appearance = { ...styleDefaults }
  let ui
  const subscribers = new Set()
  const selected = () => {
    if (!selection.length) return []
    const ids = new Set(selection)
    return model.value.elements.filter((e) => ids.has(e.id))
  }
  let display
  function updatePaper() {
    const effective = themeOverride ?? hostTheme
    root.dataset.theme = effective
    display = scenePalette(model.value, effective)
    board.style.backgroundColor = display.paper
    grid.canvas.style.opacity = '1'
  }
  function applyTheme(nextHost, nextOverride) {
    if (disposed || (nextHost === hostTheme && nextOverride === themeOverride)) return
    const overrideChanged = nextOverride !== themeOverride
    const redraw = (nextOverride ?? nextHost) !== (themeOverride ?? hostTheme)
    hostTheme = nextHost
    themeOverride = nextOverride
    if (redraw) updatePaper()
    refresh(redraw)
    if (overrideChanged) options.onThemeOverrideChange?.(nextOverride)
  }
  updatePaper()
  const writer = writing({
    display: () => display,
    root,
    board,
    options,
    view: () => view,
    selected,
    execute,
    select,
    setTool,
    refresh,
    report,
    listen,
    allowed: () => !signature && !readOnly && !disposed,
  })
  let fontsLoaded = signature
  function redrawText() {
    if (disposed) return
    invalidateText()
    if (!writer.active && !model.value.elements.some((e) => e.type === 'text' || e.label)) return
    index = new SpatialIndex(model.value.elements)
    writer.update()
    if (autoFit) fit()
    else refresh(true)
  }
  let ready = Promise.resolve()
  let images, fileSet, activeFiles, imageReady
  function prepareImages(prepared) {
    const { files } = model.value
    if (
      fileSet === files &&
      ((!activeFiles.size && !Object.keys(files).length) ||
        model.value.elements.every((e) => e.type !== 'image' || activeFiles.has(e.fileId)))
    )
      return
    fileSet = files
    activeFiles = new Set(
      model.value.elements.filter((e) => e.type === 'image').map((e) => e.fileId),
    )
    const request = activeFiles
    images = prepared ?? new Map()
    if (prepared || !Object.keys(files).length) {
      imageReady = Promise.resolve()
      return
    }
    imageReady = decodeImages(model.value).then((decoded) => {
      if (!disposed && activeFiles === request) {
        images = decoded
        refresh(true)
      }
    })
    imageReady.catch(report)
  }
  function draw(ctx, e, frames = index.frames) {
    if (e.type !== 'image' || images.has(e.fileId)) paint(ctx, e, images, frames, display)
  }
  function prepareFonts() {
    if (signature) return ready
    fontsLoaded = false
    const pending = fontsReady()
      .catch(report)
      .then(() => {
        if (ready !== pending) return
        fontsLoaded = true
        redrawText()
      })
    ready = pending
    return pending
  }
  if (!signature && document.fonts) listen(document.fonts, 'loadingdone', redrawText)
  const state = () => {
    const list = selected()
    return {
      tool,
      selection: [...selection],
      textStyle: writer.value(),
      editingText: writer.active,
      editingLabel: writer.label,
      brush: { ...brush, ...appearance, ink: { ...ink } },
      profiles: structuredClone(profiles),
      snapping,
      locked: list.some((e) => e.locked),
      grouped: list.some((e) => e.groupIds?.length),
      units: units(list).length,
      selectionLink: list.length === 1 ? (list[0].link ?? null) : null,
      selectionType: selection.length === 1 ? list[0]?.type : null,
      hidden: model.value.elements.some((e) => e.hidden),
      anyLocked: model.value.elements.some((e) => e.locked),
      eraser: { ...eraser },
      stylusOnly,
      signature,
      viewport: { ...view },
      count: model.value.elements.length,
      canUndo: model.canUndo,
      canRedo: model.canRedo,
      readOnly,
      dots,
      dirty: model.value !== saved || writer.active,
      theme: themeOverride ?? hostTheme,
      hostTheme,
      themeOverride,
    }
  }
  function refresh(base = false) {
    if (base) writer.update()
    baseDirty ||= base
    if (!frame && !disposed) frame = requestAnimationFrame(render)
    ui?.update(state())
    for (const cb of subscribers) cb(state())
  }
  function report(e) {
    if (options.onError) options.onError(e)
    else ui?.message(e.message)
  }
  function reset(ctx) {
    ctx.resetTransform()
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.setTransform(ratio * view.zoom, 0, 0, ratio * view.zoom, ratio * view.x, ratio * view.y)
  }
  function render() {
    frame = 0
    const z = view.zoom
    if (baseDirty) {
      reset(grid)
      reset(art)
      if (dots) {
        grid.setTransform(ratio, 0, 0, ratio, 0, 0)
        grid.fillStyle = display.grid
        const gap = gridStep(z) * z
        for (let x = view.x % gap; x < W; x += gap)
          for (let y = view.y % gap; y < H; y += gap) {
            grid.beginPath()
            grid.arc(x, y, 0.95, 0, Math.PI * 2)
            grid.fill()
          }
      }
      const visible = index.query([...world([0, 0], view), ...world([W, H], view)])
      for (let e of visible) {
        if (writer.editingId === e.id || !fontsLoaded) {
          if (e.type === 'text') continue
          if (e.label) e = { ...e, label: undefined }
        }
        if (['move', 'transform', 'vertex'].includes(drag?.type) && drag.ids.has(e.id)) continue
        if (drag?.type === 'erase' && drag.fragments.has(e.id)) {
          for (const piece of drag.fragments.get(e.id)) draw(art, piece)
        } else draw(art, e)
      }
      baseDirty = false
    }
    reset(preview)
    reset(overlay)
    if (drag?.type === 'writing') {
      overlay.strokeStyle = '#6854df'
      overlay.lineWidth = 1 / z
      overlay.setLineDash([4 / z, 3 / z])
      overlay.strokeRect(...drag.point, drag.end[0] - drag.point[0], writer.value().size * 1.3)
      overlay.setLineDash([])
    }
    if (drag?.type === 'create') draw(preview, drag.shape)
    if (drag?.type === 'erase') {
      overlay.beginPath()
      overlay.arc(...drag.last, drag.radius, 0, Math.PI * 2)
      overlay.strokeStyle = '#9577ed'
      overlay.lineWidth = 1.5 / z
      overlay.stroke()
    }
    paintGuides(overlay, drag, z, view, W, H)
    let list = selected()
    if (!list.length || writer.active) return
    if (['move', 'transform', 'vertex'].includes(drag?.type)) {
      if (drag.type === 'move') list = list.map((e) => move(e, drag.dx, drag.dy))
      if (drag.type === 'transform' && drag.op) list = transformed(list, drag.op)
      if (drag.type === 'vertex') list = [drag.shape]
      const frames = new Map(index.frames)
      for (const e of list) if (e.legacyFrame) frames.set(e.id, e)
      for (const e of list) draw(preview, e, frames)
    }
    const locked = list.some((e) => e.locked)
    drawSelection(overlay, list, z, locked, readOnly)
    if (
      list.length === 1 &&
      !locked &&
      !readOnly &&
      ['polyline', 'polygon'].includes(list[0].type)
    ) {
      for (const p of list[0].points) {
        overlay.beginPath()
        overlay.arc(p[0], p[1], 3.5 / z, 0, Math.PI * 2)
        overlay.fill()
        overlay.stroke()
      }
    }
  }
  function resize() {
    prepareFonts()
    const w = board.clientWidth,
      h = board.clientHeight
    if (w < 1 || h < 1) return
    if (W > 1) {
      view.x += (w - W) / 2
      view.y += (h - H) / 2
    }
    W = w
    H = h
    ratio = Math.min(window.devicePixelRatio || 1, 3)
    for (const ctx of [grid, art, preview, overlay]) {
      ctx.canvas.width = Math.round(W * ratio)
      ctx.canvas.height = Math.round(H * ratio)
    }
    if (autoFit) fit()
    else refresh(true)
  }
  function viewport(next) {
    autoFit = false
    const v = { ...view, ...next }
    if (![v.x, v.y, v.zoom].every(Number.isFinite)) throw Error('Invalid viewport')
    view = { x: v.x, y: v.y, zoom: Math.min(12, Math.max(0.025, v.zoom)) }
    refresh(true)
  }
  function zoom(zoom, at = [W / 2, H / 2]) {
    zoom = Math.min(12, Math.max(0.025, zoom))
    const [x, y] = world(at, view)
    viewport({ x: at[0] - x * zoom, y: at[1] - y * zoom, zoom })
  }
  function fit(items = model.value.elements) {
    const full = items === model.value.elements
    items = items.filter((e) => !e.hidden)
    if (!items.length) return viewport({ x: 0, y: 0, zoom: 1 })
    const [l, t, r, b] = extent(items)
    const z = Math.max(
      0.025,
      Math.min(2, (W - 60) / (r - l), Math.max(50, H - (W < 600 ? 200 : 156)) / (b - t)),
    )
    viewport({
      x: W / 2 - ((r + l) * z) / 2,
      y: H / 2 - ((b + t) * z) / 2 + (W < 600 ? 0 : 12),
      zoom: z,
    })
    autoFit = full
  }
  function changed() {
    prepareImages()
    autoFit = false
    selection = expand(model.value.elements, selection)
    index = new SpatialIndex(model.value.elements)
    syncBrush()
    refresh(true)
    options.onChange?.(structuredClone(model.value))
    return true
  }
  function execute(action) {
    if (readOnly || disposed) return false
    if (writer.active) writer.finish()
    const cmd = { ids: selection, ...action }
    if (!model.execute(cmd)) return false
    if (cmd.type === 'duplicate' || cmd.type === 'paste')
      selection = model.value.elements.slice(index.elements.length).map((e) => e.id)
    return changed()
  }
  function select(ids) {
    selection = expand(model.value.elements, ids)
    syncBrush()
    refresh()
  }
  function syncBrush() {
    if (selection.length === 1) {
      const current = selected()[0]
      if (current.type === 'text') return
      appearance = Object.fromEntries(
        Object.keys(styleDefaults).map((k) => [k, current[k] ?? styleDefaults[k]]),
      )
      const { stroke, width, fill, ink: profile, type } = selected()[0]
      if (type === 'pen' && profile) ink = { ...profile }
      brush = { stroke, width, fill }
    }
  }
  function setTool(name) {
    if (signature && !['pen', 'hand', 'eraser'].includes(name)) return
    if (!['select', 'hand', 'eraser', 'lasso', 'brush', ...types].includes(name))
      throw Error('Unsupported tool')
    if (readOnly && !['select', 'hand'].includes(name)) return
    finish()
    writer.finish()
    if (name !== tool) {
      if (drawing(name)) {
        const { ink: profile, ...base } = profiles[name]
        ink = profile
        brush = base
      } else if (drawing(tool)) brush = shapeBrush
      if (name === 'note' && brush.fill === 'none') brush = { ...brush, fill: '#fff0a8' }
      if (boxes.includes(name))
        appearance = {
          ...appearance,
          radius: name === 'rounded' ? 0.24 : name === 'bubble' ? 0.1 : 0,
        }
    }
    tool = name
    if (name !== 'select') selection = []
    surface.style.cursor = name === 'hand' ? 'grab' : name === 'select' ? 'default' : 'crosshair'
    refresh()
  }
  function setBrush(style) {
    if (readOnly) return
    const profile = style.ink
    const base = {}
    const nextStyle = { ...appearance }
    for (const k of styleKeys)
      if (Object.hasOwn(style, k)) {
        if (Object.hasOwn(styleDefaults, k)) nextStyle[k] = style[k]
        else base[k] = style[k]
      }
    checkShape(nextStyle)
    const nextInk = { ...ink, ...profile }
    checkInk(nextInk)
    const v = { ...brush, ...base }
    if (
      !color(v.stroke) ||
      !(v.fill === 'none' || color(v.fill)) ||
      !Number.isFinite(v.width) ||
      !(v.width > 0 && v.width <= 128)
    )
      throw Error('Invalid brush')
    appearance = nextStyle
    brush = v
    ink = nextInk
    if (!selection.length) {
      if (drawing(tool)) profiles[tool] = { ...brush, ink }
      else {
        shapeBrush = brush
        if (tool === 'select') profiles.pen = { ...brush, ink: profile ? ink : profiles.pen.ink }
      }
    }
    if (selection.length) execute({ type: 'style', style: profile ? { ...style, ink } : style })
    refresh()
  }
  const pos = (e) => {
    const r = surface.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const contacts = new Map()
  let pinch = null
  const pair = () => {
    const [[a, b], [c, d]] = contacts.values()
    return { center: [(a + c) / 2, (b + d) / 2], distance: Math.max(1, Math.hypot(a - c, b - d)) }
  }
  function capture(id) {
    // Programmatic event replay and devices losing contact can lack an active pointer.
    try {
      surface.setPointerCapture(id)
    } catch (error) {
      if (error.name !== 'NotFoundError') throw error
    }
  }
  function down(e) {
    const touch = e.pointerType === 'touch',
      pen = e.pointerType === 'pen'
    const invert = pen && (e.button === 5 || e.buttons & 32)
    if (e.button > 1 && !invert) return
    if (pen && (pinch || drag?.source === 'touch')) {
      finish(true)
      contacts.clear()
      pinch = null
    }
    if (touch) {
      if (
        (drag && drag.source !== 'touch') ||
        contacts.size >= 2 ||
        Math.max(e.width, e.height) >= 46
      )
        return
      contacts.set(e.pointerId, pos(e))
      if (contacts.size === 2) {
        // Keep both captures while abandoning an uncommitted single-finger mark.
        finish(true, true)
        capture(e.pointerId)
        const { center, distance } = pair()
        pinch = { at: world(center, view), zoom: view.zoom, distance }
        return
      }
    }
    if (drag || pinch) return
    root.focus({ preventScroll: true })
    capture(e.pointerId)
    const start = pos(e),
      point = world(start, view)
    const d = { id: e.pointerId, start, point, source: e.pointerType }
    const prepare = (ids = []) => {
      if (snapping === 'objects') d.targets = targets(model.value.elements, ids)
    }
    if (!readOnly && (invert || (tool === 'eraser' && !space && !(touch && stylusOnly)))) {
      selection = []
      drag = {
        ...d,
        type: 'erase',
        last: point,
        fragments: new Map(),
        radius: eraser.size / (2 * view.zoom),
        partial: eraser.partial,
      }
      sweep(drag, point, index, (shape, p, k) => hit(overlay, shape, p, k, index.frames))
      refresh(true)
      return
    }
    if (space || e.button === 1 || tool === 'hand' || (touch && (stylusOnly || readOnly)))
      drag = { ...d, type: 'pan', view: { ...view } }
    else if (tool === 'select' || tool === 'lasso') {
      const [x, y] = point,
        k = 6 / view.zoom
      const list = selected()
      const box = list.length ? extent(list) : null
      const editable = !readOnly && !list.some((e) => e.locked)
      const handle = box && editable && findHandle(box, point, view.zoom, touch)
      const vertex =
        list.length === 1 && editable && ['polygon', 'polyline'].includes(list[0].type)
          ? list[0].points.findIndex(([a, b]) => Math.hypot(a - x, b - y) < k)
          : -1
      const obj = index
        .query([x - k, y - k, x + k, y + k])
        .reverse()
        .find((item) => hit(overlay, item, point, k, index.frames))
      if (vertex >= 0) {
        prepare(selection)
        drag = { ...d, type: 'vertex', ids: new Set(selection), shape: list[0], vertex }
      } else if (handle) {
        prepare(selection)
        drag = { ...d, type: 'transform', ids: new Set(selection), box, handle }
      } else if (!obj || obj.locked || tool === 'lasso') {
        const original = [...selection]
        if (!e.shiftKey) select([])
        drag = {
          ...d,
          type: 'marquee',
          end: point,
          path: [point],
          lockedHit: obj?.locked && tool === 'select' ? obj.id : null,
          lasso: tool === 'lasso',
          original,
          append: e.shiftKey,
        }
      } else {
        if (e.shiftKey) {
          const group = new Set(expand(model.value.elements, [obj.id]))
          select(
            selection.includes(obj.id)
              ? selection.filter((id) => !group.has(id))
              : [...selection, obj.id],
          )
        } else if (!selection.includes(obj.id)) select([obj.id])
        if (!readOnly && selection.includes(obj.id) && !selected().some((e) => e.locked)) {
          prepare(selection)
          drag = {
            ...d,
            type: 'move',
            ids: new Set(selection),
            box: extent(selected()),
            dx: 0,
            dy: 0,
          }
        }
      }
    } else if (!readOnly && tool === 'text') {
      drag = { ...d, type: 'writing', end: point }
    } else if (!readOnly) {
      if (!drawing(tool)) {
        prepare()
        d.point = snap(d, point, view.zoom, snapping, e.ctrlKey || e.metaKey)
      }
      const id = uid()
      drag = {
        ...d,
        type: 'create',
        shape: {
          ...brush,
          id,
          type: drawing(tool) ? 'pen' : tool,
          ...(drawing(tool) ? { strokeVersion: 2, ink: { ...ink } } : { ...appearance, seed: id }),
          points: drawing(tool) ? [] : creationPoints(tool, d.point, d.point),
        },
      }
      if (drawing(tool)) captureInk(drag.shape.points, point, e, drag, view.zoom, drag.shape.width)
    }
    refresh(['move', 'transform', 'vertex'].includes(drag?.type))
  }
  function creationPoints(name, a, b) {
    const [x, y] = a,
      [u, v] = b
    if (name === 'polyline') return [a, [(x + u) / 2, y], b]
    if (name === 'polygon') return [a, [u, y], [u, v], [x, v]]
    return [a, b]
  }
  function pointer(e) {
    if (contacts.has(e.pointerId)) {
      contacts.set(e.pointerId, pos(e))
      if (pinch) {
        const { center, distance } = pair()
        const zoom = Math.min(12, Math.max(0.025, (pinch.zoom * distance) / pinch.distance))
        return viewport({
          zoom,
          x: center[0] - pinch.at[0] * zoom,
          y: center[1] - pinch.at[1] * zoom,
        })
      }
    }
    if (!drag || drag.id !== e.pointerId) return
    const p = pos(e),
      q = world(p, view)
    if (drag.type === 'pan')
      return viewport({
        x: drag.view.x + p[0] - drag.start[0],
        y: drag.view.y + p[1] - drag.start[1],
      })
    if (drag.type === 'erase') {
      for (const sample of [...(e.getCoalescedEvents?.() || []), e]) {
        const next = world(pos(sample), view)
        if (next[0] !== drag.last[0] || next[1] !== drag.last[1])
          sweep(drag, next, index, (shape, p, k) => hit(overlay, shape, p, k, index.frames))
      }
      baseDirty = true
    } else if (drag.type === 'marquee') {
      drag.end = q
      if (drag.lasso) drag.path.push(q)
    } else if (drag.type === 'transform') {
      if (Math.hypot(q[0] - drag.point[0], q[1] - drag.point[1]) < 0.001) drag.op = null
      else {
        const h = drag.handle
        let p = q
        if (h !== 'rotate') {
          const offset = [
            h.includes('e') ? -5 : h.includes('w') ? 5 : 0,
            h.includes('s') ? -5 : h.includes('n') ? 5 : 0,
          ].map((x) => x / view.zoom)
          const corner = q.map((v, i) => v + offset[i])
          const fixed = snap(drag, corner, view.zoom, snapping, e.ctrlKey || e.metaKey)
          p = fixed.map((v, i) => v - offset[i])
          drag.guides = drag.guides.filter(([i]) => offset[i])
        }
        drag.op = manipulation(drag, p, e.shiftKey, e.altKey)
      }
    } else if (drag.type === 'vertex') {
      const points = [...drag.shape.points]
      points[drag.vertex] = snap(drag, q, view.zoom, snapping, e.ctrlKey || e.metaKey)
      drag.shape = { ...drag.shape, points }
    } else if (drag.type === 'move') {
      const [a, b] = snap(
        drag,
        q,
        view.zoom,
        snapping,
        e.ctrlKey || e.metaKey || Math.hypot(q[0] - drag.point[0], q[1] - drag.point[1]) < 0.001,
        drag.box,
      )
      drag.dx = a - drag.point[0]
      drag.dy = b - drag.point[1]
    } else if (drag.type === 'writing') {
      drag.end = q
    } else if (drag.shape.type === 'pen') {
      const rect = surface.getBoundingClientRect()
      for (const sample of [...(e.getCoalescedEvents?.() || []), e]) {
        const xy = world([sample.clientX - rect.left, sample.clientY - rect.top], view)
        captureInk(drag.shape.points, xy, sample, drag, view.zoom, drag.shape.width)
      }
      drag.shape = { ...drag.shape }
    } else {
      const end = snap(drag, q, view.zoom, snapping, e.ctrlKey || e.metaKey)
      const [x, y] = drag.point
      if (e.shiftKey) {
        if (boxes.includes(tool) || tool === 'polygon')
          end[1] = y + Math.sign(end[1] - y || 1) * Math.abs(end[0] - x)
        else {
          const a = (Math.round((Math.atan2(end[1] - y, end[0] - x) * 4) / Math.PI) * Math.PI) / 4
          const length = Math.hypot(end[0] - x, end[1] - y)
          end[0] = x + length * Math.cos(a)
          end[1] = y + length * Math.sin(a)
        }
      }
      const origin = e.altKey ? [2 * x - end[0], 2 * y - end[1]] : drag.point
      drag.shape = { ...drag.shape, points: creationPoints(tool, origin, end) }
    }
    if (!frame) frame = requestAnimationFrame(render)
  }
  function finish(cancel = false, keepCapture = false) {
    const d = drag
    if (!d) return
    drag = null
    d.recovery?.abort()
    if (!keepCapture) contacts.delete(d.id)
    if (!keepCapture && surface.hasPointerCapture(d.id)) surface.releasePointerCapture(d.id)
    refresh(true)
    if (d.type === 'marquee') {
      const click =
        d.lockedHit && Math.hypot(d.end[0] - d.point[0], d.end[1] - d.point[1]) * view.zoom < 3
      select(
        cancel
          ? d.original
          : [...(d.append ? d.original : []), ...(click ? [d.lockedHit] : enclosed(d, index))],
      )
      if (d.lasso && !cancel) setTool('select')
      return
    }
    if (cancel || readOnly) return
    if (d.type === 'writing') {
      const [x, y] = d.point
      const width = Math.abs(d.end[0] - x)
      const wrapped = width * view.zoom >= 8
      const existing =
        !wrapped &&
        index
          .query([x, y, x, y])
          .reverse()
          .find(
            (item) =>
              item.type === 'text' && !item.locked && hit(overlay, item, [x, y], 0, index.frames),
          )
      writer.start(
        [wrapped ? Math.min(x, d.end[0]) : x, y],
        wrapped ? width : null,
        existing || undefined,
      )
      return
    }
    if (d.type === 'transform' && d.op) execute({ type: 'transform', ids: d.ids, ...d.op })
    if (d.type === 'vertex') execute({ type: 'vertices', id: d.shape.id, points: d.shape.points })
    if (d.type === 'erase' && d.fragments.size) execute({ type: 'erase', fragments: d.fragments })
    if (d.type === 'move' && (d.dx || d.dy))
      execute({ type: 'move', ids: d.ids, dx: d.dx, dy: d.dy })
    if (d.type === 'create') {
      const [a, , c] = d.shape.points,
        b = c ?? d.shape.points[1]
      if (d.shape.type !== 'pen' && Math.hypot(a[0] - b[0], a[1] - b[1]) * view.zoom < 2) return
      execute({ type: 'add', elements: [d.shape] })
    }
  }
  let openRequest = 0
  // File picker only. Do not discard the active drawing until every asset is ready.
  async function openFile(file, checkReplace) {
    const request = ++openRequest
    const current = () => !disposed && !readOnly && !signature && request === openRequest
    if (!current()) return false
    if (file.size > limit) throw Error('Document exceeds 16 MiB.')
    const raw = await file.text()
    if (!current()) return false
    const next = history(raw, options.history)
    const decoded = await decodeImages(next.value)
    if (!current() || !checkReplace()) return false
    installScene(next, true, decoded)
    return true
  }
  function loadScene(scene, { discard = false } = {}) {
    installScene(history(scene, options.history), discard)
  }
  function installScene(next, discard, decoded) {
    if (pending) throw Error('Save in progress')
    if (!discard && api.isDirty())
      throw Error('Unsaved drawing. Save or confirm replacement first.')
    writer.finish(true)
    finish(true)
    contacts.clear()
    pinch = null
    generation++
    openRequest++
    model = next
    updatePaper()
    prepareImages(decoded)
    saved = model.value
    selection = []
    index = new SpatialIndex(model.value.elements)
    fit()
  }
  function flushSync() {
    finish()
    writer.finish()
    return JSON.stringify(model.value)
  }
  function flush() {
    const serialized = flushSync(),
      snapshot = model.value,
      life = generation
    pending++
    const promise = saveQueue
      .then(async () => {
        if (saved === snapshot || life !== generation || !options.onSave) return serialized
        if ((await options.onSave(serialized)) === false) throw Error('Save rejected')
        saved = snapshot
        refresh()
        return serialized
      })
      .finally(() => {
        pending--
      })
    saveQueue = promise.catch(() => {})
    return promise
  }
  const api = {
    get ready() {
      return Promise.all([ready, imageReady]).then(() => {})
    },
    setTextStyle: writer.style,
    commitText: () => writer.finish(false, true),
    cancelText: () => writer.finish(true, true),
    getScene: () => structuredClone(model.value),
    serialize: flushSync,
    loadScene,
    importScene: loadScene,
    flushSync,
    flush,
    isDirty: () =>
      writer.active ||
      model.value !== saved ||
      drag?.type === 'create' ||
      drag?.type === 'vertex' ||
      !!drag?.op ||
      (drag?.type === 'erase' && !!drag.fragments.size) ||
      (drag?.type === 'move' && !!(drag.dx || drag.dy)),
    getState: state,
    resetBrush: () => drawing(tool) && setBrush(defaults(tool)),
    setSnapping(mode) {
      if (!['off', 'grid', 'objects'].includes(mode)) throw Error('Unknown snapping mode')
      snapping = mode
      if (mode === 'grid') dots = true
      refresh(true)
    },
    replaceElements: (elements) => execute({ type: 'replace', elements }),
    execute,
    clear: () => execute({ type: 'clear' }),
    undo: () => {
      writer.finish()
      finish()
      return !readOnly && model.undo() && changed()
    },
    redo: () => {
      writer.finish()
      finish()
      return !readOnly && model.redo() && changed()
    },
    setTool,
    activate: setTool,
    setBrush,
    setStylusOnly(value) {
      stylusOnly = !!value
      refresh()
    },
    setEraser({ size = eraser.size, partial = eraser.partial }) {
      if (!Number.isFinite(size) || size < 2 || size > 128) throw Error('Invalid eraser size')
      eraser = { size, partial: !!partial }
      refresh()
    },
    select,
    getSelection: () => [...selection],
    selectAll: () => select(model.value.elements.map((e) => e.id)),
    setViewport: viewport,
    zoomToFit: () => fit(),
    zoomToSelection: () => fit(selected()),
    zoom,
    setReadOnly(v) {
      openRequest++
      writer.finish(true)
      finish()
      readOnly = !!v || options.preset === 'preview'
      setTool(signature ? (readOnly ? 'hand' : 'pen') : 'select')
    },
    setTheme(theme) {
      applyTheme(checkTheme(theme), themeOverride)
    },
    setThemeOverride(theme) {
      applyTheme(hostTheme, theme === null ? null : checkTheme(theme))
    },
    toggleGrid() {
      dots = !dots
      refresh(true)
    },
    exportScene(format = 'png', opts) {
      finish()
      writer.finish()
      if (format === 'png')
        return exportPNG(model.value, signature ? { ...opts, background: null, padding: 6 } : opts)
      if (format === 'json') return flushSync()
      throw Error('Unsupported format')
    },
    subscribe(cb) {
      subscribers.add(cb)
      return () => subscribers.delete(cb)
    },
    unsubscribe(cb) {
      subscribers.delete(cb)
    },
    destroy() {
      writer.finish(true)
      finish(true)
      disposed = true
      observer.disconnect()
      ui?.destroy?.()
      abort.abort()
      cancelAnimationFrame(frame)
      subscribers.clear()
      root.remove()
    },
  }
  if (!signature)
    Object.assign(
      api,
      clipboard(root, api, listen, selected, (msg) => ui?.message(msg)),
    )
  if (options.brush) setBrush(options.brush)
  if (signature) {
    dots = false
    root.classList.add('qd-signature')
    surface.style.cursor = 'crosshair'
    if (readOnly) tool = 'hand'
  }
  container.append(root)
  if (options.ui !== false) ui = toolbar(root, api, options, openFile)
  const observer = new ResizeObserver(resize)
  observer.observe(board)
  listen(surface, 'pointerdown', down)
  listen(surface, 'dblclick', (e) => {
    if (signature || readOnly || tool !== 'select' || writer.active) return
    const [x, y] = world(pos(e), view)
    const k = 6 / view.zoom
    const item = index
      .query([x - k, y - k, x + k, y + k])
      .reverse()
      .find((el) => hit(overlay, el, [x, y], k, index.frames))
    if (!item || item.locked || selected().some((el) => el.locked)) return
    if (item.type === 'text' || (labelable(item.type) && item.type !== 'polygon')) {
      writer.start(null, null, item)
      return
    }
    if (!['polyline', 'polygon'].includes(item.type)) return
    const points = [...item.points]
    let best = 8 / view.zoom,
      slot = -1
    for (let i = 0; i < points.length - (item.type === 'polygon' ? 0 : 1); i++) {
      const [a, b] = points[i],
        [c, d] = points[(i + 1) % points.length]
      const dx = c - a,
        dy = d - b
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)))
      const distance = Math.hypot(x - a - dx * t, y - b - dy * t)
      if (distance < best) {
        best = distance
        slot = i + 1
      }
    }
    if (slot < 0 && item.type === 'polygon') writer.start(null, null, item)
    if (slot > 0) {
      points.splice(slot, 0, [x, y])
      execute({ type: 'vertices', id: item.id, points })
    }
  })
  listen(surface, 'pointermove', pointer)
  function end(e) {
    try {
      if (contacts.delete(e.pointerId) && pinch) {
        pinch = null
        const [id, start] = contacts.entries().next().value
        drag = { id, start, type: 'pan', source: 'touch', view: { ...view } }
        return
      }
      if (e.pointerId !== drag?.id) return
      if (e.type === 'pointerup') pointer(e)
      finish(e.type !== 'pointerup' && drag?.shape?.type !== 'pen')
    } catch (error) {
      report(error)
    }
  }
  // Capture can drop before a coalesced move even though the same mouse or
  // stylus is still drawing on this canvas. Keep that move on the normal
  // input path. Never sample coordinates from a new owner or a hover.
  function lostCapture(e) {
    const d = drag
    if (
      e.pointerId !== d?.id ||
      d.shape?.type !== 'pen' ||
      !['mouse', 'pen'].includes(d.source) ||
      !(e.buttons & 1)
    )
      return end(e)
    if (d.recovery) return
    const recovery = (d.recovery = new AbortController())
    const observe = (event) => {
      if (event.pointerId !== d.id || drag !== d) return
      const here = event.composedPath().includes(surface)
      if (here && event.type === 'gotpointercapture') {
        recovery.abort()
        delete d.recovery
        return
      }
      if (
        !here ||
        event.type === 'pointerdown' ||
        (event.type === 'pointermove' && !(event.buttons & 1))
      )
        end(e)
    }
    for (const name of [
      'pointermove',
      'pointerdown',
      'pointerup',
      'pointercancel',
      'gotpointercapture',
    ])
      window.addEventListener(name, observe, { capture: true, signal: recovery.signal })
  }
  listen(surface, 'pointerleave', (e) => {
    if (drag?.recovery && drag.id === e.pointerId) end(e)
  })
  listen(surface, 'lostpointercapture', lostCapture)
  for (const name of ['pointerup', 'pointercancel']) listen(surface, name, end)
  listen(surface, 'contextmenu', (e) => e.preventDefault())
  listen(
    surface,
    'wheel',
    (e) => {
      e.preventDefault()
      if (!drag && !pinch) zoom(view.zoom * Math.exp(-e.deltaY * 0.0015), pos(e))
    },
    { passive: false },
  )
  listen(root, 'keydown', (e) => {
    if (writer.active) {
      if (e.key === 'Escape') writer.finish(true, true)
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) writer.finish(false, true)
      return
    }
    if (e.target.matches('input,textarea,select,summary')) return
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey
    if (k === 'escape') {
      finish(true)
      select([])
      setTool(signature ? 'pen' : 'select')
    } else if (k === ' ' && e.target === root) space = true
    else if (mod && k === 'z') e.shiftKey ? api.redo() : api.undo()
    else if (mod && k === 'y') api.redo()
    else if (!signature && mod && e.shiftKey && k === 'c') api.copyStyle()
    else if (!signature && mod && e.shiftKey && k === 'v') api.pasteStyle()
    else if (!signature && mod && k === 'g') execute({ type: e.shiftKey ? 'ungroup' : 'group' })
    else if (!signature && ['[', ']', '{', '}'].includes(k))
      execute({
        type: 'order',
        where: ['[', '{'].includes(k)
          ? e.shiftKey
            ? 'back'
            : 'backward'
          : e.shiftKey
            ? 'front'
            : 'forward',
      })
    else if (!signature && selection.length && k.startsWith('arrow')) {
      const step = e.shiftKey ? 10 : 1
      execute({
        type: 'move',
        dx: k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0,
        dy: k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0,
      })
    } else if (mod && k === 'a' && !signature) api.selectAll()
    else if (mod && k === 'd' && !signature) execute({ type: 'duplicate' })
    else if (mod && k === 's' && ui && !signature) ui.save()
    else if (k === 'delete' || k === 'backspace') execute({ type: 'delete' })
    else if (!mod && k.length === 1 && 'vhpbtroeald'.includes(k))
      setTool(
        {
          v: 'select',
          h: 'hand',
          p: 'pen',
          b: 'brush',
          t: 'text',
          r: 'rectangle',
          o: 'ellipse',
          e: tool === 'eraser' ? 'pen' : 'eraser',
          a: 'arrow',
          l: 'line',
          d: 'diamond',
        }[k],
      )
    else return
    e.preventDefault()
  })
  listen(window, 'keyup', (e) => {
    if (e.key === ' ') space = false
  })
  const interrupt = () => {
    space = false
    pinch = null
    contacts.clear()
    try {
      finish(drag?.shape?.type !== 'pen')
    } catch (error) {
      report(error)
    }
  }
  listen(window, 'blur', interrupt)
  listen(document, 'visibilitychange', () => {
    if (document.hidden) interrupt()
  })
  prepareImages()
  resize()
  fit()
  return api
}
