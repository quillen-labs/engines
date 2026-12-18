import { brushes, checkInk, nibPath, nibPoints } from './ink.js'
import { color } from './core.js'

// Named brushes belong to the editing session or the host, never to the document.
export function brushControls({ root, api, opts, node, panel, style, button, message, download }) {
  const signature = opts.preset === 'signature'
  const controls = node('div', 'brushes', style)
  const quick = node('div', 'quick', controls)
  const picker = node('select', 'picker', quick)
  picker.setAttribute('aria-label', 'Brush preset')
  const presets = new Map(Object.entries(brushes))
  const valid = (b) => {
    checkInk(b.ink)
    if (!color(b.stroke) || !Number.isFinite(b.width) || b.width <= 0 || b.width > 128)
      throw Error('Invalid brush')
    return { stroke: b.stroke, width: b.width, ink: { ...b.ink } }
  }
  function add(name, settings) {
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 40 ||
      Object.hasOwn(brushes, name)
    )
      throw Error('Choose a different brush name')
    presets.set(name, valid(settings))
  }
  for (const [name, settings] of Object.entries(opts.brushes ?? {})) add(name, settings)
  const details = node('details', 'adjust', controls)
  node('summary', 'summary', details, 'Brush settings')
  const preview = node('canvas', 'sample', details)
  preview.width = 380
  preview.height = 76
  preview.setAttribute('aria-label', 'Brush preview')
  function range(parent, name, min, max, change, suffix = '%') {
    const row = node('label', 'slider', parent, name)
    const value = node('span', 'value', row)
    const input = node('input', 'range', row)
    input.type = 'range'
    input.setAttribute('aria-label', name)
    input.min = min
    input.max = max
    input.oninput = () => change(+input.value)
    return (n) => {
      input.value = n
      value.textContent = Math.round(n * 10) / 10 + suffix
    }
  }
  const sliderPanel = node('div', 'sliders', details)
  const sliders = {}
  sliders.width = range(sliderPanel, 'Max width', 1, 64, (width) => api.setBrush({ width }), ' px')
  for (const [key, label] of Object.entries({
    minimum: 'Min width',
    pressure: 'Pressure',
    smoothing: 'Smoothing',
    stabilization: 'Stabilizer',
    taper: 'Taper',
    opacity: 'Opacity',
  })) {
    sliders[key] = range(sliderPanel, label, key === 'opacity' ? 1 : 0, 100, (n) =>
      api.setBrush({ ink: { [key]: n / 100 } }),
    )
  }
  const actions = node('div', 'row', details)
  const name = node('input', 'preset-name', actions)
  name.placeholder = 'Brush name'
  name.setAttribute('aria-label', name.placeholder)
  name.maxLength = 40
  const files = node('div', 'row', details)
  const same = (v, brush) =>
    v.width === brush.width &&
    (!v.stroke || v.stroke === brush.stroke) &&
    Object.keys(brushes.Fountain.ink).every((k) => v.ink[k] === brush.ink[k])
  const list = () => {
    picker.replaceChildren(new Option('Custom', ''))
    picker.options[0].disabled = true
    for (const label of presets.keys()) picker.add(new Option(label, label))
  }
  list()
  picker.onchange = () => {
    const label = picker.value
    api.setBrush(presets.get(label))
    picker.value = label
  }
  const publish = () =>
    opts.onBrushesChange?.(
      structuredClone(Object.fromEntries([...presets].filter(([k]) => !Object.hasOwn(brushes, k)))),
    )
  button(
    actions,
    'plus',
    'Save brush preset',
    () => {
      const label = name.value.trim()
      if (presets.has(label)) throw Error('Choose a new brush name')
      add(label, api.getState().brush)
      list()
      picker.value = label
      name.value = ''
      publish()
      message('Brush saved for this session. Export to keep a copy.')
    },
    'Save',
  )
  button(quick, 'undo', 'Reset brush', () => {
    api.setBrush({ ...brushes.Fountain, stroke: '#292844' })
    picker.value = 'Fountain'
  })
  button(
    files,
    'save',
    'Export brush',
    () =>
      download(
        new Blob(
          [
            JSON.stringify({
              name: picker.value || 'My brush',
              brush: valid(api.getState().brush),
            }),
          ],
          { type: 'application/json' },
        ),
        'brush.qbrush',
      ),
    'Export',
  )
  const file = node('input', 'file', files)
  file.type = 'file'
  file.accept = '.qbrush'
  file.hidden = true
  file.onchange = async () => {
    try {
      if (!file.files[0]) return
      if (file.files[0].size > 8192) throw Error('Brush file is too large')
      const data = JSON.parse(await file.files[0].text())
      const settings = valid(data.brush)
      if (!presets.has(data.name)) {
        add(data.name, settings)
        list()
        publish()
      }
      api.setBrush(settings)
    } catch (e) {
      message(e.message)
    } finally {
      file.value = ''
    }
  }
  button(files, 'open', 'Import brush', () => file.click(), 'Import')
  const erase = panel('erase', 'Eraser controls')
  const mode = node('div', 'row', erase)
  const whole = button(
    mode,
    'eraser',
    'Erase whole objects',
    () => api.setEraser({ partial: false }),
    'Object',
  )
  const partial = button(
    mode,
    'pen',
    'Erase part of a stroke',
    () => api.setEraser({ partial: true }),
    'Ink',
  )
  const size = range(erase, 'Eraser size', 2, 128, (size) => api.setEraser({ size }), ' px')
  const touch = node('label', 'touch', style)
  const toggle = node('input', 'check', touch)
  toggle.type = 'checkbox'
  toggle.onchange = () => api.setStylusOnly(toggle.checked)
  touch.append('Finger pans only')
  let previous = ''
  return (s) => {
    toggle.checked = s.stylusOnly
    touch.hidden = s.tool !== 'pen'
    erase.hidden = s.readOnly || s.tool !== 'eraser'
    whole.setAttribute('aria-pressed', String(!s.eraser.partial))
    partial.setAttribute('aria-pressed', String(s.eraser.partial))
    size(s.eraser.size)
    controls.hidden = signature || s.tool !== 'pen'
    if (controls.hidden) return
    const b = s.brush,
      key = JSON.stringify(b)
    if (key === previous) return
    previous = key
    picker.value = [...presets].find(([, v]) => same(v, b))?.[0] ?? ''
    sliders.width(b.width)
    for (const k of Object.keys(b.ink)) sliders[k](b.ink[k] * 100)
    const ctx = preview.getContext('2d')
    ctx.clearRect(0, 0, 380, 76)
    ctx.fillStyle = b.stroke
    ctx.globalAlpha = b.ink.opacity
    ctx.fill(
      nibPath(
        nibPoints({
          ...b,
          width: Math.min(38, b.width * 2),
          points: Array.from({ length: 160 }, (_, i) => [
            21 + i * 2.1,
            38 + 14 * Math.sin(i / 15),
            Math.sin((Math.PI * i) / 160),
          ]),
        }),
      ),
    )
  }
}
