import type {Graph,Point,Edge,Data} from './core.js'
export function route(a:Point,b:Point,boxes?:Data[],lane?:number,options?:Data):Point[]
export function labelPoint(points:Point[]):Point
export function lanes(edges:Edge[]):Map<string,number>
export function makeRouter(boxes:Data[],cache?:Map<string,unknown>):(id:string,a:Point,b:Point,lane?:number,options?:Data)=>Point[]
export function reroute(graph:Graph,ids?:string[]|null,reset?:boolean):Graph
