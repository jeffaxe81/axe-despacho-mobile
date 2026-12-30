import {afterEach,describe,expect,it,vi} from "vitest";
import superjson from "superjson";
import {Capacitor} from "@capacitor/core";
import {api} from "./api";

const command={commandId:"3f2b8c1e-4d5a-4e6f-8a9b-0c1d2e3f4a5b",incidentId:42,expectedStatus:"aceita",
  expectedStatusRevision:3,expectedAssignedTeamId:7,nextStatus:"em_atendimento",note:"Chegada ao local"};
const scope={actorUserId:9,organizationId:5,teamId:7,sessionEpoch:"a".repeat(64)};
const rpcResult=(payload:unknown)=>({ok:true,status:200,json:async()=>({result:{data:superjson.serialize(payload)}})});
const ack={kind:"replay",ack:{id:42,status:"em_atendimento",statusRevision:4,assignedTeamId:7,replayed:true}};
const setup=(origin="https://127.0.0.1:5173",optIn="1",native=false)=>{
  vi.stubEnv("VITE_DISPATCH_F284_LAB_ENABLED",optIn);
  vi.stubGlobal("window",{location:{origin}});
  vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(native);
  const fetchMock=vi.fn(); vi.stubGlobal("fetch",fetchMock); return fetchMock;
};
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("F284 Mobile — isolated transport candidate",()=>{
  it.each([["https://central.example","1",false,"F284_LAB_DISABLED"],["https://127.0.0.1:5173","0",false,"F284_LAB_DISABLED"],
    ["capacitor://localhost","1",true,"NATIVE_AUTH_PENDING"]] as const)("rejects unavailable context without network",async(origin,optIn,native,code)=>{
    const fetchMock=setup(origin,optIn,native);
    await expect(api.transitionDurableLab(5,command,true)).rejects.toMatchObject({code});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("requires explicit confirmation and rejects fields outside the DTO",async()=>{
    const fetchMock=setup();
    await expect(api.transitionDurableLab(5,command,false)).rejects.toMatchObject({code:"F284_CONFIRMATION_REQUIRED"});
    await expect(api.transitionDurableLab(5,{...command,token:"synthetic"},true)).rejects.toMatchObject({code:"F284_INVALID_COMMAND"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("transmits original UUID and expected team, only once, and validates replay envelope",async()=>{
    const fetchMock=setup();
    fetchMock.mockResolvedValueOnce(rpcResult(scope)).mockResolvedValueOnce(rpcResult(ack));
    await expect(api.transitionDurableLab(5,command,true,scope)).resolves.toEqual(ack);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(fetchMock.mock.calls[0][0] as string).pathname).toBe("/api/trpc/incidents.durableQueueScope");
    const [url,options]=fetchMock.mock.calls[1] as [string,RequestInit];
    expect(new URL(url).pathname).toBe("/api/trpc/incidents.transitionDurable");
    expect((options.headers as Record<string,string>)["x-organization-id"]).toBe("5");
    expect(options.credentials).toBe("include");
    expect(superjson.deserialize(JSON.parse(options.body as string))).toEqual({...command,sessionEpoch:scope.sessionEpoch});
  });
  it("does not transmit when a new login or scope is observed",async()=>{
    const fetchMock=setup();
    await expect(api.transitionDurableLab(5,command,true)).rejects.toMatchObject({code:"F284_SCOPE_CHANGED"});
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(rpcResult({...scope,sessionEpoch:"b".repeat(64)}));
    await expect(api.transitionDurableLab(5,command,true,scope)).rejects.toMatchObject({code:"F284_SCOPE_CHANGED"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(fetchMock.mock.calls[0][0] as string).pathname).toBe("/api/trpc/incidents.durableQueueScope");
  });
  it("checks the persistent queue fence again after the fresh scope response",async()=>{
    const fetchMock=setup();let current=true;
    fetchMock.mockImplementationOnce(async()=>{current=false;return rpcResult(scope);});
    await expect(api.transitionDurableLab(5,command,true,scope,()=>current)).rejects.toMatchObject({code:"F284_SCOPE_CHANGED"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("never retries or falls back to legacy after lost response or invalid ACK",async()=>{
    const fetchMock=setup();
    fetchMock.mockResolvedValueOnce(rpcResult(scope)).mockRejectedValueOnce(new Error("lost response"));
    await expect(api.transitionDurableLab(5,command,true,scope)).rejects.toMatchObject({code:"NETWORK_ERROR"});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockResolvedValueOnce(rpcResult(scope)).mockResolvedValueOnce(rpcResult({...ack,ack:{...ack.ack,assignedTeamId:8}}));
    await expect(api.transitionDurableLab(5,command,true,scope)).rejects.toMatchObject({code:"INCIDENT_UNCONFIRMED"});
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
