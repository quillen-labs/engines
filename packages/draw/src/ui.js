import { widthControls } from './width.js'
import { fonts } from './text.js'
import { geometryControls, moreNames } from './panels.js'
import { brushControls } from './controls.js'
import { emptyScene } from './core.js'
import { validLink } from './links.js'
const paths = {
  brush: 'M8 14C11 9 18 2 21 3C22 6 15 13 10 16M8 14C3 13 6 19 2 20C8 22 13 18 8 14Z',
  nib: 'M4 20l3-12 8-3 4 4-3 8-12 3 6-6M13 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0M15 5l2-2 4 4-2 2',
  text: 'M4 7V4h16v3M12 4v16M8 20h8',
  more: 'M3 3h7v7H3zM14 6.5a3.5 3.5 0 1 1 7 0 3.5 3.5 0 1 1-7 0M3 21l4-7 4 7zM14 17h7m-3.5-3.5v7',
  arrange: 'M4 5h16M4 12h16M4 19h16M8 3v4M16 10v4M10 17v4',
  triangle: 'M12 3l10 18H2z',
  rounded: 'M4 9q0-5 5-5h6q5 0 5 5v6q0 5-5 5H9q-5 0-5-5z',
  star: 'M12 2l3 7 7 .3-5.5 5 2 7L12 17l-6.5 4.3 2-7-5.5-5L9 9z',
  hexagon: 'M12 2l9 5v10l-9 5-9-5V7z',
  polygon: 'M3 6l12-3 6 13-9 5-8-4z',
  bubble: 'M4 4h16v12h-9l-6 5 1-5H4z',
  callout: 'M3 8h10V3l9 9-9 9v-5H3z',
  note: 'M4 4h16v11l-5 5H4zM15 20v-5h5',
  frame: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M7 7h10v10H7z',
  curve: 'M3 19Q9-6 21 16',
  polyline: 'M3 18l6-12 6 10 6-7',
  lasso: 'M7 16Q0 14 4 8Q9 1 18 5Q25 12 16 16Q4 20 5 14Q6 10 9 15Q11 20 17 21',
  select: 'M5 3l15 10-7 1-3 7z',
  hand: 'M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-7 7c-3 0-5-2-7-6l-2-4c-1-2 1-3 2-2l2 2',
  eraser: 'M3 13l10-10 8 8-10 10H9l-6-6zM8 8l8 8M9 21h12',
  sign: 'M3 17q14-18 10-13C3 20 9 23 14 14q0 6 6 1M3 21h18',
  pen: 'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4M5 15l4 4',
  rectangle: 'M4 4h16v16H4z',
  ellipse: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  diamond: 'M12 2l10 10-10 10L2 12z',
  line: 'M4 20L20 4',
  arrow: 'M4 20L20 4M9 4h11v11',
  undo: 'M9 5l-6 6 6 6M3 11h11a6 6 0 0 1 6 6',
  redo: 'M15 5l6 6-6 6m6-6H10a6 6 0 0 0-6 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5M9 9h6v6H9z',
  open: 'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z',
  save: 'M4 3h13l4 4v14H3V3zM8 3v6h8V3M8 21v-7h8v7',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  appTheme: 'M3 4h18v13H3zM8 21h8M12 17v4',
  moon: 'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11z',
  grid: 'M8 3v18M16 3v18M3 8h18M3 16h18',
  delete: 'M3 6h18M9 6V3h6v3m-10 0 2 15h10l2-15M10 10v7m4-7v7',
  duplicate: 'M9 9h12v12H9zM15 6V3H3v12h3',
  spark: 'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z',
}
const icon = (name) =>
  '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[name] +
  '"/></svg>'
function download(blob, name) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
export function toolbar(root, api, opts, openFile) {
  const node = (name, cls, parent, text) => {
    const el = document.createElement(name)
    el.className = 'qd-' + cls
    if (text) el.textContent = text
    parent.append(el)
    return el
  }
  const signature = opts.preset === 'signature'
  const header = node('header', 'header', root)
  const brand = node('div', 'brand', header)
  brand.innerHTML = '<i>' + icon('pen') + '</i><strong>QuillenDraw</strong>'
  const { attribution } = opts
  if (attribution !== false) {
    const link =
      typeof attribution === 'string' && /^https:\/\//i.test(attribution) && validLink(attribution)
    const credit = node(
      link ? 'a' : 'span',
      'credit',
      brand.querySelector('strong'),
      'by Quillen Labs',
    )
    if (link) {
      credit.href = attribution
      credit.target = '_blank'
      credit.rel = 'noopener noreferrer nofollow'
    }
  }
  const title = node('span', 'name', header, opts.title || 'Untitled')
  const actions = node('div', 'actions', header)
  const status = node('div', 'toast', root)
  status.setAttribute('role', 'status')
  let timer
  function message(msg) {
    status.textContent = msg
    status.hidden = false
    clearTimeout(timer)
    timer = setTimeout(() => (status.hidden = true), 3400)
  }
  status.hidden = true
  function button(parent, key, label, fn, text) {
    const b = node('button', 'btn', parent)
    b.type = 'button'
    b.title = label
    b.setAttribute('aria-label', label)
    b.innerHTML = icon(key)
    if (text) node('span', 'caption', b, text)
    b.onclick = async () => {
      try {
        await fn()
      } catch (err) {
        message(err.message)
      }
    }
    return b
  }
  if (opts.onSignature && !signature)
    button(actions, 'sign', 'Signature pad', opts.onSignature, 'Signature pad')
  const checkReplace = () =>
    !api.isDirty() ||
    confirm('Discard the changes in this drawing? Save a .qdraw file first to keep them.')
  const newBtn = button(
    actions,
    'plus',
    'New drawing',
    () => {
      if (!checkReplace()) return
      api.loadScene(emptyScene(), { discard: true })
      title.textContent = 'Untitled'
      api.setTool('pen')
    },
    'New',
  )
  const file = node('input', 'file', header)
  file.type = 'file'
  file.accept = '.qdraw,.json,application/json'
  file.hidden = true
  file.onchange = async () => {
    try {
      const data = file.files[0]
      if (!data || !(await openFile(data, checkReplace))) return
      api.setTool('select')
      title.textContent = data.name.replace(/\.(json|qdraw)$/i, '')
      message('Drawing opened')
    } catch (err) {
      message(err.message)
    } finally {
      file.value = ''
    }
  }
  const openBtn = button(actions, 'open', 'Open drawing', () => file.click(), 'Open')
  function save() {
    const body = api.serialize()
    download(new Blob([body], { type: 'application/json' }), title.textContent + '.qdraw')
    message('Editable .qdraw download started')
  }
  const saveBtn = button(actions, 'save', 'Save drawing', save, 'Save')
  if (signature) {
    newBtn.hidden = openBtn.hidden = saveBtn.hidden = true
    button(actions, 'delete', 'Clear signature', api.clear, 'Clear')
    if (opts.onCancel) button(actions, 'undo', 'Close signature pad', opts.onCancel, 'Close')
  }
  const exportBtn = button(
    actions,
    'export',
    signature && opts.onConfirm ? 'Use signature' : 'Export PNG',
    async () => {
      exportBtn.disabled = true
      try {
        const blob = await api.exportScene('png', { scale: 2 })
        if (signature && opts.onConfirm) {
          if ((await opts.onConfirm(blob)) === false) throw Error('Signature was not accepted')
        } else download(blob, title.textContent + '.png')
      } finally {
        exportBtn.disabled = false
      }
    },
    signature && opts.onConfirm ? 'Use signature' : 'Export PNG',
  )
  exportBtn.classList.add('qd-primary')
  const panel = (name, label) => {
    const p = node('div', 'panel', root)
    p.classList.add('qd-' + name)
    p.setAttribute('role', 'group')
    p.setAttribute('aria-label', label)
    return p
  }
  const tools = panel('tools', 'Drawing tools'),
    buttons = {}
  const names = {
    select: 'Select',
    hand: 'Pan',
    pen: 'Pen',
    brush: 'Brush',
    text: 'Text',
    eraser: 'Eraser',
    line: 'Line',
    arrow: 'Arrow',
    rectangle: 'Rectangle',
    ellipse: 'Ellipse',
    diamond: 'Diamond',
  }
  Object.keys(names).forEach((tool, i) => {
    if (signature && !['hand', 'pen', 'eraser'].includes(tool)) return
    if (i === 2) node('span', 'rule', tools)
    const b = button(tools, signature && tool === 'pen' ? 'nib' : tool, names[tool], () =>
      api.setTool(tool),
    )
    b.title += ' (' + 'VHPBTELAROD'[i] + ')'
    buttons[tool] = b
  })
  const history = panel('history', 'History')
  const undo = button(history, 'undo', 'Undo', api.undo),
    redo = button(history, 'redo', 'Redo', api.redo)
  const actions2 = panel('edit', 'Selection')
  button(actions2, 'duplicate', 'Duplicate', () => api.execute({ type: 'duplicate' }))
  button(actions2, 'delete', 'Delete', () => api.execute({ type: 'delete' }))
  const style = panel('style', 'Drawing style')
  node('span', 'label', style, 'Stroke')
  const row = node('div', 'row', style)
  const inks = signature
    ? ['#000000', '#1a3a6b', '#2b4fa3', '#4a3a8b']
    : ['#292844', '#6854df', '#ea6348', '#e6972a', '#16877e', '#2677d9']
  let textMode = false
  const setColor = (stroke) => (textMode ? api.setTextStyle({ stroke }) : api.setBrush({ stroke }))
  const swatches = inks.map((stroke, i) => {
    const b = node('button', 'ink', row)
    b.type = 'button'
    b.style.backgroundColor = stroke
    b.title = signature
      ? ['Black', 'Navy', 'Royal', 'Indigo'][i]
      : ['Ink', 'Iris', 'Coral', 'Amber', 'Jade', 'Azure'][i]
    b.setAttribute('aria-label', b.title)
    b.onclick = () => setColor(stroke)
    return b
  })
  const custom = node('input', 'custom', row)
  custom.type = 'color'
  custom.title = 'Custom stroke'
  custom.setAttribute('aria-label', custom.title)
  custom.onchange = () => setColor(custom.value)
  const updateWidth = widthControls({ api, node, style, signature })
  const fill = node('label', 'fill', style)
  const toggle = node('input', 'check', fill)
  toggle.type = 'checkbox'
  fill.append('Fill shapes')
  const tint = node('input', 'tint', fill)
  tint.type = 'color'
  tint.value = '#dcd7ff'
  tint.setAttribute('aria-label', 'Fill color')
  toggle.onchange = () => api.setBrush({ fill: toggle.checked ? tint.value : 'none' })
  tint.onchange = () => api.setBrush({ fill: tint.value })
  custom.hidden = signature
  const typography = node('div', 'typography', style)
  const fields = {}
  function field(key, title, choices) {
    const row = node('label', 'field', typography, title)
    const input = node(choices ? 'select' : 'input', 'geo-input', row)
    input.setAttribute('aria-label', title)
    if (choices) {
      for (const choice of choices) input.add(new Option(choice, choice))
    } else {
      const isSize = key === 'size'
      Object.assign(input, {
        type: isSize ? 'number' : 'range',
        min: isSize ? 6 : 0.05,
        max: isSize ? 512 : 1,
        step: isSize ? 1 : 0.05,
      })
    }
    input.onchange = () => {
      if (!input.checkValidity() || !input.value) {
        input.value = api.getState().textStyle[key]
        return
      }
      api.setTextStyle({ [key]: choices ? input.value : Number(input.value) })
    }
    fields[key] = input
  }
  field('font', 'Font', fonts)
  field('size', 'Font size')
  field('align', 'Alignment', ['left', 'center', 'right'])
  field('opacity', 'Text opacity')
  const done = button(typography, 'text', 'Finish editing', () => api.commitText(), 'Done')
  const updateBrush = brushControls({
    root,
    api,
    opts,
    node,
    panel,
    style,
    button,
    message,
    download,
  })
  const updateGeometry = signature
    ? () => {}
    : geometryControls({
        root,
        api,
        opts,
        tools,
        style,
        panel,
        button,
        actions2,
        node,
        message,
        example(name, make) {
          if (api.getState().readOnly || !checkReplace()) return
          api.loadScene(make(), { discard: true })
          api.setTool('select')
          title.textContent = name
        },
      })
  const view = panel('view', 'Viewport')
  button(view, 'minus', 'Zoom out', () => api.zoom(api.getState().viewport.zoom / 1.2))
  const percent = node('button', 'percent', view)
  percent.type = 'button'
  percent.title = 'Actual size'
  percent.onclick = () => api.zoom(1)
  button(view, 'plus', 'Zoom in', () => api.zoom(api.getState().viewport.zoom * 1.2))
  node('span', 'rule', view)
  button(view, 'fit', 'Fit drawing', api.zoomToFit)
  const theme = panel('theme', 'Appearance')
  const grid = button(theme, 'grid', 'Toggle grid', api.toggleGrid)
  const toggleTheme = button(theme, 'moon', 'Toggle theme', () =>
    api.setThemeOverride(api.getState().theme === 'dark' ? 'light' : 'dark'),
  )
  const follow = button(theme, 'appTheme', 'Follow app theme', () => api.setThemeOverride(null))
  theme.hidden = signature
  const footer = node('div', 'footer', root)
  const pressed = (b, val) => b.setAttribute('aria-pressed', String(val))
  function update(s) {
    for (const [key, b] of Object.entries(buttons)) {
      pressed(b, s.tool === key)
      b.disabled = s.readOnly && !['select', 'hand'].includes(key)
    }
    newBtn.disabled = openBtn.disabled = s.readOnly
    undo.disabled = !s.canUndo || s.readOnly
    redo.disabled = !s.canRedo || s.readOnly
    actions2.hidden = !s.selection.length || s.readOnly || s.editingText
    textMode = s.editingText || s.selectionType === 'text' || s.tool === 'text'
    typography.hidden = !textMode
    done.hidden = !s.editingText
    const color = textMode ? s.textStyle.stroke : s.brush.stroke
    for (const [k, input] of Object.entries(fields)) input.value = s.textStyle[k]
    const active = s.editingText || s.selection.length || !['select', 'hand'].includes(s.tool)
    style.hidden = !active || s.readOnly || s.locked || ['eraser', 'lasso'].includes(s.tool)
    updateBrush(s)
    updateWidth(s, textMode)
    updateGeometry(s)
    swatches.forEach((b, i) => pressed(b, inks[i] === color))
    custom.value = color
    toggle.checked = s.brush.fill !== 'none'
    if (toggle.checked) tint.value = s.brush.fill
    fill.hidden =
      textMode ||
      ['pen', 'brush', 'text', 'line', 'arrow', 'polyline', 'curve'].includes(
        s.selectionType || s.tool,
      )
    percent.textContent = Math.round(s.viewport.zoom * 100) + '%'
    pressed(grid, s.dots)
    pressed(toggleTheme, s.theme === 'dark')
    toggleTheme.title = s.theme === 'dark' ? 'Use light paper' : 'Use dark paper'
    follow.hidden = s.themeOverride === null
    footer.textContent = s.editingText
      ? 'Ctrl / Cmd + Enter to finish   ·   Esc to cancel'
      : s.tool === 'text'
        ? 'Click to write   ·   Drag to wrap   ·   Double-click a shape to label it'
        : s.readOnly
          ? 'Read only'
          : s.tool === 'eraser'
            ? s.eraser.partial
              ? 'Erase part of a pen stroke'
              : 'Erase whole objects'
            : ['pen', 'brush'].includes(s.tool)
              ? 'Draw with pen or mouse   ·   Two fingers to pan and zoom'
              : s.selection.length
                ? s.selection.length + ' selected   ·   Drag to move   ·   Delete to remove'
                : s.tool === 'select'
                  ? 'Select an object   ·   Space + drag to pan   ·   Scroll to zoom'
                  : (names[s.tool] || moreNames[s.tool]) + '   ·   Esc to select'
  }
  return { update, message, save, destroy: updateWidth.destroy }
}
