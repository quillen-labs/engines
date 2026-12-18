import type {Point,Shape,Scene} from './core.js'
export interface ExportOptions {scale?:number;background?:string|null;padding?:number}
export function paint(ctx:CanvasRenderingContext2D,e:Shape):void
export function hit(ctx:CanvasRenderingContext2D,e:Shape,point:Point,tolerance:number):boolean
export function exportPNG(input:Scene|string,options?:ExportOptions):Promise<Blob>
