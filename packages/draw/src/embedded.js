// Accept only a small, passive SVG grammar. Reject the entire image instead of
// removing unsupported content. Never inline supplied markup into the host DOM.
const tags = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'line',
  'ellipse',
  'polygon',
  'polyline',
])
const attrs = new Set(
  'width height viewBox preserveAspectRatio x y x1 y1 x2 y2 r rx ry cx cy d points transform stroke fill stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit fill-rule opacity fill-opacity stroke-opacity version'.split(
    ' ',
  ),
)
function requireImage(ok) {
  if (!ok) throw Error('Unsupported or malformed embedded image')
}
export const imagePixelLimit = 48000000
function declaredPixels(width, height) {
  requireImage(width > 0 && height > 0 && width * height <= imagePixelLimit)
  return width * height
}

export function validateSvg(data) {
  requireImage(data.length <= 1400000)
  let xml = new TextDecoder('utf-8', { fatal: true })
    .decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
    .trim()
  xml = xml.replace(/^<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']UTF-8["'])?\s*\?>\s*/i, '')
  requireImage(xml.length > 0 && !/[&!?\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(xml))
  const tag = /<(\/?)([a-z]+)(?=[\s/>])([^<>]*)>\s*/y
  const attr = /\s+([A-Za-z-]+)\s*=\s*(["'])([^"']*)\2/y
  const dimensions = {}
  const stack = []
  let i = 0,
    count = 0
  while (i < xml.length) {
    tag.lastIndex = i
    const token = tag.exec(xml)
    requireImage(token && ++count <= 20000)
    const [, end, name, raw] = token
    const self = raw.endsWith('/')
    const body = (self ? raw.slice(0, -1) : raw).trimEnd()
    if (end) {
      requireImage(!self && !body.trim() && stack.pop() === name)
    } else {
      requireImage(
        tags.has(name) &&
          stack.length < 32 &&
          (i === 0 ? name === 'svg' : name !== 'svg' && ['svg', 'g'].includes(stack.at(-1))),
      )
      const seen = new Set()
      let pos = 0
      while (pos < body.length) {
        attr.lastIndex = pos
        const pair = attr.exec(body)
        requireImage(pair)
        const [, key, , value] = pair
        requireImage(!seen.has(key))
        seen.add(key)
        if (key === 'xmlns') requireImage(name === 'svg' && value === 'http://www.w3.org/2000/svg')
        else {
          requireImage(attrs.has(key) && /^[A-Za-z0-9.+#%,\s()_-]+$/.test(value))
          if (key === 'fill' || key === 'stroke')
            requireImage(/^(?:#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i.test(value))
          else if (key === 'transform') requireImage(!/url/i.test(value))
          else requireImage(!/[()]/.test(value))
          if (key === 'width' || key === 'height') {
            requireImage(/^\d+(?:\.\d+)?(?:px|%)?$/.test(value) && parseFloat(value) <= 16384)
            if (name === 'svg' && !value.endsWith('%'))
              dimensions[key] = Math.ceil(parseFloat(value))
          }
        }
        pos = attr.lastIndex
      }
      if (name === 'svg')
        requireImage(
          seen.has('xmlns') && (seen.has('viewBox') || (seen.has('width') && seen.has('height'))),
        )
      if (!self) stack.push(name)
    }
    i = tag.lastIndex
  }
  requireImage(!stack.length)
  if (dimensions.width !== undefined && dimensions.height !== undefined)
    return declaredPixels(dimensions.width, dimensions.height)
}

// Parse GIF block lengths rather than scanning compressed bytes for image
// separators. Reject animation, application extensions and truncation.
function singleGif(data) {
  const bytes = atob(data),
    byte = (i) => bytes.charCodeAt(i)
  if (!/^GIF8[79]a/.test(bytes)) return false
  const table = (n) => (n & 128 ? 6 * (1 << (n & 7)) : 0)
  let i = 13 + table(byte(10)),
    count = 0
  while (i < bytes.length) {
    const block = byte(i++)
    if (block === 59) return count === 1 && i === bytes.length
    if (block === 44) {
      if (++count > 1) return false
      i += 10 + table(byte(i + 8))
    } else if (block === 33) {
      const type = byte(i++)
      if (type !== 249 && type !== 254) return false
    } else return false
    while (i < bytes.length && byte(i)) i += byte(i) + 1
    i++
  }
  return false
}
export function validateEmbedded(mime, data) {
  const h = atob(data.slice(0, 64))
  // Check fixed-position dimensions before handing the image to the browser.
  // Other codecs still use the decoded natural dimensions in decodeImages.
  const header = new DataView(Uint8Array.from(h, (c) => c.charCodeAt(0)).buffer)
  switch (mime) {
    case 'image/png':
      requireImage(
        h.length >= 33 &&
          h.startsWith('\x89PNG\r\n\x1a\n') &&
          header.getUint32(8) === 13 &&
          h.slice(12, 16) === 'IHDR',
      )
      return declaredPixels(header.getUint32(16), header.getUint32(20))
    case 'image/jpeg':
    case 'image/jfif':
      return requireImage(h.startsWith('\xff\xd8\xff'))
    case 'image/webp':
      requireImage(h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP')
      if (h.slice(12, 16) === 'VP8X') {
        requireImage(h.length >= 30 && !(header.getUint8(20) & 2))
        const size = (i) => 1 + header.getUint16(i, true) + header.getUint8(i + 2) * 65536
        return declaredPixels(size(24), size(27))
      }
      return
    case 'image/gif':
      requireImage(singleGif(data))
      return declaredPixels(header.getUint16(6, true), header.getUint16(8, true))
    case 'image/bmp':
      requireImage(h.startsWith('BM') && h.length >= 26)
      if (header.getUint32(14, true) === 12)
        return declaredPixels(header.getUint16(18, true), header.getUint16(20, true))
      return declaredPixels(header.getInt32(18, true), Math.abs(header.getInt32(22, true)))
    case 'image/x-icon':
      return requireImage(h.startsWith('\0\0\x01\0\x01\0') && h.length >= 22)
    case 'image/avif':
      return requireImage(h.slice(4, 12) === 'ftypavif' && !h.includes('avis'))
    case 'image/svg+xml':
      return validateSvg(data)
    default:
      throw Error('Unsupported raster file')
  }
}
