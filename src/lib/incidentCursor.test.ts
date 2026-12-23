import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, incidentSnapshotEnabled } from "./api";
import { Capacitor } from "@capacitor/core";
import superjson from "superjson";
import { loadVerifiedTeamSnapshot } from "./teamSnapshot";
import { loadCursorAssignments } from "./incidentCursor";
import type { AssignmentRow, IncidentStatus } from "./contracts";
import type { FetchCursorPage } from "./incidentCursor";
import { shouldDiscardAssignmentSnapshot } from "./sessionAccess";

const row=(id:number,status:IncidentStatus="concluida",team=9):AssignmentRow=>({incident:{
  id,code:"OCO-"+id,status,priority:"media",category:"Teste",address:"Sintético",
  description:"Teste",assignedTeamId:team,statusRevision:1
}});
const cursor=(offset:number)=>"A".repeat(22)+"."+offset+"."+"B".repeat(43);
const history=Array.from({length:200},(_,i)=>row(i+1));
const legacy=()=>{throw new Error("legacy must not be called");};
const page=(rows:AssignmentRow[],total:number,nextCursor:string|null)=>({rows,total,nextCursor});
const signal=()=>new AbortController().signal;
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe("#265 complete authorized cursor membership",()=>{
  it("consumes 201 rows including active occurrence after two pages, in order, without OFFSET or fallback",async()=>{
    const active=row(201,"aceita");
    const all=[...history,active];
    const fetch=vi.fn<FetchCursorPage>(async(status,next)=>{
      if(status)return page(status==="aceita"?[active]:[],status==="aceita"?1:0,null);
      if(next===undefined)return page(all.slice(0,100),201,cursor(100));
      if(next===cursor(100))return page(all.slice(100,200),201,cursor(200));
      if(next===cursor(200))return page([active],201,null);
      throw new Error("wrong cursor");
    });
    const old=vi.fn(legacy);
    expect(await loadVerifiedTeamSnapshot(9,old,undefined,fetch)).toEqual({rows:all,total:201,activeCount:1});
    expect(old).not.toHaveBeenCalled();
    expect(fetch.mock.calls.filter(([status])=>status===undefined).map(([,next])=>next)).toEqual([undefined,cursor(100),cursor(200)]);
  });
  it("accepts 0 and exactly 100 records only with terminal null cursor",async()=>{
    await expect(loadCursorAssignments(9,undefined,async()=>page([],0,null),signal())).resolves.toEqual({rows:[],total:0});
    await expect(loadCursorAssignments(9,undefined,async()=>page(history.slice(0,100),100,null),signal())).resolves.toMatchObject({total:100});
  });
  it.each<[string,ReturnType<typeof page>]>([
    ["duplicate IDs",page([history[0],...history.slice(101)],200,null)],
    ["changed total",page(history.slice(100),201,cursor(200))],
    ["missing page",page([],200,null)],
    ["nonterminal cursor at end",page(history.slice(100),200,cursor(200))],
    ["foreign team",page([row(101,"concluida",10),...history.slice(101)],200,null)],
  ])("rejects %s, never publishes partial results",async(_label,last)=>{
    const read=vi.fn<FetchCursorPage>(async(_status,next)=>next===undefined?page(history.slice(0,100),200,cursor(100)):last);
    await expect(loadCursorAssignments(9,undefined,read,signal())).rejects.toMatchObject({code:expect.stringMatching(/INVALID_ASSIGNMENTS|TEAM_SCOPE_MISMATCH/)});
    expect(read).toHaveBeenCalledTimes(2);
  });
  it.each([undefined,null,"wrong",cursor(100)+"x"])("rejects missing/invalid next cursor %s",async next=>{
    const read=vi.fn<FetchCursorPage>(async()=>({rows:history.slice(0,100),total:200,nextCursor:next}));
    await expect(loadCursorAssignments(9,undefined,read,signal())).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(read).toHaveBeenCalledTimes(1);
  });
  it("rejects a repeated cursor before a third call",async()=>{
    const read=vi.fn<FetchCursorPage>(async(_s,next)=>page(next?history.slice(100):history.slice(0,100),300,cursor(100)));
    await expect(loadCursorAssignments(9,undefined,read,signal())).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("bounds membership and never restarts automatically on server expiry",async()=>{
    await expect(loadCursorAssignments(9,undefined,async()=>page(history.slice(0,100),5001,cursor(100)),signal())).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    const read=vi.fn<FetchCursorPage>(async(_s,next)=>{
      if(next)throw new ApiError("server failed","SERVER_ERROR");
      return page(history.slice(0,100),200,cursor(100));
    });
    const error=await loadCursorAssignments(9,undefined,read,signal()).catch(e=>e);
    expect(error).toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(shouldDiscardAssignmentSnapshot(error)).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("preserves revocation and stops after cancellation between pages",async()=>{
    let controller=new AbortController();
    const read=vi.fn<FetchCursorPage>(async()=>{controller.abort();return page(history.slice(0,100),200,cursor(100));});
    await expect(loadCursorAssignments(9,undefined,read,controller.signal)).rejects.toMatchObject({code:"ABORTED"});
    expect(read).toHaveBeenCalledTimes(1);
    controller=new AbortController();
    const denied=vi.fn<FetchCursorPage>(async(_s,next)=>{
      if(next){controller.abort();throw new ApiError("revoked","403");}
      return page(history.slice(0,100),200,cursor(100));
    });
    await expect(loadCursorAssignments(9,undefined,denied,controller.signal)).rejects.toMatchObject({code:"403"});
    expect(denied).toHaveBeenCalledTimes(2);
  });
  it("rejects wrong status beyond page one and inconsistent cross-filter membership",async()=>{
    await expect(loadCursorAssignments(9,"aceita",async()=>page([row(1,"pausada")],1,null),signal())).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    await expect(loadVerifiedTeamSnapshot(9,legacy,undefined,async(status)=>{
      if(!status)return page([row(1)],1,null);
      return status==="aceita"?page([row(2,"aceita")],1,null):page([],0,null);
    })).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("uses an explicit flag and exact authenticated tRPC contract; legacy never changes",async()=>{
    vi.stubEnv("VITE_DISPATCH_INCIDENT_SNAPSHOT_ENABLED","0");
    vi.stubGlobal("window",{location:{origin:"https://central.example"}});
    vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
    const mock=vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({result:{data:superjson.serialize(page([],0,null))}})});
    vi.stubGlobal("fetch",mock);
    expect(incidentSnapshotEnabled()).toBe(false);
    await expect(api.assignmentSnapshotPage(8)).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(mock).not.toHaveBeenCalled();
    await api.assignments(8);
    vi.stubEnv("VITE_DISPATCH_INCIDENT_SNAPSHOT_ENABLED","1");
    expect(incidentSnapshotEnabled()).toBe(true);
    await api.assignmentSnapshotPage(8,"aceita",cursor(100),signal());
    const inputs=mock.mock.calls.map(([url])=>superjson.deserialize(JSON.parse(new URL(url).searchParams.get("input")!)));
    expect(inputs).toEqual([{page:1,pageSize:100},{page:1,pageSize:100,snapshot:true,status:"aceita",cursor:cursor(100)}]);
    expect(mock.mock.calls[1][1]).toMatchObject({credentials:"include",cache:"no-store",redirect:"error",headers:{"x-organization-id":"8"}});
  });
});
