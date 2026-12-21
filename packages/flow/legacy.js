// Legacy six-shape diagram documents. Keep the host envelope and editor model separate
// from Studio project creation. Do not repair a damaged graph during inspection.
import { readGraph, record, sides } from './core.js';
import { parseDocument } from './input.js';

export const legacyNodeTypes = Object.freeze([
  'process',
  'decision',
  'startend',
  'io',
  'note',
  'group',
]);

export class LegacyDiagramError extends TypeError {
  constructor(code, path, message) {
    super(message);
    this.name = 'LegacyDiagramError';
    this.code = code;
    this.path = path;
  }
}
function requireValue(ok, code, path, message) {
  if (!ok) throw new LegacyDiagramError(code, path, message);
}

const scalar = (v) => typeof v === 'string' || Number.isFinite(v);
const positive = (v) => Number.isFinite(v) && v > 0;
const length = (v) =>
  positive(v) || (typeof v === 'string' && /^\d+(\.\d+)?px$/.test(v) && positive(parseFloat(v)));
const paint = (v) =>
  typeof v === 'string' &&
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]+|(?:rgb|hsl)a?\([\d.,% /+-]+\)|var\(--[\w-]+\))$/i.test(
    v,
  );
const width = (v) => length(v) || v === 0 || v === '0px';
const stroke = (v) => ['solid', 'dashed', 'dotted', 'none'].includes(v);
const border = (v) =>
  v === 'none' ||
  (typeof v === 'string' &&
    /^(\d+(?:\.\d+)?px) (solid|dashed|dotted) (.+)$/.test(v) &&
    paint(v.split(' ').slice(2).join(' ')));
const opacity = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
const weight = (v) =>
  ['normal', 'bold'].includes(v) ||
  (typeof v === 'string' && /^[1-9]00$/.test(v)) ||
  (positive(v) && v <= 1000);
const textStyle = { fontSize: length, fontWeight: weight, opacity };
const nodeStyle = {
  ...textStyle,
  width: length,
  height: length,
  color: paint,
  background: paint,
  backgroundColor: paint,
  borderColor: paint,
  borderWidth: width,
  borderStyle: stroke,
  border,
  borderRadius: width,
  textAlign: (v) => ['left', 'right', 'center', 'start', 'end'].includes(v),
};
const edgeStyle = {
  stroke: paint,
  strokeWidth: width,
  opacity,
  strokeOpacity: opacity,
  strokeDasharray: (v) => typeof v === 'string' && /^(?:none|[\d., ]+)$/.test(v),
  strokeLinecap: (v) => ['round', 'square', 'butt'].includes(v),
};
const labelStyle = { ...textStyle, fill: paint };
const markerStyle = {
  type: (v) => v === 'arrow' || v === 'arrowclosed',
  color: paint,
  width: positive,
  height: positive,
  strokeWidth: positive,
  orient: (v) => ['auto', 'auto-start-reverse'].includes(v),
  markerUnits: (v) => ['strokeWidth', 'userSpaceOnUse'].includes(v),
};

function style(value, allowed, path) {
  if (value == null) return;
  requireValue(record(value), 'style', path, 'Expected a style object');
  for (const [key, v] of Object.entries(value)) {
    requireValue(
      Object.hasOwn(allowed, key) && (v == null || allowed[key](v)),
      'style',
      path + '.' + key,
      'Unsupported appearance',
    );
  }
}
function validateFlags(item, path, flags) {
  for (const key of flags) {
    requireValue(
      item[key] == null || typeof item[key] === 'boolean',
      'invalid',
      path + '.' + key,
      'Invalid behavior flag',
    );
  }
  requireValue(
    item.zIndex == null || Number.isFinite(item.zIndex),
    'invalid',
    path + '.zIndex',
    'Invalid stacking order',
  );
}
function validateNode(n, i) {
  const path = 'nodes[' + i + ']';
  validateFlags(n, path, ['selectable', 'deletable', 'hidden', 'draggable', 'connectable']);
  // A missing type is the process default used by older hosts. Keep it absent on disk.
  requireValue(
    n.type === undefined || legacyNodeTypes.includes(n.type),
    'node-type',
    path + '.type',
    'Unsupported block type',
  );
  requireValue(
    n.data?.label == null || scalar(n.data.label),
    'label',
    path + '.data.label',
    'Unsupported block label',
  );
  requireValue(
    n.data?.ports == null ||
      (n.data.ports.length === 4 && sides.every((side) => n.data.ports.includes(side))),
    'port',
    path + '.data.ports',
    'Only the four cardinal handles are supported',
  );
  requireValue(
    n.origin == null &&
      n.parentNode == null &&
      n.extent == null &&
      !n.expandParent &&
      !n.dragHandle &&
      !n.className,
    'geometry',
    path,
    'Unsupported block placement or behavior',
  );
  for (const key of ['width', 'height']) {
    requireValue(
      n.measured?.[key] == null || positive(n.measured[key]),
      'geometry',
      path + '.measured.' + key,
      'Invalid measured size',
    );
  }
  requireValue(
    n.measured == null || record(n.measured),
    'geometry',
    path + '.measured',
    'Invalid measurements',
  );
  requireValue(
    n.style?.borderRadius == null || ['process', 'group'].includes(n.type ?? 'process'),
    'style',
    path + '.style.borderRadius',
    'Unsupported rounded shape',
  );
  style(n.style, nodeStyle, path + '.style');
}
function validateEdge(e, i) {
  const path = 'edges[' + i + ']';
  validateFlags(e, path, [
    'selectable',
    'deletable',
    'hidden',
    'animated',
    'labelShowBg',
    'reconnectable',
  ]);
  requireValue(
    e.type === undefined ||
      ['default', 'straight', 'step', 'smoothstep', 'simplebezier'].includes(e.type),
    'edge-type',
    path + '.type',
    'Unsupported connection type',
  );
  requireValue(
    !e.className &&
      e.pathOptions == null &&
      (e.data?.route == null ||
        ['straight', 'curve', 'orthogonal', 'avoid'].includes(e.data.route)),
    'edge-type',
    path,
    'Unsupported path options',
  );
  requireValue(
    e.label == null || scalar(e.label),
    'label',
    path + '.label',
    'Unsupported connection label',
  );
  requireValue(
    e.labelBgPadding == null ||
      (Array.isArray(e.labelBgPadding) &&
        e.labelBgPadding.length === 2 &&
        e.labelBgPadding.every(Number.isFinite)),
    'style',
    path + '.labelBgPadding',
    'Invalid label padding',
  );
  requireValue(
    e.labelBgBorderRadius == null || Number.isFinite(e.labelBgBorderRadius),
    'style',
    path + '.labelBgBorderRadius',
    'Invalid label radius',
  );
  requireValue(
    e.data?.color == null || paint(e.data.color),
    'style',
    path + '.data.color',
    'Unsupported line color',
  );
  requireValue(
    !(e.data?.points?.length || e.data?.route) ||
      !(e.labelStyle || e.labelBgStyle || e.labelBgPadding || e.type),
    'style',
    path,
    'Mixed native and custom routes',
  );
  style(e.style, edgeStyle, path + '.style');
  style(e.labelStyle, labelStyle, path + '.labelStyle');
  style(e.labelBgStyle, { ...edgeStyle, fill: paint }, path + '.labelBgStyle');
  for (const key of ['markerStart', 'markerEnd']) {
    if (e[key] == null) continue;
    style(e[key], markerStyle, path + '.' + key);
    requireValue(markerStyle.type(e[key].type), 'style', path + '.' + key, 'Unknown marker');
  }
}
function decode(content) {
  const raw =
    content == null || content === ''
      ? { nodes: [], edges: [] }
      : typeof content === 'string'
        ? parseDocument(content)
        : content;
  requireValue(
    record(raw) &&
      Array.isArray(raw.nodes) &&
      (raw.edges === undefined || Array.isArray(raw.edges)),
    'invalid',
    '$',
    'Expected a diagram with nodes and optional edges',
  );
  requireValue(
    (raw.kind === undefined || raw.kind === 'diagram') &&
      !Object.hasOwn(raw, 'scenario') &&
      !Object.hasOwn(raw, 'runtimeVersion') &&
      !raw.extensions?.quillenFlowChapters,
    'document',
    '$',
    'Only standalone diagrams are supported',
  );
  requireValue(
    raw.quillenFlowVersion === undefined || [1, 2].includes(raw.quillenFlowVersion),
    'version',
    'quillenFlowVersion',
    'Unknown graph version',
  );
  const graph = readGraph(raw);
  graph.nodes.forEach(validateNode);
  graph.edges.forEach(validateEdge);
  return { raw, graph };
}
function checked(content) {
  try {
    return decode(content);
  } catch (e) {
    if (e instanceof LegacyDiagramError) throw e;
    throw new LegacyDiagramError(
      'invalid',
      '$',
      e instanceof SyntaxError ? 'Malformed diagram JSON' : 'Invalid diagram data or connections',
    );
  }
}

export function importLegacyDiagram(content) {
  return checked(content).graph;
}
export function inspectLegacyDiagram(content) {
  try {
    return { supported: true, graph: importLegacyDiagram(content) };
  } catch ({ code, path, message }) {
    return { supported: false, code, path, reason: message };
  }
}

export function exportLegacyDiagram(original, graph) {
  const base = checked(original);
  requireValue(
    record(graph) && Array.isArray(graph.edges),
    'invalid',
    '$',
    'Expected the complete edited diagram',
  );
  const next = importLegacyDiagram(graph);
  // Never replace a failed load with an empty graph. A no-op keeps even JSON whitespace.
  if (JSON.stringify(base.graph) === JSON.stringify(next)) {
    return typeof original === 'string'
      ? original
      : record(original)
        ? structuredClone(base.raw)
        : JSON.stringify(next);
  }
  if (!Object.hasOwn(base.raw, 'edges') && !next.edges.length) delete next.edges;
  return record(original) ? next : JSON.stringify(next);
}
