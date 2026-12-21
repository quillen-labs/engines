import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bounds, camera, clamp, frame, rectangles } from './geometry.js';

function endpoint(box, id, source) {
  if (!box || box.hidden) return;
  if (id != null) return box.handles.get(id);
  const preferred = source ? 'right' : 'left';
  const ports = Array.from(box.handles.values()).filter(
    (v) => v.direction !== (source ? 'in' : 'out'),
  );
  return (
    ports.find((v) => v.side === preferred) ??
    ports[0] ?? {
      x: box.x + (source ? box.width : 0),
      y: box.y + box.height / 2,
      side: preferred,
      nodeId: box.node.id,
    }
  );
}

function connections(edges, boxes) {
  const links = new Map();
  for (const e of edges) {
    if (e.hidden) continue;
    const sourcePort = endpoint(boxes.get(e.source), e.sourceHandle, true);
    const targetPort = endpoint(boxes.get(e.target), e.targetHandle, false);
    if (sourcePort && targetPort) links.set(e.id, { ...e, sourcePort, targetPort });
  }
  return links;
}

// Keep the camera and measurement cache outside the saved graph and history.
export function useViewport(
  ref,
  pane,
  nodes,
  edges,
  defaultViewport,
  onViewChange,
  manual,
  change,
) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [current, setCamera] = useState(() => camera(defaultViewport));
  const view = useRef(current);
  const boxes = useMemo(() => rectangles(nodes), [nodes]);
  const links = useMemo(() => connections(edges, boxes), [edges, boxes]);
  const { x, y, zoom } = current;
  const viewport = {
    x: -x / zoom,
    y: -y / zoom,
    width: size.width / zoom,
    height: size.height / zoom,
  };

  function update(next) {
    const v = camera(next);
    if (v.x === view.current.x && v.y === view.current.y && v.zoom === view.current.zoom) return;
    view.current = v;
    setCamera(v);
    onViewChange(v);
  }
  function toWorld(p) {
    const rect = pane.current.getBoundingClientRect(),
      v = view.current;
    return { x: (p.x - rect.left - v.x) / v.zoom, y: (p.y - rect.top - v.y) / v.zoom };
  }
  function toScreen(p) {
    const rect = pane.current.getBoundingClientRect(),
      v = view.current;
    return { x: rect.left + v.x + p.x * v.zoom, y: rect.top + v.y + p.y * v.zoom };
  }
  function zoomAt(value, p) {
    const rect = pane.current.getBoundingClientRect();
    const spot = p ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const world = toWorld(spot),
      scale = clamp(value, 0.025, 3);
    update({
      x: spot.x - rect.left - world.x * scale,
      y: spot.y - rect.top - world.y * scale,
      zoom: scale,
    });
    return Promise.resolve(true);
  }
  function scaleBy(factor) {
    manual();
    return zoomAt(view.current.zoom * factor);
  }
  function getNodesBounds(list) {
    return bounds(list ? list.map((n) => boxes.get(n.id)) : boxes.values());
  }
  function fitView(options = {}) {
    const el = pane.current,
      b = getNodesBounds(options.nodes);
    if (!el?.clientWidth || !el.clientHeight || !b.width) return Promise.resolve(false);
    update(frame(b, el.clientWidth, el.clientHeight, options));
    return Promise.resolve(true);
  }

  useImperativeHandle(ref, () => ({
    getNodes: () => nodes,
    getNode: (key) => boxes.get(key)?.node,
    getEdge: (key) => links.get(key),
    getNodesBounds,
    fitView,
    flowToScreenPosition: toScreen,
    screenToFlowPosition: toWorld,
    zoomIn: () => scaleBy(1.25),
    zoomOut: () => scaleBy(0.8),
    zoomTo: zoomAt,
  }));

  const ready = useRef(false);
  const latest = useRef();
  latest.current = { fitView, zoomAt, manual, change };
  useLayoutEffect(() => {
    const el = pane.current;
    const measure = () => {
      const width = el.clientWidth,
        height = el.clientHeight;
      setSize({ width, height });
      if (!ready.current && width && height) {
        ready.current = true;
        if (!defaultViewport) latest.current.fitView();
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    function wheel(e) {
      if (e.target.closest('.nowheel,textarea,input')) return;
      e.preventDefault();
      latest.current.manual();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      latest.current.zoomAt(view.current.zoom * Math.exp(clamp(-delta / 500, -1, 1)), {
        x: e.clientX,
        y: e.clientY,
      });
    }
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer?.disconnect();
      el.removeEventListener('wheel', wheel);
    };
  }, []);

  const measured = useRef(new Map());
  useLayoutEffect(() => {
    const changes = [];
    for (const [key, { width, height }] of boxes) {
      const old = measured.current.get(key);
      if (old?.width !== width || old.height !== height)
        changes.push({ id: key, type: 'dimensions', dimensions: { width, height } });
    }
    measured.current = boxes;
    if (changes.length) latest.current.change(changes);
  }, [boxes]);

  return {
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
  };
}
