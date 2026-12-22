import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {gpsEligibleIncidentId,retainGpsConsent} from "./gpsConsent";
import type {AssignmentRow,IncidentStatus} from "./contracts";

const row=(id:number,status:IncidentStatus="em_atendimento"):AssignmentRow=>({
  incident:{id,status,code:"DEMO",priority:"media",category:"teste",address:"",description:"",assignedTeamId:1}
});
describe("GPS consent is bound to the confirmed active incident",()=>{
  it("never transfers consent directly to another incident of the same team",()=>{
    expect(retainGpsConsent(101,[row(101)],1)).toBe(101);
    expect(retainGpsConsent(101,[row(202)],1)).toBeNull();
  });
  it("requires a new explicit action after the original incident ends, even if it returns",()=>{
    let consent:number|null=101;
    consent=retainGpsConsent(consent,[row(101,"concluida")],0);
    expect(consent).toBeNull();
    expect(retainGpsConsent(consent,[row(101)],1)).toBeNull();
    expect(retainGpsConsent(consent,[row(202)],1)).toBeNull();
  });
  it("revokes on conflict, inconsistent counts, or absence",()=>{
    expect(retainGpsConsent(101,[row(101)],2)).toBeNull();
    expect(retainGpsConsent(101,[row(101),row(202)],1)).toBeNull();
    expect(retainGpsConsent(101,[],1)).toBeNull();
    expect(gpsEligibleIncidentId([row(0)],1)).toBeNull();
  });
  it("preserves consent only across status changes of the same active incident",()=>{
    for(const status of ["aceita","em_atendimento","pausada"] as const){
      expect(retainGpsConsent(101,[row(101,status)],1)).toBe(101);
    }
    expect(retainGpsConsent(101,[row(101,"cancelada")],0)).toBeNull();
  });
  it("integrates incident consent with both snapshot paths and the live GPS gate",()=>{
    const app=readFileSync("src/App.tsx","utf8");
    expect(app).toContain("sharingIncidentId!==null&&sharingIncidentId===gpsIncidentId");
    expect(app).toContain("Boolean(controlsEnabled && sharing)");
    expect(app).toContain("retainGpsConsent(previous,result.rows,result.activeCount)");
    expect(app).toContain("retainGpsConsent(previous,updated.rows,updated.activeCount)");
    expect(app).toContain("checked={canSendGPS}");
    expect(app).toContain("disabled={!controlsEnabled||gpsIncidentId===null}");
    expect(app).not.toContain("setSharing(e.target.checked)");
  });
});
