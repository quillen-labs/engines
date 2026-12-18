import { components } from './layout.js';
import { check } from './core.js';

// Prove contradictions conservatively. An opaque comparator or an unproven
// alternative must never turn an inconclusive search into a proof.
function impossible(rows, inventory, custom) {
  const groups = new Map();
  for (const r of rows.flatMap(flatten)) {
    if (r.any) {
      if (r.any.every((c) => impossible([c], inventory, custom))) return true;
      continue;
    }
    if (custom?.has(r.op)) continue;
    if (!groups.has(r.key)) groups.set(r.key, []);
    groups.get(r.key).push(r);
  }
  function flatten(r) {
    return r.all ? r.all.flatMap(flatten) : [r];
  }
  for (const [key, items] of groups) {
    const integer = Object.hasOwn(inventory, key);
    let lo = integer ? 0 : -Infinity,
      hi = Infinity,
      openLo = false,
      openHi = false,
      eq;
    const ne = new Set();
    for (const { op, value: v } of items) {
      if (op === 'eq') {
        if (eq !== undefined && eq !== v) return true;
        eq = v;
      }
      if (op === 'ne') ne.add(v);
      if (op === 'gt' || op === 'gte') {
        if (v > lo) {
          lo = v;
          openLo = false;
        }
        if (v === lo && op === 'gt') openLo = true;
      }
      if (op === 'lt' || op === 'lte') {
        if (v < hi) {
          hi = v;
          openHi = false;
        }
        if (v === hi && op === 'lt') openHi = true;
      }
    }
    if (integer) {
      if (openLo) lo++;
      if (openHi) hi--;
      openLo = openHi = false;
    }
    if (lo > hi || (lo === hi && (openLo || openHi || ne.has(lo)))) return true;
    if (
      eq !== undefined &&
      (ne.has(eq) || eq < lo || eq > hi || (eq === lo && openLo) || (eq === hi && openHi))
    )
      return true;
    if (ne.has(true) && ne.has(false)) return true;
  }
  return false;
}

export function pathTest(run, path) {
  let turn = run.snapshot();
  for (const id of path) turn = run.step(id);
  return turn;
}

export function explore(
  g,
  {
    maxStates = 5000,
    maxDepth = 256,
    maxTransitions = 50000,
    signal,
    onProgress,
    custom = new Map(),
    initial = {},
  } = {},
  api,
) {
  for (const [n, cap] of [
    [maxStates, 50000],
    [maxDepth, 1000],
    [maxTransitions, 500000],
  ])
    check(Number.isSafeInteger(n) && n >= 1 && n <= cap, 'Invalid exploration limit');
  const { eligible, applyEffects, auto, links, coverage } = api;
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const inventory = g.scenario?.inventory ?? {};
  const state = { ...g.scenario?.variables, ...inventory, ...initial };
  const keys = Object.keys(state).sort();
  function validate(values) {
    for (const k of Object.keys(inventory))
      check(Number.isSafeInteger(values[k]) && values[k] >= 0, 'Invalid state for ' + k);
  }
  const queue = [],
    seen = new Map(),
    visited = new Set(),
    followed = new Set(),
    offered = new Set(),
    reached = new Set(),
    dead = new Set();
  const findings = [],
    reported = new Set(),
    limits = new Set();
  function enqueue(id, variables, parent, edge) {
    const key = JSON.stringify([id, ...keys.map((k) => variables[k])]);
    let item = seen.get(key);
    if (!item) {
      const depth = parent ? parent.depth + 1 : 0;
      if (depth > maxDepth) {
        limits.add('depth');
        return;
      }
      if (seen.size >= maxStates) {
        limits.add('states');
        return;
      }
      item = { id, variables, parent, edge, depth, incoming: [] };
      seen.set(key, item);
      queue.push(item);
    }
    if (parent) item.incoming.push(parent);
  }
  function report(kind, at, message, item, edge) {
    const token = JSON.stringify([kind, at, edge]);
    if (reported.has(token)) return;
    reported.add(token);
    if (findings.length >= 500) return;
    const path = [];
    for (let p = item; p?.parent; p = p.parent) path.push(p.edge);
    findings.push({ kind, node: at, message, edge, ...(item ? { path: path.reverse() } : {}) });
  }
  enqueue(g.nodes.find((n) => n.type === 'entry').id, state);
  let transitions = 0,
    processed = 0;
  const viable = [];
  scan: for (const item of queue) {
    if (signal?.aborted) {
      limits.add('cancelled');
      break;
    }
    const n = nodes.get(item.id);
    processed++;
    visited.add(n.id);
    if (processed % 100 === 0) onProgress?.(processed, maxStates);
    if (n.type === 'ending') {
      report('ending', n.id, 'Ending reached', item);
      reached.add(n.id);
      viable.push(item);
      continue;
    }
    const available = eligible(links.get(n.id), item.variables, custom);
    for (const e of available) offered.add(e.id);
    if (!available.length) {
      dead.add(n.id);
      report('deadEnd', n.id, 'No available choices', item);
      continue;
    }
    for (const edge of auto.has(n.type) ? available.slice(0, 1) : available) {
      if (transitions >= maxTransitions) {
        limits.add('transitions');
        break scan;
      }
      transitions++;
      try {
        const next = applyEffects(n, edge, item.variables, validate);
        followed.add(edge.id);
        enqueue(edge.target, next, item, edge.id);
      } catch (e) {
        report('effect', n.id, e.message, item, edge.id);
      }
    }
  }
  const complete = limits.size === 0;
  // Reverse traversal distinguishes recoverable loops from states with no exit.
  if (complete) {
    const canFinish = new Set(viable);
    for (const item of canFinish) for (const p of item.incoming) canFinish.add(p);
    const out = new Map(queue.map((item) => [item, []])),
      back = new Map();
    for (const item of queue) {
      back.set(item, item.incoming);
      for (const parent of item.incoming) out.get(parent).push(item);
    }
    for (const group of components(queue, out, back)) {
      const item = group[0];
      if (!canFinish.has(item) && (group.length > 1 || item.incoming.includes(item)))
        report('trap', item.id, 'Loop with no reachable ending', item);
    }
  }
  for (const n of g.nodes)
    if (n.type === 'ending' && !reached.has(n.id))
      report(
        complete ? 'unreachable' : 'unexplored',
        n.id,
        complete ? 'Ending unreachable from initial state' : 'Ending not reached within limits',
      );
  for (const e of g.edges) {
    if (followed.has(e.id)) continue;
    if (impossible(e.data?.when ?? [], inventory, custom))
      report('contradiction', e.source, 'Contradictory conditions', null, e.id);
    else if (complete && visited.has(e.source)) {
      if (!offered.has(e.id))
        report('blocked', e.source, 'Never available from initial state', null, e.id);
      else if (auto.has(nodes.get(e.source).type))
        report('shadowed', e.source, 'Never taken at this priority', null, e.id);
    }
  }
  return {
    complete,
    limits: [...limits],
    states: processed,
    transitions,
    findings,
    omitted: reported.size - findings.length,
    coverage: coverage(g, [
      { status: 'passed', nodes: [...visited], edges: [...followed], deadEnds: [...dead] },
    ]),
  };
}
