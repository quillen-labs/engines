// Normalized geometry shared by the canvas and shape picker. Keep display names out of saved IDs.
export const families = {
  Flowchart: ['process', 'decision', 'startend', 'io', 'subprocess'],
  Basics: ['rectangle', 'rounded', 'circle', 'ellipse', 'diamond', 'triangle', 'hexagon'],
  Data: ['database', 'document', 'documents', 'storage', 'manualinput'],
  Operations: ['preparation', 'delay', 'display', 'manual'],
  Connections: ['junction', 'connector', 'offpage'],
  Organization: ['group', 'lane', 'verticalLane', 'frame'],
  Annotation: ['text', 'note', 'comment', 'callout', 'reference'],
};
export const shapes = Object.values(families).flat();
export const names = {
  startend: 'Start / End',
  io: 'Input / Output',
  documents: 'Multi-document',
  storage: 'Stored data',
  manualinput: 'Manual input',
  manual: 'Manual operation',
  lane: 'Swimlane',
  verticalLane: 'Vertical lane',
  offpage: 'Off-page link',
};
export const displayName = (type) =>
  Object.hasOwn(names, type) ? names[type] : type[0].toUpperCase() + type.slice(1);
export const storySymbols = {
  entry: 'startend',
  ending: 'startend',
  scene: 'process',
  dialogue: 'rounded',
  choice: 'diamond',
  condition: 'decision',
  action: 'process',
  call: 'subprocess',
  jump: 'connector',
};
const rect = 'M1 1H99V99H1Z';
const diamond = 'M50 1L99 50 50 99 1 50Z';
const oval = 'M1 50a49 49 0 1 1 98 0a49 49 0 1 1 -98 0Z';
const hex = 'M14 1H86L99 50 86 99H14L1 50Z';
const round = 'M10 1H90Q99 1 99 19V81Q99 99 90 99H10Q1 99 1 81V19Q1 1 10 1Z';
const wave = 'M1 1H99V88C64 56 40 122 1 88Z';
// path, interior lines, text padding (percent), default width, height, accent
const outlines = {
  process: [rect],
  rectangle: [rect],
  rounded: [round],
  decision: [diamond, '', 25, 196, 126, '#d58a26'],
  diamond: [diamond, '', 25, 170, 112, '#d58a26'],
  circle: [oval, '', 17, 108, 108],
  ellipse: [oval, '', 16],
  triangle: ['M50 1L99 99H1Z', '', 29, 154, 124, '#d58a26'],
  hexagon: [hex, '', 15],
  preparation: [hex, '', 15, 192, 86, '#138b89'],
  startend: ['M24 1H76A23 49 0 0 1 76 99H24A23 49 0 0 1 24 1Z', '', 14, 160, 68, '#138b76'],
  io: ['M13 1H99L87 99H1Z', '', 14, 192, 86, '#3585cf'],
  subprocess: [rect, 'M8 1V99M92 1V99', 11],
  database: [
    'M1 16A49 15 0 0 1 99 16V84A49 15 0 0 1 1 84Z',
    'M1 16A49 15 0 0 0 99 16',
    12,
    152,
    112,
    '#3585cf',
  ],
  document: [wave, '', 10, 170, 98, '#3585cf'],
  documents: [
    'M1 15H8V8H15V1H99V73H92V80H85V88C56 56 33 122 1 88Z',
    'M8 15H85V80M15 8H92V73',
    17,
    174,
    102,
    '#3585cf',
  ],
  storage: ['M15 1H99C81 20 81 80 99 99H15C-4 98 -4 2 15 1Z', '', 16, 192, 86, '#3585cf'],
  manualinput: ['M1 24L99 1V99H1Z', '', 11],
  manual: ['M1 1H99L83 99H17Z', '', 17],
  delay: ['M1 1H75A24 49 0 0 1 75 99H1Z', '', 14, 174, 86, '#b16438'],
  display: ['M16 1H78C106 1 106 99 78 99H16L1 50Z', '', 16],
  connector: [oval, '', 14, 68, 68, '#138b89'],
  junction: [oval, '', 0, 24, 24, '#7664dd'],
  offpage: ['M1 1H99V73L50 99 1 73Z', '', 12, 116, 94],
  lane: [rect, 'M13 1V99'],
  verticalLane: [rect, 'M1 13H99'],
  callout: ['M1 1H99V78H33L16 99V78H1Z', '', 9],
  note: ['M1 1H88L99 23V99H1Z', 'M88 1V23H99', 12, 168, 104, '#c38d28'],
  comment: [round, '', 10, 172, 90, '#c38d28'],
  reference: [rect, 'M7 1V99'],
  frame: [rect],
  group: [round],
  text: [rect, 'M30 30H70M50 30V70'],
};
export const symbols = Object.fromEntries(
  Object.entries(outlines).map(
    ([id, [path, lines = '', inset = 9, width = 192, height = 86, tone = '#8065dd']]) => [
      id,
      { path, lines, inset, width, height, tone },
    ],
  ),
);
export function symbolOf(type) {
  return symbols[
    Object.hasOwn(storySymbols, type)
      ? storySymbols[type]
      : Object.hasOwn(symbols, type)
        ? type
        : 'process'
  ];
}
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
