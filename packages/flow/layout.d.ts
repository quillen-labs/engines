import type {Graph,Node,Data} from './core.js'
export function size(node:Node):{w:number;h:number}
export function components(ids:Iterable<string>,out:Map<string,string[]>,back:Map<string,string[]>):string[][]
export function layout(graph:Graph,options?:Data):Graph
export function editSelection(graph:Graph,ids:string[],action:string):Graph
