import type {Data} from './core.js'
export const shapes:string[],story:string[]
export function registry(config?:{nodes?:Data;edges?:Data;commands?:unknown[];rules?:Data}):{nodes:Map<string,unknown>;edges:Map<string,unknown>;rules:Map<string,unknown>;commands:unknown[]}
export const families:Record<string,string[]>
export const names:Record<string,string>,storySymbols:Record<string,string>
export function displayName(type:string):string
export interface SymbolDefinition { path:string; lines:string; inset:number; width:number; height:number; tone:string }
export const symbols:Record<string,SymbolDefinition>
export function symbolOf(type:string):SymbolDefinition
