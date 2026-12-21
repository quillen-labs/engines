import { useEffect, useRef, useState } from 'react';
import { clamp, resize } from './geometry.js';

const modified = (e) => e.shiftKey || e.ctrlKey || e.metaKey;
const ignored = 'input,textarea,select,button,[contenteditable=true],.nodrag,.nopan';
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const nodeAt = (el) => el.closest('.qf-canvas__node')?.dataset.id;
const edgeAt = (el) => el.closest('.qf-canvas__edge')?.dataset.id;
const screen = (e) => ({ x: e.clientX, y: e.clientY });
const pair = (from, to) => ({
  source: from.nodeId,
  sourceHandle: from.id,
  target: to.nodeId,
  targetHandle: to.id,
});
function join(from, to, end) {
  if (!from || !to || (from.id === to.id && from.nodeId === to.nodeId)) return;
  if (end === 'source' || (!end && (from.direction === 'in' || to.direction === 'out')))
    [from, to] = [to, from];
  if (from.direction !== 'in' && to.direction !== 'out') return pair(from, to);
}

export function useGestures({
  pane,
  view,
  boxes,
  links,
  select,
  change,
  clearDraft,
  connect,
  reconnect,
  dropLink,
  remove,
  snap,
  manual,
  update,
  zoomAt,
  toWorld,
  locked,
  rename,
}) {
  const operation = useRef(null),
    pointers = useRef(new Map()),
    skipClick = useRef(false);
  const [preview, show] = useState(null);
  const [armed, arm] = useState(null);
  const [message, announce] = useState('');
  const selected = (list) =>
    Array.from(list)
      .filter((n) => n.selected)
      .map((n) => n.id);
  const nodes = () => Array.from(boxes.values(), (b) => b.node);
  const port = (target) =>
    boxes.get(nodeAt(target))?.handles.get(target.closest('[data-handleid]')?.dataset.handleid);

  function cancel() {
    if (operation.current?.draft) clearDraft();
    operation.current = null;
    pointers.current.clear();
    show(null);
    arm(null);
  }
  useEffect(() => {
    cancel();
  }, [locked]);

  function choose(e, node, edge) {
    const item = node ?? edge;
    if (item?.selectable === false) return;
    if (!item) return select({ nodes: [], edges: [] });
    const ids = new Set(modified(e) ? selected(node ? nodes() : links.values()) : []);
    if (ids.has(item.id)) ids.delete(item.id);
    else ids.add(item.id);
    select({ nodes: node ? [...ids] : [], edges: edge ? [...ids] : [] });
  }

  function activate(p) {
    if (!p || locked || !boxes.get(p.nodeId)?.node.connectable) return;
    if (!armed) {
      arm(p);
      announce('Choose a second port. Escape cancels.');
    } else {
      const connection = join(armed, p);
      if (connection && boxes.get(armed.nodeId)?.node.connectable) connect(connection);
      arm(null);
      announce(connection ? 'Connection requested' : 'Connection cancelled');
    }
  }

  function click(e) {
    if (skipClick.current && e.detail) {
      skipClick.current = false;
      return;
    }
    const t = e.target;
    if (t.closest(ignored + ',[data-grip],[data-end]')) return;
    if (t.closest('[data-handleid]')) return activate(port(t));
    arm(null);
    choose(e, boxes.get(nodeAt(t))?.node, links.get(edgeAt(t)));
  }

  function moving(n) {
    if (!n.selected) return [n];
    const list = nodes().filter((v) => v.selected && v.draggable);
    const movingIds = new Set(list.map((v) => v.id));
    return list.filter((v) => {
      for (let id = v.parentId; id; id = boxes.get(id)?.node.parentId)
        if (movingIds.has(id)) return false;
      return true;
    });
  }

  function begin(e) {
    const t = e.target;
    if (
      e.button > 1 ||
      t.closest(ignored) ||
      !Number.isFinite(e.clientX) ||
      !Number.isFinite(e.clientY)
    )
      return;
    const start = screen(e),
      initial = view.current;
    const node = boxes.get(nodeAt(t))?.node;
    const edge = links.get(edgeAt(t));
    const grip = t.closest('[data-grip]')?.dataset;
    const end = t.closest('[data-end]')?.dataset.end;
    const from = port(t);
    skipClick.current = false;
    pointers.current.set(e.pointerId, start);
    if (pointers.current.size > 1) {
      if (operation.current?.draft) clearDraft();
      const [a, b] = pointers.current.values();
      operation.current = {
        kind: 'pinch',
        origin: toWorld(middle(a, b)),
        span: Math.max(1, distance(a, b)),
        initial,
      };
      show(null);
      arm(null);
      pane.current.setPointerCapture(e.pointerId);
      return;
    }
    const op = { id: e.pointerId, start, initial, node };
    if (e.button === 1) op.kind = 'pan';
    else if (grip && node && !locked) {
      const { width, height } = boxes.get(node.id);
      Object.assign(op, {
        kind: 'resize',
        grip: grip.grip,
        box: {
          ...node.position,
          width,
          height,
          minWidth: +grip.minWidth,
          minHeight: +grip.minHeight,
          aspect: grip.aspect === 'true',
        },
      });
    } else if (end && edge?.reconnectable) {
      const fixed = end === 'source' ? 'target' : 'source';
      Object.assign(op, { kind: 'wire', edge, end, from: edge[fixed + 'Port'] });
    } else if (from && node.connectable) Object.assign(op, { kind: 'wire', from });
    else if (node?.draggable && !locked) Object.assign(op, { kind: 'move', items: moving(node) });
    else if (edge) op.kind = 'tap';
    else op.kind = e.shiftKey ? 'select' : 'pan';
    operation.current = op;
    // Keep the original target for click, double-click, and inline editing.
    t.setPointerCapture(e.pointerId);
  }

  function nearest(position, op) {
    let candidate,
      best = 28 / view.current.zoom;
    for (const box of boxes.values()) {
      if (box.hidden || !box.node.connectable) continue;
      for (const p of box.handles.values()) {
        const d = distance(position, p);
        if (d <= best && join(op.from, p, op.end)) {
          best = d;
          candidate = p;
        }
      }
    }
    return candidate;
  }

  function motion(e) {
    const op = operation.current,
      now = screen(e);
    if (!op || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, now);
    if (op.kind === 'pinch') {
      const [a, b] = pointers.current.values();
      if (!b) return;
      const zoom = clamp((op.initial.zoom * distance(a, b)) / op.span, 0.025, 3);
      const mid = middle(a, b),
        rect = pane.current.getBoundingClientRect();
      manual();
      skipClick.current = true;
      update({
        x: mid.x - rect.left - op.origin.x * zoom,
        y: mid.y - rect.top - op.origin.y * zoom,
        zoom,
      });
      return;
    }
    if (op.id !== e.pointerId || (!op.moved && distance(now, op.start) < 3)) return;
    if (!op.moved && op.kind === 'move' && !op.node.selected) choose(e, op.node);
    op.moved = true;
    skipClick.current = true;
    const dx = now.x - op.start.x,
      dy = now.y - op.start.y,
      z = op.initial.zoom;
    if (op.kind === 'pan') {
      manual();
      update({ ...op.initial, x: op.initial.x + dx, y: op.initial.y + dy });
    } else if (op.kind === 'wire') {
      const pos = toWorld(now);
      op.to = nearest(pos, op);
      show({ from: op.from, to: op.to ?? pos });
    } else if (op.kind === 'select') {
      const a = toWorld(op.start),
        b = toWorld(now);
      op.area = {
        left: Math.min(a.x, b.x),
        top: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      };
      show({ area: op.area });
    } else if (op.kind === 'move') {
      const round = (v) => (snap ? Math.round(v / 20) * 20 : v);
      const base = op.node.position;
      const x = round(base.x + dx / z) - base.x,
        y = round(base.y + dy / z) - base.y;
      op.draft = op.items.map((n) => ({
        type: 'position',
        id: n.id,
        dragging: true,
        position: { x: n.position.x + x, y: n.position.y + y },
      }));
      change(op.draft);
    } else if (op.kind === 'resize') {
      const { x, y, width, height } = resize(op.box, op.grip, dx / z, dy / z);
      const id = op.node.id;
      op.draft = [{ type: 'dimensions', id, dimensions: { width, height }, resizing: true }];
      if (x !== op.box.x || y !== op.box.y)
        op.draft.push({ type: 'position', id, position: { x, y }, dragging: true });
      change(op.draft);
    }
  }

  function finish(e) {
    const op = operation.current;
    pointers.current.delete(e.pointerId);
    if (!op) return;
    if (op.kind === 'pinch') {
      if (!pointers.current.size) operation.current = null;
      return;
    }
    if (op.id !== e.pointerId) return;
    operation.current = null;
    show(null);
    if (!op.moved) return;
    arm(null);
    if (op.draft && !locked) {
      change(
        op.draft.map((c) =>
          c.type === 'position' ? { ...c, dragging: false } : { ...c, resizing: false },
        ),
      );
    } else if (op.kind === 'wire' && !locked) {
      const to = nearest(toWorld(screen(e)), op);
      const link = join(op.from, to, op.end);
      if (link) {
        if (op.edge) reconnect(op.edge, link);
        else connect(link);
      } else if (!op.edge) dropLink(e, op.from);
    } else if (op.area) {
      const { left, top, width, height } = op.area;
      const inside = Array.from(boxes.values()).filter(
        (b) =>
          !b.hidden &&
          b.node.selectable !== false &&
          b.x >= left &&
          b.y >= top &&
          b.x + b.width <= left + width &&
          b.y + b.height <= top + height,
      );
      select({ nodes: inside.map((b) => b.node.id), edges: [] });
    }
  }

  function key(e) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.target.closest(ignored)) return;
    const n = boxes.get(nodeAt(e.target))?.node,
      edge = links.get(edgeAt(e.target));
    const p = port(e.target);
    if (e.key === 'Escape') {
      const active = operation.current || armed;
      cancel();
      select({ nodes: [], edges: [] });
      if (!active) return; // Let a host dismiss its own modal or connection mode.
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (p) activate(p);
      else if (n && e.key === 'Enter' && rename) rename(n.id);
      else if (n || edge) choose(e, n, edge);
      else return;
    } else if (e.key === 'F2' && rename && n && !p) rename(n.id);
    else if (remove && ['Delete', 'Backspace'].includes(e.key)) {
      const deletable = (v) => v.selected && v.deletable !== false;
      remove({
        nodes: nodes().filter(deletable),
        edges: Array.from(links.values()).filter(deletable),
      });
    } else if (e.key === '+' || e.key === '-') {
      manual();
      zoomAt(view.current.zoom * (e.key === '+' ? 1.25 : 0.8));
    } else if (e.key.startsWith('Arrow') && !p) {
      const step = (snap ? 20 : 1) * (e.shiftKey ? 4 : 1);
      const x = step * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft'));
      const y = step * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp'));
      if (n?.draggable && !locked) {
        change(
          moving(n).map((v) => ({
            id: v.id,
            type: 'position',
            dragging: false,
            position: { x: v.position.x + x, y: v.position.y + y },
          })),
        );
        announce(
          n.ariaLabel +
            ' moved to ' +
            Math.round(n.position.x + x) +
            ', ' +
            Math.round(n.position.y + y),
        );
      } else if (!n && !edge) {
        manual();
        update({
          ...view.current,
          x: view.current.x - Math.sign(x) * 40,
          y: view.current.y - Math.sign(y) * 40,
        });
      } else return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  return {
    preview,
    armed,
    message,
    events: {
      onPointerDown: begin,
      onPointerMove: motion,
      onPointerUp: finish,
      onPointerCancel: cancel,
      onLostPointerCapture: (e) => {
        if (pointers.current.has(e.pointerId)) cancel();
      },
      onClick: click,
      onKeyDown: key,
    },
  };
}
