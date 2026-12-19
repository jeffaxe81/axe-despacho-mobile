import {describe,expect,it} from "vitest";
import {incidentDraftKey} from "./incidentDraft";

describe("field notes stay with their observed revision",()=>{
  const user={id:2,teamId:3};
  const row={id:4,assignedTeamId:3,status:"em_atendimento" as const,statusRevision:7};
  const key=incidentDraftKey(1,user,row);
  it("keeps the draft on a refresh of the same revision",()=>{
    expect(typeof key).toBe("string");
    expect(incidentDraftKey(1,{...user},{...row})).toBe(key);
  });
  it("isolates a pause and a subsequent resume, including an unseen round trip",()=>{
    expect(incidentDraftKey(1,user,{...row,status:"pausada",statusRevision:8})).not.toBe(key);
    expect(incidentDraftKey(1,user,{...row,statusRevision:9})).not.toBe(key);
    expect(incidentDraftKey(1,user,{...row,status:"pausada"})).not.toBe(key);
  });
  it("isolates incident, agent, team and organization",()=>{
    expect(incidentDraftKey(1,user,{...row,id:5})).not.toBe(key);
    expect(incidentDraftKey(1,{...user,id:8},row)).not.toBe(key);
    expect(incidentDraftKey(1,{...user,teamId:9},{...row,assignedTeamId:9})).not.toBe(key);
    expect(incidentDraftKey(2,user,row)).not.toBe(key);
  });
  it("disables drafts for incomplete or mismatched assignments",()=>{
    expect(incidentDraftKey(1,user,{...row,statusRevision:undefined})).toBe(null);
    expect(incidentDraftKey(1,user,{...row,assignedTeamId:8})).toBe(null);
    expect(incidentDraftKey(1,user,undefined)).toBe(null);
    expect(incidentDraftKey(null,user,row)).toBe(null);
  });
});
