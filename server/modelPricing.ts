import catalog from './modelPricingCatalog.json' with { type: 'json' };
import type { ModelPrice,CostEstimate } from '../src/director/modelDiagnostics.ts';
import { sumContext, type ContextUsage } from '../src/director/contextProtocol.ts';
import { modelProviderForUrl } from '../src/director/modelProviders.ts';

const catalogPrices = new Map((catalog.models as ModelPrice[]).map(price => [`${price.provider}:${price.model}`, price]));

export function estimateModelCost(configuredModel: string, baseUrl: string, usage: ContextUsage): CostEstimate {
  const mapped = modelProviderForUrl(baseUrl);
  const provider = mapped === 'gemini' ? 'google' : mapped;
  const model = usage.resolvedModel ?? configuredModel;
  const direct = catalogPrices.get(`${provider}:${model}`) ?? catalogPrices.get(`${provider}:${configuredModel}`);
  const prefix=model.split('/')[0];
  const vendor=prefix==='openai'||prefix==='anthropic'||prefix==='google'||prefix==='deepseek'?prefix:model.startsWith('claude-')?'anthropic':/^(gpt-|o[134](?:-|$))/.test(model)?'openai':model.startsWith('gemini-')?'google':model.startsWith('deepseek-')?'deepseek':undefined;
  const modelId=vendor===prefix?model.slice(prefix.length+1):model;
  const reference = vendor ? catalogPrices.get(`${vendor}:${modelId}`) : undefined;
  const matched=direct??reference;
  const input = usage.reportedInputTokens ?? sumContext(usage.counts) - (usage.counts.output ?? 0);
  const output=usage.reportedOutputTokens??usage.counts.output??0;
  const tokensEstimated=usage.reportedInputTokens===undefined||usage.reportedOutputTokens===undefined;
  const common={source:'models.dev' as const,fetchedAt:catalog.fetchedAt,tokensEstimated,notes:[] as string[]};
  if(!matched)return {...common,status:'unknown',reason:'模型 ID 没有匹配的计价项'};
  const tier = matched.tiers?.find(tier => input > tier.above);
  const rates=tier??matched;
  const cached=usage.cachedInputTokens??0,written=usage.cacheWriteTokens??0;
  const notes:string[]=[];
  if(!direct)notes.push('使用同名原厂模型参考价，不代表当前网关实际账单');
  if(cached+written>input) return {...common,status:'unknown',provider:matched.provider,model:matched.model,reason:'缓存 Token 与输入 Token 不一致，无法可靠估算'};
  if(cached&&rates.cacheRead===undefined)notes.push('缺少缓存读取单价，按普通输入单价估算');
  if(written&&rates.cacheWrite===undefined)notes.push('缺少缓存写入单价，按普通输入单价估算');
  if(tier)notes.push(`使用输入超过 ${tier.above} Token 的价格档`);
  const usd=((input-cached-written)*rates.input+cached*(rates.cacheRead??rates.input)+written*(rates.cacheWrite??rates.input)+output*rates.output)/1_000_000;
  return {...common,status:'estimated',usd,provider:matched.provider,model:matched.model,match:direct?'provider':'reference',rates:{input:rates.input,output:rates.output,cacheRead:rates.cacheRead,cacheWrite:rates.cacheWrite},notes};
}
