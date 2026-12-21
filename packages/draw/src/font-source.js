// No font URLs or family names are taken from document strings. A host may
// preload a licensed original face. Never request an unavailable legacy font.
const names = new Map([
  [2, 'Helvetica'],
  [3, 'Cascadia'],
  [6, 'Nunito'],
  [7, 'Lilita One'],
  [8, 'Comic Shanns'],
  [9, 'Liberation Sans'],
])
export function loadedLegacyFont(id) {
  const name = names.get(id)
  if (!name || !globalThis.document?.fonts) return null
  let normal = false
  for (const face of document.fonts) {
    if (face.family.replace(/["']/g, '').toLowerCase() !== name.toLowerCase()) continue
    if (face.status !== 'loaded') return null
    if (face.style === 'normal' && ['normal', '400'].includes(face.weight)) normal = true
  }
  return normal ? name : null
}
export function displayFont(style, meta = style.legacyLayout) {
  return (meta && meta.font === style.font && loadedLegacyFont(meta.family)) || style.font
}
export function fontFamilyFor(e) {
  return e.type === 'text' ? displayFont(e) : displayFont(e.label, e.labelBox)
}
