export const shapes = [
  'process',
  'decision',
  'startend',
  'io',
  'document',
  'database',
  'subprocess',
  'connector',
  'group',
  'lane',
  'frame',
  'note',
  'text',
  'comment',
  'reference',
];
export const story = [
  'entry',
  'scene',
  'dialogue',
  'choice',
  'condition',
  'action',
  'jump',
  'call',
  'ending',
];
export function registry({ nodes = {}, edges = {}, commands = [], rules = {} } = {}) {
  return {
    nodes: new Map(Object.entries(nodes)),
    edges: new Map(Object.entries(edges)),
    commands,
    rules: new Map(Object.entries(rules)),
  };
}
