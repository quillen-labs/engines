import { check, record, validId, safe, clone } from './core.js';
function state(v) {
  check(
    record(v) &&
      Object.entries(v).every(
        ([k, x]) => validId(k) && (['string', 'boolean'].includes(typeof x) || Number.isFinite(x)),
      ),
    'Invalid test state',
  );
}
export function validateTest(test) {
  safe(test);
  check(
    validId(test?.id) &&
      validId(test.name) &&
      typeof test.description === 'string' &&
      Number.isSafeInteger(test.revision) &&
      test.revision >= 0,
    'Invalid test identity',
  );
  check(Array.isArray(test.steps) && test.steps.length <= 100000, 'Invalid test path');
  state(test.initial);
  state(test.expected);
  check(validId(test.destination) && typeof test.ended === 'boolean', 'Invalid final checkpoint');
  for (const step of test.steps) {
    check(
      validId(step?.source) &&
        validId(step.edge) &&
        validId(step.target) &&
        typeof step.automatic === 'boolean',
      'Invalid test step',
    );
    if (step.overrides !== undefined) state(step.overrides);
  }
  if (test.overrides !== undefined) state(test.overrides);
  return test;
}
export function testsFor(g) {
  const suite = g.extensions?.quillenFlowTests;
  if (suite === undefined) return [];
  check(suite?.version === 1 && Array.isArray(suite.cases), 'Unsupported playthrough library');
  const ids = new Set();
  for (const test of suite.cases) {
    validateTest(test);
    check(!ids.has(test.id), 'Duplicate test identity');
    ids.add(test.id);
  }
  return suite.cases;
}
export function withTests(g, cases) {
  check(g.kind === 'scenario', 'Scenario required');
  const result = {
    ...g,
    extensions: {
      ...g.extensions,
      quillenFlowTests: { ...g.extensions?.quillenFlowTests, version: 1, cases: clone(cases) },
    },
  };
  testsFor(result);
  return result;
}
