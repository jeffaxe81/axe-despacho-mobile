import { describe, expect, it, vi } from "vitest";
import { loadVerifiedTeamSnapshot } from "./teamSnapshot";
import type { FieldActiveStatus } from "./teamSnapshot";

const teamId=9;
type State="despachada"|"aceita"|"em_atendimento"|"pausada"|"concluida";
const incident=(id:number,status:State,revision=1)=>({
  incident:{id,code:"OCO-"+id,status,priority:"alta",category:"Teste",
    address:"Rua Exemplo",description:"Ocorrência sintética",
    assignedTeamId:teamId,statusRevision:revision}
});
const page=(rows:ReturnType<typeof incident>[],total=rows.length)=>({rows,total});
const empty=()=>page([]);
function reader(
  main:unknown,
  active:Partial<Record<FieldActiveStatus,unknown>>={}
){
  const mock=vi.fn(async(status?:FieldActiveStatus)=>{
    if(!status)return main;
    return active[status]??empty();
  });
  return mock;
}
describe("team snapshot: field safety across the first-page boundary",()=>{
  it("allows an empty team and checks all three active states",async()=>{
    const fetchPage=reader(empty());
    const snapshot=await loadVerifiedTeamSnapshot(teamId,fetchPage);
    expect(snapshot).toEqual({rows:[],total:0,activeCount:0});
    expect(fetchPage.mock.calls.length).toBe(4);
    expect(fetchPage.mock.calls.map(call=>call[0])).toEqual([
      undefined,"aceita","em_atendimento","pausada"
    ]);
  });
  it("confirms one active incident in the visible first page",async()=>{
    const active=incident(1,"em_atendimento");
    const snapshot=await loadVerifiedTeamSnapshot(teamId,reader(page([active]),{
      em_atendimento:page([active])
    }));
    expect(snapshot.activeCount).toBe(1);
    expect(snapshot.rows).toEqual([active]);
  });
  it("finds an active assignment hidden beyond 100 historical incidents",async()=>{
    const history=Array.from({length:100},(_,i)=>incident(i+1,"concluida"));
    const live=incident(1000,"aceita");
    const snapshot=await loadVerifiedTeamSnapshot(teamId,reader(page(history,101),{
      aceita:page([live])
    }));
    expect(snapshot.activeCount).toBe(1);
    expect(snapshot.rows[0]).toEqual(live);
    expect(snapshot.rows).toHaveLength(101);
    expect(snapshot.total).toBe(101);
  });
  it("identifies conflict even when BOTH active incidents are beyond page one",async()=>{
    const history=Array.from({length:100},(_,i)=>incident(i+1,"concluida"));
    const snapshot=await loadVerifiedTeamSnapshot(teamId,reader(page(history,102),{
      aceita:page([incident(1000,"aceita")]),
      pausada:page([incident(1001,"pausada")])
    }));
    expect(snapshot.activeCount).toBe(2);
    expect(snapshot.rows.slice(0,2).map(r=>r.incident.id)).toEqual([1000,1001]);
  });
  it("rejects an active status that the central forgot to include in the filtered query",async()=>{
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([incident(1,"aceita")]))))
      .rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects a filtered page with a different status",async()=>{
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([incident(1,"aceita")]),{
      aceita:page([incident(1,"pausada")])
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects changing revision/status during simultaneous reads",async()=>{
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([incident(1,"aceita",4)]),{
      aceita:page([incident(1,"aceita",5)])
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects a short filtered result despite positive total",async()=>{
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([incident(1,"despachada")]),{
      em_atendimento:page([],1)
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects cross-team data in any filtered page",async()=>{
    const wrong=incident(1,"pausada");
    wrong.incident.assignedTeamId=10;
    await expect(loadVerifiedTeamSnapshot(teamId,reader(empty(),{
      pausada:page([wrong])
    }))).rejects.toMatchObject({code:"TEAM_SCOPE_MISMATCH"});
  });
  it("fails closed if one status request fails rather than using cached totals",async()=>{
    const fetchPage=vi.fn(async(status?:FieldActiveStatus)=>{
      if(status==="pausada")throw new Error("Network timeout");
      return empty();
    });
    await expect(loadVerifiedTeamSnapshot(teamId,fetchPage)).rejects.toThrow("Network timeout");
  });
  it("does not send any request after an already cancelled switch of team",async()=>{
    const controller=new AbortController();
    controller.abort();
    const fetchPage=reader(empty());
    await expect(loadVerifiedTeamSnapshot(teamId,fetchPage,controller.signal))
      .rejects.toMatchObject({code:"ABORTED"});
    expect(fetchPage).not.toHaveBeenCalled();
  });
  it("does not enable a result if cancellation occurs while fetching",async()=>{
    const controller=new AbortController();
    const fetchPage=vi.fn(async()=>{controller.abort();return empty();});
    await expect(loadVerifiedTeamSnapshot(teamId,fetchPage,controller.signal))
      .rejects.toMatchObject({code:"ABORTED"});
  });
  it("deduplicates an active result already visible in the main page",async()=>{
    const row=incident(5,"aceita");
    const snapshot=await loadVerifiedTeamSnapshot(teamId,reader(page([row]),{aceita:page([row])}));
    expect(snapshot.rows).toHaveLength(1);
  });
  it("rejects repeated IDs across filtered statuses",async()=>{
    await expect(loadVerifiedTeamSnapshot(teamId,reader(empty(),{
      aceita:page([incident(5,"aceita")]),
      pausada:page([incident(5,"pausada")])
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects filtered active totals larger than the entire team",async()=>{
    const active=incident(7,"aceita");
    await expect(loadVerifiedTeamSnapshot(teamId,reader(empty(),{
      aceita:page([active],1)
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects a fabricated active incident when the whole team fits on one page",async()=>{
    const listed=incident(1,"concluida");
    const ghost=incident(2,"aceita");
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([listed]),{
      aceita:page([ghost])
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("rejects a different active incident even when total stays unchanged",async()=>{
    const listed=incident(100,"aceita");
    const switched=incident(200,"aceita");
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([listed]),{
      aceita:page([switched])
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it.each(["priority","category","address","description","code"] as const)(
    "rejects a concurrently modified %s even when status stays the same",async(field)=>{
      const original=incident(3,"aceita",7);
      const altered={
        incident:{...original.incident,[field]:field==="priority"?"critica":"Conteúdo alterado"}
      };
      await expect(loadVerifiedTeamSnapshot(teamId,reader(page([original]),{
        aceita:page([altered])
      }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
    }
  );
  it("accepts a complete first page with exactly 100 entries and matching active filter",async()=>{
    const history=Array.from({length:99},(_,i)=>incident(i+1,"concluida"));
    const live=incident(1000,"aceita");
    const snapshot=await loadVerifiedTeamSnapshot(teamId,reader(page([...history,live],100),{
      aceita:page([live])
    }));
    expect(snapshot.rows).toHaveLength(100);
    expect(snapshot.activeCount).toBe(1);
  });
  it("rejects total active count greater than total team count beyond page one",async()=>{
    const history=Array.from({length:100},(_,i)=>incident(i+1,"concluida"));
    const live=Array.from({length:100},(_,i)=>incident(i+1000,"aceita"));
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page(history,101),{
      aceita:page(live,102)
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it.each([null,undefined,0,-1,1.5,Number.NaN,Number.MAX_SAFE_INTEGER+1])("rejects invalid team id %s before any request",async(invalidTeamId)=>{
    const fetchPage=reader(empty());
    await expect(loadVerifiedTeamSnapshot(invalidTeamId,fetchPage))
      .rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(fetchPage).not.toHaveBeenCalled();
  });
  it.each([0,-1,1.5,Number.NaN,Number.MAX_SAFE_INTEGER+1])("rejects invalid assignment revision %s",async(revision)=>{
    const row=incident(3,"aceita",revision);
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([row]),{aceita:page([row])})))
      .rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
  });
});

describe("per-status pagination regression",()=>{
  it("rejects a missing accepted incident even when combined active count exceeds 100",async()=>{
    const missing=incident(1,"aceita");
    const history=Array.from({length:99},(_,i)=>incident(i+2,"concluida"));
    const paused=Array.from({length:100},(_,i)=>incident(i+200,"pausada"));
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([missing,...history],202),{
      aceita:page([incident(199,"aceita")]),pausada:page(paused,101)
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("allows an active incident outside its own incomplete filtered page",async()=>{
    const missing=incident(1,"aceita");
    const history=Array.from({length:99},(_,i)=>incident(i+2,"concluida"));
    const accepted=Array.from({length:100},(_,i)=>incident(i+200,"aceita"));
    const result=await loadVerifiedTeamSnapshot(teamId,reader(page([missing,...history],200),{
      aceita:page(accepted,101)
    }));
    expect(result.activeCount).toBe(101);
    expect(result.rows).toHaveLength(200);
  });
});

describe("per-status visible union consistency",()=>{
  it("refuses a status count smaller than the distinct active incidents seen across pages",async()=>{
    const missing=[incident(1,"aceita"),incident(2,"aceita")];
    const history=Array.from({length:98},(_,i)=>incident(i+3,"concluida"));
    const separate=Array.from({length:100},(_,i)=>incident(i+200,"aceita"));
    // Overall total is coherent (200 distinct rows); accepted total is not
    // (102 distinct accepted rows despite the reported count of 101).
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([...missing,...history],200),{
      aceita:page(separate,101)
    }))).rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("permits a consistent truncated status page with an exact union count",async()=>{
    const missing=[incident(1,"aceita"),incident(2,"aceita")];
    const history=Array.from({length:98},(_,i)=>incident(i+3,"concluida"));
    const separate=Array.from({length:100},(_,i)=>incident(i+200,"aceita"));
    const result=await loadVerifiedTeamSnapshot(teamId,reader(page([...missing,...history],200),{
      aceita:page(separate,102)
    }));
    expect(result.activeCount).toBe(102);
    expect(result.rows).toHaveLength(200);
  });
});

describe("reconnect: all-or-nothing grouped reads",()=>{
  it("aborts the other three GETs on the first page failure and a later read uses a clean signal",async()=>{
    const seen:AbortSignal[]=[];
    const read=vi.fn((status?:FieldActiveStatus,signal?:AbortSignal)=>{
      if(!signal)throw new Error("Missing grouped cancellation signal");
      seen.push(signal);
      if(status==="pausada")return Promise.reject(new Error("Network unavailable"));
      return new Promise<unknown>((_resolve,reject)=>{
        signal.addEventListener("abort",()=>reject(new Error("Sibling cancelled")),{once:true});
      });
    });
    await expect(loadVerifiedTeamSnapshot(teamId,read)).rejects.toThrow("Network unavailable");
    expect(read).toHaveBeenCalledTimes(4);
    expect(seen.every(signal=>signal.aborted)).toBe(true);

    const fresh=incident(101,"aceita",8);
    const reconnect=vi.fn(async(status?:FieldActiveStatus,signal?:AbortSignal)=>{
      expect(signal?.aborted).toBe(false);
      return status===undefined||status==="aceita"?page([fresh]):empty();
    });
    const result=await loadVerifiedTeamSnapshot(teamId,reconnect);
    expect(result).toMatchObject({activeCount:1,rows:[fresh],total:1});
    expect(reconnect).toHaveBeenCalledTimes(4);
  });
  it("propagates cancellation from the connection epoch to all outstanding GETs",async()=>{
    const parent=new AbortController();
    const allocated:AbortSignal[]=[];
    const read=vi.fn((_status?:FieldActiveStatus,signal?:AbortSignal)=>{
      if(!signal)throw new Error("Missing grouped cancellation signal");
      allocated.push(signal);
      return new Promise<unknown>((_resolve,reject)=>{
        signal.addEventListener("abort",()=>reject(new Error("Cancelled")), {once:true});
      });
    });
    const pending=loadVerifiedTeamSnapshot(teamId,read,parent.signal);
    parent.abort();
    await expect(pending).rejects.toMatchObject({code:"ABORTED"});
    expect(allocated).toHaveLength(4);
    expect(allocated.every(signal=>signal.aborted)).toBe(true);
  });
});

describe("simultaneous distribution and vehicle consistency",()=>{
  const withVehicle=(id:number,status:State,revision:number,vehicleId:number|null)=>({
    incident:{...incident(id,status,revision).incident,assignedVehicleId:vehicleId},
  });
  it("rejects inconsistent vehicle data at the same incident revision across pages",async()=>{
    const main=withVehicle(101,"aceita",9,20);
    const stale=withVehicle(101,"aceita",9,21);
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([main]),{aceita:page([stale])})))
      .rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
  });
  it("does not hide a simultaneous active incident when each has its own vehicle",async()=>{
    const first=withVehicle(101,"aceita",9,20);
    const second=withVehicle(102,"em_atendimento",12,21);
    const result=await loadVerifiedTeamSnapshot(teamId,reader(page([first,second]),{
      aceita:page([first]),em_atendimento:page([second]),
    }));
    expect(result).toMatchObject({activeCount:2,total:2,rows:[first,second]});
  });
  it("recognizes vehicle removal as an inconsistent snapshot, then accepts fresh matching reads",async()=>{
    const old=withVehicle(101,"pausada",9,20);
    const updated=withVehicle(101,"pausada",10,null);
    await expect(loadVerifiedTeamSnapshot(teamId,reader(page([old]),{pausada:page([updated])})))
      .rejects.toMatchObject({code:"INCONSISTENT_TEAM_SNAPSHOT"});
    expect(await loadVerifiedTeamSnapshot(teamId,reader(page([updated]),{pausada:page([updated])})))
      .toMatchObject({activeCount:1,rows:[updated]});
  });
});
