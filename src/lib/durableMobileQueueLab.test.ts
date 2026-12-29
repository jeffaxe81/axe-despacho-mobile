import {afterEach,describe,expect,it,vi} from "vitest";
import {Capacitor} from "@capacitor/core";
import superjson from "superjson";
import {openDurableMobileQueueLab} from "./durableMobileQueueLab";
import {DURABLE_MOBILE_QUEUE_KEY} from "./durableMobileQueue";
import {markPendingLogout} from "./sessionFence";
const scope={actorUserId:9,organizationId:5,teamId:7,sessionEpoch:"a".repeat(64)};
const draft={incidentId:42,expectedStatus:"aceita" as const,expectedStatusRevision:3,expectedAssignedTeamId:7,nextStatus:"em_atendimento" as const,note:"Chegada ao local"};
const result=(data:unknown)=>({ok:true,status:200,json:async()=>({result:{data:superjson.serialize(data)}})});
const setup=(hasLocks=true)=>{
  vi.stubEnv("VITE_DISPATCH_F284_LAB_ENABLED","1");
  vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
  const map=new Map<string,string>();
  const localStorage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);},removeItem:(key:string)=>{map.delete(key);}};
  vi.stubGlobal("window",{location:{origin:"https://127.0.0.1:5173"},localStorage});
  vi.stubGlobal("document",{hidden:false});
  vi.stubGlobal("navigator",{onLine:true,locks:hasLocks?{request:(_name:string,_options:unknown,work:()=>unknown)=>Promise.resolve().then(work)}:undefined});
  const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);return {map,localStorage,fetchMock};
};
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("F284 laboratory browser queue adapter",()=>{
  it("recovers the saved UUID, revalidates scope, sends once, then deletes only after matching ACK",async()=>{
    const f=setup();
    f.fetchMock.mockResolvedValueOnce(result(scope));
    const a=await openDurableMobileQueueLab(5,()=>true),command=await a.enqueue(draft);
    expect(f.map.get(DURABLE_MOBILE_QUEUE_KEY)).toContain(command.commandId);
    f.fetchMock.mockResolvedValueOnce(result(scope));
    const b=await openDurableMobileQueueLab(5,()=>true);
    f.fetchMock.mockResolvedValueOnce(result(scope)).mockResolvedValueOnce(result({kind:"applied",ack:{id:42,status:"em_atendimento",statusRevision:4,assignedTeamId:7,replayed:false}}));
    await b.send(command.commandId,true);
    expect(await b.list()).toEqual([]);
    const [url,options]=f.fetchMock.mock.calls[3] as [string,RequestInit];
    expect(new URL(url).pathname).toBe("/api/trpc/incidents.transitionDurable");
    expect(superjson.deserialize(JSON.parse(options.body as string))).toEqual({...command,sessionEpoch:scope.sessionEpoch});
  });
  it("refuses a scope response belonging to another actor before touching the queue",async()=>{
    const f=setup();
    f.fetchMock.mockResolvedValueOnce(result({...scope,actorUserId:10}));
    await expect(openDurableMobileQueueLab(5,()=>true,{actorUserId:9,teamId:7})).rejects.toMatchObject({code:"session_changed"});
    expect(f.map.has(DURABLE_MOBILE_QUEUE_KEY)).toBe(false);
  });
  it("does not POST when connectivity is lost during scope revalidation",async()=>{
    const f=setup();
    f.fetchMock.mockResolvedValueOnce(result(scope));
    const q=await openDurableMobileQueueLab(5,()=>true,{actorUserId:9,teamId:7});
    const command=await q.enqueue(draft);
    f.fetchMock.mockImplementationOnce(async()=>{
      Object.defineProperty(navigator,"onLine",{value:false,configurable:true});
      return result(scope);
    });
    await expect(q.send(command.commandId,true)).rejects.toMatchObject({code:"F284_SCOPE_CHANGED"});
    expect(f.fetchMock).toHaveBeenCalledTimes(2);
    expect((await q.list())[0]?.command.commandId).toBe(command.commandId);
  });
  it("refuses without exclusive browser locking or pending logout",async()=>{
    const f=setup(false);
    await expect(openDurableMobileQueueLab(5,()=>true)).rejects.toMatchObject({code:"exclusive_lock_unavailable"});
    expect(f.fetchMock).not.toHaveBeenCalled();
    const g=setup();markPendingLogout(g.localStorage);
    await expect(openDurableMobileQueueLab(5,()=>true)).rejects.toMatchObject({code:"session_changed"});
    expect(g.fetchMock).not.toHaveBeenCalled();
  });
});
