import { createPortal, flushSync } from 'react-dom';
import {
  useState,
  useId,
  useLayoutEffect,
  useRef,
  useMemo,
  useImperativeHandle,
  useEffect,
  useCallback,
  createContext,
  useContext,
} from 'react';
import { useViewport } from './viewport.js';
import { useGestures } from './gestures.js';
import { anchors, bounds, wire } from './geometry.js';
import {
  FiPlay,
  FiMessageSquare,
  FiGitBranch,
  FiZap,
  FiFlag,
  FiLock,
  FiImage,
  FiCornerUpRight,
  FiShuffle,
  FiDisc,
  FiPlus,
  FiMaximize,
  FiTrash2,
  FiEdit3,
  FiX,
  FiChevronDown,
} from 'react-icons/fi';
import {
  readGraph,
  remove,
  newId,
  node,
  absolute,
  containers,
  branchLabel,
  splitConnection,
  insertWaypoint,
} from './core.js';
import { story, shapes, symbolOf, displayName, storySymbols } from './extensions.js';
import { layout, size } from './layout.js';
import { makeRouter, lanes, labelPoint } from './routing.js';
import { importLegacyDiagram, legacyNodeTypes } from './legacy.js';
import { legacySize, legacyAppearance, legacyConnection } from './legacyView.js';
import { artworkSize, renderArtwork, standaloneSvg } from './artwork.js';
import './themes.scss';
const Context = createContext(null);
const icons = {
  entry: FiPlay,
  scene: FiImage,
  dialogue: FiMessageSquare,
  choice: FiGitBranch,
  condition: FiShuffle,
  action: FiZap,
  ending: FiFlag,
  jump: FiCornerUpRight,
  call: FiGitBranch,
};
const empty = {};
const byId = (table, id) => (Object.hasOwn(table, id) ? table[id] : undefined);
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const color = (v) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
const styleOf = (s) => ({
  width: Number.isFinite(s?.width) ? s.width : undefined,
  height: Number.isFinite(s?.height) ? s.height : undefined,
});
// SVG coordinates and port offsets share the same 100 x 100 space.
export function ShapeGlyph({ type, preview = false, dashed = false, outline, radius }) {
  const { path, lines, tone } = symbolOf(type);
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={preview ? { '--tone': tone } : outline}
      className={preview ? 'qf-glyph glyph-' + type : 'qf-outline'}
    >
      {radius != null ? (
        <rect
          x="1"
          y="1"
          width="98"
          height="98"
          rx={parseFloat(radius)}
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <path
          d={path}
          vectorEffect="non-scaling-stroke"
          strokeDasharray={dashed ? '6 4' : undefined}
        />
      )}
      {lines && <path d={lines} style={{ fill: 'none' }} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

function Card({ id, data: d, selected, isConnectable, armed }) {
  const {
    locked,
    update,
    editing,
    setEditing,
    scopedKeys,
    legacy,
    beginLabel,
    finishLabel,
    rename,
  } = useContext(Context);
  const type = d.kind,
    Icon = byId(icons, type) ?? FiDisc,
    isStory = story.includes(type),
    classic = d.classic && !containers.includes(type) && type !== 'text',
    shape = Object.hasOwn(storySymbols, type) ? storySymbols[type] : type,
    symbol = symbolOf(type);
  const handles = d.handles;
  const editable = !locked && !d.locked;
  const typing = editing === id && editable;
  const cancelled = useRef(false);
  const appearance = legacy ? legacyAppearance(d.legacyStyle) : null;
  const style = {
    '--tone': color(d.color) ?? (classic ? symbol.tone : undefined),
    '--inset': symbol.inset + '%',
    '--paper': color(d.fill),
    color:
      color(d.fill) && /^#[0-9a-f]{6}$/i.test(d.fill)
        ? [1, 3, 5].reduce(
            (v, k, i) => v + parseInt(d.fill.slice(k, k + 2), 16) * [0.299, 0.587, 0.114][i],
            0,
          ) > 145
          ? '#171927'
          : 'white'
        : undefined,
    fontSize: Number.isFinite(d.fontSize) ? d.fontSize : undefined,
    borderStyle: d.dashed ? 'dashed' : undefined,
    ...(legacy && ['note', 'group'].includes(type) && d.legacyStyle ? appearance.group : {}),
  };
  return (
    <div
      style={style}
      className={
        'qf-card qf-' +
        type +
        (classic ? ' qf-symbol symbol-' + shape : isStory ? ' is-story' : '') +
        (selected ? ' is-selected' : '') +
        (d.current ? ' is-current' : '') +
        (d.coverage ? ' qf-' + d.coverage : '') +
        (d.visited ? ' is-visited' : '')
      }
      onDoubleClick={() => editable && rename(id)}
    >
      <Grips
        isVisible={selected && editable && d.folded == null}
        minWidth={
          legacy
            ? type === 'group'
              ? 120
              : type === 'decision'
                ? 80
                : 60
            : shape === 'junction'
              ? 16
              : shape === 'connector'
                ? 44
                : 80
        }
        minHeight={
          legacy ? (['group', 'decision'].includes(type) ? 80 : 30) : shape === 'junction' ? 16 : 44
        }
        keepAspectRatio={
          (legacy && type === 'decision') || ['circle', 'connector', 'junction'].includes(shape)
        }
      />
      {classic && !(legacy && type === 'note') && (
        <ShapeGlyph
          type={type}
          dashed={d.dashed}
          outline={appearance?.outline}
          radius={legacy && type === 'process' ? (d.legacyStyle?.borderRadius ?? 4) : undefined}
        />
      )}
      {isStory && (
        <div className="qf-kind">
          <Icon />
          {type}
          {d.breakpoint && <i />}
        </div>
      )}
      {d.coverage && <small className="qf-badge">{d.coverage}</small>}
      {d.folded != null && <small>{d.folded} external connections</small>}
      {d.locked && <FiLock className="qf-lock" />}
      {typing && (
        <textarea
          className="nodrag nowheel"
          autoFocus
          aria-label={str(d.label) || type}
          {...(scopedKeys
            ? { defaultValue: str(d.label) }
            : { value: str(d.label), onChange: (e) => update(id, e.target.value) })}
          onFocus={(e) => {
            cancelled.current = false;
            if (scopedKeys) beginLabel(id, e.currentTarget);
          }}
          onBlur={(e) => {
            if (scopedKeys && !finishLabel(e.currentTarget, cancelled.current)) {
              const input = e.currentTarget;
              requestAnimationFrame(() => input.isConnected && input.focus());
              return;
            }
            setEditing(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
              e.preventDefault();
              cancelled.current = e.key === 'Escape';
              const node = e.currentTarget.closest('.qf-canvas__node');
              e.currentTarget.blur();
              node?.focus();
            }
          }}
        />
      )}
      <strong hidden={typing} style={appearance?.text} title={str(d.label) || type}>
        {legacy ? str(d.label) : str(d.label) || type}
      </strong>
      {isStory && !classic && d.speaker && <small>{str(d.speaker)}</small>}
      {handles.map((p) => {
        const enabled = isConnectable && editable;
        const picked = armed?.nodeId === id && armed.id === p.id;
        return (
          <span
            key={p.id}
            role={enabled ? 'button' : undefined}
            tabIndex={enabled ? 0 : undefined}
            aria-hidden={!enabled}
            aria-label={p.side + ' port' + (p.id === p.side ? '' : ' ' + p.id)}
            aria-pressed={enabled ? picked : undefined}
            data-nodeid={id}
            data-handleid={p.id}
            className={
              'qf-canvas__handle qf-canvas__handle-' +
              p.side +
              (p.direction === 'in' ? ' target' : ' source') +
              (enabled ? ' connectable' : '') +
              (picked ? ' valid' : '')
            }
            style={{ left: p.x * 100 + '%', top: p.y * 100 + '%' }}
          />
        );
      })}
    </div>
  );
}
// The six-type format stores separate SVG text and background paint.
function NativeLabel({ edge, x, y }) {
  const { label, labelStyle, labelBgStyle, labelBgPadding, labelBgBorderRadius } = edge;
  const text = useRef(null);
  const [box, setBox] = useState(null);
  const [dx, dy] = labelBgPadding ?? [6, 3];
  useLayoutEffect(() => {
    const { x, y, width, height } = text.current.getBBox();
    setBox({
      x: x - dx,
      y: y - dy,
      width: Math.max(0, width + 2 * dx),
      height: Math.max(0, height + 2 * dy),
    });
  }, [label, labelStyle, dx, dy]);
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} className="qf-wire-caption">
      {box && edge.labelShowBg !== false && (
        <rect {...box} rx={Math.max(0, labelBgBorderRadius ?? 8)} style={labelBgStyle} />
      )}
      <text ref={text} textAnchor="middle" dominantBaseline="central" style={labelStyle}>
        {label}
      </text>
    </g>
  );
}
function Connector(props) {
  const {
    id,
    markerStart,
    markerEnd,
    style,
    label,
    data,
    selected,
    sourceX: x,
    sourceY: y,
    targetX: tx,
    targetY: ty,
  } = props;
  const { router, locked, legacy, point, movePoint } = useContext(Context);
  const [pending, setPending] = useState(null);
  const manual = (data.points ?? []).map((p, i) => (pending?.i === i ? pending.p : p));
  let [path, lx, ly] = wire(props.sourcePort, props.targetPort, data.route ?? props.type);
  const points = manual.length
    ? [{ x, y }, ...manual, { x: tx, y: ty }]
    : data.route === 'avoid' || props.source === props.target
      ? router(id, { x, y }, { x: tx, y: ty }, data.lane, {
          from: props.sourcePosition,
          to: props.targetPosition,
          self: props.source === props.target,
        })
      : null;
  if (points) {
    path = points.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' ');
    const mid = labelPoint(points);
    lx = mid.x;
    ly = mid.y;
  }
  const replace = (i, p) =>
    movePoint(id, p ? manual.map((v, j) => (j === i ? p : v)) : manual.filter((_, j) => i !== j));
  return (
    <>
      {selected && !locked && !legacy && !data.projected && (
        <WireOverlay>
          {manual.map((p, i) => (
            <button
              type="button"
              className="qf-point nodrag nopan"
              key={i}
              aria-label={'Waypoint ' + (i + 1)}
              title="Drag to move · Delete to remove"
              style={{ transform: 'translate(-50%,-50%) translate(' + p.x + 'px,' + p.y + 'px)' }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) setPending({ i, p: point(e) });
              }}
              onPointerUp={(e) => {
                if (pending) {
                  replace(i, point(e));
                  setPending(null);
                }
              }}
              onPointerCancel={() => setPending(null)}
              onDoubleClick={() => replace(i, null)}
              onKeyDown={(e) => {
                e.stopPropagation();
                const d = e.shiftKey ? 10 : 1;
                if (e.key === 'Delete' || e.key === 'Backspace') replace(i, null);
                if (e.key.startsWith('Arrow')) {
                  e.preventDefault();
                  replace(i, {
                    x: p.x + d * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')),
                    y: p.y + d * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')),
                  });
                }
              }}
            />
          ))}
          <button
            type="button"
            className="qf-point qf-insert nodrag nopan"
            aria-label="Insert waypoint"
            style={{
              transform: 'translate(-50%,-50%) translate(' + lx + 'px,' + (ly - 22) + 'px)',
            }}
            onClick={() => {
              const next = manual.slice();
              const line = [{ x, y }, ...manual, { x: tx, y: ty }];
              const j = line.findIndex(
                (a, k) =>
                  k < line.length - 1 &&
                  (a.x + line[k + 1].x) / 2 === lx &&
                  (a.y + line[k + 1].y) / 2 === ly,
              );
              next.splice(Math.max(0, j), 0, { x: lx, y: ly });
              movePoint(id, next);
            }}
          >
            +
          </button>
        </WireOverlay>
      )}
      <path
        className="qf-canvas__edge-path"
        d={path}
        markerStart={markerStart}
        markerEnd={markerEnd}
        style={{ ...style, strokeWidth: selected ? 2.8 : (style?.strokeWidth ?? 1.6) }}
      />
      <path
        className="qf-canvas__edge-interaction"
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={18}
      />
      {data.showDots &&
        manual.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="5" fill={style.stroke} pointerEvents="none" />
        ))}
      {label &&
        (legacy ? (
          <NativeLabel edge={props} x={lx} y={ly} />
        ) : (
          <WireOverlay>
            <span
              className={'qf-edge-label' + (selected ? ' picked' : '')}
              style={{ transform: 'translate(-50%,-50%) translate(' + lx + 'px,' + ly + 'px)' }}
            >
              {label}
            </span>
          </WireOverlay>
        ))}
    </>
  );
}
const pickNodes = (nodes) => nodes.map((n) => n.id);
function byHierarchy(nodes) {
  const lookup = new Map(nodes.map((n) => [n.id, n])),
    seen = new Set(),
    out = [];
  function add(n) {
    if (!n || seen.has(n.id)) return;
    seen.add(n.id);
    if (n.parentId) add(lookup.get(n.parentId));
    out.push(n);
  }
  nodes.forEach(add);
  return out;
}
export function QuillenFlow({
  ref,
  initial,
  value,
  onChange,
  readOnly = false,
  types = empty,
  extensions,
  palette: customPalette,
  presentation = 'auto',
  labels = empty,
  style,
  bare = false,
  embedded = false,
  legacy = false,
  attribution = true,
  dark = false,
  selection,
  onSelection,
  active,
  visited = [],
  breakpoints = [],
  grid = true,
  overview = true,
  onError,
  onConnectEdge,
  onViewChange,
  defaultViewport,
  defaultRoute,
  guides = embedded,
  scopedKeys = false,
  collapsed = [],
  coverage,
}) {
  const [lines, setLines] = useState([]);
  const controlled = useMemo(
    () => (value ? (legacy ? importLegacyDiagram(value) : readGraph(value)) : undefined),
    [legacy, value],
  );
  const [local, setLocal] = useState(
    () => controlled ?? (legacy ? importLegacyDiagram(initial) : readGraph(initial)),
  );
  const graph = controlled ?? local,
    locked = readOnly || !onChange;
  const isStory = graph.kind === 'scenario' || !!graph.scenario;
  const classic = presentation === 'flowchart' || (presentation === 'auto' && !isStory);
  const palette = legacy
    ? (customPalette ?? legacyNodeTypes).filter((type) => legacyNodeTypes.includes(type))
    : (customPalette ?? (isStory ? story : shapes));
  const [popup, setPopup] = useState(null);
  const [picker, setPicker] = useState(false);
  const formatting = picker === 'format';
  useEffect(() => {
    if (!popup && !picker) return;
    const dismiss = (e) => {
      if (e.type === 'keydown' ? e.key !== 'Escape' : e.target.closest?.('.qf-pop, .qf-tools'))
        return;
      setPopup(null);
      setPicker(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [popup, picker]);
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState(null),
    [notice, setNotice] = useState(''),
    [own, setOwn] = useState({ nodes: [], edges: [] });
  const selected = selection ?? own,
    view = useRef(),
    root = useRef();
  const [sizing, setSizing] = useState({}),
    [drag, setDrag] = useState({}),
    [dimensions, setDimensions] = useState({}),
    [zoom, setZoom] = useState(1);
  const live = useRef(graph);
  // A lifecycle flush can precede the pointer-up event by a full frame.
  const gesture = useRef(new Map());
  // A buffer flush must not blur, remount or write to the IME's live textarea.
  const labelDraft = useRef(null);
  function rename(id) {
    if (locked || id === editing || !live.current.nodes.some((n) => n.id === id && !n.data?.locked))
      return;
    if (labelDraft.current) {
      if (!finishLabel(labelDraft.current.input, false)) return;
    }
    setEditing(id);
  }
  function beginLabel(id, input) {
    if (labelDraft.current?.input === input) return;
    const node = live.current.nodes.find((n) => n.id === id);
    if (node) labelDraft.current = { id, input, original: node };
  }
  function finishLabel(input, cancel) {
    if (labelDraft.current?.input !== input) return true;
    try {
      flushDraft(cancel);
    } catch {
      return false;
    }
    labelDraft.current = null;
    return true;
  }
  function flushDraft(cancel = false) {
    const g = live.current;
    const draft = labelDraft.current;
    const active = draft?.input.isConnected && !locked ? draft : null;
    if (!gesture.current.size && !active) return g;
    let changed = false;
    const nodes = g.nodes.map((n) => {
      const patch = gesture.current.get(n.id);
      if (patch) {
        changed = true;
        n = {
          ...n,
          ...patch,
          ...(patch.width
            ? { style: { ...n.style, width: patch.width, height: patch.height } }
            : {}),
        };
      }
      if (n.id !== active?.id || n.data?.locked) return n;
      const label = cancel ? active.original.data?.label : active.input.value;
      if (cancel ? n.data?.label === label : str(n.data?.label) === label) return n;
      changed = true;
      const data = { ...n.data, label };
      if (label === undefined) delete data.label;
      const result = { ...n, data };
      if (cancel && !Object.keys(data).length && active.original.data == null) {
        if (Object.hasOwn(active.original, 'data')) result.data = active.original.data;
        else delete result.data;
      }
      return result;
    });
    if (changed && !commit({ ...g, nodes })) throw Error('Could not commit diagram draft');
    gesture.current.clear();
    return live.current;
  }
  live.current = graph;
  useEffect(() => {
    // A read-only preview must not reopen an old input on its next edit.
    if (editing && (locked || !graph.nodes.some((n) => n.id === editing && !n.data?.locked))) {
      labelDraft.current = null;
      setEditing(null);
    }
  }, [editing, locked, graph.nodes]);
  // Keep restored or hand-positioned views through minor layout changes.
  const followWidth = useRef(!defaultViewport);
  function manualView() {
    followWidth.current = false;
  }
  function fitDiagram() {
    followWidth.current = true;
    return view.current.fitView({ padding: 0.15, maxZoom: 1.15 });
  }
  useEffect(() => {
    const el = root.current;
    if (typeof ResizeObserver === 'undefined') return;
    let fittedWidth = el.clientWidth,
      frame = 0;
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth;
      cancelAnimationFrame(frame);
      if (!w || w === fittedWidth) return;
      frame = requestAnimationFrame(() => {
        const api = view.current;
        if (!api) return;
        // Measure from the last fit so a gradual desktop-to-phone transition
        // also resumes automatic framing after the original 100px threshold.
        if (!followWidth.current && Math.abs(w - fittedWidth) < 100) return;
        fittedWidth = w;
        followWidth.current = true;
        const nodes = api.getNodes();
        if (nodes.length)
          api.fitView({
            nodes:
              nodes.length > 25
                ? nodes.filter((n) => n.selected).length
                  ? nodes.filter((n) => n.selected)
                  : nodes.slice(0, 4)
                : nodes,
            maxZoom: 1.05,
            padding: 0.18,
          });
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  const nodeTypes = useMemo(
    () => ({ card: Card, ...types, ...Object.fromEntries(extensions?.nodes ?? []) }),
    [types, extensions],
  );
  const edgeTypes = useMemo(
    () => ({ connector: Connector, ...Object.fromEntries(extensions?.edges ?? []) }),
    [extensions],
  );
  const select = useCallback(
    (s) => {
      setOwn(s);
      onSelection?.(s);
    },
    [onSelection],
  );
  function commit(candidate) {
    if (locked) return false;
    try {
      const next = legacy ? importLegacyDiagram(candidate) : readGraph(candidate);
      if (onChange(next) === false) throw Error(labels.failed ?? 'Edit could not be applied');
      live.current = next;
      if (!value) setLocal(next);
      setNotice('');
      return true;
    } catch (e) {
      if (onError) onError(e);
      else setNotice(e.message);
      return false;
    }
  }
  function update(id, label) {
    const g = live.current;
    commit({
      ...g,
      nodes: g.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, label } } : n)),
    });
  }
  const routeCache = useRef(new Map());
  const parallel = useMemo(() => lanes(graph.edges), [graph.edges]);
  const folded = useMemo(() => {
    const parents = new Map(graph.nodes.map((n) => [n.id, n.parentId])),
      hidden = new Map(),
      groups = new Set(collapsed);
    if (groups.size)
      for (const n of graph.nodes)
        for (let k = n.parentId; k; k = parents.get(k)) if (groups.has(k)) hidden.set(n.id, k);
    const counts = new Map();
    for (const e of graph.edges) {
      const a = hidden.get(e.source) ?? e.source,
        b = hidden.get(e.target) ?? e.target;
      if (a !== b)
        for (const k of [a, b]) if (groups.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return { hidden, counts, groups };
  }, [graph.nodes, graph.edges, collapsed]);
  const selectedIds = new Set(selected.nodes),
    selectedEdges = new Set(selected.edges),
    trail = new Set(visited),
    pins = new Set(breakpoints);
  const boxes = useMemo(() => {
    const visible = graph.nodes.map((n) =>
      byId(drag, n.id) ? { ...n, position: byId(drag, n.id) } : n,
    );
    const map = new Map(visible.map((n) => [n.id, n]));
    return visible
      .filter(
        (n) =>
          !folded.hidden.has(n.id) && (!containers.includes(n.type) || folded.groups.has(n.id)),
      )
      .map((n) => ({
        id: n.id,
        ...absolute(n, map),
        ...(folded.groups.has(n.id)
          ? { w: 192, h: 86 }
          : size({ ...n, measured: byId(dimensions, n.id) ?? n.measured })),
      }));
  }, [graph.nodes, drag, dimensions, folded]);
  const router = useMemo(() => makeRouter(boxes, routeCache.current), [boxes]);
  function movePoint(id, points) {
    const g = live.current;
    commit({
      ...g,
      edges: g.edges.map((e) => (e.id === id ? { ...e, data: { ...e.data, points } } : e)),
    });
  }
  function point(e) {
    return view.current.screenToFlowPosition({ x: e.clientX, y: e.clientY });
  }
  const display = useMemo(
    () =>
      byHierarchy(graph.nodes).map((n) => {
        const kind = n.type ?? 'process',
          style = legacy ? legacySize(n) : styleOf(n.style),
          data = n.data ?? {};
        return {
          id: n.id,
          type: Object.hasOwn(nodeTypes, kind) ? kind : 'card',
          parentId: n.parentId,
          hidden: folded.hidden.has(n.id) || (legacy && n.hidden === true),
          ...(legacy ? { selectable: n.selectable, zIndex: n.zIndex } : {}),
          position: byId(drag, n.id) ?? n.position,
          style: { ...style, ...byId(sizing, n.id) },
          width: Number.isFinite(n.width) ? n.width : undefined,
          height: Number.isFinite(n.height) ? n.height : undefined,
          ...(folded.groups.has(n.id)
            ? { width: 192, height: 86, style: { width: 192, height: 86 } }
            : {}),
          measured:
            byId(dimensions, n.id) ??
            (graph.nodes.length > 250
              ? {
                  width: style.width ?? n.width ?? 192,
                  height: style.height ?? n.height ?? 86,
                }
              : undefined),
          draggable: !locked && !data.locked && (!legacy || n.draggable !== false),
          connectable: !locked && !data.locked && (!legacy || n.connectable !== false),
          deletable: !locked && !data.locked && (!legacy || n.deletable !== false),
          ariaLabel: str(data.label) || kind,
          selected: !exporting && selectedIds.has(n.id),
          data: {
            ...data,
            kind,
            legacyStyle: legacy ? n.style : undefined,
            classic: classic || !story.includes(kind),
            handles: anchors(n, classic || !story.includes(kind)),
            visited: trail.has(n.id),
            current: n.id === active,
            breakpoint: pins.has(n.id),
            folded: folded.groups.has(n.id) ? (folded.counts.get(n.id) ?? 0) : null,
            coverage: coverage?.nodes?.[n.id],
          },
        };
      }),
    [
      graph.nodes,
      nodeTypes,
      legacy,
      classic,
      folded,
      drag,
      sizing,
      dimensions,
      locked,
      exporting,
      selected.nodes,
      visited,
      breakpoints,
      active,
      coverage,
    ],
  );
  const nodeNames = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, str(n.data?.label) || n.type])),
    [graph.nodes],
  );
  const fixedPorts = useMemo(
    () =>
      new Set(
        legacy
          ? graph.nodes.filter((n) => n.connectable === false || n.data?.locked).map((n) => n.id)
          : [],
      ),
    [legacy, graph.nodes],
  );
  const drawn = useMemo(
    () =>
      graph.edges.map((e) => {
        const source = folded.hidden.get(e.source) ?? e.source,
          target = folded.hidden.get(e.target) ?? e.target;
        const projected = source !== e.source || target !== e.target;
        return {
          id: e.id,
          source,
          target,
          hidden: projected && source === target,
          ariaLabel: [str(e.label), nodeNames.get(source) + ' to ' + nodeNames.get(target)]
            .filter(Boolean)
            .join(' · '),
          reconnectable:
            !locked &&
            !projected &&
            (!legacy ||
              (e.reconnectable !== false &&
                !fixedPorts.has(e.source) &&
                !fixedPorts.has(e.target))),
          sourceHandle: source === e.source ? e.sourceHandle : null,
          targetHandle: target === e.target ? e.targetHandle : null,
          type: extensions?.edges?.has(e.type) ? e.type : 'connector',
          label: [
            graph.kind === 'scenario' && e.label === 'Continue' ? '' : str(e.label),
            coverage?.edges?.[e.id],
          ]
            .filter(Boolean)
            .join(' · '),
          selected: !exporting && selectedEdges.has(e.id),
          markerStart: e.data?.arrowStart
            ? {
                type: 'arrowclosed',
                orient: 'auto-start-reverse',
                color: color(e.data?.color) ?? (dark ? '#aaaac0' : '#9293a7'),
              }
            : undefined,
          markerEnd:
            e.data?.arrow === false
              ? undefined
              : {
                  type: 'arrowclosed',
                  color: color(e.data?.color) ?? (dark ? '#aaaac0' : '#9293a7'),
                },
          style: {
            stroke: color(e.data?.color) ?? (dark ? '#85849f' : '#a2a3b8'),
            strokeDasharray: e.data?.dotted ? '1 5' : e.data?.dashed ? '6 4' : undefined,
            strokeLinecap: 'round',
          },
          data: {
            ...e.data,
            lane: parallel.get(e.id),
            projected,
            ...(projected ? { points: [], route: 'avoid' } : {}),
          },
          ...(legacy && !projected ? legacyConnection(e) : {}),
        };
      }),
    [
      graph.edges,
      fixedPorts,
      legacy,
      nodeNames,
      graph.kind,
      locked,
      folded,
      extensions,
      coverage,
      selected.edges,
      exporting,
      dark,
      parallel,
    ],
  );
  function move(changes) {
    const posChanges = changes.filter((c) => c.type === 'position' && c.position);
    if (
      !changes.some((c) => c.type === 'dimensions') &&
      posChanges.length &&
      guides &&
      posChanges.length === 1 &&
      posChanges[0].dragging
    ) {
      const moving = posChanges[0],
        item = graph.nodes.find((n) => n.id === moving.id);
      const guide = [],
        base = { ...moving.position };
      if (item && !item.parentId) {
        for (const axis of ['x', 'y']) {
          const other = axis === 'x' ? 'y' : 'x',
            dim = axis === 'x' ? 'width' : 'height';
          // Check for equal gaps between visible siblings on the same row or column.
          const spanKey = axis === 'x' ? 'height' : 'width';
          const breadth = dimensions[item.id]?.[spanKey] ?? 0;
          const extent = dimensions[item.id]?.[dim] ?? 0;
          let before = -Infinity,
            after = Infinity;
          let best = 6,
            match;
          for (const candidate of graph.nodes) {
            if (candidate.parentId || candidate === item) continue;
            const start = candidate.position[axis];
            const end = start + (dimensions[candidate.id]?.[dim] ?? 0);
            const cross = candidate.position[other];
            if (
              cross < base[other] + breadth &&
              cross + (dimensions[candidate.id]?.[spanKey] ?? 0) > base[other]
            ) {
              if (end < base[axis]) before = Math.max(before, end);
              if (start > base[axis] + extent) after = Math.min(after, start);
            }
            for (const ratio of [0, 0.5, 1]) {
              const line =
                candidate.position[axis] + (dimensions[candidate.id]?.[dim] ?? 0) * ratio;
              const delta = line - base[axis] - (dimensions[item.id]?.[dim] ?? 0) * ratio;
              if (Math.abs(delta) < best) {
                best = Math.abs(delta);
                match = { delta, line, at: candidate.position[other] };
              }
            }
          }
          const gap = (after - before - extent) / 2;
          const delta = before + gap - base[axis];
          if (gap > 0 && Math.abs(delta) < best) {
            moving.position = { ...moving.position, [axis]: base[axis] + delta };
            const mid = base[other] + breadth / 2;
            for (const from of [before, after - gap])
              guide.push(
                axis === 'x'
                  ? { left: from, top: mid, width: gap, height: 2 }
                  : { top: from, left: mid, height: gap, width: 2 },
              );
          } else if (match) {
            const from = Math.min(match.at, base[other]),
              span = Math.abs(match.at - base[other]) + 180;
            guide.push(
              axis === 'x'
                ? { left: match.line, top: from, width: 1, height: span }
                : { left: from, top: match.line, height: 1, width: span },
            );
            moving.position = { ...moving.position, [axis]: base[axis] + match.delta };
          }
        }
      }
      setLines(guide);
    } else if (lines.length && posChanges.length) setLines([]);
    const dim = changes.filter((c) => c.type === 'dimensions' && c.dimensions);
    if (dim.some((c) => c.resizing))
      setSizing((prev) => ({
        ...prev,
        ...Object.fromEntries(dim.filter((c) => c.resizing).map((c) => [c.id, c.dimensions])),
      }));
    if (dim.length)
      setDimensions((prev) => ({
        ...prev,
        ...Object.fromEntries(dim.map((c) => [c.id, c.dimensions])),
      }));
    const pos = changes.filter((c) => c.type === 'position' && c.position);
    if (pos.length)
      setDrag((prev) => ({ ...prev, ...Object.fromEntries(pos.map((c) => [c.id, c.position])) }));
    const persist = changes.filter(
      (c) =>
        (c.type === 'position' && c.position && c.dragging === false) ||
        (c.type === 'dimensions' && c.resizing === false),
    );
    if (!locked) {
      for (const c of [...pos, ...dim.filter((c) => c.resizing != null)]) {
        const previous = gesture.current.get(c.id) ?? {};
        gesture.current.set(c.id, {
          ...previous,
          ...(c.position ? { position: c.position } : c.dimensions),
        });
      }
    }
    if (!locked && persist.length) {
      const g = live.current;
      commit({
        ...g,
        nodes: g.nodes.map((n) => {
          const latest = gesture.current.get(n.id);
          if (!latest) return n;
          const resize = dim.find((c) => c.id === n.id && c.resizing === false);
          return {
            ...n,
            position: latest.position ?? n.position,
            ...(resize
              ? { ...resize.dimensions, style: { ...n.style, ...resize.dimensions } }
              : {}),
          };
        }),
      });
      gesture.current.clear();
      setDrag({});
      setSizing({});
    }
  }
  function canConnect(c) {
    return (
      !locked &&
      c &&
      [c.source, c.target].every((id) =>
        live.current.nodes.some(
          (n) => n.id === id && (!legacy || n.connectable !== false) && !n.data?.locked,
        ),
      )
    );
  }
  function connect(c) {
    if (!canConnect(c)) return;
    const g = live.current,
      edge = {
        ...c,
        ...(defaultRoute ? { data: { ...c.data, route: defaultRoute } } : {}),
        id: newId(),
        label: c.label ?? branchLabel(g, c.source),
        ...(legacy ? { markerEnd: { type: 'arrowclosed' } } : {}),
      };
    if (onConnectEdge) onConnectEdge(edge);
    else if (commit({ ...g, edges: [...g.edges, edge] })) select({ nodes: [], edges: [edge.id] });
  }
  function add(type, spot) {
    if (locked || typeof type !== 'string' || (spot && ![spot.x, spot.y].every(Number.isFinite)))
      return;
    const g = live.current,
      pos = spot ?? center();
    if (!spot) {
      const centerX = pos.x,
        centerY = pos.y;
      let found = false;
      for (let r = 0; r <= g.nodes.length && !found; r++) {
        for (let j = -r; j <= r && !found; j++) {
          for (let i = -r; i <= r; i++) {
            if (Math.abs(i) !== r && Math.abs(j) !== r) continue;
            pos.x = centerX + i * 234;
            pos.y = centerY + j * 128;
            if (
              !g.nodes.some(
                (n) =>
                  !n.parentId &&
                  n.position.x < pos.x + 210 &&
                  n.position.x + size(n).w + 10 > pos.x &&
                  n.position.y < pos.y + 98 &&
                  n.position.y + size(n).h + 8 > pos.y,
              )
            ) {
              found = true;
              break;
            }
          }
        }
      }
    }
    if (legacy && !palette.includes(type)) return;
    const n = node(type, pos, labels[type] ?? displayName(type));
    if (commit({ ...g, nodes: g.nodes.concat(n) })) {
      select({ nodes: [n.id], edges: [] });
      if (!spot)
        requestAnimationFrame(() => {
          const api = view.current;
          if (!api) return;
          const p = api.flowToScreenPosition(n.position),
            b = root.current.getBoundingClientRect();
          if (p.x < b.x || p.y < b.y || p.x + 192 > b.right || p.y + 86 > b.bottom)
            api.fitView({ maxZoom: 1, padding: 0.15 });
        });
    }
  }
  function center() {
    const b = root.current.getBoundingClientRect();
    return view.current.screenToFlowPosition({
      x: b.x + b.width / 2 - 85,
      y: b.y + b.height / 2 - 40,
    });
  }
  function focus(id) {
    const n = view.current?.getNode(id);
    const edge = !n && view.current?.getEdge(id);
    if (n || edge)
      view.current.fitView({
        nodes: n
          ? [n]
          : [view.current.getNode(edge.source), view.current.getNode(edge.target)].filter(Boolean),
        maxZoom: 1.1,
        duration:
          live.current.nodes.length > 250 ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 0
            : 180,
      });
    select({ nodes: n ? [id] : [], edges: n ? [] : [id] });
  }
  function clearDraft() {
    gesture.current.clear();
    setDrag({});
    setSizing({});
    setLines([]);
  }
  useImperativeHandle(ref, () => ({
    add,
    focus,
    center,
    select,
    connect,
    flush: () => flushDraft(),
    rename,
    resetZoom: () => {
      manualView();
      return view.current.zoomTo(1);
    },
    zoomIn: () => {
      manualView();
      return view.current.zoomIn();
    },
    zoomOut: () => {
      manualView();
      return view.current.zoomOut();
    },
    fitSelection: () => {
      const nodes = view.current.getNodes().filter((n) => selected.nodes.includes(n.id));
      if (nodes.length) view.current.fitView({ nodes, padding: 0.2, maxZoom: 1.2 });
    },
    fit: fitDiagram,
    exportImage,
  }));
  async function exportImage(format = 'png') {
    if (format !== 'png' && format !== 'svg') throw Error('Choose PNG or SVG');
    const api = view.current;
    const { width, height, pixelRatio, x, y } = artworkSize(
      api.getNodesBounds(api.getNodes()),
      live.current.edges,
      window.devicePixelRatio,
    );
    flushSync(() => setExporting(true));
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { toPng, toSvg } = await import('html-to-image');
      const el = root.current.querySelector('.qf-canvas__viewport');
      const url = await renderArtwork(el, (picture) =>
        (format === 'svg' ? toSvg : toPng)(picture, {
          width,
          height,
          pixelRatio,
          skipFonts: true,
          backgroundColor: getComputedStyle(root.current).backgroundColor,
          style: {
            transform: 'translate(' + (60 - x) + 'px,' + (60 - y) + 'px)',
            width: width + 'px',
            height: height + 'px',
          },
        }),
      );
      if (format === 'svg') return standaloneSvg(url);
      if (!url.startsWith('data:image/png;base64,')) throw Error('Could not render PNG');
      return await (await fetch(url)).blob();
    } finally {
      setExporting(false);
    }
  }
  async function download(format) {
    try {
      const file = await exportImage(format);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = (graph.metadata?.title || 'Diagram') + '.' + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      if (onError) onError(e);
      else setNotice(e.message);
    }
  }
  function openMenu(event, options) {
    if (locked || legacy) return;
    event.preventDefault();
    const mouse = event.changedTouches?.[0] ?? event;
    const rect = root.current.getBoundingClientRect();
    const pos =
      Number.isFinite(mouse.clientX) && Number.isFinite(mouse.clientY) ? point(mouse) : center();
    setPicker(false);
    setPopup({
      ...options,
      pos,
      x: Math.max(6, Math.min((mouse.clientX ?? rect.left) - rect.left, rect.width - 218)),
      y: Math.max(6, Math.min((mouse.clientY ?? rect.top) - rect.top, rect.height - 288)),
    });
  }
  function place(type) {
    const { pos, edge, link } = popup;
    setPopup(null);
    const block = node(type, { ...pos }, labels[type] ?? displayName(type));
    const { w, h } = size(block);
    block.position = { x: pos.x - w / 2, y: pos.y - h / 2 };
    let next;
    if (edge) {
      try {
        next = splitConnection(graph, edge, block);
      } catch (e) {
        if (onError) onError(e);
        else setNotice(e.message);
        return;
      }
    } else {
      next = { ...graph, nodes: [...graph.nodes, block] };
      if (link) {
        const { id, nodeId, position, type: portType } = link;
        const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[position];
        const connection =
          portType === 'target'
            ? { source: block.id, sourceHandle: opposite, target: nodeId, targetHandle: id }
            : { source: nodeId, sourceHandle: id, target: block.id, targetHandle: opposite };
        next.edges = graph.edges.concat({
          ...connection,
          id: newId(),
          label: branchLabel(next, connection.source),
          data: { route: defaultRoute ?? 'orthogonal' },
        });
      }
    }
    if (commit(next)) select({ nodes: [block.id], edges: [] });
  }
  function menuAction(fn) {
    setPopup(null);
    setPicker(false);
    fn();
  }
  const picked = popup?.node && graph.nodes.find((n) => n.id === popup.node);
  const allowSplit = !isStory && popup?.edge && !popup.projected;
  const typesToShow = palette.filter(
    (type) =>
      !(popup?.link || allowSplit) ||
      (!containers.includes(type) &&
        (!isStory ||
          (story.includes(type) &&
            type !== (popup?.link?.type === 'target' ? 'ending' : 'entry')))),
  );
  const editableNodes = embedded
    ? graph.nodes.filter((n) => selectedIds.has(n.id) && !n.data?.locked)
    : [];
  const removableNodes = editableNodes.filter((n) => !legacy || n.deletable !== false);
  const removableEdges =
    embedded && legacy
      ? graph.edges.filter((e) => selectedEdges.has(e.id) && e.deletable !== false).map((e) => e.id)
      : selected.edges;
  function format(patch) {
    const apply = (item) => ({ ...item, data: { ...item.data, ...patch } });
    commit({
      ...graph,
      nodes: graph.nodes.map((n) => (selectedIds.has(n.id) && !n.data?.locked ? apply(n) : n)),
      edges: graph.edges.map((e) => (selectedEdges.has(e.id) ? apply(e) : e)),
    });
  }
  const menu = (popup || picker) && !locked && (
    <div
      role="group"
      aria-label="Canvas actions"
      className="qf-pop"
      style={popup ? { left: popup.x, top: popup.y } : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          menuAction(() => root.current.focus());
        }
      }}
    >
      <div className="qf-pop-title">
        {formatting
          ? 'Format selection'
          : picker
            ? 'Shapes'
            : picked
              ? 'Block'
              : popup.link
                ? 'Connect to new block'
                : popup.edge
                  ? 'Connection'
                  : 'Canvas'}
        <button
          type="button"
          aria-label="Close actions"
          onClick={() => menuAction(() => root.current.focus())}
        >
          <FiX />
        </button>
      </div>
      {formatting && (
        <>
          <div className="qf-inks">
            {['#7654dc', '#2274ba', '#0e8b79', '#c46b25', '#c23761'].map((ink) => (
              <button
                key={ink}
                type="button"
                aria-label={'Accent ' + ink}
                style={{ '--ink': ink }}
                onClick={() => format({ color: ink })}
              />
            ))}
          </div>
          {!!editableNodes.length && (
            <>
              <label>
                Fill{' '}
                <input
                  type="color"
                  value={color(editableNodes[0].data?.fill) || (dark ? '#242632' : '#ffffff')}
                  onChange={(e) => format({ fill: e.target.value })}
                />
              </label>
              {editableNodes.length === 1 && (
                <button type="button" onClick={() => menuAction(() => rename(editableNodes[0].id))}>
                  <FiEdit3 />
                  Rename
                </button>
              )}
            </>
          )}
          <button type="button" onClick={() => format({ dashed: true, dotted: false })}>
            Dashed stroke
          </button>
          <button type="button" onClick={() => format({ dashed: false, dotted: false })}>
            Solid stroke
          </button>
          <button
            type="button"
            disabled={!removableNodes.length && !removableEdges.length}
            onClick={() =>
              menuAction(() => {
                if (
                  commit(
                    remove(
                      graph,
                      removableNodes.map((n) => n.id),
                      removableEdges,
                    ),
                  )
                )
                  select({ nodes: [], edges: [] });
              })
            }
          >
            <FiTrash2 />
            Delete selection
          </button>
        </>
      )}
      {picked && (
        <>
          <button type="button" onClick={() => menuAction(() => focus(picked.id))}>
            <FiMaximize />
            Focus block
          </button>
          {!picked.data?.locked && (
            <button type="button" onClick={() => menuAction(() => rename(picked.id))}>
              <FiEdit3 />
              Rename
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              menuAction(() =>
                commit({
                  ...graph,
                  nodes: graph.nodes.map((n) =>
                    n === picked ? { ...n, data: { ...n.data, locked: !n.data?.locked } } : n,
                  ),
                }),
              )
            }
          >
            <FiLock />
            {picked.data?.locked ? 'Unlock' : 'Lock'}
          </button>
          {!picked.data?.locked && (
            <button
              type="button"
              onClick={() => menuAction(() => commit(remove(graph, [picked.id])))}
            >
              <FiTrash2 />
              Delete block
            </button>
          )}
        </>
      )}
      {popup?.edge && !popup.projected && (
        <>
          <button
            type="button"
            onClick={() =>
              menuAction(() =>
                commit({
                  ...graph,
                  edges: graph.edges.map((e) =>
                    e.id !== popup.edge
                      ? e
                      : {
                          ...e,
                          data: {
                            ...e.data,
                            showDots: true,
                            points: insertWaypoint(graph, e, popup.pos),
                          },
                        },
                  ),
                }),
              )
            }
          >
            <FiDisc />
            Add routing dot
          </button>
          <button
            type="button"
            onClick={() => menuAction(() => commit(remove(graph, [], [popup.edge])))}
          >
            <FiTrash2 />
            Delete connection
          </button>
          {allowSplit && <small>Insert on connection</small>}
        </>
      )}
      {popup && !picked && !popup.edge && !popup.link && (
        <button type="button" onClick={() => menuAction(fitDiagram)}>
          <FiMaximize />
          Fit diagram
        </button>
      )}
      {!formatting &&
        !picked &&
        (!popup?.edge || allowSplit) &&
        typesToShow.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => (picker ? menuAction(() => add(type)) : place(type))}
          >
            <ShapeGlyph type={type} preview />
            {labels[type] ?? displayName(type)}
          </button>
        ))}
    </div>
  );
  return (
    <Context.Provider
      value={{
        scopedKeys: scopedKeys || legacy,
        legacy,
        beginLabel,
        finishLabel,
        rename,
        locked,
        editing,
        setEditing,
        update,
        router,
        point,
        movePoint,
      }}
    >
      <div
        ref={root}
        tabIndex={-1}
        style={style}
        className={'qf-canvas ' + (dark ? 'qf-dark ' : '') + (legacy ? 'qf-legacy' : '')}
      >
        {!bare && !locked && (
          <div className="qf-tools">
            {!embedded &&
              palette.slice(0, 3).map((t) => (
                <button type="button" key={t} onClick={() => add(t)}>
                  <ShapeGlyph type={t} preview />
                  {labels[t] ?? t}
                </button>
              ))}
            {(embedded || palette.length > 3) && (
              <button
                type="button"
                aria-expanded={picker === true}
                onClick={() => {
                  setPopup(null);
                  setPicker(picker !== true);
                }}
              >
                <FiPlus />
                Shapes
                <FiChevronDown />
              </button>
            )}
            {embedded && (
              <button
                type="button"
                aria-expanded={formatting}
                disabled={!editableNodes.length && !selected.edges.length}
                onClick={() => {
                  setPopup(null);
                  setPicker(formatting ? false : 'format');
                }}
              >
                Format
              </button>
            )}
            {extensions?.commands?.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => commit(c.run(structuredClone(graph), selected))}
              >
                {c.label}
              </button>
            ))}
            <button type="button" onClick={() => commit(layout(graph))}>
              {labels.layout ?? 'Arrange'}
            </button>
            {embedded &&
              ['png', 'svg'].map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={exporting || !graph.nodes.length}
                  onClick={() => menuAction(() => download(type))}
                >
                  {type.toUpperCase()}
                </button>
              ))}
            {attribution !== false && (
              <small style={{ marginInlineStart: 'auto', alignSelf: 'center', padding: '0 8px' }}>
                {typeof attribution === 'string' &&
                /^https:\/\//i.test(attribution) &&
                URL.canParse(attribution) ? (
                  <a
                    href={attribution}
                    rel="noopener noreferrer nofollow"
                    target="_blank"
                    style={{ color: 'inherit' }}
                  >
                    QuillenFlow by Quillen Labs
                  </a>
                ) : (
                  'QuillenFlow by Quillen Labs'
                )}
              </small>
            )}
          </div>
        )}
        {menu}
        {notice && <div role="alert">{notice}</div>}
        <Canvas
          ref={view}
          virtual={!exporting && display.length > 250}
          nodes={display}
          edges={drawn}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          grid={grid}
          guides={guides ? lines : []}
          overview={overview}
          defaultViewport={defaultViewport}
          manual={manualView}
          onFit={fitDiagram}
          onViewChange={(v) => {
            setZoom(v.zoom);
            onViewChange?.(v);
          }}
          snap={grid}
          locked={locked}
          select={select}
          change={move}
          clearDraft={clearDraft}
          rename={legacy && !locked && !editing ? rename : null}
          menu={openMenu}
          editEdge={(ev, edge) => {
            if (!locked && !legacy && edge && !edge.data.projected)
              movePoint(edge.id, insertWaypoint(graph, edge, point(ev)));
          }}
          dropLink={(e, link) => {
            if (onConnectEdge) return;
            const el = document.elementFromPoint(e.clientX, e.clientY);
            if (
              el?.closest('.qf-canvas__pane') &&
              root.current.contains(el) &&
              !el.closest('.qf-canvas__node,.qf-canvas__edge')
            )
              openMenu(e, { link });
          }}
          connect={connect}
          reconnect={(old, c) => {
            const current = live.current;
            const edge = current.edges.find((e) => e.id === old.id);
            if (
              !edge ||
              !canConnect(c) ||
              !canConnect(edge) ||
              (legacy && edge.reconnectable === false)
            )
              return;
            commit({
              ...current,
              edges: current.edges.map((e) => (e.id === old.id ? { ...e, ...c } : e)),
            });
          }}
          remove={
            scopedKeys || locked || editing
              ? null
              : ({ nodes, edges }) => {
                  if (!nodes.length && !edges.length) return;
                  if (!locked && commit(remove(live.current, pickNodes(nodes), pickNodes(edges))))
                    select({ nodes: [], edges: [] });
                }
          }
          onDragOver={(e) => {
            if (!locked) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const type = e.dataTransfer.getData('application/qflow');
            if (!locked && palette.includes(type))
              add(type, view.current.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
          }}
        />
        {!bare && <output className="qf-scale">{Math.round(zoom * 100)}%</output>}
      </div>
    </Context.Provider>
  );
}
export default QuillenFlow;

// Native surface. Use the same canvas hooks in host styles, tests and image export.
const Overlay = createContext(null);
function WireOverlay({ children }) {
  const layer = useContext(Overlay);
  return layer ? createPortal(children, layer) : null;
}

function Grips({ isVisible, minWidth, minHeight, keepAspectRatio }) {
  if (!isVisible) return null;
  return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((grip) => {
    const x = grip.includes('w') ? 0 : grip.includes('e') ? 100 : 50;
    const y = grip.includes('n') ? 0 : grip.includes('s') ? 100 : 50;
    const sides = [
      y === 0 ? 'top' : y === 100 ? 'bottom' : '',
      x === 0 ? 'left' : x === 100 ? 'right' : '',
    ];
    return (
      <span
        key={grip}
        aria-hidden="true"
        className={
          'qf-canvas__resize-control ' + (grip.length === 2 ? 'handle ' : 'line ') + sides.join(' ')
        }
        data-grip={grip}
        data-aspect={!!keepAspectRatio}
        data-min-width={minWidth}
        data-min-height={minHeight}
        style={{ left: x + '%', top: y + '%', cursor: grip + '-resize' }}
      />
    );
  });
}

function Arrow({ id, spec, stroke }) {
  if (!spec) return null;
  const color = spec.color ?? stroke ?? 'var(--qf-muted)';
  return (
    <marker
      id={id}
      viewBox="0 0 12 12"
      refX="10"
      refY="6"
      markerWidth={spec.width ?? 7}
      markerHeight={spec.height ?? 7}
      markerUnits={spec.markerUnits ?? 'strokeWidth'}
      orient={spec.orient ?? 'auto'}
    >
      <path
        d="M2 1 L10 6 L2 11"
        fill={spec.type === 'arrow' ? 'none' : color}
        stroke={color}
        strokeLinejoin="round"
        strokeWidth={spec.strokeWidth ?? 1.4}
      />
    </marker>
  );
}

function Link({ edge, renderers, prefix }) {
  const a = edge.sourcePort,
    b = edge.targetPort;
  const Component = Object.hasOwn(renderers, edge.type)
    ? renderers[edge.type]
    : renderers.connector;
  const url = (spec, suffix) => (spec ? 'url(#' + prefix + suffix + ')' : undefined);
  return (
    <svg className="qf-wire" style={{ zIndex: edge.zIndex }} overflow="visible">
      <defs>
        <Arrow id={prefix + 'a'} spec={edge.markerStart} stroke={edge.style.stroke} />
        <Arrow id={prefix + 'b'} spec={edge.markerEnd} stroke={edge.style.stroke} />
      </defs>
      <g
        className={
          'qf-canvas__edge' +
          (edge.selected ? ' selected' : '') +
          (edge.animated ? ' animated' : '')
        }
        tabIndex={0}
        role="group"
        aria-label={edge.ariaLabel}
        data-id={edge.id}
      >
        <Component
          {...edge}
          markerStart={url(edge.markerStart, 'a')}
          markerEnd={url(edge.markerEnd, 'b')}
          sourceX={a.x}
          sourceY={a.y}
          targetX={b.x}
          targetY={b.y}
          sourcePosition={a.side}
          targetPosition={b.side}
          sourceHandleId={edge.sourceHandle}
          targetHandleId={edge.targetHandle}
        />
        {edge.reconnectable &&
          edge.selected &&
          ['source', 'target'].map((end) => {
            const p = edge[end + 'Port'];
            const dx = (p.side === 'right') - (p.side === 'left');
            const dy = (p.side === 'bottom') - (p.side === 'top');
            return (
              <circle
                key={end}
                className={'qf-canvas__edgeupdater qf-canvas__edgeupdater-' + end}
                data-end={end}
                cx={p.x + dx * 14}
                cy={p.y + dy * 14}
                r={6}
              />
            );
          })}
      </g>
    </svg>
  );
}

function MapView({ boxes, viewport, center, zoom }) {
  const b = bounds([...boxes.values(), viewport]);
  const follow = (e) => {
    const svg = e.currentTarget,
      matrix = svg.getScreenCTM();
    if (matrix) center(new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()));
  };
  return (
    <div className="qf-canvas__minimap">
      <svg
        viewBox={[b.x - 12, b.y - 12, b.width + 24, b.height + 24].join(' ')}
        role="img"
        aria-label="Diagram overview"
        onWheel={(e) => zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          follow(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) follow(e);
        }}
      >
        {Array.from(
          boxes.values(),
          (v) =>
            !v.hidden && (
              <rect
                key={v.node.id}
                x={v.x}
                y={v.y}
                width={v.width}
                height={v.height}
                rx="6"
                fill={v.node.selected ? 'var(--qf-hot)' : 'var(--qf-muted)'}
              />
            ),
        )}
        <rect
          {...viewport}
          fill="var(--qf-hot)"
          fillOpacity=".14"
          stroke="var(--qf-hot)"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function Navigation({ zoom, fit }) {
  return (
    <div className="qf-canvas__controls" role="group" aria-label="Diagram navigation">
      {[
        ['zoomin', 'Zoom in', 'M4 10H16 M10 4V16', () => zoom(1.25)],
        ['zoomout', 'Zoom out', 'M4 10H16', () => zoom(0.8)],
        ['fitview', 'Fit view', 'M3 8V3H8 M12 3H17V8 M17 12V17H12 M8 17H3V12', fit],
      ].map(([key, title, path, action]) => (
        <button
          key={key}
          type="button"
          aria-label={title}
          title={title}
          className={'qf-canvas__controls-button qf-canvas__controls-' + key}
          onClick={action}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ))}
    </div>
  );
}

function Canvas({
  ref,
  nodes,
  edges,
  nodeTypes,
  edgeTypes,
  grid,
  overview,
  defaultViewport,
  onViewChange,
  manual,
  onFit,
  guides,
  virtual,
  menu,
  editEdge,
  onDragOver,
  onDrop,
  ...actions
}) {
  const pane = useRef(null);
  const id = 'qf' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [layer, setLayer] = useState(null);
  const {
    size,
    view,
    boxes,
    links,
    x,
    y,
    zoom,
    viewport,
    update,
    toWorld,
    zoomAt,
    scaleBy,
    fitView,
  } = useViewport(ref, pane, nodes, edges, defaultViewport, onViewChange, manual, actions.change);
  const { events, preview, armed, message } = useGestures({
    ...actions,
    pane,
    boxes,
    links,
    view,
    manual,
    update,
    zoomAt,
    toWorld,
  });
  const visible = (b) =>
    !virtual ||
    (b.x + b.width >= viewport.x - 100 &&
      b.y + b.height >= viewport.y - 100 &&
      b.x <= viewport.x + viewport.width + 100 &&
      b.y <= viewport.y + viewport.height + 100);
  const step = 20 * zoom * Math.max(1, Math.ceil(5 / (20 * zoom)));
  function reveal(e) {
    if (e.target.closest('textarea,input,button') || !e.target.matches(':focus-visible')) return;
    const b = boxes.get(e.currentTarget.dataset.id);
    if (
      b &&
      (b.x < viewport.x ||
        b.y < viewport.y ||
        b.x + b.width > viewport.x + viewport.width ||
        b.y + b.height > viewport.y + viewport.height)
    )
      fitView({ nodes: [b.node] });
  }
  return (
    <div className="qf-surface" onDragOver={onDragOver} onDrop={onDrop}>
      <div
        ref={pane}
        className="qf-canvas__pane"
        tabIndex={0}
        role="group"
        aria-label="Diagram canvas"
        aria-describedby={id + 'help'}
        {...events}
        style={
          grid
            ? {
                backgroundSize: step + 'px ' + step + 'px',
                backgroundPosition: x - step / 2 + 'px ' + (y - step / 2) + 'px',
              }
            : undefined
        }
        data-grid={grid}
        onContextMenu={(e) => {
          const n = e.target.closest('.qf-canvas__node'),
            edge = e.target.closest('.qf-canvas__edge');
          if (e.target.closest('textarea,input,button')) return;
          menu(
            e,
            n
              ? { node: n.dataset.id }
              : edge
                ? { edge: edge.dataset.id, projected: links.get(edge.dataset.id)?.data.projected }
                : {},
          );
        }}
        onDoubleClick={(e) => {
          if (e.target.closest('textarea,button,.nodrag,[data-grip],[data-handleid]')) return;
          const edge = e.target.closest('.qf-canvas__edge');
          if (edge) return editEdge(e, links.get(edge.dataset.id));
          if (!actions.locked && e.target.closest('.qf-canvas__node')) return;
          manual();
          zoomAt(view.current.zoom * (e.shiftKey ? 0.5 : 2), { x: e.clientX, y: e.clientY });
        }}
      >
        <div
          className="qf-canvas__viewport"
          style={{ transform: 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')' }}
        >
          <div className="qf-canvas__edges">
            <Overlay.Provider value={layer}>
              {Array.from(links.values(), (edge, i) => {
                if (
                  virtual &&
                  !visible(
                    bounds(
                      [edge.sourcePort, edge.targetPort, ...(edge.data.points ?? [])].map((p) => ({
                        ...p,
                        width: 0,
                        height: 0,
                      })),
                    ),
                  )
                )
                  return null;
                return (
                  <Link key={edge.id} edge={edge} renderers={edgeTypes} prefix={id + 'm' + i} />
                );
              })}
            </Overlay.Provider>
          </div>
          {Array.from(boxes.values(), (b) => {
            const n = b.node,
              Node = nodeTypes[n.type];
            if (b.hidden || (!visible(b) && !n.selected)) return null;
            return (
              <div
                key={n.id}
                data-id={n.id}
                role="group"
                tabIndex={0}
                aria-label={n.ariaLabel}
                aria-describedby={id + 'help'}
                onFocus={reveal}
                className={
                  'qf-canvas__node qf-canvas__node-' +
                  n.type +
                  (n.draggable ? ' draggable' : '') +
                  (n.selected ? ' selected' : '')
                }
                style={{
                  transform: 'translate(' + b.x + 'px,' + b.y + 'px)',
                  width: b.width,
                  height: b.height,
                  opacity: n.style.opacity,
                  zIndex: n.zIndex ?? (n.selected ? 3 : 1),
                }}
              >
                <Node
                  {...n}
                  width={b.width}
                  height={b.height}
                  positionAbsoluteX={b.x}
                  positionAbsoluteY={b.y}
                  isConnectable={n.connectable}
                  armed={armed}
                />
              </div>
            );
          })}
          <div className="qf-overlay" ref={setLayer} />
          {guides.map((style, i) => (
            <div className="qf-guide" key={i} style={style} />
          ))}
          {preview?.area && <div className="qf-marquee" style={preview.area} />}
          {preview?.from && (
            <svg className="qf-preview" aria-hidden="true">
              <line
                x1={preview.from.x}
                y1={preview.from.y}
                x2={preview.to.x}
                y2={preview.to.y}
                stroke="var(--qf-hot)"
                strokeWidth={2}
                strokeDasharray="5 3"
              />
              <circle cx={preview.to.x} cy={preview.to.y} r={5} fill="var(--qf-hot)" />
            </svg>
          )}
        </div>
      </div>
      <Navigation zoom={scaleBy} fit={onFit} />
      {overview && (
        <MapView
          boxes={boxes}
          viewport={viewport}
          zoom={scaleBy}
          center={(p) => {
            manual();
            update({ x: size.width / 2 - p.x * zoom, y: size.height / 2 - p.y * zoom, zoom });
          }}
        />
      )}
      <span className="qf-assist" id={id + 'help'}>
        Use Tab to explore, Space to select, plus and minus to zoom.
        {!actions.locked &&
          ' Use arrows to move a block. Choose two ports to connect. Escape cancels.'}
      </span>
      <span className="qf-assist" aria-live="polite">
        {message}
      </span>
    </div>
  );
}
