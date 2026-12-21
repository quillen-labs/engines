import { emptyScene } from './core.js'
export const moreNames = {
  rounded: 'Rounded box',
  triangle: 'Triangle',
  star: 'Star',
  hexagon: 'Regular polygon',
  bubble: 'Speech bubble',
  callout: 'Callout',
  note: 'Sticky note',
  frame: 'Frame outline',
  curve: 'Curve',
  polyline: 'Polyline',
  polygon: 'Free polygon',
  lasso: 'Lasso',
}

export function geometryControls({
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
  example,
}) {
  const menus = []
  function close() {
    for (const [p, b] of menus) {
      p.hidden = true
      b.setAttribute('aria-expanded', 'false')
    }
  }
  function popup(parent, icon, label, key, caption) {
    const p = panel(key, label)
    p.hidden = true
    const b = button(
      parent,
      icon,
      label,
      () => {
        const open = p.hidden
        close()
        if (open) {
          p.hidden = false
          b.setAttribute('aria-expanded', 'true')
        }
      },
      caption,
    )
    b.setAttribute('aria-expanded', 'false')
    menus.push([p, b])
    return p
  }
  const palette = popup(tools, 'more', 'More shapes and snapping', 'palette')
  const arrange = popup(actions2, 'arrange', 'Arrange selection', 'arrange', 'Arrange')
  root.addEventListener('pointerdown', (e) => {
    if (!menus.some(([p, b]) => p.contains(e.target) || b.contains(e.target))) close()
  })
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close()
  })
  function section(parent, label) {
    node('strong', 'section-title', parent, label)
    return node('div', 'choices', parent)
  }
  function action(parent, label, fn) {
    const b = node('button', 'action', parent, label)
    b.type = 'button'
    b.onclick = () => {
      try {
        fn()
      } catch (err) {
        message(err.message)
      }
    }
    return b
  }
  const shapes = section(palette, 'More tools')
  const buttons = {}
  for (const [tool, label] of Object.entries(moreNames)) {
    buttons[tool] = button(
      shapes,
      tool,
      label,
      () => {
        api.setTool(tool)
        close()
      },
      label,
    )
    buttons[tool].dataset.qdTool = tool
  }
  const snapRow = section(palette, 'Snap to')
  const modes = ['off', 'grid', 'objects'].map((mode, i) =>
    action(snapRow, ['Off', 'Grid', 'Objects'][i], () => api.setSnapping(mode)),
  )
  const misc = section(palette, 'Canvas')
  const paste = action(misc, 'Paste', () => {
    if (api.paste()) close()
    else message('Copy objects here first or use Ctrl+V')
  })
  const unlockAll = action(misc, 'Unlock all', () => api.execute({ type: 'unlockAll' }))
  const show = action(misc, 'Show all', () => api.execute({ type: 'showAll' }))
  const custom = section(palette, 'Reusable shapes')
  const saved = []
  function stamp(name, scene) {
    action(custom, name, () => {
      api.paste(scene)
      close()
      api.zoomToSelection()
    })
  }
  for (const [name, scene] of Object.entries(opts.shapes ?? {})) stamp(name, scene)
  const save = action(custom, 'Save selection', () => {
    const ids = new Set(api.getSelection())
    const scene = {
      ...emptyScene(),
      elements: api.getScene().elements.filter((e) => ids.has(e.id)),
    }
    if (!scene.elements.length) return
    saved.push(scene)
    stamp('Shape ' + saved.length, scene)
    message('Available in More tools for this session')
  })

  const examples = []
  if (opts.examples) {
    const row = section(palette, 'Example drawings')
    for (const [name, make] of Object.entries(opts.examples)) {
      examples.push(
        action(row, name, () => {
          example(name, make)
          close()
        }),
      )
    }
  }
  const groupRow = section(arrange, 'Selection')
  const group = action(groupRow, 'Group', () => api.execute({ type: 'group' }))
  const ungroup = action(groupRow, 'Ungroup', () => api.execute({ type: 'ungroup' }))
  const lock = action(groupRow, 'Lock', () =>
    api.execute({ type: api.getState().locked ? 'unlock' : 'lock' }),
  )
  const hide = action(groupRow, 'Hide', () => {
    api.execute({ type: 'hide' })
    close()
    message('Restore in More tools → Show all')
  })
  hide.dataset.qdAction = 'hide'
  const linkRow = section(arrange, 'Link')
  const linkField = node('input', 'geo-input', linkRow)
  linkField.setAttribute('aria-label', 'Element link')
  linkField.placeholder = 'https://…'
  linkField.maxLength = 2048
  const applyLink = action(linkRow, 'Apply', () => {
    const [id] = api.getSelection()
    api.execute({ type: 'link', id, link: linkField.value.trim() || null })
    close()
  })
  let lastLinkKey
  const transforms = section(arrange, 'Transform')
  for (const [label, props] of [
    ['Flip X', { sx: -1 }],
    ['Flip Y', { sy: -1 }],
    ['↶ 90°', { angle: -Math.PI / 2 }],
    ['↷ 90°', { angle: Math.PI / 2 }],
  ])
    action(transforms, label, () => api.execute({ type: 'transform', ...props }))
  const order = section(arrange, 'Stacking order')
  for (const where of ['back', 'backward', 'forward', 'front'])
    action(order, where[0].toUpperCase() + where.slice(1), () =>
      api.execute({ type: 'order', where }),
    )
  const align = section(arrange, 'Align')
  for (const [i, label] of ['Left', 'Center X', 'Right', 'Top', 'Center Y', 'Bottom'].entries())
    action(align, label, () =>
      api.execute({ type: 'align', anchor: i % 3, axis: i < 3 ? 'x' : 'y' }),
    )
  const space = section(arrange, 'Distribute gaps')
  for (const axis of ['x', 'y'])
    action(space, axis === 'x' ? 'Horizontal' : 'Vertical', () =>
      api.execute({ type: 'distribute', axis }),
    )
  const clip = section(arrange, 'Clipboard')
  for (const [name, k] of [
    ['Copy', 'copy'],
    ['Cut', 'cut'],
    ['Copy style', 'copyStyle'],
    ['Paste style', 'pasteStyle'],
  ])
    action(clip, name, () => {
      api[k]()
      close()
    })
  const extra = node('div', 'geostyle', style)
  const controls = []
  function field(key, label, values, when) {
    const row = node('label', 'field', extra, label)
    const input = node(values ? 'select' : 'input', 'geo-input', row)
    input.setAttribute('aria-label', label)
    if (values) {
      for (const value of values)
        input.add(new Option(value[0].toUpperCase() + value.slice(1), value))
    } else {
      input.type = 'range'
      const [min, max, step] = {
        opacity: [0.05, 1, 0.05],
        radius: [0, 0.5, 0.01],
        roughness: [0, 3, 0.1],
        bend: [-1, 1, 0.05],
        sides: [3, 24, 1],
      }[key]
      Object.assign(input, { min, max, step })
    }
    input.onchange = () => api.setBrush({ [key]: values ? input.value : Number(input.value) })
    controls.push((s, type) => {
      row.hidden = when ? !when(s, type) : false
      input.value = s.brush[key]
    })
  }
  field('finish', 'Render', ['precise', 'sketch'])
  field('roughness', 'Roughness', null, (s) => s.brush.finish === 'sketch')
  field('dash', 'Line', ['solid', 'dashed', 'dotted'])
  field(
    'pattern',
    'Fill style',
    ['solid', 'hatch', 'cross', 'zigzag'],
    (s, t) => s.brush.fill !== 'none' && !['line', 'curve', 'arrow', 'polyline'].includes(t),
  )
  field('opacity', 'Opacity')
  field('radius', 'Corners', null, (s, t) =>
    [
      'rectangle',
      'rounded',
      'triangle',
      'star',
      'diamond',
      'hexagon',
      'bubble',
      'callout',
    ].includes(t),
  )
  field('heads', 'Arrowheads', ['none', 'start', 'end', 'both'], (s, t) => t === 'arrow')
  field('bend', 'Bend', null, (s, t) => t === 'curve')
  field('sides', 'Sides', null, (s, t) => t === 'hexagon')
  return (s) => {
    const type = s.selectionType || s.tool
    extra.hidden = s.editingText || ['pen', 'brush', 'text'].includes(type)
    for (const update of controls) update(s, type)
    for (const [tool, b] of Object.entries(buttons)) {
      b.disabled = s.readOnly
      b.setAttribute('aria-pressed', String(tool === s.tool))
    }
    const more = menus[0][1]
    more.setAttribute('aria-pressed', String(!!buttons[s.tool] || s.snapping !== 'off'))
    for (const [i, mode] of modes.entries())
      mode.setAttribute('aria-pressed', String(['off', 'grid', 'objects'][i] === s.snapping))
    if ((!s.selection.length || s.readOnly) && !arrange.hidden) close()
    lock.textContent = s.locked ? 'Unlock' : 'Lock'
    save.disabled = !s.selection.length || s.readOnly
    for (const b of examples) b.disabled = s.readOnly
    paste.disabled = s.readOnly
    show.disabled = !s.hidden || s.readOnly
    unlockAll.disabled = !s.anyLocked || s.readOnly
    group.disabled = s.units < 2 || s.locked
    ungroup.disabled = !s.grouped || s.locked
    hide.disabled = s.locked
    linkRow.hidden = s.selection.length !== 1 || s.readOnly
    linkRow.previousElementSibling.hidden = linkRow.hidden
    linkField.disabled = applyLink.disabled = s.locked
    const key = JSON.stringify([s.selection[0], s.selectionLink])
    if (key !== lastLinkKey) {
      linkField.value = s.selectionLink ?? ''
      lastLinkKey = key
    }
    for (const row of [transforms, order, align, space, clip]) {
      for (const b of row.children)
        b.disabled =
          (s.locked && !['Copy', 'Copy style'].includes(b.textContent)) ||
          (row === align && s.units < 2) ||
          (row === space && s.units < 3)
    }
  }
}
