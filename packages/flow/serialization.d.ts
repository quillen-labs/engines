import type {Graph,Data} from './core.js'
export const mediaLimit:number,mediaTypes:string[]
export function mediaOf(graph:Graph):Record<string,Data>
export function openProject(input:string|Graph):Graph
export function serialize(graph:Graph):string
export function readDiagram(content:unknown):Graph
export function writeDiagram(original:object,graph:Graph):Graph
export function writeDiagram(original:string|null|undefined,graph:Graph):string
