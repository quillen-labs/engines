import { flushSync } from 'react-dom';
import {
  useState,
  useRef,
  useMemo,
  useImperativeHandle,
  useEffect,
  useCallback,
  createContext,
  useContext,
} from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  NodeResizer,
  ConnectionMode,
  applyNodeChanges,
  applyEdgeChanges,
  MarkerType,
  BaseEdge,
  getSmoothStepPath,
  getBezierPath,
  getStraightPath,
  EdgeLabelRenderer,
  ViewportPortal,
  useUpdateNodeInternals,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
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
} from 'react-icons/fi';
import { readGraph, remove, newId, ports, node, absolute, containers } from './core.js';
import { story, shapes } from './extensions.js';
import { layout, size } from './layout.js';
import { makeRouter, lanes, labelPoint } from './routing.js';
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
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const color = (v) => (/^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
const styleOf = (s) => ({
  width: Number.isFinite(s?.width) ? s.width : undefined,
  height: Number.isFinite(s?.height) ? s.height : undefined,
});
function Card({ id, data: d, selected }) {
  const { locked, update, editing, setEditing, scopedKeys } = useContext(Context);
  const type = d.kind,
    Icon = icons[type] ?? FiDisc,
    isStory = story.includes(type);
  const refresh = useUpdateNodeInternals(),
    previousHandles = useRef();
  const handles = d.handles,
    key = JSON.stringify(handles);
  useEffect(() => {
    if (previousHandles.current && previousHandles.current !== key) refresh(id);
    previousHandles.current = key;
  }, [id, key, refresh]);
  const editable = !locked && !d.locked;
  const cancelled = useRef(false);
  const style = {
    '--tone': color(d.color),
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
  };
  return (
    <div
      style={style}
      className={
        'qf-card qf-' +
        type +
        (isStory ? ' is-story' : '') +
        (selected ? ' is-selected' : '') +
        (d.current ? ' is-current' : '') +
        (d.coverage ? ' qf-' + d.coverage : '') +
        (d.visited ? ' is-visited' : '')
      }
      onDoubleClick={() => editable && setEditing(id)}
    >
      <NodeResizer
        isVisible={selected && editable && d.folded == null}
        minWidth={80}
        minHeight={44}
      />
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
      {editing === id && editable ? (
        <textarea
          className="nodrag nowheel"
          autoFocus
          aria-label={str(d.label) || type}
          {...(scopedKeys
            ? { defaultValue: str(d.label) }
            : { value: str(d.label), onChange: (e) => update(id, e.target.value) })}
          onFocus={() => {
            cancelled.current = false;
          }}
          onBlur={(e) => {
            if (scopedKeys && !cancelled.current && e.target.value !== str(d.label))
              update(id, e.target.value);
            setEditing(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
              e.preventDefault();
              cancelled.current = e.key === 'Escape';
              const node = e.currentTarget.closest('.react-flow__node');
              e.currentTarget.blur();
              node?.focus();
            }
          }}
        />
      ) : (
        <strong title={str(d.label) || type}>{str(d.label) || type}</strong>
      )}
      {isStory && d.speaker && <small>{str(d.speaker)}</small>}
      {handles.map((p) => {
        const group = handles.filter((h) => h.side === p.side);
        const axis = ['left', 'right'].includes(p.side) ? 'top' : 'left';
        return (
          <Handle
            key={p.id}
            id={p.id}
            type={p.direction === 'in' ? 'target' : 'source'}
            position={Position[p.side[0].toUpperCase() + p.side.slice(1)]}
            style={{ [axis]: (100 * (group.indexOf(p) + 1)) / (group.length + 1) + '%' }}
          />
        );
      })}
    </div>
  );
}
function Connector(props) {
  const {
    id,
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
  const { router, locked, point, movePoint } = useContext(Context);
  const [pending, setPending] = useState(null);
  const manual = (data.points ?? []).map((p, i) => (pending?.i === i ? pending.p : p));
  let [path, lx, ly] = (
    data.route === 'straight'
      ? getStraightPath
      : data.route === 'curve'
        ? getBezierPath
        : getSmoothStepPath
  )(props);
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
      {selected && !locked && !data.projected && (
        <EdgeLabelRenderer>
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
        </EdgeLabelRenderer>
      )}
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{ ...style, strokeWidth: selected ? 2.8 : 1.6 }}
      />
      {label && (
        <EdgeLabelRenderer>
          <span
            className={'qf-edge-label' + (selected ? ' picked' : '')}
            style={{ transform: 'translate(-50%,-50%) translate(' + lx + 'px,' + ly + 'px)' }}
          >
            {label}
          </span>
        </EdgeLabelRenderer>
      )}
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
  palette = shapes,
  labels = empty,
  style,
  bare = false,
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
  guides = false,
  scopedKeys = false,
  collapsed = [],
  coverage,
}) {
  const [lines, setLines] = useState([]);
  const [local, setLocal] = useState(() => readGraph(value ?? initial));
  const graph = value ?? local,
    locked = readOnly || !onChange;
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
  function flushGesture() {
    if (!gesture.current.size) return live.current;
    const g = live.current;
    const nodes = g.nodes.map((n) => {
      const patch = gesture.current.get(n.id);
      if (!patch) return n;
      return {
        ...n,
        ...patch,
        ...(patch.width ? { style: { ...n.style, width: patch.width, height: patch.height } } : {}),
      };
    });
    if (!commit({ ...g, nodes })) throw Error('Could not commit diagram gesture');
    gesture.current.clear();
    return live.current;
  }
  live.current = graph;
  useEffect(() => {
    const el = root.current;
    if (typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth,
      frame = 0;
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (!w || Math.abs(width - w) < 100) return;
      width = w;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const api = view.current;
        if (!api) return;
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
      const next = readGraph(candidate);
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
    const visible = graph.nodes.map((n) => (drag[n.id] ? { ...n, position: drag[n.id] } : n));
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
          : size({ ...n, measured: dimensions[n.id] ?? n.measured })),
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
          data = n.data ?? {};
        return {
          id: n.id,
          type: Object.hasOwn(nodeTypes, kind) ? kind : 'card',
          parentId: n.parentId,
          hidden: folded.hidden.has(n.id),
          position: drag[n.id] ?? n.position,
          style: { ...styleOf(n.style), ...sizing[n.id] },
          width: Number.isFinite(n.width) ? n.width : undefined,
          height: Number.isFinite(n.height) ? n.height : undefined,
          ...(folded.groups.has(n.id)
            ? { width: 192, height: 86, style: { width: 192, height: 86 } }
            : {}),
          measured:
            dimensions[n.id] ??
            (graph.nodes.length > 250
              ? {
                  width: n.style?.width ?? n.width ?? 192,
                  height: n.style?.height ?? n.height ?? 86,
                }
              : undefined),
          draggable: !locked && !data.locked,
          connectable: !locked && !data.locked,
          deletable: !locked && !data.locked,
          ariaLabel: str(data.label) || kind,
          selected: !exporting && selectedIds.has(n.id),
          data: {
            ...data,
            kind,
            handles: ports(n),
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
          reconnectable: !locked && !projected,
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
          markerEnd:
            e.data?.arrow === false
              ? undefined
              : {
                  type: MarkerType.ArrowClosed,
                  color: color(e.data?.color) ?? (dark ? '#aaaac0' : '#9293a7'),
                },
          style: {
            stroke: color(e.data?.color) ?? (dark ? '#85849f' : '#a2a3b8'),
            strokeDasharray: e.data?.dashed ? '5 4' : undefined,
          },
          data: {
            ...e.data,
            lane: parallel.get(e.id),
            projected,
            ...(projected ? { points: [], route: 'avoid' } : {}),
          },
        };
      }),
    [
      graph.edges,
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
    if (posChanges.length && guides && posChanges.length === 1 && posChanges[0].dragging) {
      const moving = posChanges[0],
        item = graph.nodes.find((n) => n.id === moving.id);
      const guide = [],
        base = { ...moving.position };
      if (item && !item.parentId) {
        for (const axis of ['x', 'y']) {
          const other = axis === 'x' ? 'y' : 'x',
            dim = axis === 'x' ? 'width' : 'height';
          let best = 6,
            match;
          for (const candidate of graph.nodes) {
            if (candidate.parentId || candidate === item) continue;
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
          if (match) {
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
      const g = live.current,
        changed = applyNodeChanges(changes, display);
      commit({
        ...g,
        nodes: g.nodes.map((n) => {
          if (!gesture.current.has(n.id)) return n;
          const latest = changed.find((x) => x.id === n.id);
          if (!latest) return n;
          const resize = dim.find((c) => c.id === n.id && c.resizing === false);
          return {
            ...n,
            position: latest.position,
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
  function connect(c) {
    if (locked) return;
    const g = live.current,
      edge = {
        ...c,
        ...(defaultRoute ? { data: { ...c.data, route: defaultRoute } } : {}),
        id: newId(),
        ...(live.current.kind === 'scenario' ? { label: 'Continue' } : {}),
      };
    if (onConnectEdge) onConnectEdge(edge);
    else if (commit({ ...g, edges: [...g.edges, edge] })) select({ nodes: [], edges: [edge.id] });
  }
  function add(type, spot) {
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
    const n = node(type, pos, labels[type] ?? type);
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
  function selectedChange(changes, kind, items) {
    if (!changes.some((c) => c.type === 'select')) return;
    const apply = kind === 'nodes' ? applyNodeChanges : applyEdgeChanges;
    const ids = pickNodes(
      apply(
        changes.filter((c) => c.type === 'select'),
        items,
      ).filter((i) => i.selected),
    );
    const next = { ...selected, [kind]: ids };
    if (ids.length) next[kind === 'nodes' ? 'edges' : 'nodes'] = [];
    select(next);
  }
  useImperativeHandle(ref, () => ({
    add,
    focus,
    center,
    select,
    connect,
    flush: flushGesture,
    rename: (id) => {
      if (!locked) setEditing(id);
    },
    resetZoom: () => view.current.zoomTo(1),
    zoomIn: () => view.current.zoomIn(),
    zoomOut: () => view.current.zoomOut(),
    fit: () => view.current.fitView({ padding: 0.15, maxZoom: 1.15 }),
    exportImage: async (format) => {
      flushSync(() => setExporting(true));
      try {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const { toPng, toSvg } = await import('html-to-image');
        const b = view.current.getNodesBounds(view.current.getNodes());
        for (const edge of live.current.edges)
          for (const p of edge.data?.points ?? []) {
            const x = Math.min(p.x, b.x),
              y = Math.min(p.y, b.y);
            b.width = Math.max(b.x + b.width, p.x) - x;
            b.height = Math.max(b.y + b.height, p.y) - y;
            b.x = x;
            b.y = y;
          }
        const width = Math.ceil(b.width + 120),
          height = Math.ceil(b.height + 120);
        if (!b.width || width * height > 80000000) throw Error('Diagram is empty or too large');
        const el = root.current.querySelector('.react-flow__viewport');
        const url = await (format === 'svg' ? toSvg : toPng)(el, {
          width,
          height,
          skipFonts: true,
          backgroundColor: getComputedStyle(root.current).backgroundColor,
          style: {
            transform: 'translate(' + (60 - b.x) + 'px,' + (60 - b.y) + 'px)',
            width: width + 'px',
            height: height + 'px',
          },
          filter: (el) =>
            !el.classList?.contains('react-flow__handle') &&
            !el.classList?.contains('react-flow__resize-control'),
        });
        return await (await fetch(url)).blob();
      } finally {
        setExporting(false);
      }
    },
  }));
  return (
    <Context.Provider
      value={{ scopedKeys, locked, editing, setEditing, update, router, point, movePoint }}
    >
      <div ref={root} style={style} className={'qf-canvas ' + (dark ? 'qf-dark' : '')}>
        {!bare && !locked && (
          <div className="qf-tools">
            {palette.map((t) => (
              <button type="button" key={t} onClick={() => add(t)}>
                {labels[t] ?? t}
              </button>
            ))}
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
            {attribution !== false && (
              <small style={{ marginInlineStart: 'auto', alignSelf: 'center', padding: '0 8px' }}>
                {typeof attribution === 'string' && /^https:\/\//i.test(attribution) && URL.canParse(attribution) ? (
                  <a href={attribution} rel="noopener noreferrer nofollow" target="_blank" style={{ color: "inherit" }}>
                    QuillenFlow by Quillen Labs
                  </a>
                ) : 'QuillenFlow by Quillen Labs'}
              </small>
            )}
          </div>
        )}
        {notice && <div role="alert">{notice}</div>}
        <ReactFlow
          onlyRenderVisibleElements={!exporting && display.length > 250}
          nodes={display}
          edges={drawn}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={(instance) => {
            view.current = instance;
          }}
          fitView={!defaultViewport}
          defaultViewport={defaultViewport}
          fitViewOptions={{ maxZoom: 1.1, padding: 0.16 }}
          minZoom={0.025}
          maxZoom={3}
          colorMode={dark ? 'dark' : 'light'}
          onMoveEnd={(_, v) => {
            setZoom(v.zoom);
            onViewChange?.(v);
          }}
          onPaneClick={() => select({ nodes: [], edges: [] })}
          onNodeClick={(e, n) => {
            if (!e.shiftKey && !e.ctrlKey && !e.metaKey) select({ nodes: [n.id], edges: [] });
          }}
          onEdgeDoubleClick={(ev, e) => {
            if (!locked && !e.data.projected)
              movePoint(e.id, [...(e.data.points ?? []), point(ev)]);
          }}
          onEdgeClick={(_, e) => select({ nodes: [], edges: [e.id] })}
          connectionMode={ConnectionMode.Loose}
          nodesConnectable={!locked}
          nodesDraggable={!locked}
          edgesReconnectable={!locked}
          onNodesChange={(cs) => {
            move(cs);
            selectedChange(cs, 'nodes', display);
          }}
          onEdgesChange={(cs) => selectedChange(cs, 'edges', drawn)}
          onConnect={connect}
          onReconnect={(old, c) =>
            commit({
              ...graph,
              edges: graph.edges.map((e) => (e.id === old.id ? { ...e, ...c } : e)),
            })
          }
          onDelete={({ nodes, edges }) => {
            if (!locked && commit(remove(live.current, pickNodes(nodes), pickNodes(edges))))
              select({ nodes: [], edges: [] });
          }}
          deleteKeyCode={scopedKeys || locked || editing ? null : ['Delete', 'Backspace']}
          snapToGrid={grid}
          snapGrid={[20, 20]}
          onDragOver={(e) => {
            if (!locked) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const type = e.dataTransfer.getData('application/qflow');
            if (!locked && palette.includes(type))
              add(type, view.current.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
          }}
        >
          {grid && <Background gap={20} size={1.25} color={dark ? '#393a4b' : '#d3d5df'} />}
          {guides && lines.length > 0 && (
            <ViewportPortal>
              {lines.map((style, i) => (
                <div className="qf-guide" key={i} style={style} />
              ))}
            </ViewportPortal>
          )}
          <Controls showInteractive={false} />
          {overview && <MiniMap pannable zoomable nodeColor={dark ? '#8071ce' : '#a99aef'} />}
          {!bare && <output>{Math.round(zoom * 100)}%</output>}
        </ReactFlow>
      </div>
    </Context.Provider>
  );
}
export default QuillenFlow;
