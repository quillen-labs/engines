import type {Point,Shape,Scene} from './core.js'
export type DrawingPath = Pick<CanvasPath, 'moveTo'|'lineTo'|'arc'|'ellipse'|'quadraticCurveTo'|'closePath'>
export function pathFor(e:Shape):Path2D
export function pathFor<T extends DrawingPath>(e:Shape,createPath:()=>T):T
export interface Marker<T>{path:T;fill:boolean;hollow:boolean}
export function markerPaths(e:Shape):Marker<Path2D>[]
export function markerPaths<T extends DrawingPath>(e:Shape,createPath:()=>T):Marker<T>[]
export function fontFamilyFor(e:Shape):string
export function fontsReady():Promise<void>
export function layout(e:Shape):{lines:string[];width:number;height:number;lineHeight:number;matrix:[number,number,number,number,number,number]}
export function boxPoint(e:Shape,p:Point):Point
export function frameChain(e:Shape,frames:Map<string,Shape>):Shape[]
export function closed(e:Shape):boolean
export interface PreviewOptions {theme?:'light'|'dark';scale?:number;padding?:number}
/** Opaque themed display snapshot. Use exportPNG for gallery and file output. */
export function renderPreviewPNG(input:Scene|string,options?:PreviewOptions):Promise<Blob>
export interface ExportOptions {scale?:number;background?:string|null;padding?:number}
export function decodeImages(scene:Scene):Promise<Map<string,HTMLImageElement>>
export function paint(ctx:CanvasRenderingContext2D,e:Shape,images?:Map<string,HTMLImageElement>,frames?:Map<string,Shape>):void
export function hit(ctx:CanvasRenderingContext2D,e:Shape,point:Point,tolerance:number,frames?:Map<string,Shape>):boolean
export function exportPNG(input:Scene|string,options?:ExportOptions):Promise<Blob>
