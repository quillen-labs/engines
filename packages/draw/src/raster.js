import { imagePixelLimit, validateEmbedded } from './embedded.js'
import { side } from './geometry.js'

// A document may contain inert file metadata, never a URL to be fetched.
export function validateRaster(id, file) {
  const { mimeType, dataURL } = file ?? {}
  const prefix = 'data:' + mimeType + ';base64,'
  if (
    !id ||
    id.length > 128 ||
    (file?.id != null && file.id !== id) ||
    typeof dataURL !== 'string' ||
    !dataURL.startsWith(prefix)
  )
    throw Error('Unsupported raster file')
  const data = dataURL.slice(prefix.length)
  if (data.length < 16 || data.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(data))
    throw Error('Invalid raster encoding')
  return { dataURL, declared: validateEmbedded(mimeType, data) ?? 0 }
}

export function validateCrop(crop) {
  if (crop === undefined) return
  const { x, y, width, height, naturalWidth: w, naturalHeight: h } = crop ?? {}
  if (
    ![x, y, width, height, w, h].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    width <= 0 ||
    height <= 0 ||
    x + width > w + 1e-6 ||
    y + height > h + 1e-6 ||
    !Number.isInteger(w) ||
    !Number.isInteger(h)
  )
    throw Error('Invalid image crop')
}
export async function decodeImages(scene) {
  // Validate all distinct inputs and reserve known pixel sizes before any decode.
  const sources = new Map()
  let pixels = 0
  for (const e of scene.elements) {
    if (e.type !== 'image' || sources.has(e.fileId)) continue
    const source = validateRaster(e.fileId, scene.files[e.fileId])
    pixels += source.declared
    if (pixels > imagePixelLimit) throw Error('Invalid or oversized image')
    sources.set(e.fileId, source)
  }
  const images = new Map()
  for (const [id, { dataURL, declared }] of sources) {
    const img = new Image()
    img.src = dataURL
    await img.decode()
    pixels += img.naturalWidth * img.naturalHeight - declared
    if (!img.naturalWidth || !img.naturalHeight || pixels > imagePixelLimit)
      throw Error('Invalid or oversized image')
    images.set(id, img)
  }
  for (const e of scene.elements) {
    if (e.type !== 'image' || !e.crop) continue
    const img = images.get(e.fileId)
    if (img.naturalWidth !== e.crop.naturalWidth || img.naturalHeight !== e.crop.naturalHeight)
      throw Error('Crop dimensions do not match the image')
  }
  return images
}

// Canvas image smoothing can otherwise sample outside an integer crop
// when scaling it up. Keep small cropped sources isolated and cache by image.
const isolated = new WeakMap()
function cropSource(img, crop) {
  const { x, y, width, height } = crop
  if (![x, y, width, height].every(Number.isInteger) || width * height > 4000000) return null
  const cached = isolated.get(img)
  if (
    cached &&
    cached.x === x &&
    cached.y === y &&
    cached.canvas.width === width &&
    cached.canvas.height === height
  )
    return cached.canvas
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').drawImage(img, x, y, width, height, 0, 0, width, height)
  isolated.set(img, { canvas, x, y })
  return canvas
}
export function paintImage(ctx, e, images) {
  const img = images?.get(e.fileId)
  if (!img) throw Error('Image is not ready')
  const [[x, y], [r, b]] = e.points,
    [u, v] = side(e)
  const [sx, sy] = e.scale ?? [1, 1]
  ctx.save()
  ctx.globalAlpha *= e.opacity ?? 1
  ctx.transform(u, v, r - x - u, b - y - v, x, y)
  ctx.translate(sx < 0 ? 1 : 0, sy < 0 ? 1 : 0)
  ctx.scale(sx, sy)
  if (e.crop) {
    const { x, y, width, height } = e.crop
    const isolatedSource = cropSource(img, e.crop)
    if (isolatedSource) ctx.drawImage(isolatedSource, 0, 0, 1, 1)
    else ctx.drawImage(img, x, y, width, height, 0, 0, 1, 1)
  } else ctx.drawImage(img, 0, 0, 1, 1)
  ctx.restore()
}
