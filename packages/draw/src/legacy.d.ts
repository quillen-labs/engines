import type { Scene } from './core.js'
export interface LegacyElement {
  id: string
  type: string
  x?: number
  y?: number
  angle?: number
  width?: number
  height?: number
  points?: readonly (readonly [number, number])[]
  pressures?: readonly number[]
  groupIds?: readonly string[]
  isDeleted?: boolean
  [field: string]: unknown
}
export interface LegacyFile {
  id?: string
  mimeType: string
  dataURL: string
  [field: string]: unknown
}
export interface LegacyDocument {
  type?: never
  version?: 1 | 2
  elements: readonly LegacyElement[]
  appState?: Record<string, unknown>
  files?: Record<string, LegacyFile>
  [field: string]: unknown
}
export type LegacyInput = string | LegacyDocument
export interface LegacyIssue {
  code: string
  message: string
  id?: string
}
export interface LegacyInspection {
  supported: boolean
  unsupported: LegacyIssue[]
  warnings: LegacyIssue[]
}
export interface LegacyWriteOptions {
  deletedIds?: readonly string[]
  allowApproximateInk?: boolean
}
export class LegacyConversionError extends Error {
  constructor(unsupported: LegacyIssue[])
  readonly unsupported: LegacyIssue[]
}
export function inspectLegacy(input: unknown): LegacyInspection
export function importLegacy(input: LegacyInput): Scene
export function prepareLegacy(input: LegacyInput): Promise<Scene>
export function exportLegacy(
  scene: Scene | string,
  original: LegacyInput,
  options?: LegacyWriteOptions,
): LegacyDocument
export function serializeLegacy(
  scene: Scene | string,
  original: LegacyInput,
  options?: LegacyWriteOptions,
): string
