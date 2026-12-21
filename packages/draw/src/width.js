import { palette } from './theme.js'
import { captureInk, signatureWidths } from './curves.js'
import { paint } from './renderer.js'

// Reserve the first half of the slider for fine lines. The number field
// always accepts the actual width in drawing units.
const fromSlider = (n) => (n <= 80 ? n / 4 : n <= 128 ? 20 + n - 80 : 68 + 2 * (n - 128))
const toSlider = (w) => (w <= 20 ? 4 * w : w <= 68 ? 80 + w - 20 : 128 + (w - 68) / 2)

export function widthControls({ api, node, style, signature }) {
  if (signature) {
    const title = node('span', 'label', style)
    const row = node('div', 'row', style)
    const widths = signatureWidths
    const buttons = widths.map((width) => {
      const b = node('button', 'line', row)
      b.type = 'button'
      b.title = width + ' px'
      b.setAttribute('aria-label', b.title)
      node('i', 'weight', b).style.height = width + 'px'
      b.onclick = () => api.setBrush({ width })
      return b
    })
    return (s) => {
      title.textContent = 'Max width · ' + s.brush.width + ' px'
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(widths[i] === s.brush.width)))
    }
  }

  const panel = node('div', 'thickness', style)
  const header = node('div', 'row', panel)
  const label = node('label', 'width-value', header)
  const title = node('span', 'width-label', label, 'Width')
  const number = node('input', 'width-number', label)
  Object.assign(number, { type: 'number', min: 0.25, max: 128, step: 0.25 })
  number.setAttribute('aria-label', 'Line width in pixels')
  node('span', 'unit', label, 'px')
  const slider = node('input', 'width-slider', panel)
  Object.assign(slider, { type: 'range', min: 1, max: 158, step: 1 })
  slider.setAttribute('aria-label', 'Line width')
  const sample = node('div', 'trial', panel)
  const canvas = node('canvas', 'trial-canvas', sample)
  canvas.setAttribute('aria-label', 'Draw a test stroke')
  const bar = node('div', 'row', sample)
  const hint = node('span', 'trial-hint', bar, 'Draw here to try')
  const clear = node('button', 'trial-clear', bar, 'Clear')
  clear.type = 'button'
  clear.setAttribute('aria-label', 'Clear test strokes')
  const ctx = canvas.getContext('2d')
  let current, active, width, previous, frame
  const strokes = []
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h || !current) return
    const scale = Math.min(3, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    ctx.scale(scale, scale)
    const { brush, tool, selectionType } = current
    const ink = ['pen', 'brush'].includes(selectionType || tool)
    const display = palette(current.theme)
    const line = (points) =>
      paint(
        ctx,
        {
          ...brush,
          type: 'pen',
          strokeVersion: 2,
          width,
          points,
          ink: ink ? brush.ink : undefined,
        },
        undefined,
        undefined,
        display,
      )
    if (!strokes.length) {
      // The guide is replaced by the first real stroke.
      const pad = Math.min(w / 3, Math.max(14, width / 2 + 4))
      line(
        Array.from({ length: 80 }, (_, i) => {
          const t = i / 79
          return [
            pad + t * (w - 2 * pad),
            h / 2 - Math.sin(t * 2 * Math.PI) * Math.min(11, (h - width) / 3),
            0.5 + 0.5 * Math.sin(t * 2 * Math.PI),
          ]
        }),
      )
    }
    for (const stroke of strokes) {
      const sx = w / stroke.w,
        sy = h / stroke.h
      line(stroke.points.map(([x, y, p]) => [x * sx, y * sy, p]))
    }
    clear.disabled = !strokes.length
    hint.textContent = strokes.length ? 'Test strokes' : 'Draw here to try'
  }
  function sampleEvent(e) {
    if (active?.id !== e.pointerId) return
    const rect = canvas.getBoundingClientRect()
    for (const event of [...(e.getCoalescedEvents?.() || []), e]) {
      if (active.points.length >= 2500) break
      captureInk(
        active.points,
        [event.clientX - rect.left, event.clientY - rect.top],
        event,
        active,
        1,
        width,
      )
    }
    schedule()
  }
  canvas.onpointerdown = (e) => {
    if (active || e.button !== 0) return
    e.preventDefault()
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      /* Synthetic pointers have no capture target. */
    }
    active = { id: e.pointerId, points: [], w: canvas.clientWidth, h: canvas.clientHeight }
    strokes.push(active)
    if (strokes.length > 12) strokes.shift()
    sampleEvent(e)
  }
  canvas.onpointermove = sampleEvent
  canvas.onpointerup = (e) => {
    sampleEvent(e)
    if (active?.id === e.pointerId) active = null
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (active?.id === e.pointerId) active = null
  }
  clear.onclick = () => {
    active = null
    strokes.length = 0
    schedule()
  }
  function preview(value) {
    width = value
    slider.value = toSlider(width)
    slider.setAttribute('aria-valuetext', width + ' px')
    number.value = width
    canvas.style.height = Math.max(68, Math.ceil(width + 20)) + 'px'
    schedule()
  }
  slider.oninput = () => {
    preview(fromSlider(+slider.value))
    // A selected object's width is committed once when the slider is released.
    if (!current.selection.length) api.setBrush({ width })
  }
  slider.onchange = () => {
    if (current.selection.length) api.setBrush({ width: fromSlider(+slider.value) })
  }
  number.onchange = () => {
    const n = number.valueAsNumber
    if (Number.isFinite(n)) api.setBrush({ width: Math.min(128, Math.max(0.25, n)) })
    preview(api.getState().brush.width)
  }
  number.onkeydown = (e) => {
    if (e.key === 'Enter') number.blur()
    if (e.key === 'Escape') {
      number.value = current.brush.width
      number.blur()
    }
  }
  const resize = new ResizeObserver(schedule)
  resize.observe(canvas)
  function update(s, textMode) {
    current = s
    panel.hidden = textMode
    if (style.hidden || textMode) {
      previous = null
      return
    }
    const key = JSON.stringify([s.theme, s.tool, s.selectionType, s.brush, window.devicePixelRatio])
    if (key === previous) return
    previous = key
    title.textContent = s.tool === 'brush' ? 'Max width' : 'Width'
    preview(s.brush.width)
  }
  update.destroy = () => {
    resize.disconnect()
    cancelAnimationFrame(frame)
  }
  return update
}
