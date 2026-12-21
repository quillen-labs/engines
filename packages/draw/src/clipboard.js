import { emptyScene, readScene, extent } from './core.js'
import { center, styleKeys, styleDefaults } from './geometry.js'

// Native clipboard events work in offline file previews as well as HTTPS hosts.
// Button actions also retain an instance-local copy when system access is blocked.
export function clipboard(root, api, listen, selected, notify) {
  let local = '',
    style,
    sequence = 0
  function encode() {
    const items = selected()
    if (!items.length) return ''
    const assets = items.filter((e) => e.type === 'image')
    const source = assets.length ? api.getScene().files : {}
    const files = Object.fromEntries(assets.map((e) => [e.fileId, source[e.fileId]]))
    return JSON.stringify({ ...emptyScene(), files, elements: items })
  }
  function copy(cut = false, data) {
    const text = encode()
    if (!text || (cut && (api.getState().readOnly || api.getState().locked))) return false
    if (data) data.setData('text/plain', text)
    else navigator.clipboard?.writeText?.(text).catch(() => notify('Copied inside this editor'))
    local = text
    sequence = 0
    if (cut) api.execute({ type: 'delete' })
    return true
  }
  function paste(text = local) {
    if (!text || api.getState().readOnly) return false
    const scene = readScene(text)
    if (!scene.elements.length) return false
    if (text !== local) sequence = 0
    local = text
    const { x, y, zoom } = api.getState().viewport
    const [a, b] = center(extent(scene.elements))
    const offset = (18 * ++sequence) / zoom
    const visible =
      a * zoom + x > 0 &&
      a * zoom + x < root.clientWidth &&
      b * zoom + y > 0 &&
      b * zoom + y < root.clientHeight
    const dx = visible ? offset : (root.clientWidth / 2 - x) / zoom - a
    const dy = visible ? offset : (root.clientHeight / 2 - y) / zoom - b
    api.setTool('select')
    return api.execute({ type: 'paste', scene, dx, dy })
  }
  function copyStyle() {
    const e = selected()[0]
    if (!e) return
    style = Object.fromEntries(styleKeys.map((k) => [k, e[k] ?? styleDefaults[k]]))
    if (e.ink) style.ink = structuredClone(e.ink)
    notify('Style copied')
  }
  function pasteStyle() {
    if (!style) return notify('Copy a style first')
    return api.setBrush(style)
  }
  for (const name of ['copy', 'cut', 'paste'])
    listen(root, name, (event) => {
      if (event.target.matches('input,textarea,select,[contenteditable]') || !event.clipboardData)
        return
      if (name !== 'copy' && api.getState().readOnly) return
      try {
        if (name === 'paste') {
          const data = event.clipboardData.getData('text/plain')
          if (!data.includes('"quillendraw"')) return
          if (paste(data)) event.preventDefault()
        } else if (copy(name === 'cut', event.clipboardData)) event.preventDefault()
      } catch (error) {
        notify(error.message)
      }
    })
  return { copy: () => copy(), cut: () => copy(true), paste, copyStyle, pasteStyle }
}
