import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {gpsConsentToggleState,gpsEligibleIncidentId,retainGpsConsent} from "./gpsConsent";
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
  it("allows revoking consent while a command temporarily suspends GPS",()=>{
    const eligible=gpsEligibleIncidentId([row(101)],1);
    let consent:number|null=101;
    const sharing=consent!==null&&consent===eligible;
    const controls=gpsConsentToggleState(sharing,false,eligible);
    expect(controls).toEqual({checked:true,disabled:false});
    // Unchecking removes consent even without current action authorization.
    if(!controls.disabled)consent=null;
    consent=retainGpsConsent(consent,[row(101,"pausada")],1);
    expect(consent).toBeNull();
    expect(gpsConsentToggleState(consent!==null,true,eligible)).toEqual({checked:false,disabled:false});
  });
  it("does not allow a new consent while validation is suspended or no incident is eligible",()=>{
    expect(gpsConsentToggleState(false,false,101)).toEqual({checked:false,disabled:true});
    expect(gpsConsentToggleState(false,true,null)).toEqual({checked:false,disabled:true});
    expect(gpsConsentToggleState(false,true,101)).toEqual({checked:false,disabled:false});
    expect(gpsConsentToggleState(true,true,101)).toEqual({checked:true,disabled:false});
  });
  it("integrates incident consent with both snapshot paths and the live GPS gate",()=>{
    const app=readFileSync("src/App.tsx","utf8");
    expect(app).toContain("sharingIncidentId!==null&&sharingIncidentId===gpsIncidentId");
    expect(app).toContain("Boolean(controlsEnabled && sharing)");
    expect(app).toContain("retainGpsConsent(previous,result.rows,result.activeCount)");
    expect(app).toContain("retainGpsConsent(previous,updated.rows,updated.activeCount)");
    expect(app).toContain("gpsConsentToggleState(sharing,controlsEnabled,gpsIncidentId)");
    expect(app).toContain("checked={gpsConsentToggle.checked} disabled={gpsConsentToggle.disabled}");
    expect(app).toContain("setSharingIncidentId(e.target.checked&&controlsEnabled&&isFieldSnapshotFresh(lastVerifiedAt,Date.now())?gpsIncidentId:null)");
    expect(app).not.toContain("setSharing(e.target.checked)");
  });
});
