export interface LayoutRequest {graph:import('./core.js').Graph;options:Record<string,unknown>}
export type LayoutResponse={graph:import('./core.js').Graph}|{error:string}
