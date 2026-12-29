import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { durableLabTransportAllowed, parseDurableMobileAck, parseDurableMobileDescriptor, parseDurableMobileScope, sameDurableMobileScope } from "./durableTransitionContract";
const descriptor = {commandId:"3f2b8c1e-4d5a-4e6f-8a9b-0c1d2e3f4a5b", incidentId:42,
  expectedStatus:"aceita",expectedStatusRevision:3,expectedAssignedTeamId:7,nextStatus:"em_atendimento",note:"  Chegada ao local  "};
const command=parseDurableMobileDescriptor(descriptor)!;
const applied={kind:"applied",ack:{id:42,status:"em_atendimento",statusRevision:4,assignedTeamId:7,responsibleAgentId:9,replayed:false}};

describe("F284 Mobile — isolated durable transition DTO",()=>{
  it("preserves the original UUID and revision, trims note and dispatches only protocol fields",()=>{
    assert.deepEqual(command,{...descriptor,note:"Chegada ao local"});
    assert.deepEqual(parseDurableMobileDescriptor(command),command);
  });
  it("rejects non-v4 UUID, stale-invalid revision, wrong status and unexpected data",()=>{
    for(const patch of [{commandId:"invalid"},{commandId:descriptor.commandId.toUpperCase()},{expectedStatusRevision:0},
      {expectedStatusRevision:2147483647},{expectedAssignedTeamId:0},{incidentId:1.5},{nextStatus:"cancelada"},
      {nextStatus:"concluida"},{expectedStatus:"despachada"},{note:"x"},{token:"synthetic"},{latitude:0}])
      assert.equal(parseDurableMobileDescriptor({...descriptor,...patch}),null);
  });
  it("requires an authoritative ACK for exact incident, revision, status and team",()=>{
    assert.deepEqual(parseDurableMobileAck(applied,command),applied);
    for(const patch of [{id:43},{status:"pausada"},{statusRevision:3},{statusRevision:5},{assignedTeamId:8},
      {assignedTeamId:undefined},{responsibleAgentId:0},{replayed:true},{replayed:"false"}])
      assert.equal(parseDurableMobileAck({...applied,ack:{...applied.ack,...patch}},command),null);
  });
  it("accepts a matching original replay, not a conflicting or ambiguous response",()=>{
    const replay={kind:"replay",ack:{...applied.ack,replayed:true}};
    assert.deepEqual(parseDurableMobileAck(replay,command),replay);
    for(const result of [null,{},applied.ack,{...replay,kind:"conflict"},{...replay,ack:applied.ack}])
      assert.equal(parseDurableMobileAck(result,command),null);
  });
  it("requires exact scoped non-credential epoch and rejects a new login",()=>{
    const scope={actorUserId:9,organizationId:5,teamId:7,sessionEpoch:"a".repeat(64)};
    assert.deepEqual(parseDurableMobileScope(scope),scope);
    assert.equal(sameDurableMobileScope(scope,{...scope}),true);
    assert.equal(sameDurableMobileScope(scope,{...scope,sessionEpoch:"b".repeat(64)}),false);
    for(const patch of [{sessionEpoch:"invalid"},{actorUserId:0},{teamId:8,token:"synthetic"}])
      assert.equal(parseDurableMobileScope({...scope,...patch}),null);
  });
  it("is disabled by default, on native, and on non-loopback origins even when opted in",()=>{
    assert.equal(durableLabTransportAllowed(undefined,false,"https://127.0.0.1:5173"),false);
    assert.equal(durableLabTransportAllowed("1",true,"https://127.0.0.1:5173"),false);
    for(const origin of ["https://central.example","https://127.0.0.1.example.com","http://192.168.0.1","file://","http://localhost/path","invalid"])
      assert.equal(durableLabTransportAllowed("1",false,origin),false);
    for(const origin of ["http://localhost:5173","https://127.0.0.1:5173","http://[::1]:5173"])
      assert.equal(durableLabTransportAllowed("1",false,origin),true);
  });
});
