import type { ContextUsage } from './contextProtocol.ts';

export interface DiagnosticSnapshot { text:string; truncated:boolean; characters:number }
export interface UpstreamDiagnostic {
  endpoint: string;
  request:DiagnosticSnapshot;
  response?:DiagnosticSnapshot;
  httpStatus?:number; responseHeaders?:Record<string,string>; requestId?:string;
  error?:{name:string;category:string;message:string;hint:string;stack?:string;cause?:string};
}

export interface RequestDiagnostic extends UpstreamDiagnostic {
  id:string; step:number; attempt:number; startedAt:number; endedAt?:number;
  model:string; protocol:string;
  status:'running'|'completed'|'failed'|'cancelled';
  finishReason?:string|null;
  usage?:ContextUsage;
}

export interface ModelPrice {
  provider:string;model:string;input:number;output:number;cacheRead?:number;cacheWrite?:number;
  tiers?:{above:number;input:number;output:number;cacheRead?:number;cacheWrite?:number}[];
}
export interface CostEstimate {
  status:'estimated'|'unknown'; usd?:number; source:'models.dev'; fetchedAt?:string;
  provider?:string;model?:string;match?:'provider'|'reference';reason?:string;
  rates?:{input:number;output:number;cacheRead?:number;cacheWrite?:number};
  tokensEstimated:boolean;notes:string[];
}
