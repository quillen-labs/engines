import { compileChapters } from './chapters.js';
import { checkResources } from './media.js';
export {
  chaptersOf,
  compileChapters,
  newChapter,
  withChapters,
  projectCoverage,
} from './chapters.js';
import { explore, pathTest } from './explore.js';
import { validateTest, testsFor } from './testLibrary.js';
export { testsFor, withTests } from './testLibrary.js';
import { check, clone, newId, readGraph, validId, record, safe } from './core.js';
import { story } from './extensions.js';
const scalar = (v) => ['boolean', 'string'].includes(typeof v) || Number.isFinite(v);
const auto = new Set(['entry', 'condition', 'action', 'jump']);
const required = (n) => story.includes(n.type) || n.type === 'decision';
const ops = {
  eq: (a, b) => a === b,
  ne: (a, b) => a !== b,
  gte: (a, b) => a >= b,
  lte: (a, b) => a <= b,
  gt: (a, b) => a > b,
  lt: (a, b) => a < b,
};
const rules = (list, state, mode = 'all', custom = new Map()) =>
  list[mode === 'all' ? 'every' : 'some']((c) =>
    c.all
      ? rules(c.all, state, 'all', custom)
      : c.any
        ? rules(c.any, state, 'any', custom)
        : Object.hasOwn(state, c.key) && (custom.get(c.op) ?? ops[c.op])(state[c.key], c.value),
  );
function linksFor(g) {
  const links = new Map(g.nodes.map((n) => [n.id, []]));
  for (const e of g.edges) links.get(e.source).push(e);
  for (const list of links.values())
    list.sort((a, b) => (a.data?.priority ?? 0) - (b.data?.priority ?? 0));
  return links;
}
function asGraph(input) {
  checkResources(input?.resources);
  check(
    input.runtimeVersion === undefined || input.runtimeVersion === 1,
    'Unsupported runtime version',
  );
  if (input.runtimeVersion === 1) {
    safe(input);
    return readGraph({
      ...input,
      nodes: input.nodes.map((n) => ({ ...n, position: { x: 0, y: 0 } })),
    });
  }
  return compileChapters(readGraph(input)).program;
}
export function diagnose(input, { legacyStart, initial = {}, custom = new Map() } = {}) {
  let g;
  try {
    g = asGraph(input);
  } catch (e) {
    return [{ level: 'error', message: e.message }];
  }
  const issues = [];
  const flag = (id, message, level = 'error') => issues.push({ level, id, message });
  const warn = (id, message) => flag(id, message, 'warning');
  const legacy = legacyStart !== undefined,
    entries = g.nodes.filter((n) => n.type === 'entry');
  const entry = legacyStart ?? entries[0]?.id;
  const links = linksFor(g),
    used = new Set();
  if (!legacy && entries.length !== 1) flag(entries[0]?.id, 'Exactly one entry is required');
  if (!links.has(entry) && legacy) flag(entry, 'Missing entry');
  const inventory = g.scenario?.inventory ?? {},
    vars = g.scenario?.variables ?? {},
    state = { ...vars, ...inventory, ...initial };
  if (!record(inventory) || !record(vars) || !record(initial)) flag(entry, 'Invalid declarations');
  for (const [key, value] of Object.entries(state)) {
    if (
      !validId(key) ||
      !scalar(value) ||
      (Object.hasOwn(inventory, key) &&
        (Object.hasOwn(vars, key) || !Number.isSafeInteger(value) || value < 0))
    )
      flag(entry, 'Invalid variable or inventory item: ' + key);
  }
  function inspect(list, id, effect = false) {
    if (!Array.isArray(list)) {
      flag(id, 'Invalid rules');
      return;
    }
    for (const c of list) {
      if (!effect && (c?.all || c?.any)) {
        inspect(c.all ?? c.any, id);
        continue;
      }
      const key = c?.key,
        op = c?.op,
        v = c?.value;
      used.add(key);
      if (
        !validId(key) ||
        !scalar(v) ||
        !(effect ? ['set', 'add'].includes(op) : Object.hasOwn(ops, op) || custom.has(op))
      ) {
        flag(id, 'Invalid ' + (effect ? 'effect' : 'condition'));
        continue;
      }
      if (!legacy && !Object.hasOwn(state, key)) flag(id, 'Unknown variable: ' + key);
      if (
        (!legacy && typeof state[key] !== typeof v) ||
        (['add', 'gt', 'gte', 'lte', 'lt'].includes(op) && !Number.isFinite(v))
      )
        flag(id, 'Invalid type for ' + key);
      if (Object.hasOwn(inventory, key) && (!Number.isSafeInteger(v) || (op === 'set' && v < 0)))
        flag(id, 'Invalid quantity for ' + key);
    }
  }
  const reachable = new Set(entry ? [entry] : []);
  for (const id of reachable) for (const e of links.get(id) ?? []) reachable.add(e.target);
  const canEnd = new Set(g.nodes.filter((n) => n.type === 'ending').map((n) => n.id));
  const inbound = new Map(g.nodes.map((n) => [n.id, []]));
  for (const e of g.edges) inbound.get(e.target).push(e.source);
  for (const id of canEnd) for (const src of inbound.get(id)) canEnd.add(src);
  for (const n of g.nodes) {
    const list = links.get(n.id);
    if (!legacy && !required(n)) {
      if (list.length || inbound.get(n.id).length)
        flag(n.id, 'Use scenario nodes for playable paths');
      continue;
    }
    if (!reachable.has(n.id)) warn(n.id, 'Unreachable scene');
    if (!canEnd.has(n.id)) warn(n.id, 'No path to an ending');
    if (!list.length && n.type !== 'ending' && !legacy) flag(n.id, 'Missing outcome');
    if (list.length && n.type === 'ending') flag(n.id, 'Ending cannot have outgoing choices');
    if (
      !legacy &&
      ['action', 'jump', 'entry', 'scene', 'dialogue'].includes(n.type) &&
      list.length > 1
    )
      flag(n.id, 'Use a choice or condition for multiple outcomes');
    if (n.data?.cue && (!Object.hasOwn(g.resources ?? {}, n.data.cue) || !g.resources[n.data.cue]))
      warn(n.id, 'Unresolved media cue');
    inspect(n.data?.effects ?? [], n.id, true);
    let fallback = false,
      always = false;
    for (const e of list) {
      const { when = [], effects = [], otherwise = false, priority = 0 } = e.data ?? {};
      inspect(when, e.id);
      inspect(effects, e.id, true);
      if (
        !Number.isFinite(priority) ||
        typeof otherwise !== 'boolean' ||
        (otherwise && (fallback || when?.length))
      )
        flag(e.id, 'Invalid fallback or priority');
      if (n.type === 'condition' && always && !otherwise) warn(e.id, 'Shadowed condition');
      if (otherwise) fallback = true;
      else if (!when?.length) always = true;
    }
    if (list.length && !fallback && !always) warn(n.id, 'All choices may be locked');
  }
  const indegree = new Map(g.nodes.filter((n) => auto.has(n.type)).map((n) => [n.id, 0]));
  for (const e of g.edges)
    if (indegree.has(e.source) && indegree.has(e.target))
      indegree.set(e.target, indegree.get(e.target) + 1);
  const queue = [...indegree.keys()].filter((k) => !indegree.get(k));
  for (const key of queue)
    for (const e of links.get(key))
      if (indegree.has(e.target)) {
        const v = indegree.get(e.target) - 1;
        indegree.set(e.target, v);
        if (!v) queue.push(e.target);
      }
  for (const [id, d] of indegree) if (d) warn(id, 'Possible automatic loop');
  if (!legacy)
    for (const k of Object.keys(state)) if (!used.has(k)) warn(entry, 'Unused variable: ' + k);
  return issues;
}
export function exportRuntime(input, options) {
  const g = asGraph(input),
    errors = diagnose(g, options).filter((i) => i.level === 'error');
  check(!errors.length, errors[0]?.message);
  const pick = (data = {}, keys) =>
    Object.fromEntries(keys.filter((k) => Object.hasOwn(data, k)).map((k) => [k, data[k]]));
  return {
    runtimeVersion: 1,
    id: g.id,
    revision: g.revision,
    scenario: g.scenario,
    resources: g.resources ?? {},
    nodes: g.nodes.filter(required).map(({ id, type, data }) => ({
      id,
      type,
      data: pick(data, ['label', 'text', 'speaker', 'cue', 'effects', 'outcome', 'playback']),
    })),
    edges: g.edges.map(({ id, source, target, label = '', data }) => ({
      id,
      source,
      target,
      label,
      data: pick(data, ['effects', 'when', 'otherwise', 'priority', 'hidden']),
    })),
  };
}
function eligible(all, variables, custom) {
  const matches = all.filter(
    (e) => !e.data?.otherwise && rules(e.data?.when ?? [], variables, 'all', custom),
  );
  return matches.length ? matches : all.filter((e) => e.data?.otherwise);
}
function applyEffects(n, edge, state, validate) {
  const variables = { ...state };
  for (const action of [...(n.data?.effects ?? []), ...(edge.data?.effects ?? [])]) {
    const prev = Object.hasOwn(variables, action.key) ? variables[action.key] : 0;
    if (action.op === 'add')
      check(
        Number.isFinite(prev) && Number.isFinite(prev + action.value),
        'Invalid numeric effect',
      );
    variables[action.key] = action.op === 'add' ? prev + action.value : action.value;
    validate(variables);
  }
  return variables;
}
export function exploreScenario(input, options = {}) {
  const graph = asGraph(input);
  const error = diagnose(graph, options).find((i) => i.level === 'error');
  check(!error, error?.message);
  return explore(graph, options, {
    eligible,
    applyEffects,
    auto,
    links: linksFor(graph),
    coverage: collectCoverage,
  });
}
export function testFromPath(input, path, name, { initial = {}, custom = new Map() } = {}) {
  check(Array.isArray(path) && path.every(validId), 'Invalid exploration path');
  const graph = asGraph(input);
  const entry = graph.nodes.find((n) => n.type === 'entry');
  const run = createRuntime(graph, { initial, custom, breakpoints: entry ? [entry.id] : [] });
  return recordPlaythrough(graph, pathTest(run, path), { name });
}
export function createRuntime(
  input,
  {
    start,
    initial = {},
    limit = 1000,
    custom = new Map(),
    breakpoints = [],
    traceOnly = false,
  } = {},
) {
  const g = asGraph(input),
    legacy = start !== undefined,
    issues = diagnose(g, { legacyStart: start, initial, custom });
  const err = issues.find((i) => i.level === 'error');
  check(!err, err?.message);
  check(Number.isSafeInteger(limit) && limit > 0 && limit <= 100000, 'Invalid step limit');
  const nodes = new Map(g.nodes.map((n) => [n.id, n])),
    links = linksFor(g),
    stops = breakpoints.map((p) => (typeof p === 'string' ? { id: p, kind: 'node' } : p));
  const hits = (kind, id, v) =>
    stops.some((p) => p.kind === kind && p.id === id && rules(p.when ?? [], v, 'all', custom));
  const inventory = g.scenario?.inventory ?? {};
  const origin = {
    current: start ?? g.nodes.find((n) => n.type === 'entry').id,
    variables: { ...g.scenario?.variables, ...inventory, ...initial },
  };
  let state = origin,
    history = [],
    paused = false;
  const available = (s) => eligible(links.get(s.current), s.variables, custom);
  const missing = g.nodes
    .filter((n) => (legacy || required(n)) && n.type !== 'ending' && !links.get(n.id).length)
    .map((n) => n.id);
  const unreachable = issues.filter((i) => i.message === 'Unreachable scene').map((i) => i.id);
  function snapshot() {
    const node = nodes.get(state.current),
      choices = available(state);
    const locked = links
      .get(state.current)
      .filter((e) => !choices.includes(e))
      .map((e) => ({
        ...e,
        ...explainChoice(e, state.variables, custom),
      }));
    const deadEnd = node.type !== 'ending' && !choices.length;
    return clone({
      node,
      variables: state.variables,
      initial: origin.variables,
      choices,
      locked,
      history: traceOnly ? [] : history,
      ...(state.overrides ? { overrides: state.overrides } : {}),
      paused,
      deadEnd,
      automatic: !legacy && auto.has(node.type),
      ended: node.type === 'ending',
      unreachable: traceOnly ? [] : unreachable,
      missingOutcomes: [...new Set([...(traceOnly ? [] : missing), ...(deadEnd ? [node.id] : [])])],
    });
  }
  function validateState(v) {
    for (const [k, value] of Object.entries(v))
      check(
        validId(k) &&
          scalar(value) &&
          (legacy || typeof origin.variables[k] === typeof value) &&
          (!Object.hasOwn(inventory, k) || (Number.isSafeInteger(value) && value >= 0)),
        'Invalid state for ' + k,
      );
  }
  function advance(edgeId, step = false, restart = false) {
    let next = restart ? origin : state;
    const pending = [];
    let count = 0,
      stop = false;
    while (true) {
      const n = nodes.get(next.current),
        automatic = !legacy && auto.has(n.type);
      if (edgeId == null) {
        const hit = hits('node', n.id, next.variables) && (!paused || pending.length || restart);
        if (!automatic || hit) {
          stop = !!hit;
          break;
        }
      }
      const options = available(next),
        edge = edgeId == null ? options[0] : options.find((e) => e.id === edgeId);
      if (!edge && edgeId == null) break;
      check(edge && (!automatic || edge === options[0]), 'Choice not available');
      if (automatic && ++count > limit) {
        const chain = pending.map((p) => p.current),
          i = chain.lastIndexOf(n.id);
        throw Error(
          'Automatic transition limit reached: ' +
            [...chain.slice(i < 0 ? -8 : Math.max(i, chain.length - 12)), n.id].join(' → '),
        );
      }
      const variables = applyEffects(n, edge, next.variables, validateState);
      const edgeStop = hits('edge', edge.id, next.variables);
      pending.push({ ...next, edge: edge.id, automatic });
      next = { current: edge.target, variables };
      edgeId = null;
      if (step || edgeStop) {
        stop = true;
        break;
      }
    }
    if (restart) history = pending;
    else if (!traceOnly) for (const h of pending) history.push(h);
    state = next;
    paused = stop;
    return snapshot();
  }
  function back(single = false) {
    let prior = history.pop();
    while (!single && prior?.automatic && history.length) prior = history.pop();
    if (prior) {
      state = {
        current: prior.current,
        variables: prior.variables,
        ...(prior.overrides ? { overrides: prior.overrides } : {}),
      };
      paused = single || prior.automatic;
    }
    return snapshot();
  }
  function save() {
    return clone({ saveVersion: 1, id: g.id, revision: g.revision, state, history, paused });
  }
  function restore(value) {
    safe(value);
    const file = clone(value);
    check(
      file.saveVersion === 1 &&
        file.id === g.id &&
        file.revision === g.revision &&
        Array.isArray(file.history),
      'Save belongs to a different project revision',
    );
    const chain = [...file.history, file.state];
    check(chain[0].current === origin.current, 'Invalid save entry');
    for (const [i, s] of chain.entries()) {
      check(
        nodes.has(s.current) &&
          record(s.variables) &&
          Object.keys(origin.variables).every((k) => Object.hasOwn(s.variables, k)),
        'Invalid save',
      );
      validateState(s.variables);
      if (s.overrides !== undefined) {
        check(
          record(s.overrides) &&
            Object.entries(s.overrides).every(([k, v]) => s.variables[k] === v),
          'Invalid save overrides',
        );
        validateState(s.overrides);
      }
      if (i < file.history.length) {
        const choices = available(s),
          automatic = !legacy && auto.has(nodes.get(s.current).type);
        check(
          s.automatic === automatic &&
            (!automatic || choices[0]?.id === s.edge) &&
            choices.some((e) => e.id === s.edge && e.target === chain[i + 1].current),
          'Broken save history',
        );
      }
    }
    state = file.state;
    history = file.history;
    paused = !!file.paused;
    return snapshot();
  }
  advance(null, false, true);
  return {
    snapshot,
    choose: (id) => {
      check(validId(id), 'Invalid choice');
      return advance(id);
    },
    back,
    save,
    restore,
    seek: (i) => {
      check(Number.isInteger(i) && i >= 0 && i < history.length, 'Unknown execution step');
      const h = history[i];
      history = history.slice(0, i);
      state = {
        current: h.current,
        variables: h.variables,
        ...(h.overrides ? { overrides: h.overrides } : {}),
      };
      paused = true;
      return snapshot();
    },
    restart: () => advance(null, false, true),
    pause: () => {
      paused = true;
      return snapshot();
    },
    resume: () => advance(null),
    step: (id) => advance(id ?? available(state)[0]?.id, true),
    override: (patch) => {
      safe(patch);
      check(record(patch), 'Invalid overrides');
      const variables = { ...state.variables, ...patch };
      validateState(variables);
      state = { ...state, variables, overrides: { ...state.overrides, ...patch } };
      return snapshot();
    },
  };
}
export const scenario = (g, start, initial = {}) => createRuntime(g, { start, initial });

export function compareStates(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => before[key] !== after[key])
    .map((key) => ({ key, before: before[key], after: after[key] }));
}
export function explainChoice(edge, state, custom = new Map()) {
  const names = { eq: '=', ne: '≠', gte: '≥', lte: '≤', gt: '>', lt: '<' };
  function group(list, mode) {
    const children = list.map((c) => {
      if (c.all || c.any) return group(c.all ?? c.any, c.all ? 'all' : 'any');
      const actual = state[c.key],
        passed = rules([c], state, 'all', custom);
      return {
        key: c.key,
        op: c.op,
        actual,
        expected: c.value,
        passed,
        text:
          c.key +
          ' ' +
          (names[c.op] ?? c.op) +
          ' ' +
          String(c.value) +
          ' · current ' +
          String(actual ?? 'undeclared'),
      };
    });
    return { mode, children, passed: children[mode === 'all' ? 'every' : 'some']((c) => c.passed) };
  }
  const evaluation = group(edge.data?.when ?? [], 'all');
  const text = (v) =>
    v.children ? v.children.map(text).join(v.mode === 'all' ? ' and ' : ' or ') : v.text;
  return {
    evaluation,
    reason: edge.data?.otherwise
      ? 'Another branch matched'
      : text(evaluation) || 'Always available',
  };
}
export function recordPlaythrough(
  graph,
  turn,
  {
    name = 'New playthrough',
    description = '',
    initial = turn.initial ?? { ...graph.scenario?.variables, ...graph.scenario?.inventory },
    keys = Object.keys(turn.variables),
    id = newId(),
  } = {},
) {
  const steps = turn.history.map((s, i) => ({
    source: s.current,
    edge: s.edge,
    automatic: s.automatic,
    target: turn.history[i + 1]?.current ?? turn.node.id,
    ...(s.overrides ? { overrides: s.overrides } : {}),
  }));
  return validateTest(
    clone({
      id,
      name,
      description,
      revision: graph.revision,
      initial,
      steps,
      destination: turn.node.id,
      ended: turn.ended,
      expected: Object.fromEntries(keys.map((k) => [k, turn.variables[k]])),
      ...(turn.overrides ? { overrides: turn.overrides } : {}),
    }),
  );
}
export function replayPlaythrough(graph, test, { signal, limit = 1000, custom = new Map() } = {}) {
  const nodes = [],
    edges = [],
    deadEnds = [];
  let current,
    index = 0;
  const result = (status, message, extra = {}) => ({
    id: test?.id,
    status,
    message,
    index,
    node: current?.node.id,
    edge: test?.steps?.[index]?.edge,
    nodes,
    edges,
    deadEnds,
    ...extra,
  });
  try {
    graph = compileChapters(graph).program;
    validateTest(test);
    if (signal?.aborted) return result('stopped', 'Cancelled');
    const entry = graph.nodes.find((n) => n.type === 'entry');
    const lookup = new Map(graph.edges.map((e) => [e.id, e])),
      ids = new Set(graph.nodes.map((n) => n.id));
    const declarations = { ...graph.scenario?.variables, ...graph.scenario?.inventory };
    if (Object.entries(test.initial).some(([k, v]) => typeof declarations[k] !== typeof v))
      return result('invalid', 'Initial variable missing or changed type');
    for (const step of test.steps)
      if (!lookup.has(step.edge) || !ids.has(step.source) || !ids.has(step.target)) {
        current = { node: { id: step.source } };
        index = test.steps.indexOf(step);
        return result('invalid', 'A recorded node or connection was removed');
      }
    const run = createRuntime(graph, {
      initial: test.initial,
      limit,
      custom,
      breakpoints: [entry?.id].filter(Boolean),
      traceOnly: true,
    });
    current = run.snapshot();
    nodes.push(current.node.id);
    let autoCount = 0;
    for (const step of test.steps) {
      if (signal?.aborted) return result('stopped', 'Cancelled');
      const edge = lookup.get(step.edge);

      if (
        step.source !== current.node.id ||
        edge.source !== step.source ||
        edge.target !== step.target ||
        current.automatic !== step.automatic
      )
        return result('diverged', 'The recorded path changed');
      if (step.overrides) current = run.override(step.overrides);
      if (current.deadEnd) deadEnds.push(current.node.id);
      const choice = current.choices.find((e) => e.id === step.edge);
      if (!choice)
        return result(
          'blocked',
          current.locked.find((e) => e.id === step.edge)?.reason ?? 'Choice unavailable',
        );
      if (step.automatic && current.choices[0].id !== step.edge)
        return result('diverged', 'A different automatic branch has priority');
      autoCount = step.automatic ? autoCount + 1 : 0;
      if (autoCount > limit) return result('stopped', 'Automatic transition limit reached');
      current = run.step(step.edge);
      edges.push(step.edge);
      nodes.push(current.node.id);
      index++;
    }
    if (test.overrides) current = run.override(test.overrides);
    if (current.deadEnd) deadEnds.push(current.node.id);
    if (!ids.has(test.destination)) return result('invalid', 'Expected destination is missing');
    if (test.destination !== current.node.id || test.ended !== current.ended)
      return result('failed', 'Unexpected final destination');
    const changes = compareStates(
      test.expected,
      Object.fromEntries(Object.keys(test.expected).map((k) => [k, current.variables[k]])),
    );
    return changes.length
      ? result('failed', 'State assertion failed', { changes })
      : result('passed', 'All checkpoints matched');
  } catch (e) {
    return result(
      e.message.includes('limit') ? 'stopped' : current ? 'failed' : 'invalid',
      e.message,
    );
  }
}
export function collectCoverage(graph, results) {
  graph = compileChapters(graph).program;
  const seen = new Set(),
    followed = new Set(),
    dead = new Set(),
    failed = new Set(),
    missed = new Set();
  for (const r of results) {
    for (const id of r.nodes) seen.add(id);
    for (const id of r.edges) followed.add(id);
    for (const id of r.deadEnds ?? []) dead.add(id);
    if (!['passed', 'stopped'].includes(r.status)) {
      failed.add(r.node);
      missed.add(r.edge);
    }
  }
  const playable = graph.nodes.filter(required),
    ids = new Set(playable.map((n) => n.id));
  const links = graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  const status = (list, visits, failures) =>
    Object.fromEntries(
      list.map(({ id }) => [
        id,
        failures.has(id) ? 'failed' : visits.has(id) ? 'visited' : 'unvisited',
      ]),
    );
  const count = (list, visits) => ({
    total: list.length,
    hit: list.filter((e) => visits.has(e.id)).length,
  });
  const automaticIds = new Set(playable.filter((n) => auto.has(n.type)).map((n) => n.id));
  return {
    nodes: status(playable, seen, failed),
    edges: status(links, followed, missed),
    deadEnds: [...dead],
    counts: {
      Scenes: count(
        playable.filter((n) => n.type === 'scene'),
        seen,
      ),
      Dialogue: count(
        playable.filter((n) => n.type === 'dialogue'),
        seen,
      ),
      Choices: count(
        links.filter((e) => !automaticIds.has(e.source)),
        followed,
      ),
      Automatic: count(
        links.filter((e) => automaticIds.has(e.source)),
        followed,
      ),
      Endings: count(
        playable.filter((n) => n.type === 'ending'),
        seen,
      ),
    },
  };
}
export function runTestSuite(graph, cases = testsFor(graph), options = {}) {
  graph = compileChapters(graph).program;
  const results = cases.map((test, i) => {
    const r = replayPlaythrough(graph, test, options);
    options.onProgress?.(i + 1, cases.length);
    return r;
  });
  return { results, coverage: collectCoverage(graph, results) };
}
