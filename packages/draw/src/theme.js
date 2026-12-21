// Display colors only. Keep the document palette and exported pixels canonical.
export function checkTheme(value) {
  if (value !== 'light' && value !== 'dark') throw Error('Expected light or dark theme')
  return value
}

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const hex = (values) =>
  '#' + values.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
function mix(a, b, t) {
  return a.map((n, i) => n + (b[i] - n) * t)
}

// Keep the hue of saturated colors while lifting low-value ink. Cache colors
// independently of the shape/path caches so changing themes never edits a mark.
function ramp(map) {
  const values = new Map()
  return (color) => {
    if (!values.has(color)) {
      if (values.size >= 512) values.clear()
      values.set(color, hex(map(channels(color))))
    }
    return values.get(color)
  }
}
const darkInk = ramp((rgb) => {
  const peak = Math.max(...rgb)
  const chroma = peak - Math.min(...rgb)
  const target = 239 - 0.43 * chroma - 0.2 * Math.min(...rgb)
  const white = [255, 255, 255]
  const low = Math.min(...rgb)
  return low >= target ? rgb : mix(rgb, white, (target - low) / (255 - low))
})
const darkFill = ramp((rgb) => {
  const chroma = Math.max(...rgb) - Math.min(...rgb)
  // Keep solid, borderless dark shapes visible against the paper too.
  const base = mix([87, 94, 115], [32, 36, 51], Math.max(...rgb) / 255)
  return mix(base, rgb, 0.16 + 0.0007 * chroma)
})
const original = (color) => color
// Both callers supply a validated native scene. Paper is independent of export transparency.
export function scenePalette(scene, theme) {
  return palette(theme, scene.extensions.legacy ? scene.appState.viewBackgroundColor : undefined)
}

export function palette(theme, background = '#ffffff') {
  const dark = checkTheme(theme) === 'dark'
  const source = channels(background)
  const paper = dark
    ? mix([20, 23, 35], source, 0.035 + 0.00035 * (Math.max(...source) - Math.min(...source)))
    : source
  const dim = paper[0] * 0.21 + paper[1] * 0.72 + paper[2] * 0.07 < 128
  return {
    paper: hex(paper),
    grid: hex(mix(paper, dim ? [200, 210, 244] : [44, 53, 93], dim ? 0.28 : 0.2)),
    ink: dark ? darkInk : original,
    fill: dark ? darkFill : original,
  }
}
