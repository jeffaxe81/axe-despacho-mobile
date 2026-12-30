import assert from "node:assert/strict";
import {describe,it} from "vitest";
import {DurableMobileQueue,DURABLE_MOBILE_QUEUE_KEY,DURABLE_MOBILE_TTL_MS,DURABLE_MOBILE_MAX} from "./durableMobileQueue";
import type {DurableMobileDescriptor,DurableMobileScope} from "./durableTransitionContract";

const scope={actorUserId:9,organizationId:5,teamId:7,sessionEpoch:"a".repeat(64)};
const draft={incidentId:42,expectedStatus:"aceita" as const,expectedStatusRevision:3,expectedAssignedTeamId:7,nextStatus:"em_atendimento" as const,note:"Chegada ao local"};
const response=(command:DurableMobileDescriptor,kind:"applied"|"replay"="applied")=>({kind,ack:{id:command.incidentId,status:command.nextStatus,statusRevision:command.expectedStatusRevision+1,assignedTeamId:command.expectedAssignedTeamId,replayed:kind==="replay"}});
const error=(code:string)=>(e:unknown)=>(e as {code?:string})?.code===code;
function fixture(){
  const map=new Map<string,string>();let clock=1_000_000;let current=true;let n=0;let tail=Promise.resolve();
  const calls:DurableMobileDescriptor[]=[];
  let sender=async (cmd:DurableMobileDescriptor,_scope:DurableMobileScope,_current:()=>boolean):Promise<unknown>=>response(cmd);
  const deps={
    storage:{getItem:(key:string)=>map.get(key)??null,setItem:(key:string,v:string)=>{map.set(key,v);},removeItem:(key:string)=>{map.delete(key);}},
    current:()=>current,now:()=>clock,uuid:()=>`00000000-0000-4000-8000-${(++n).toString(16).padStart(12,"0")}`,
    lock:<T>(work:()=>T|Promise<T>)=>{const run=tail.then(work);tail=run.then(()=>{},()=>{});return run;},
    transport:(cmd:DurableMobileDescriptor,s:DurableMobileScope,guard:()=>boolean)=>{calls.push(cmd);return sender(cmd,s,guard);},
  };
  return {deps,map,calls,open:(s:DurableMobileScope=scope)=>DurableMobileQueue.open(deps,()=>s),
    time:(v:number)=>{clock=v;},revoke:()=>{current=false;},setSender:(s:typeof sender)=>{sender=s;}};
}
describe("F284 Mobile — persistent session-bound queue",()=>{
  it("persists UUID and original scope before send; survives restart and lost response",async()=>{
    const f=fixture(),a=await f.open(),command=await a.enqueue(draft);
    assert.equal((await a.list())[0].command.commandId,command.commandId);
    f.setSender(async()=>{throw Error("network lost");});
    await assert.rejects(a.send(command.commandId,true),/network lost/);
    const b=await f.open();assert.equal((await b.list())[0].attempt,"sent-unknown");
    assert.deepEqual((await b.list())[0].command,command);
    f.setSender(async(cmd,s)=>{assert.deepEqual(s,scope);return response(cmd,"replay");});
    assert.equal((await b.send(command.commandId,true)).kind,"replay");
    assert.equal((await b.list()).length,0);assert.deepEqual(f.calls,[command,command]);
  });
  it("requires explicit confirmation and validates ACK before removal",async()=>{
    const f=fixture(),q=await f.open(),cmd=await q.enqueue(draft);
    await assert.rejects(q.send(cmd.commandId,false),error("confirmation_required"));
    assert.equal(f.calls.length,0);
    f.setSender(async c=>({...response(c),ack:{...response(c).ack,assignedTeamId:8}}));
    await assert.rejects(q.send(cmd.commandId,true),error("ack_mismatch"));
    assert.equal((await q.list())[0].attempt,"sent-unknown");
  });
  it("different authenticated epoch discards old UUID and invalidates previous instance",async()=>{
    const f=fixture(),a=await f.open(),cmd=await a.enqueue(draft);
    const b=await f.open({...scope,sessionEpoch:"b".repeat(64)});
    assert.equal((await b.list()).length,0);
    await assert.rejects(a.send(cmd.commandId,true),error("session_changed"));
    await assert.rejects(a.enqueue(draft),error("session_changed"));
    assert.equal(f.calls.length,0);
  });
  it("fails closed after logout removal, including response arriving during logout",async()=>{
    const f=fixture(),a=await f.open(),cmd=await a.enqueue(draft);
    f.setSender(async c=>{f.map.delete(DURABLE_MOBILE_QUEUE_KEY);return response(c);});
    await assert.rejects(a.send(cmd.commandId,true),error("session_changed"));
    assert.equal(f.map.has(DURABLE_MOBILE_QUEUE_KEY),false);
    const b=await f.open();assert.equal((await b.list()).length,0);
    await assert.rejects(a.enqueue(draft),error("session_changed"));
  });
  it("blocks storage and send when live authorization fence is revoked",async()=>{
    const f=fixture(),q=await f.open(),cmd=await q.enqueue(draft);f.revoke();
    await assert.rejects(q.send(cmd.commandId,true),error("session_changed"));
    await assert.rejects(q.enqueue(draft),error("session_changed"));
    assert.equal(f.calls.length,0);
  });
  it("TTL expires at 15 minutes and clock rollback discards",async()=>{
    const f=fixture(),q=await f.open(),cmd=await q.enqueue(draft);
    f.time(1_000_000+DURABLE_MOBILE_TTL_MS);
    await assert.rejects(q.send(cmd.commandId,true),error("not_found"));
    const another=await q.enqueue(draft);f.time(999_999);
    await assert.rejects(q.send(another.commandId,true),error("not_found"));
    assert.equal(f.calls.length,0);
  });
  it("enforces limit 10 and blocks extra data/team mismatch",async()=>{
    const f=fixture(),q=await f.open();
    await assert.rejects(q.enqueue({...draft,expectedAssignedTeamId:8}),error("invalid_command"));
    await assert.rejects(q.enqueue({...draft,token:"synthetic"} as never),error("invalid_command"));
    await Promise.all(Array.from({length:DURABLE_MOBILE_MAX},()=>q.enqueue(draft)));
    assert.equal((await q.list()).length,10);
    await assert.rejects(q.enqueue(draft),error("full"));
    assert.doesNotMatch(f.map.get(DURABLE_MOBILE_QUEUE_KEY)!,/token|latitude|longitude|password/);
  });
  it("serializes competing manual sends across queue instances",async()=>{
    const f=fixture(),a=await f.open(),b=await f.open(),cmd=await a.enqueue(draft);
    const results=await Promise.allSettled([a.send(cmd.commandId,true),b.send(cmd.commandId,true)]);
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    assert.equal(f.calls.length,1);
  });
  it("rejects corrupt persisted data and refuses to transmit",async()=>{
    const f=fixture(),q=await f.open();await q.enqueue(draft);
    const data=JSON.parse(f.map.get(DURABLE_MOBILE_QUEUE_KEY)!);data.items[0].command.latitude=2;
    f.map.set(DURABLE_MOBILE_QUEUE_KEY,JSON.stringify(data));
    await assert.rejects(f.open(),error("invalid_storage"));
    assert.equal(f.map.has(DURABLE_MOBILE_QUEUE_KEY),false);assert.equal(f.calls.length,0);
  });
});
