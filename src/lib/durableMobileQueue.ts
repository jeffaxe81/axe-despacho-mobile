import {
  parseDurableMobileDescriptor,parseDurableMobileScope,parseDurableMobileAck,sameDurableMobileScope,
  type DurableMobileDescriptor,type DurableMobileScope,type DurableMobileAck,
} from "./durableTransitionContract";

/** F284 laboratory queue. A single origin-owned key is removed by clearFieldSession. */
export const DURABLE_MOBILE_QUEUE_KEY="dispatch.offline.agent.v1.durable-transitions";
export const DURABLE_MOBILE_TTL_MS=15*60*1000;
export const DURABLE_MOBILE_MAX=10;
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
type Lock=<T>(work:()=>Promise<T>|T)=>Promise<T>;
type Item={command:DurableMobileDescriptor;createdAt:number;attempt:"pending"|"sent-unknown"};
type State={scope:DurableMobileScope;generation:string;items:Item[]};
type Dependencies={
  storage:Store;lock:Lock;current:()=>boolean;now:()=>number;uuid:()=>string;
  transport:(command:DurableMobileDescriptor,scope:DurableMobileScope,current:()=>boolean)=>Promise<unknown>;
};
const uuidRE=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export class DurableMobileQueueError extends Error {
  constructor(readonly code:string){super(code);}
}
const fail=(code:string):never=>{throw new DurableMobileQueueError(code);};

function parse(raw:string):State|null {
  try{
    const v:unknown=JSON.parse(raw);
    if(!record(v)||!exact(v,["scope","generation","items"])||typeof v.generation!=="string"||!uuidRE.test(v.generation)
      ||!Array.isArray(v.items)||v.items.length>DURABLE_MOBILE_MAX)return null;
    const scope=parseDurableMobileScope(v.scope);if(!scope)return null;
    const items:Item[]=[];const ids=new Set<string>();
    for(const item of v.items){
      if(!record(item)||!exact(item,["command","createdAt","attempt"])||
        typeof item.createdAt!=="number"||!Number.isSafeInteger(item.createdAt)||item.createdAt<=0||
        (item.attempt!=="pending"&&item.attempt!=="sent-unknown"))return null;
      const command=parseDurableMobileDescriptor(item.command);
      if(!command||command.expectedAssignedTeamId!==scope.teamId||ids.has(command.commandId))return null;
      ids.add(command.commandId);items.push({command,createdAt:item.createdAt,attempt:item.attempt});
    }
    return {scope,generation:v.generation,items};
  }catch{return null;}
}

/** Serialize all local read/modify/write operations via an exclusive Web Lock.
 * No unsafe fallback when locks/storage are unavailable. Server authorization
 * remains mandatory; the persisted epoch is a non-credential equality marker.
 */
export class DurableMobileQueue {
  private constructor(private readonly d:Dependencies,private readonly bound:DurableMobileScope,private readonly generation:string){}
  static async open(d:Dependencies,verifyScope:()=>unknown|Promise<unknown>):Promise<DurableMobileQueue>{
    return d.lock(async()=>{
      if(!d.current())return fail("session_changed");
      const scope=parseDurableMobileScope(await verifyScope());if(!scope)return fail("invalid_scope");
      if(!d.current())return fail("session_changed");
      const raw=d.storage.getItem(DURABLE_MOBILE_QUEUE_KEY),previous=raw===null?null:parse(raw);
      // Do not silently overwrite tampered storage. A corrupt record must be discarded,
      // and the caller must explicitly reopen through authenticated scope verification.
      if(raw!==null&&!previous){d.storage.removeItem(DURABLE_MOBILE_QUEUE_KEY);return fail("invalid_storage");}
      if(previous&&sameDurableMobileScope(previous.scope,scope))
        return new DurableMobileQueue(d,scope,previous.generation);
      // A different authenticated epoch may never inherit the prior UUIDs.
      const generation=d.uuid();if(!uuidRE.test(generation))return fail("invalid_uuid");
      const state:State={scope,generation,items:[]};
      const serialized=JSON.stringify(state);
      d.storage.setItem(DURABLE_MOBILE_QUEUE_KEY,serialized);
      if(d.storage.getItem(DURABLE_MOBILE_QUEUE_KEY)!==serialized)return fail("storage_unavailable");
      return new DurableMobileQueue(d,scope,generation);
    });
  }
  private read():State{
    if(!this.d.current())return fail("session_changed");
    const raw=this.d.storage.getItem(DURABLE_MOBILE_QUEUE_KEY);
    const state=raw===null?null:parse(raw);
    if(!state||state.generation!==this.generation||!sameDurableMobileScope(state.scope,this.bound))
      return fail("session_changed");
    return state;
  }
  private write(state:State){
    // Logout cleanup can remove storage outside the lock. Never resurrect it.
    this.read();
    const serialized=JSON.stringify(state);
    this.d.storage.setItem(DURABLE_MOBILE_QUEUE_KEY,serialized);
    if(this.d.storage.getItem(DURABLE_MOBILE_QUEUE_KEY)!==serialized)return fail("storage_unavailable");
  }
  private prune(state:State):State{
    const now=this.d.now();
    if(!Number.isSafeInteger(now)||now<=0)return fail("invalid_clock");
    const items=state.items.filter(item=>now>=item.createdAt&&now-item.createdAt<DURABLE_MOBILE_TTL_MS);
    if(items.length!==state.items.length){state={...state,items};this.write(state);}
    return state;
  }
  async list():Promise<Item[]>{
    return this.d.lock(()=>this.prune(this.read()).items);
  }
  async enqueue(draft:Omit<DurableMobileDescriptor,"commandId">):Promise<DurableMobileDescriptor>{
    return this.d.lock(()=>{
      const state=this.prune(this.read());
      if(state.items.length>=DURABLE_MOBILE_MAX)return fail("full");
      // Callers cannot supply the UUID or attach credentials/coordinates in extra fields.
      if(!record(draft)||Object.hasOwn(draft,"commandId"))return fail("invalid_command");
      const command=parseDurableMobileDescriptor({...draft,commandId:this.d.uuid()});
      if(!command||command.expectedAssignedTeamId!==this.bound.teamId||
        state.items.some(item=>item.command.commandId===command.commandId))return fail("invalid_command");
      const createdAt=this.d.now();if(!Number.isSafeInteger(createdAt)||createdAt<=0)return fail("invalid_clock");
      this.write({...state,items:[...state.items,{command,createdAt,attempt:"pending"}]});
      return command;
    });
  }
  async send(commandId:string,confirmed:boolean):Promise<DurableMobileAck>{
    if(confirmed!==true)return fail("confirmation_required");
    // Keep the exclusive lock across one explicit send. Other tabs cannot
    // concurrently mutate the queue; the server still guards duplicate UUIDs.
    return this.d.lock(async()=>{
      const state=this.prune(this.read()),item=state.items.find(i=>i.command.commandId===commandId);
      if(!item)return fail("not_found");
      this.write({...state,items:state.items.map(i=>i.command.commandId===commandId?{...i,attempt:"sent-unknown"}:i)});
      const current=()=>{try{
        // Recheck the actual persisted generation and TTL just before POST.
        const live=this.read().items.find(i=>i.command.commandId===commandId);
        const now=this.d.now();
        return !!live&&JSON.stringify(live.command)===JSON.stringify(item.command)&&now>=live.createdAt&&now-live.createdAt<DURABLE_MOBILE_TTL_MS;
      }catch{return false;}};
      if(!current())return fail("session_changed");
      const result=await this.d.transport(item.command,this.bound,current);
      const ack=parseDurableMobileAck(result,item.command);
      if(!ack)return fail("ack_mismatch");
      // If logout/remove/scope change happened during I/O, never recreate data.
      const latest=this.read();
      const same=latest.items.find(i=>i.command.commandId===commandId);
      if(!same||JSON.stringify(same.command)!==JSON.stringify(item.command))return fail("session_changed");
      this.write({...latest,items:latest.items.filter(i=>i.command.commandId!==commandId)});
      return ack;
    });
  }
  async discard(commandId:string):Promise<void>{
    return this.d.lock(()=>{
      const state=this.prune(this.read());
      this.write({...state,items:state.items.filter(i=>i.command.commandId!==commandId)});
    });
  }
}
