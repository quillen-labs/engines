/** Plain JSON input may contain additional host fields. */
export type LegacyPoint = { x: number; y: number };
export type LegacyHandle = 'left' | 'right' | 'top' | 'bottom';
export declare const legacyNodeTypes: readonly [
  'process',
  'decision',
  'startend',
  'io',
  'note',
  'group',
];
export type LegacyNodeType = (typeof legacyNodeTypes)[number];
export interface LegacyNode {
  id: string;
  type?: LegacyNodeType;
  position: LegacyPoint;
  parentId?: string | null;
  width?: number | null;
  height?: number | null;
  measured?: { width?: number; height?: number };
  style?: Record<string, unknown> | null;
  data?: { label?: string | number | null; [key: string]: unknown } | null;
  [key: string]: unknown;
}
export interface LegacyEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: LegacyHandle | null;
  targetHandle?: LegacyHandle | null;
  type?: 'default' | 'straight' | 'step' | 'smoothstep' | 'simplebezier';
  label?: string | number | null;
  style?: Record<string, unknown> | null;
  data?: Record<string, unknown> | null;
  [key: string]: unknown;
}
export interface LegacyDiagram {
  nodes: LegacyNode[];
  edges: LegacyEdge[];
  [key: string]: unknown;
}
export type LegacyDiagramContent = string | object | null | undefined;
export type LegacyDiagramCode =
  | 'invalid'
  | 'document'
  | 'version'
  | 'node-type'
  | 'edge-type'
  | 'port'
  | 'label'
  | 'style'
  | 'geometry';
export declare class LegacyDiagramError extends TypeError {
  readonly code: LegacyDiagramCode;
  readonly path: string;
  constructor(code: LegacyDiagramCode, path: string, message: string);
}
export type LegacyInspection =
  | { supported: true; graph: LegacyDiagram }
  | { supported: false; code: LegacyDiagramCode; path: string; reason: string };
export declare function inspectLegacyDiagram(content: unknown): LegacyInspection;
export declare function importLegacyDiagram(content: unknown): LegacyDiagram;
export type LegacyObjectOutput = Omit<LegacyDiagram, 'edges'> & {
  nodes: LegacyNode[];
  edges?: LegacyEdge[];
};
export declare function exportLegacyDiagram(
  original: string | null | undefined,
  graph: LegacyDiagram,
): string;
export declare function exportLegacyDiagram(
  original: object,
  graph: LegacyDiagram,
): LegacyObjectOutput;
export declare function exportLegacyDiagram(
  original: LegacyDiagramContent,
  graph: LegacyDiagram,
): string | LegacyObjectOutput;
