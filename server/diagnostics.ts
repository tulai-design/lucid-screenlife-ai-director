import type { DiagnosticSnapshot, UpstreamDiagnostic } from '../src/director/modelDiagnostics.ts';
import { ArtifactValidationError } from '../src/director/artifactValidation.ts';

const CAP=96_000;
const privateFields = 'authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-goog-api-key|x-subscription-token|api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|signature|thought_signature|thoughtSignature|encrypted_content|reasoning_content|reasoning_details|thinking';
const privateKey = new RegExp(`^(?:${privateFields})$`, 'i');
const privateText = new RegExp(`("(?:${privateFields})"\\s*:\\s*")(?:\\\\.|[^"\\\\])*`, 'gi');
const cleanString=(text:string,secrets:readonly string[])=>{
  let value=text;
  for(const secret of secrets.filter(Boolean))value=value.split(secret).join('[凭据已隐藏]');
  return value.replace(privateText, '$1[敏感字段已隐藏]')
    .replace(/Bearer\s+[\w.+/=-]+/gi,'Bearer [已隐藏]')
    .replace(/data:[^;,\s]+;base64,[A-Za-z0-9+/=]+/g,'[媒体编码已省略]')
    .replace(/([?&](?:api_key|api-key|key|token|access_token|signature|x-amz-signature)=)[^&\s"']+/gi,'$1[已隐藏]');
};
export function sanitizeDiagnostic(value:unknown,secrets:readonly string[]=[]):unknown {
  if(typeof value==='string')return cleanString(value,secrets);
  if(Array.isArray(value))return value.map(item=>sanitizeDiagnostic(item,secrets));
  if(!value||typeof value!=='object')return value;
  const object=value as Record<string,unknown>;
  if (typeof object.type === 'string' && /^(?:response\.)?(thinking|redacted_thinking|reasoning)(?:$|[_.])/.test(object.type)) return { type: object.type };
  if (object.thought === true) return { thought: true };
  return Object.fromEntries(Object.entries(object).map(([key,item]) => {
    if (privateKey.test(key) || key === 'reasoning' && typeof item === 'string') return [key, '[敏感字段已隐藏]'];
    if (key === 'data' && typeof item === 'string' && (object.type === 'base64' || 'mime_type' in object || item.length > 2048)) return [key, '[编码数据已省略]'];
    return [key, sanitizeDiagnostic(item, secrets)];
  }));
}
export function diagnosticSnapshot(value:unknown,secrets:readonly string[]=[]):DiagnosticSnapshot {
  const full = typeof value === 'string' ? cleanString(value, secrets) : JSON.stringify(sanitizeDiagnostic(value, secrets), null, 2) ?? '';
  if(full.length<=CAP)return {text:full,truncated:false,characters:full.length};
  return {text:full.slice(0,CAP/2)+'\n…[中间内容已截断；保留开头与末尾]…\n'+full.slice(-CAP/2),truncated:true,characters:full.length};
}
export function diagnosticError(error:unknown,signal?:AbortSignal):NonNullable<UpstreamDiagnostic['error']> {
  const failure=signal?.aborted?signal.reason:error;
  const message=failure instanceof Error?failure.message:String(failure??'未知错误');
  const category = failure instanceof Error && (failure.name === 'AgentTimeoutError' || failure.name === 'TimeoutError') ? 'timeout'
    : signal?.aborted ? 'cancelled' : failure && typeof failure === 'object' && 'kind' in failure ? String(failure.kind) : 'unexpected';
  const issue = failure instanceof ArtifactValidationError ? failure.issues[0] : undefined;
  const hint=issue?.path[0]==='addTools' || issue?.path[0]==='removeTools'?'核对目标成员的可授权工具、当前权限和全局开关，再按报错字段修正。'
    :issue?.code==='PERMISSION_DENIED'?'检查本次派工锁定的输入，以及该成员的工具权限。'
    :issue?.path[0]==='scene'?'使用剧本工具返回的完整场次标题，或指定要检查到的原始行号。'
    :issue?'请根据工具返回的字段和问题详情修正输入。'
    :/工具参数|tool.*argument/.test(message)?'检查工具参数片段是否缺少结尾，以及停止原因和输出长度限制。网关截断或接口协议不匹配也会出现这种错误。'
    :/\bJSON\b/.test(message)?'收到的内容无法解析为 JSON。对照响应正文和 Content-Type 核对上游返回的格式。'
    :/401|403/.test(message)?'上游拒绝了凭据或模型访问权限，请核对该模型配置。'
    :/429/.test(message)?'上游限流，请检查账户配额和并发限制。'
    :/长度上限|length|MAX_TOKENS/i.test(message)?'模型达到输出长度限制，本次工具调用或回复可能未完成。'
    :/timeout|超时|无进展/.test(message)?'检查是否收到响应头、最后一个响应事件和网关超时配置。'
    :/流|stream|502|503|504/i.test(message)?'上游或网关连接未正常完成。对照 HTTP 状态、请求 ID 和最后收到的响应事件排查。'
    :category==='cancelled'?'本次请求已停止，可能只收到部分响应。':'请对照请求协议、参数、响应内容和错误堆栈排查。';
  const cause = failure instanceof Error ? failure.cause : undefined;
  const causeCode = cause && typeof cause === 'object' && 'code' in cause ? ` (${String(cause.code)})` : '';
  return { name: failure instanceof Error ? failure.name : 'Error', category, message, hint, stack: failure instanceof Error ? failure.stack : undefined,
    cause: cause ? String(cause) + causeCode : undefined };
}

export function responseMetadata(response: Response, secrets: readonly string[]) {
  const allowed = ['content-type', 'request-id', 'x-request-id', 'x-aihubmix-request-id', 'retry-after',
    'anthropic-ratelimit-requests-remaining', 'x-ratelimit-remaining-requests'];
  const responseHeaders = Object.fromEntries(allowed.flatMap(key => {
    const value = response.headers.get(key);
    return value ? [[key, cleanString(value, secrets)]] : [];
  }));
  const requestId = responseHeaders['x-request-id'] ?? responseHeaders['request-id'] ?? responseHeaders['x-aihubmix-request-id'];
  return { httpStatus: response.status, responseHeaders, requestId };
}

/** Observe the same response stream; no tee branch can accumulate or outlive cancellation. */
export function observeResponse(response:Response,secrets:readonly string[]) {
  let pending='',head='',tail='',characters=0,truncated=false;
  const append=(text:string)=>{
    characters+=text.length;
    if(head.length<CAP/2){const added=text.slice(0,CAP/2-head.length);head+=added;text=text.slice(added.length);}
    tail=(tail+text).slice(-CAP/2);if(characters>CAP)truncated=true;
  };
  const contentType = response.headers.get('content-type') ?? '';
  const sse = contentType.includes('text/event-stream');
  const binary = /^(?:image|audio|video)\/|^application\/octet-stream/i.test(contentType);
  if (binary) append(`[${contentType}，二进制内容已省略]`);
  const parseLine=(line:string)=>{
    const prefix=line.startsWith('data:')?'data:':'';const content=prefix?line.slice(5).trimStart():line;
    try{append(prefix+JSON.stringify(sanitizeDiagnostic(JSON.parse(content),secrets), null, sse ? undefined : 2)+'\n');}
    catch{append(cleanString(line,secrets)+'\n');}
  };
  const decoder=new TextDecoder();
  const consume=(text:string)=>{
    pending+=text;
    if(sse){let at;while((at=pending.indexOf('\n'))>=0){const line=pending.slice(0,at);pending=pending.slice(at+1);parseLine(line);}}
    if(pending.length>2_100_000){append('[单个响应事件过大，内容省略]\n');pending='';truncated=true;}
  };
  const reader=response.body?.getReader();
  const body=reader?new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const row = await reader.read();
        if (row.done) {
          if (!binary) consume(decoder.decode());
          controller.close();
          return;
        }
        if (!binary) consume(decoder.decode(row.value, { stream: true }));
        controller.enqueue(row.value);
      } catch (error) { controller.error(error); }
    },
    cancel(reason){return reader.cancel(reason);},
  }):null;
  return {response:new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers}),
    snapshot:()=>{if(pending){parseLine(pending);pending='';}return {text:head+(truncated?'\n…[中间响应已截断]…\n':'')+tail,truncated,characters};}};
}
