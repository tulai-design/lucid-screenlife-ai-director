import { receiptBindingSchema, type ReceiptBinding, type RunFence } from '../src/director/recoveryProtocol.ts';
import type { AgentEvent } from '../src/director/agentProtocol.ts';
import { canonicalJson } from '../src/director/productionContract.ts';

export class ReceiptBindings {
  private pending=new Map<string,ReceiptBinding>();
  scope(fence:RunFence,send:(event:AgentEvent)=>void) {
    const attempts=new Map<string,number>(),owned=new Set<string>();
    return {
      emit:(event:AgentEvent)=>{
        if(event.type==='handoff')attempts.set(event.id,event.record.envelope.attempt);
        const requestId=event.type==='workspace-request'?event.requestId:event.type==='save-manuscript'?event.saveId:event.type==='stage-check'?event.check.checkId:event.type==='video-export'?event.requestId:undefined;
        if(requestId&&'id'in event) {
          const idempotencyKey=event.type==='save-manuscript'?event.draft.idempotencyKey:event.type==='workspace-request'&&'data'in event.command&&'idempotencyKey'in event.command.data?event.command.data.idempotencyKey:requestId;
          const binding={...fence,taskId:event.id,taskAttempt:attempts.get(event.id)??1,idempotencyKey};
          this.pending.set(requestId,binding);owned.add(requestId);send({...event,binding} as AgentEvent);
        } else send(event);
      },
      close:()=>{for(const id of owned)this.pending.delete(id);},
    };
  }
  unwrap(id:string,value:unknown) {
    const expected=this.pending.get(id);
    if(!expected)return {status:'missing' as const};
    const envelope=value as {binding?:unknown;result?:unknown}|null;
    const parsed=receiptBindingSchema.safeParse(envelope?.binding);
    if(!parsed.success||canonicalJson(parsed.data)!==canonicalJson(expected))return {status:'invalid' as const};
    return {status:'ok' as const,result:envelope!.result};
  }
  finish(id:string){this.pending.delete(id);}
}
