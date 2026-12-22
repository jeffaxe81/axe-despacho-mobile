import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {FIELD_SNAPSHOT_MAX_AGE_MS,isFieldSnapshotFresh} from "../lib/clientFreshness";
import {nativeBuildDisabled,trustedNativeScope,nativeScopeKey,sameNativeScope,confirmedNativeGpsAck,isNativeWireId,isNativeCommandRevision} from "../lib/nativeFieldScope";
const now=1_800_000_000_000;
const complete={ready:true,userId:31,organizationId:44,teamId:55,canClose:false,expiresAtMs:now+60_000};

describe("native field UI scope gate",()=>{
  it.each([null,{}, {ready:true}, {ready:false,teamId:55}, {ready:true,teamId:55},
    {...complete,userId:0},{...complete,organizationId:-1},{...complete,teamId:1.5},
    {...complete,teamId:"55"},{...complete,teamId:2147483648},{...complete,canClose:"false"},
    {...complete,expiresAtMs:now},{...complete,expiresAtMs:now-1},
    {...complete,expiresAtMs:now+900_001},{...complete,expiresAtMs:Infinity},
    {...complete,expiresAtMs:now+1.5},{...complete,unexpected:true}])("rejects unverified or expired scope %j",value=>{
    expect(trustedNativeScope(value,now)).toBeNull();
  });
  it("accepts only complete unexpired server identity and emits the canonical non-secret assertion",()=>{
    const scope=trustedNativeScope(complete,now)!;
    expect(scope).toEqual({userId:31,organizationId:44,teamId:55,canClose:false,expiresAtMs:now+60_000});
    expect(nativeScopeKey(scope)).toBe("31:44:55:1800000060000:false");
    expect(sameNativeScope(scope,trustedNativeScope(complete,now+1))).toBe(true);
    expect(trustedNativeScope(complete,complete.expiresAtMs)).toBeNull();
  });
  it.each([{userId:32},{organizationId:45},{teamId:56},{canClose:true},{expiresAtMs:now+60_001}])(
    "denies a changed identity, permission or expiry %j even within the same team",patch=>{
    expect(sameNativeScope(trustedNativeScope(complete,now),trustedNativeScope({...complete,...patch},now))).toBe(false);
  });
  it("fails closed on missing identity or invalid clock",()=>{
    expect(sameNativeScope(null,null)).toBe(false);
    expect(trustedNativeScope(complete,NaN)).toBeNull();
    expect(trustedNativeScope(complete,0)).toBeNull();
  });
});

describe("native incident wire boundaries",()=>{
  it.each([null,undefined,"1",true,0,-1,1.5,NaN,Infinity,2147483648,4294967297])("rejects invalid wire number %j",value=>{
    expect(isNativeWireId(value)).toBe(false);
    expect(isNativeCommandRevision(value)).toBe(false);
  });
  it("allows terminal revision only for reading, never a mutation",()=>{
    expect(isNativeWireId(2147483647)).toBe(true);
    expect(isNativeCommandRevision(2147483647)).toBe(false);
    expect(isNativeCommandRevision(2147483646)).toBe(true);
    expect(isNativeCommandRevision(1)).toBe(true);
  });
});

describe("GPS candidate acknowledgement",()=>{
  it("accepts only the explicit native acknowledgement",()=>{
    expect(confirmedNativeGpsAck({confirmed:true})).toBe(true);
  });
  it.each([null,false,{},[],{confirmed:false},{confirmed:1},{confirmed:"true"},
    {confirmed:true,latitude:1},{confirmed:true,handle:"synthetic"},{success:true}])(
    "does not accept missing, ambiguous or overbroad ACK %j",ack=>expect(confirmedNativeGpsAck(ack)).toBe(false));
});

import {NativeFieldRecovery} from "../lib/nativeFieldRecovery";

describe("native reconnect and ambiguous mutation reconciliation",()=>{
  it("supersedes a pending GPS permission intent on every fresh read, even in the same scope",()=>{
    const gate=new NativeFieldRecovery();
    const initial=gate.begin()!;
    gate.confirm(initial);
    expect(gate.finish(true)).toBe(false);
    expect(gate.current(initial)).toBe(false);
    const permissionIntent=gate.generation;
    const refresh=gate.begin()!;
    expect(refresh).not.toBe(permissionIntent);
    expect(gate.current(initial)).toBe(false);
    gate.confirm(refresh);
    gate.finish(true);
    expect(gate.generation).not.toBe(permissionIntent);
    expect(gate.current(refresh)).toBe(false);
  });
  it("invalidates an in-flight command and coalesces reconnect to exactly one read",()=>{
    const gate=new NativeFieldRecovery();
    const ticket=gate.begin()!;
    gate.markMutation(ticket);
    gate.invalidate();
    expect(gate.current(ticket)).toBe(false);
    expect(gate.needsReconciliation).toBe(true);
    expect(gate.requestRead()).toBe(false);
    expect(gate.requestRead()).toBe(false);
    expect(gate.begin()).toBeNull();
    expect(()=>gate.confirm(ticket)).toThrow();
    expect(gate.finish(true)).toBe(true);
    const read=gate.begin()!;
    expect(()=>gate.markMutation(read)).toThrow();
    expect(gate.confirm(read)).toBe(true);
    expect(gate.finish(true)).toBe(false);
    expect(gate.needsReconciliation).toBe(false);
  });
  it("immediately requests one read after lost ACK, never a second write or retry loop",()=>{
    const gate=new NativeFieldRecovery();
    const ticket=gate.begin()!;
    gate.markMutation(ticket);
    gate.fail(ticket);
    expect(gate.finish(true)).toBe(true);
    const read=gate.begin()!;
    gate.fail(read);
    expect(gate.finish(true)).toBe(false);
    expect(gate.needsReconciliation).toBe(true);
    const next=gate.begin()!;
    expect(gate.confirm(next)).toBe(true);
    expect(gate.finish(true)).toBe(false);
  });
  it("does not trigger a read or clear ambiguity while offline",()=>{
    const gate=new NativeFieldRecovery();
    const ticket=gate.begin()!;
    gate.markMutation(ticket);
    gate.invalidate();
    gate.requestRead();
    gate.cancelRead();
    expect(gate.finish(false)).toBe(false);
    expect(gate.needsReconciliation).toBe(true);
    expect(gate.requestRead()).toBe(true);
    const reconnect=gate.begin()!;
    expect(gate.confirm(reconnect)).toBe(true);
    expect(gate.finish(true)).toBe(false);
  });
  it("retains ambiguity when network loss precedes the lifecycle event",()=>{
    const gate=new NativeFieldRecovery();
    const ticket=gate.begin()!;
    gate.markMutation(ticket);
    expect(gate.finish(false)).toBe(false);
    expect(gate.needsReconciliation).toBe(true);
    expect(gate.requestRead()).toBe(true);
  });
  it("does not schedule reconciliation if a read/preflight failed before mutation",()=>{
    const gate=new NativeFieldRecovery();
    const ticket=gate.begin()!;
    gate.fail(ticket);
    expect(gate.finish(true)).toBe(false);
    expect(gate.needsReconciliation).toBe(false);
  });
});

it("stops polling only for an explicit compiled block and never grants a scope",()=>{
  const blocked={ready:false,buildDisabled:true};
  expect(nativeBuildDisabled(blocked)).toBe(true);
  expect(trustedNativeScope(blocked,now)).toBeNull();
  for(const value of [null,complete,{ready:false},{...blocked,ready:true},
    {...blocked,buildDisabled:"true"},{...blocked,teamId:1}]){
    expect(nativeBuildDisabled(value)).toBe(false);
  }
});

describe("native snapshot freshness from request start",()=>{
  it("does not extend validity by the duration of the native bridge",()=>{
    const started=1_800_000_000_000;
    const received=started+30_000;
    expect(isFieldSnapshotFresh(started,received)).toBe(true);
    expect(isFieldSnapshotFresh(started,started+FIELD_SNAPSHOT_MAX_AGE_MS)).toBe(true);
    expect(isFieldSnapshotFresh(started,started+FIELD_SNAPSHOT_MAX_AGE_MS+1)).toBe(false);
    expect(isFieldSnapshotFresh(started,started-1)).toBe(false);
  });
  it("retains ambiguity when a mutation's snapshot expires before confirmation",()=>{
    const gate=new NativeFieldRecovery();
    const ticket=gate.begin()!;
    gate.markMutation(ticket);
    const started=1_800_000_000_000;
    expect(isFieldSnapshotFresh(started,started+FIELD_SNAPSHOT_MAX_AGE_MS+1)).toBe(false);
    gate.fail(ticket);
    expect(gate.finish(true)).toBe(true);
    const freshRead=gate.begin()!;
    expect(()=>gate.markMutation(freshRead)).toThrow();
    expect(gate.confirm(freshRead)).toBe(true);
    expect(gate.finish(true)).toBe(false);
  });
  it("bounds GPS refresh and command/read snapshots before publishing or acknowledging",()=>{
    const app=readFileSync("src/components/AndroidNativeOperations.tsx","utf8");
    const read=app.slice(app.indexOf("const read=useCallback("),app.indexOf("  useEffect("));
    expect(read).toContain("snapshotStartedAt=Date.now();\n        raw=await Bridge.refresh({expectedScope});");
    expect(read).toContain('snapshotStartedAt=Date.now();\n        raw=operation&&"action" in operation?await Bridge.command(operation):await Bridge.refresh({expectedScope});');
    const validateAge=read.indexOf("if(!isFieldSnapshotFresh(snapshotStartedAt,Date.now()))");
    expect(validateAge).toBeGreaterThan(read.indexOf("const after=trustedNativeScope(await Bridge.status()"));
    expect(validateAge).toBeLessThan(read.indexOf("const reconciled=recovery.confirm(ticket)"));
    expect(read).toContain("setVerified(snapshotStartedAt)");
    expect(read).not.toContain("setVerified(Date.now())");
  });
});
