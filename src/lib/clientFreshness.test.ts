import {describe,it,expect} from "vitest";
import {FIELD_SNAPSHOT_MAX_AGE_MS,isFieldSnapshotFresh,offlineSummaryVerificationTime,shouldQueryLiveAssignments,timeSinceVerification} from "./clientFreshness";
describe("mobile client data freshness and connectivity",()=>{
  it("requires confirmed recent server data before enabling any field action",()=>{
    expect(isFieldSnapshotFresh(null,50_000)).toBe(false);
    expect(isFieldSnapshotFresh(50_000,50_000)).toBe(true);
    expect(isFieldSnapshotFresh(50_000,50_000+FIELD_SNAPSHOT_MAX_AGE_MS)).toBe(true);
    expect(isFieldSnapshotFresh(50_000,50_001+FIELD_SNAPSHOT_MAX_AGE_MS)).toBe(false);
    expect(isFieldSnapshotFresh(50_000,49_999)).toBe(false);
    expect(isFieldSnapshotFresh(-1,0)).toBe(false);
  });
  it("never polls unauthorized, offline, background or native WebView sessions",()=>{
    expect(shouldQueryLiveAssignments(true,true,true,false)).toBe(true);
    expect(shouldQueryLiveAssignments(true,false,true,false)).toBe(false);
    expect(shouldQueryLiveAssignments(true,true,false,false)).toBe(false);
    expect(shouldQueryLiveAssignments(false,true,true,false)).toBe(false);
    expect(shouldQueryLiveAssignments(true,true,true,true)).toBe(false);
  });
  it("shows human-readable staleness without falsely claiming synchronization",()=>{
    expect(timeSinceVerification(null,60_000)).toBe("Sem validação recente");
    expect(timeSinceVerification(51_000,60_000)).toBe("Sincronizado há 9s");
    expect(timeSinceVerification(10,100_000)).toBe("Sem validação recente");
  });
  it.each([NaN, Infinity, -Infinity])("rejects nonfinite clock or verification %s", value=>{
    expect(isFieldSnapshotFresh(value,50_000)).toBe(false);
    expect(isFieldSnapshotFresh(50_000,value)).toBe(false);
    expect(timeSinceVerification(value,50_000)).toBe("Sem validação recente");
  });
  it("rejects a clock rollback and expires immediately beyond the freshness boundary",()=>{
    expect(timeSinceVerification(50_000,49_999)).toBe("Sem validação recente");
    expect(timeSinceVerification(50_000,50_000+FIELD_SNAPSHOT_MAX_AGE_MS)).toBe("Sincronizado há 45s");
    expect(timeSinceVerification(50_000,50_001+FIELD_SNAPSHOT_MAX_AGE_MS)).toBe("Sem validação recente");
  });
});

describe("authorized offline summary capture",()=>{
  it("uses the original verification time even when saved repeatedly",()=>{
    expect(offlineSummaryVerificationTime(true,true,10_000,10_001)).toBe(10_000);
    expect(offlineSummaryVerificationTime(true,true,10_000,55_000)).toBe(10_000);
  });
  it("blocks stale snapshots, clock rollback and missing verification",()=>{
    expect(offlineSummaryVerificationTime(true,true,10_000,55_001)).toBeNull();
    expect(offlineSummaryVerificationTime(true,true,10_000,9_999)).toBeNull();
    expect(offlineSummaryVerificationTime(true,true,null,10_000)).toBeNull();
  });
  it("blocks disabled controls and background capture",()=>{
    expect(offlineSummaryVerificationTime(false,true,10_000,10_001)).toBeNull();
    expect(offlineSummaryVerificationTime(true,false,10_000,10_001)).toBeNull();
  });
});
