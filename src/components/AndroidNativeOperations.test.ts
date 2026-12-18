import {describe,it,expect} from "vitest";
import {trustedNativeScope,nativeScopeKey,sameNativeScope,confirmedNativeGpsAck} from "../lib/nativeFieldScope";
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

describe("GPS candidate acknowledgement",()=>{
  it("accepts only the explicit native acknowledgement",()=>{
    expect(confirmedNativeGpsAck({confirmed:true})).toBe(true);
  });
  it.each([null,false,{},[],{confirmed:false},{confirmed:1},{confirmed:"true"},
    {confirmed:true,latitude:1},{confirmed:true,handle:"synthetic"},{success:true}])(
    "does not accept missing, ambiguous or overbroad ACK %j",ack=>expect(confirmedNativeGpsAck(ack)).toBe(false));
});
