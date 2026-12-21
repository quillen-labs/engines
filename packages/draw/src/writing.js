import { fontCSS, labelable, layout, reflow, typography } from './text.js'
import { uid } from './core.js'

// Drafts are local DOM state. Only the final text or label enters history.
export function writing({
  root,
  display,
  board,
  options,
  view,
  selected,
  allowed,
  execute,
  select,
  setTool,
  refresh,
  report,
  listen,
}) {
  let defaults = typography(options.text ?? options.textStyle ?? {})
  let draft
  const single = () => {
    const list = selected()
    return list.length === 1 && list[0].type === 'text' ? list[0] : null
  }
  function value() {
    return typography(draft?.record ?? single() ?? defaults)
  }
  function update() {
    if (!draft) return
    const { input, original, label } = draft
    let record = { ...draft.record, text: input.value }
    if (!label) record = reflow(record, original)
    draft.record = record
    const {
      width,
      height,
      lineHeight,
      matrix: [a, b, c, d, x, y],
    } = layout(label ? { ...original, label: record } : record)
    const { zoom: z, x: tx, y: ty } = view()
    root.classList.toggle('qd-write-left', tx + x * z < 264)
    Object.assign(input.style, {
      transform: 'matrix(' + [a * z, b * z, c * z, d * z, tx + x * z, ty + y * z].join(',') + ')',
      font: fontCSS(record, original?.labelBox),
      lineHeight: lineHeight + 'px',
      textAlign: record.align,
      color: display().ink(record.stroke),
      backgroundColor: display().paper,
      opacity: Math.max(0.35, record.opacity),
      width: Math.max(width + 2, record.text ? 0 : record.size * 3) + 'px',
      height: height + 2 + 'px',
      whiteSpace: label || record.wrapWidth ? 'pre-wrap' : 'pre',
    })
  }
  function finish(cancel = false, focus = false) {
    if (!draft) return
    const { original, label, input } = draft
    update()
    const { record } = draft
    draft = undefined
    input.remove()
    root.classList.remove('qd-write-left')
    if (focus) root.focus({ preventScroll: true })
    if (!cancel && allowed()) {
      try {
        const empty = !record.text.trim()
        if (!original && !empty) {
          execute({ type: 'add', elements: [record] })
          select([record.id])
        } else if (original) {
          const old = label ? original.label : original
          const changed =
            !old ||
            record.text !== old.text ||
            Object.keys(typography(record)).some((k) => record[k] !== old[k])
          if (changed)
            execute({
              type: 'text',
              ids: [original.id],
              id: original.id,
              record: empty ? null : record,
            })
        }
      } catch (error) {
        report(error)
      }
    }
    refresh(true)
  }
  function start(point, wrapWidth, original) {
    if (!allowed() || original?.locked || original?.hidden) return
    const label = original && original.type !== 'text'
    if (label && !labelable(original.type)) return
    finish()
    setTool('select')
    select(original ? [original.id] : [])
    const record = original
      ? label
        ? (original.label ?? { ...defaults, align: 'center', textVersion: 1, text: '' })
        : original
      : {
          ...defaults,
          id: uid(),
          type: 'text',
          textVersion: 1,
          text: '',
          width: 1,
          fill: 'none',
          points: [point, point],
          wrapWidth,
        }
    const input = document.createElement('textarea')
    input.className = 'qd-writing'
    input.setAttribute('aria-label', label ? 'Edit label' : 'Edit text')
    input.maxLength = 16000
    input.value = record.text
    input.spellcheck = false
    draft = { input, original, record, label }
    board.append(input)
    input.oninput = update
    input.onkeydown = (e) => {
      e.stopPropagation()
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault()
        finish(e.key === 'Escape', true)
      }
    }
    input.onblur = (e) => {
      if (e.relatedTarget && !root.contains(e.relatedTarget)) finish()
    }
    update()
    refresh(true)
    input.focus({ preventScroll: true })
    input.select()
  }
  function style(changes) {
    if (!allowed()) return
    const next = typography(changes, value())
    if (draft) {
      if (!draft.label && !draft.original) defaults = next
      draft.record = { ...draft.record, ...next }
      update()
    } else if (single()) {
      const item = single()
      execute({ type: 'text', id: item.id, record: reflow({ ...item, ...next }, item) })
    } else defaults = next
    refresh()
  }
  listen(
    document,
    'pointerdown',
    (e) => {
      if (!draft || e.target === draft.input) return
      if (root.contains(e.target) && e.target.closest('.qd-style, .qd-theme')) return
      finish()
    },
    true,
  )
  return {
    value,
    start,
    finish,
    style,
    update,
    get active() {
      return !!draft
    },
    get editingId() {
      return draft?.original?.id
    },
    get label() {
      return !!draft?.label
    },
  }
}
