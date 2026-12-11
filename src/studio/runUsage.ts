import { sumContext, type ContextUsage } from '../director/contextProtocol.ts';
import type { ProjectMessage } from './projectStore.ts';

export function usageTokens(usage:ContextUsage) {
  const estimatedInput = sumContext(usage.counts) - (usage.counts.output ?? 0);
  return {input:usage.reportedInputTokens??estimatedInput,output:usage.reportedOutputTokens??usage.counts.output??0,
    estimated:usage.reportedInputTokens===undefined||usage.reportedOutputTokens===undefined};
}
export function messageUsages(message:ProjectMessage) {
  const rows=new Map<string,ContextUsage>();
  for(const usage of [...(message.modelRequests??[]).flatMap(request=>request.usage?[request.usage]:[]),...message.modelUsage??[]]) {
    rows.set(usage.requestKey??`${message.id}:${usage.step}`,usage);
  }
  return [...rows.values()];
}
export function summarizeRunUsage(messages:ProjectMessage[]) {
  const groups = messages.map(messageUsages);
  const usages = groups.flat();
  let input=0,output=0,estimated=0,usd=0,priced=0;
  for(const usage of usages){const tokens=usageTokens(usage);input+=tokens.input;output+=tokens.output;if(tokens.estimated)estimated++;
    if (usage.cost?.status === 'estimated' && usage.cost.usd !== undefined) { usd += usage.cost.usd; priced++; }
  }
  const missing = groups.filter(group => !group.length).length;
  return { input, output, estimated, usd, priced, unknownCosts: usages.length - priced + missing, missing, requests: usages.length };
}
export function tokenLabel(usage:ContextUsage) {const counts=usageTokens(usage);return `${counts.estimated?'≈ ':''}${counts.input.toLocaleString()} 入 · ${counts.output.toLocaleString()} 出`;}
export function costLabel(usd:number) {return usd===0?'$0.000000':usd<.000001?'< $0.000001':`$${usd.toFixed(6)}`;}
