import { mkdir, open, readFile, rename, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { providerOperationSchema, type ProviderOperation } from '../src/director/recoveryProtocol.ts';
import { hashContract } from '../src/director/productionContract.ts';
import { IMAGE_SIZES } from '../src/director/capabilities.ts';
import { directorConfigDirectory } from './directorConfigDirectory.ts';
import { submitImageTask, pollImage } from './directorToolServices.ts';
import type { ToolConfig } from './directorToolSettings.ts';

type Identity = Pick<ProviderOperation,'projectId'|'episodeId'|'runId'|'taskId'|'actor'>;
export function providerTasks(directory=join(directorConfigDirectory(),'provider-operations')) {
  const file=(hash:string)=>join(directory,`${hash.slice(7)}.json`);
  async function store(value:ProviderOperation,exclusive=false) {
    await mkdir(directory,{recursive:true,mode:0o700});
    const target=file(value.requestHash),path=exclusive?target:`${target}.${randomUUID()}.tmp`;
    const handle=await open(path,'wx',0o600);
    try{await handle.writeFile(JSON.stringify(providerOperationSchema.parse(value)));await handle.sync();}finally{await handle.close();}
    if(!exclusive)await rename(path,target);
    const dir=await open(directory,'r');try{await dir.sync();}finally{await dir.close();}
  }
  async function list(identity:Pick<Identity,'projectId'|'episodeId'|'runId'>) {
    const names=await readdir(directory).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
    const values=await Promise.all(names.filter(name=>/^[a-f0-9]{64}\.json$/.test(name)).map(async name=>providerOperationSchema.parse(JSON.parse(await readFile(join(directory,name),'utf8')))));
    return values.filter(value=>value.projectId===identity.projectId&&value.episodeId===identity.episodeId&&value.runId===identity.runId);
  }
  async function generate(settings:ToolConfig,args:unknown,identity:Identity,signal:AbortSignal,onStatus:(message:string)=>void,onRecord:(operation:ProviderOperation)=>Promise<void>,recovering=false) {
    const input=args as {prompt?:unknown;size?:unknown}|null;
    const prompt=typeof input?.prompt==='string'?input.prompt.trim():'';const size=input?.size??'auto';
    if(!prompt||prompt.length>4000||!IMAGE_SIZES.includes(size as never))throw Error('图片提示词或画幅无效');
    const requestHash=await hashContract({projectId:identity.projectId,episodeId:identity.episodeId,runId:identity.runId,actor:identity.actor,prompt,size,
      baseUrl:settings.image.baseUrl,model:settings.image.model,version:settings.image.version,resolution:settings.image.resolution});
    let operation:ProviderOperation={id:randomUUID(),...identity,requestHash,args:{prompt,size:String(size)},state:'submitting',providerTaskId:null,
      baseUrl:settings.image.baseUrl,model:settings.image.model,version:settings.image.version,resolution:settings.image.resolution,updatedAt:Date.now(),reason:''};
    let created=false;
    try {
      if(recovering) {
        const existing=(await list(identity)).find(item=>item.requestHash===requestHash);
        if(!existing)throw Error('恢复期间不能重新提交收费任务；请在新消息中明确生成需求');
        operation=existing;
      } else {
        try{await store(operation,true);created=true;}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;operation=providerOperationSchema.parse(JSON.parse(await readFile(file(requestHash),'utf8')));}
      }
      if(created) {
        try { await onRecord(operation); }
        catch(error) {
          operation={...operation,state:'unknown',reason:'尚未发出生成请求，但浏览器未确认提交意图；需要人工核对',updatedAt:Date.now()};await store(operation);throw error;
        }
        let providerTaskId:string;
        try { providerTaskId=await submitImageTask(settings,operation.args,signal,operation.id); }
        catch(error) { operation={...operation,state:'unknown',reason:error instanceof Error?error.message.slice(0,500):'提交结果未知',updatedAt:Date.now()};await store(operation);await onRecord(operation).catch(()=>{});throw error; }
        operation={...operation,state:'submitted',providerTaskId,updatedAt:Date.now()};
        await store(operation); // Survives browser disconnect before its acknowledgement.
      }
      await onRecord(operation);
      if(!operation.providerTaskId)throw Error('原生图提交结果待核对，已保留记录；不会自动重发收费 POST');
      if(operation.baseUrl!==settings.image.baseUrl)throw Error('供应商配置已改变，请恢复原任务的服务地址后查询');
      onStatus(`正在查询已提交任务 · ${operation.providerTaskId}`);
      const image=await pollImage(operation.providerTaskId,settings.image,signal,onStatus);
      operation={...operation,state:'completed',reason:'',updatedAt:Date.now()};await store(operation);await onRecord(operation);
      return {image,taskId:operation.providerTaskId!,operation};
    } catch(error) { throw error; }
  }
  return {list,generate};
}
