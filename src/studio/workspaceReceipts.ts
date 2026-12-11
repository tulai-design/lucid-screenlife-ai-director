import { hashContract } from '../director/productionContract.ts';
import { receiptBindingSchema, type ReceiptBinding } from '../director/recoveryProtocol.ts';
import { assertRunFence } from './runFence.ts';
import { result,write } from './workspaceDatabase.ts';

export async function durableReceipt<T>(binding:ReceiptBinding,command:unknown,execute:()=>Promise<T>) {
  receiptBindingSchema.parse(binding);
  const id=`${binding.runId}:${binding.taskId}:${binding.taskAttempt}:${binding.idempotencyKey}`;
  const fingerprint=await hashContract(JSON.parse(JSON.stringify(command)));
  const previous=await write(['runLeases','workspaceReceipts'],async tx=>{
    await assertRunFence(tx,binding);const store=tx.objectStore('workspaceReceipts');const record=await result(store.get(id));
    if(record){if(record.fingerprint!==fingerprint)throw Error('同一回执键不能对应不同操作');return record;}
    await result(store.add({id,projectId:binding.projectId,binding,fingerprint,state:'started'}));
  });
  if(previous?.state==='saved')return previous.result as T;
  if(previous)throw Error('该操作结果尚待核对，不自动重放副作用');
  const value=await execute();
  await write(['runLeases','workspaceReceipts'],async tx=>{await assertRunFence(tx,binding);await result(tx.objectStore('workspaceReceipts').put({id,projectId:binding.projectId,binding,fingerprint,state:'saved',result:value}));});
  return value;
}
