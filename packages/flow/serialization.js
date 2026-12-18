import { mediaOf } from './media.js';
export { mediaOf, mediaTypes, mediaLimit } from './media.js';
import { chaptersOf } from './chapters.js';
import { testsFor } from './testLibrary.js';
import { validId, readGraph, project, check, record } from './core.js';
export function openProject(input) {
  const g = readGraph(input);
  check(g.runtimeVersion === undefined, 'Open an editable project');
  const kind =
    g.kind ??
    (g.scenario ||
    g.nodes.some((n) => ['entry', 'scene', 'ending', 'dialogue', 'choice'].includes(n.type))
      ? 'scenario'
      : 'diagram');
  check(['diagram', 'scenario'].includes(kind), 'Unknown project kind');
  const result = { ...project(kind, 'Imported project'), ...g, kind, quillenFlowVersion: 2 };
  check(
    typeof result.metadata?.title === 'string' &&
      typeof result.id === 'string' &&
      result.id.length > 0 &&
      Number.isSafeInteger(result.revision) &&
      result.revision >= 0,
    'Invalid project metadata',
  );
  if (kind === 'scenario') {
    check(
      record(result.scenario) &&
        record(result.scenario.variables ?? {}) &&
        record(result.scenario.inventory ?? {}),
      'Invalid scenario',
    );
    const { variables = {}, inventory = {} } = result.scenario;
    check(
      result.scenario.variables !== null && result.scenario.inventory !== null,
      'Invalid declarations',
    );
    for (const [key, value] of Object.entries(inventory))
      check(
        validId(key) && !Object.hasOwn(variables, key) && Number.isSafeInteger(value) && value >= 0,
        'Invalid inventory item',
      );
    for (const key of Object.keys(variables)) check(validId(key), 'Invalid variable name');
    for (const v of Object.values({ ...result.scenario.variables, ...result.scenario.inventory }))
      check(['string', 'number', 'boolean'].includes(typeof v), 'Invalid state value');
  }
  check(record(result.resources ?? {}), 'Invalid resources');
  for (const ref of Object.values(result.resources ?? {}))
    check(
      typeof ref === 'string' && !/^\s*(javascript|data|file|vbscript):/i.test(ref),
      'Unsafe media reference',
    );
  function ruleList(rows, depth = 0) {
    if (rows === undefined) return;
    check(Array.isArray(rows) && depth < 12, 'Invalid rule list');
    for (const row of rows) {
      check(record(row), 'Invalid rule');
      if (row.any !== undefined || row.all !== undefined) {
        check(!(row.any && row.all), 'Ambiguous condition group');
        ruleList(row.any, depth + 1);
        ruleList(row.all, depth + 1);
      } else
        check(
          typeof row.key === 'string' &&
            typeof row.op === 'string' &&
            ['number', 'string', 'boolean'].includes(typeof row.value),
          'Invalid rule value',
        );
    }
  }
  const chapters = chaptersOf(result);
  for (const chapter of chapters) readGraph({ nodes: chapter.nodes, edges: chapter.edges });
  for (const part of [result, ...chapters])
    for (const item of [...part.nodes, ...part.edges]) {
      const d = item.data ?? {};
      for (const v of [item.label, d.label, d.text, d.speaker, d.cue, d.outcome])
        check(v == null || typeof v === 'string' || typeof v === 'number', 'Invalid text');
      if (item.type === 'call')
        check(d.chapterId == null || typeof d.chapterId === 'string', 'Invalid chapter reference');
      if (kind === 'scenario') {
        ruleList(d.when);
        ruleList(d.effects);
      }
    }
  check(result.extensions === undefined || record(result.extensions), 'Invalid extensions');
  mediaOf(result);
  testsFor(result);
  return result;
}
export const serialize = (g) => JSON.stringify(readGraph(g), null, 2);
export function readDiagram(content) {
  const g = readGraph(content == null || content === '' ? { nodes: [], edges: [] } : content);
  check(
    !g.scenario && (!g.kind || g.kind === 'diagram'),
    'Open this project in QuillenFlow Studio',
  );
  return g;
}
export const writeDiagram = (original, g) =>
  typeof original === 'object' && original !== null
    ? readDiagram(g)
    : JSON.stringify(readDiagram(g));
