import {describe,it,expect} from "vitest";
import {FIELD_SNAPSHOT_MAX_AGE_MS,operationalFieldVerificationTime} from "./clientFreshness";
import {SessionEpoch} from "./sessionEpoch";

const checkedAt=100_000;
const fixture=()=>{
  const session=new SessionEpoch();
  const verification=session.beginAuthentication();
  session.grant(verification);
  const check=(now=checkedAt,visible=true,online=true,controls=true,ticket:symbol|null=verification)=>
    operationalFieldVerificationTime(controls,visible,online,checkedAt,now,ticket,session);
  return {session,verification,check};
};

describe("field action admission uses the verified epoch and live runtime",()=>{
  it("admits a current verified snapshot",()=>{
    expect(fixture().check()).toBe(checkedAt);
  });
  it("accepts the exact inclusive freshness boundary",()=>{
    expect(fixture().check(checkedAt+FIELD_SNAPSHOT_MAX_AGE_MS)).toBe(checkedAt);
  });
  it("blocks a rendered-enabled command one millisecond after the snapshot expires",()=>{
    expect(fixture().check(checkedAt+FIELD_SNAPSHOT_MAX_AGE_MS+1)).toBeNull();
  });
  it("blocks a clock rollback before the verified timestamp",()=>{
    expect(fixture().check(checkedAt-1)).toBeNull();
  });
  it("blocks an old verified snapshot immediately after a refresh or reconnect fence",()=>{
    const f=fixture();
    f.session.invalidateSnapshot();
    expect(f.session.isOperational(f.session.snapshot())).toBe(true);
    expect(f.check()).toBeNull();
  });
  it("blocks old rows immediately after changing organization scope",()=>{
    const f=fixture();
    f.session.changeScope();
    expect(f.session.isOperational(f.session.snapshot())).toBe(true);
    expect(f.check()).toBeNull();
  });
  it("blocks a previous login's verification even after a new login is granted",()=>{
    const f=fixture();
    f.session.revoke();
    f.session.grant(f.session.beginAuthentication());
    expect(f.session.isOperational(f.session.snapshot())).toBe(true);
    expect(f.check()).toBeNull();
  });
  it("blocks a connection lost before the UI receives an offline render",()=>{
    expect(fixture().check(checkedAt,true,false)).toBeNull();
  });
  it("blocks a hidden page before the UI receives a visibility render",()=>{
    expect(fixture().check(checkedAt,false,true)).toBeNull();
  });
  it("blocks a missing validated epoch even with enabled rendered controls",()=>{
    expect(fixture().check(checkedAt,true,true,true,null)).toBeNull();
  });
  it("preserves the ordinary rendered-disabled guard",()=>{
    expect(fixture().check(checkedAt,true,true,false)).toBeNull();
  });
  it("allows commands again only after a current verification",()=>{
    const f=fixture();
    const newer=f.session.invalidateSnapshot();
    expect(f.check()).toBeNull();
    expect(f.check(checkedAt,true,true,true,newer)).toBe(checkedAt);
  });
});
