// html-to-image copies an SVG subtree as markup, so styles applied to child
// paths by the canvas theme must travel with the picture.
const ink = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'opacity',
  'font-size',
  'font-weight',
  'font-family',
  'text-anchor',
];

// Reject impossible exports while large canvases are still virtualized.
// Include raster backing pixels in the budget on high-density screens.
export function artworkSize(bounds, edges, ratio = 1) {
  const b = { ...bounds };
  if (!(b.width > 0 && b.height > 0)) throw Error('Diagram is empty or too large');
  for (const edge of edges) {
    if (edge.hidden) continue;
    for (const p of edge.data?.points ?? []) {
      const x = Math.min(p.x, b.x),
        y = Math.min(p.y, b.y);
      b.width = Math.max(b.x + b.width, p.x) - x;
      b.height = Math.max(b.y + b.height, p.y) - y;
      b.x = x;
      b.y = y;
    }
  }
  const width = Math.ceil(b.width + 120),
    height = Math.ceil(b.height + 120);
  const area = width * height;
  if (!Number.isFinite(area) || area > 80_000_000) throw Error('Diagram is empty or too large');
  const pixelRatio = Math.min(
    Number.isFinite(ratio) && ratio > 0 ? ratio : 1,
    Math.sqrt(80_000_000 / area),
    16384 / width,
    16384 / height,
  );
  return { width, height, pixelRatio, x: b.x, y: b.y };
}

export async function renderArtwork(viewport, render) {
  // Stage a copy inside the theme. Editing, selection, IME and parent buffers
  // must not be changed just to export the currently visible text.
  const stage = viewport.ownerDocument.createElement('div');
  stage.inert = true;
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText = 'position:absolute;inset:0;opacity:0;overflow:hidden;pointer-events:none';
  const picture = viewport.cloneNode(true);
  const fields = picture.querySelectorAll('.qf-card > textarea');
  const originals = viewport.querySelectorAll('.qf-card > textarea');
  fields.forEach((field, i) => {
    const label = field.nextElementSibling;
    if (label?.matches('strong[hidden]')) {
      label.hidden = false;
      label.textContent = originals[i].value;
      label.title = label.textContent;
      label.closest('.qf-canvas__node')?.setAttribute('aria-label', label.textContent);
    }
    field.remove();
  });
  for (const control of picture.querySelectorAll(
    '.qf-canvas__handle,.qf-canvas__resize-control,.qf-canvas__edge-interaction,.qf-canvas__edgeupdater,.qf-guide,.qf-point,.qf-lock,.qf-preview,.qf-marquee',
  ))
    control.remove();
  stage.appendChild(picture);
  viewport.parentElement.appendChild(stage);
  try {
    for (const shape of picture.querySelectorAll(
      '.qf-canvas__edges svg :is(path,text,rect,polyline,polygon),.qf-canvas__arrowhead polyline',
    )) {
      const css = getComputedStyle(shape);
      for (const key of ink) shape.style.setProperty(key, css.getPropertyValue(key));
    }
    return await render(picture);
  } finally {
    stage.remove();
  }
}

// html-to-image may reuse a property list from an earlier host export, or
// copy cssText directly. Clean the serialized clone without changing that
// shared cache or the theme used to compute actual colors and dimensions.
export function standaloneSvg(url) {
  const xml = decodeURIComponent(url.slice(url.indexOf(',') + 1));
  const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
  if (doc.documentElement.localName !== 'svg') throw Error('Invalid diagram SVG');
  const used = new Set();
  function references(value) {
    for (const match of value.matchAll(/var\(\s*(--[\w-]+)/g)) used.add(match[1]);
  }
  // Embedded SVG content may still have CSS references in presentation
  // attributes or authored rules. Preserve those definitions and their inputs.
  for (const sheet of doc.querySelectorAll('style')) references(sheet.textContent);
  const declarations = [];
  for (const el of doc.querySelectorAll('svg *')) {
    if (el.namespaceURI !== 'http://www.w3.org/2000/svg') continue;
    for (const attr of el.attributes) {
      if (attr.name !== 'style' && attr.value.includes('var(')) references(attr.value);
    }
  }
  for (const el of doc.querySelectorAll('[style]')) {
    const css = el.style;
    if (!css) continue;
    const names = Array.from(css);
    const keys = names.filter((key) => key.startsWith('--'));
    if (keys.length) declarations.push({ css, keys });
    if (el.getAttribute('style').includes('var(')) {
      for (const key of names) if (!key.startsWith('--')) references(css.getPropertyValue(key));
    }
  }
  let previous;
  do {
    previous = used.size;
    if (previous)
      for (const { css, keys } of declarations)
        for (const key of keys) if (used.has(key)) references(css.getPropertyValue(key));
  } while (used.size !== previous);
  for (const { css, keys } of declarations)
    for (const key of keys) if (!used.has(key)) css.removeProperty(key);
  return new Blob([new XMLSerializer().serializeToString(doc)], {
    type: 'image/svg+xml;charset=utf-8',
  });
}
