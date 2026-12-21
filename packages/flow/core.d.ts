export type Data=Record<string,unknown>
export interface Point {x:number;y:number}
export interface Node extends Data {id:string; type:string; position:Point; data:Data & {label?:string}; parentId?:string}
export interface Edge extends Data {id:string; source:string; target:string; label?:string; data?:Data}
export interface Graph extends Data {nodes:Node[]; edges:Edge[]; quillenFlowVersion?:number; kind?:string; id?:string; revision?:number}
export const sides:string[],containers:string[]
export function newId():string
export function clone<T>(value:T):T
export function record(value:unknown):value is Data
export function validId(value:unknown):boolean
export function check(value:unknown,message:string):asserts value
export function safe(value:unknown,depth?:number):void
export function ports(node:Node):Array<{id:string;side:string}>
export function readGraph(input:unknown):Graph
export function project(kind?:string,title?:string):Graph
export function node(type:string,position:Point,label?:string):Node
export function absolute(node:Node,byId:Map<string,Node>):Point
export function remove(graph:Graph,ids:string[],links?:string[]):Graph
export function fragment(graph:Graph,ids:string[]):Graph
export function paste(graph:Graph,part:Graph,offset?:Point):Graph
export function history(initial:Graph,limit?:number):{readonly value:Graph;readonly canUndo:boolean;readonly canRedo:boolean;commit(next:Graph,key?:string|null):Graph;undo():Graph;redo():Graph}
export function branchLabel(graph:Graph,source:string):string
export function insertWaypoint(graph:Graph,edge:Edge,pos:Point):Point[]
export function splitConnection(graph:Graph,id:string,block:Node):Graph
