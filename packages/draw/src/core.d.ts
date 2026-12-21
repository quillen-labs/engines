export type Point=[number,number]
export type Box=[number,number,number,number]
export interface Viewport {x:number;y:number;zoom:number}
export interface TextStyle {
  font: 'Caveat' | 'Inter' | 'JetBrains Mono'
  size: number
  align: 'left' | 'center' | 'right'
  stroke: string
  opacity: number
}
export interface Label extends TextStyle { textVersion: 1; text: string; wrapWidth?: number }
export interface Ink {legacyNib?:'pressure'|'spacing';minimum:number; pressure:number; smoothing:number; stabilization:number; taper:number; opacity:number}
export interface Shape {
  link?:string|null
  labelLink?:string|null
  legacyFrame?:true
  frameId?:string
  frameName?:string|null
  fixedSegments?:number[]
  route?: 'curve'|'elbow'
  markers?: {start:string|null;end:string|null}
  crop?: {x:number;y:number;width:number;height:number;naturalWidth:number;naturalHeight:number}
  fileId?: string
  scale?: [1 | -1, 1 | -1]
  bindings?: {start?:string; end?:string}
  strokeVersion?: 2
  ink?: Ink
  fragment?: true
  label?: Label
  textVersion?: 1
  text?: string
  font?: TextStyle['font']
  size?: number
  align?: TextStyle['align']
  wrapWidth?: number
  id:string;type:string;points:[number,number,number?][];width:number;[key:string]:unknown}
export interface Scene {type:'quillendraw';quillenDrawVersion:1;elements:Shape[];files:Record<string,unknown>;appState:Record<string,unknown>;layers:unknown[];extensions:Record<string,unknown>}
export interface Command {type:string;ids?:string[];[key:string]:unknown}
export interface HistoryOptions {maxSteps?:number;maxBytes?:number}
export const types:string[],limit:number
export function emptyScene():Scene
export function world(point:Point,v:Viewport):Point
export function screen(point:Point,v:Viewport):Point
export function color(value:unknown):boolean
export function uid():string
export function validate(e:Shape):Shape
export function readScene(input:unknown):Scene
export function bounds(e:Shape):Box
export function extent(elements:Shape[]):Box
export function move(e:Shape,dx:number,dy:number):Shape
export class SpatialIndex {constructor(elements:Shape[]);elements:Shape[];frames:Map<string,Shape>;query(box:Box):Shape[]}
export function copies(elements:Shape[],dx?:number,dy?:number):Shape[]
export function command(scene:Scene,action:Command):Scene
export function history(initial:Scene|string,options?:HistoryOptions):{readonly value:Scene;readonly canUndo:boolean;readonly canRedo:boolean;execute(action:Command):boolean;undo():boolean;redo():boolean}
