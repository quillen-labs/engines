import { check, validId, readGraph, node, newId } from './core.js';
export function chaptersOf(graph) {
  const book = graph?.extensions?.quillenFlowChapters;
  if (book === undefined) return [];
  check(
    graph.kind === 'scenario' && book?.version === 1 && Array.isArray(book.items),
    'Unsupported chapter library',
  );
  const ids = new Set();
  for (const c of book.items) {
    check(
      validId(c?.id) &&
        !ids.has(c.id) &&
        typeof c.title === 'string' &&
        c.title.trim().length > 0 &&
        Array.isArray(c.nodes) &&
        Array.isArray(c.edges),
      'Invalid or duplicate chapter',
    );
    ids.add(c.id);
  }
  return book.items;
}
export function withChapters(graph, items) {
  const result = {
    ...graph,
    extensions: {
      ...graph.extensions,
      quillenFlowChapters: { ...graph.extensions?.quillenFlowChapters, version: 1, items },
    },
  };
  chaptersOf(result);
  return result;
}
export function newChapter(title) {
  const nodes = [
    node('entry', { x: 0, y: 0 }, 'Start'),
    node('scene', { x: 280, y: 0 }, title),
    node('ending', { x: 560, y: 0 }, 'Return'),
  ];
  const edges = nodes.slice(1).map((n, i) => ({
    id: newId(),
    source: nodes[i].id,
    target: n.id,
    sourceHandle: 'right',
    targetHandle: 'left',
    label: 'Continue',
    data: { route: 'avoid' },
  }));
  return { id: newId(), title, nodes, edges };
}
// Expand a call once per invocation site. The continuation edge keeps its ID and
// runs after the chapter returns. All authoring locations stay outside the program.
export function compileChapters(graph) {
  const items = chaptersOf(graph),
    origins = new Map();
  if (!items.length && !graph.nodes.some((n) => n.type === 'call'))
    return { program: graph, origins };
  const chapters = new Map(items.map((c) => [c.id, c]));
  const nodes = [],
    edges = [],
    used = new Set();
  const reserved = '@flow/';
  let budget = 50000;
  function spend(count) {
    budget -= count;
    check(budget >= 0, 'Expanded chapter limit exceeded (50,000 nodes and connections)');
  }
  for (const part of [graph, ...items]) {
    if (part !== graph) readGraph({ nodes: part.nodes, edges: part.edges });
    for (const n of [...part.nodes, ...part.edges]) {
      check(!n.id.startsWith(reserved), 'Reserved chapter identifier');
      check(!used.has(n.id), 'Chapter elements need unique identifiers: ' + n.id);
      used.add(n.id);
    }
  }
  function visit(part, stack, path, exit) {
    spend(part.nodes.length + part.edges.length);
    const nested = path.length > 0;
    const key = (id, kind = 'item') => reserved + JSON.stringify([...path, kind, id]);
    const local = (id) => (nested ? key(id) : id);
    const location = (id) => ({ id, chapter: nested ? part.id : null });
    const calls = new Map();
    const outgoing = new Map();
    for (const e of part.edges) outgoing.set(e.source, (outgoing.get(e.source) ?? 0) + 1);
    const entries = part.nodes.filter((n) => n.type === 'entry');
    if (nested) {
      check(entries.length === 1, part.title + ' needs one entry');
      check(
        part.nodes.some((n) => n.type === 'ending'),
        part.title + ' needs a return ending',
      );
    }
    for (const n of part.nodes) {
      const id = local(n.id);
      if (nested) origins.set(id, location(n.id));
      const copy = { ...n, id, ...(n.parentId ? { parentId: local(n.parentId) } : {}) };
      if (nested && n.type === 'entry') copy.type = 'jump';
      if (nested && n.type === 'ending') {
        spend(1);
        check(!outgoing.has(n.id), part.title + ' has a return with outgoing connections');
        copy.type = 'jump';
        const back = key(n.id, 'return');
        edges.push({ id: back, source: id, target: exit });
        origins.set(back, location(n.id));
      }
      if (n.type === 'call') {
        const child = chapters.get(n.data?.chapterId);
        check(child, 'Choose a chapter for ' + (n.data?.label || n.id));
        check(
          outgoing.get(n.id) === 1,
          'Connect one continuation after ' + (n.data?.label || n.id),
        );
        check(!stack.includes(child.id), 'Recursive chapter call to ' + child.title);
        check(stack.length < 12, 'Chapter depth limit exceeded (12)');
        spend(2);
        const after = key(n.id, 'exit'),
          into = key(n.id, 'enter');
        calls.set(n.id, after);
        copy.type = 'jump';
        nodes.push({
          id: after,
          type: 'jump',
          position: n.position,
          data: { label: 'Return from ' + child.title },
        });
        origins.set(after, { ...location(n.id), bridge: true });
        origins.set(into, { ...location(n.id), bridge: true });
        const target = visit(child, [...stack, child.id], [...path, n.id], after);
        edges.push({ id: into, source: id, target });
      }
      nodes.push(copy);
    }
    for (const e of part.edges) {
      const copy = {
        ...e,
        id: local(e.id),
        source: calls.get(e.source) ?? local(e.source),
        target: local(e.target),
      };
      if (calls.has(e.source)) delete copy.sourceHandle;
      if (nested) origins.set(copy.id, location(e.id));
      edges.push(copy);
    }
    if (nested) return local(entries[0].id);
  }
  visit(graph, [], []);
  const extensions = { ...graph.extensions };
  delete extensions.quillenFlowChapters;
  return { program: { ...graph, nodes, edges, extensions }, origins };
}
export function projectCoverage(coverage, origins) {
  if (!coverage || !origins.size) return coverage;
  const result = { ...coverage };
  const rank = { unvisited: 1, visited: 2, failed: 3 };
  for (const group of ['nodes', 'edges']) {
    const statuses = { ...coverage[group] };
    for (const [key, value] of Object.entries(coverage[group])) {
      const origin = origins.get(key);
      if (origin && !origin.bridge && rank[value] > (rank[statuses[origin.id]] ?? 0))
        statuses[origin.id] = value;
    }
    result[group] = statuses;
  }
  return result;
}
