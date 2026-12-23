import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {GpsRecoveryBuffer,type GpsRecoveryScope,type GpsRecoveryCapture} from "./gpsRecoveryBuffer";

describe("bounded GPS recovery",()=>{
  const now=1_000_000;
  const scope:GpsRecoveryScope={authorization:Symbol(),contextVersion:Symbol(),organizationId:7,teamId:9,incidentId:11};
  const capture:GpsRecoveryCapture={latitude:-27.1,longitude:-48.6,accuracyMeters:18,capturedAtMs:now-1000,
    captureId:"b65f1ca9-b22c-4fac-94b9-73291cee8ba1",sequence:17,deviceId:"synthetic_gps_device_01"};
  beforeEach(()=>{vi.useFakeTimers();});
  afterEach(()=>{vi.useRealTimers();});
  it.each([now+1,now-30_000,NaN])("invalidates an earlier transmission when a new capture is rejected (%s)",badTimestamp=>{
    const b=new GpsRecoveryBuffer(()=>{},()=>100);
    const old=b.beginTransmission(capture.capturedAtMs,now);
    const rejected=b.beginTransmission(badTimestamp,now);
    expect(b.offer(old,scope,capture,now)).toBe(false);
    expect(b.offer(rejected,scope,capture,now)).toBe(false);
    expect(b.has(scope,now)).toBe(false);
  });
  it("counts time spent waiting for the Central even when wall time freezes",()=>{
    let elapsed=100;
    const b=new GpsRecoveryBuffer(()=>{},()=>elapsed);
    b.has(scope,now);
    const ticket=b.beginTransmission(capture.capturedAtMs,now);
    elapsed+=20_000;
    expect(b.offer(ticket,scope,capture,now)).toBe(true);
    elapsed+=8999;
    expect(b.has(scope,now)).toBe(true);
    elapsed++;
    expect(b.take(scope,now)).toBeNull();
  });
  it("does not queue a late failure beyond the original monotonic deadline",()=>{
    let elapsed=100;
    const b=new GpsRecoveryBuffer(()=>{},()=>elapsed);
    b.has(scope,now);
    const ticket=b.beginTransmission(capture.capturedAtMs,now);
    elapsed+=29_000;
    expect(b.offer(ticket,scope,capture,now)).toBe(false);
    expect(b.has(scope,now)).toBe(false);
  });
  it("does not subtract network latency twice when both clocks advance",()=>{
    let elapsed=0;
    const b=new GpsRecoveryBuffer(()=>{},()=>elapsed);
    const ticket=b.beginTransmission(capture.capturedAtMs,now);
    elapsed+=20_000;
    expect(b.offer(ticket,scope,capture,now+20_000)).toBe(true);
    vi.advanceTimersByTime(8999);
    elapsed+=8999;
    expect(b.take(scope,now+28_999)).toEqual(capture);
  });
  it("cancels the pending timer at the remaining deadline even with frozen clocks",()=>{
    let elapsed=0;
    const changed=vi.fn(),b=new GpsRecoveryBuffer(changed,()=>elapsed);
    const ticket=b.beginTransmission(capture.capturedAtMs,now);
    elapsed+=20_000;
    expect(b.offer(ticket,scope,capture,now)).toBe(true);
    vi.advanceTimersByTime(9000);
    expect(changed.mock.calls).toEqual([[true],[false]]);
  });
  it("retains an immutable exact payload and consumes it once before the retry",()=>{
    const changed=vi.fn(),b=new GpsRecoveryBuffer(changed),ticket=b.snapshot(),original={...capture};
    expect(b.offer(ticket,{...scope},original,now)).toBe(true);
    original.latitude=0;original.captureId="different";original.sequence=18;original.deviceId="different_device_id";
    expect(b.offer(ticket,scope,capture,now)).toBe(false);
    expect(b.take(scope,now+1000)).toEqual(capture);
    expect(b.take(scope,now+1000)).toBeNull();
    expect(b.offer(ticket,scope,capture,now+1000)).toBe(false);
    expect(changed.mock.calls).toEqual([[true],[false]]);
  });
  it("expires from GNSS capture time, not from the time the write failed",()=>{
    const changed=vi.fn(),b=new GpsRecoveryBuffer(changed);
    expect(b.offer(b.snapshot(),scope,capture,now)).toBe(true);
    vi.advanceTimersByTime(29_000);
    expect(changed.mock.calls).toEqual([[true],[false]]);
    expect(b.take(scope,now+29_000)).toBeNull();
  });
  it.each([
    {...scope,authorization:Symbol()}, {...scope,contextVersion:Symbol()},
    {...scope,organizationId:8}, {...scope,teamId:10}, {...scope,incidentId:12}, null
  ])("rejects a different or absent scope (including round trips)",other=>{
    const b=new GpsRecoveryBuffer();
    b.offer(b.snapshot(),scope,capture,now);
    expect(b.take(other,now)).toBeNull();
    expect(b.take(scope,now)).toBeNull();
  });
  it("discards pending recovery on clock rollback and fences late responses",()=>{
    const b=new GpsRecoveryBuffer(),ticket=b.snapshot();
    expect(b.offer(ticket,scope,capture,now)).toBe(true);
    expect(b.has(scope,now+500)).toBe(true);
    expect(b.take(scope,now)).toBeNull();
    expect(b.offer(ticket,scope,capture,now+500)).toBe(false);
    expect(b.has(scope,now+500)).toBe(false);
  });
  it("expires against monotonic elapsed time even if wall time freezes and the timer has not fired",()=>{
    let elapsed=1000;
    const changed=vi.fn(),b=new GpsRecoveryBuffer(changed,()=>elapsed),ticket=b.snapshot();
    expect(b.offer(ticket,scope,capture,now)).toBe(true);
    elapsed+=28_999;
    expect(b.has(scope,now)).toBe(true);
    elapsed++;
    expect(b.take(scope,now)).toBeNull();
    expect(b.offer(ticket,scope,capture,now)).toBe(false);
    expect(changed.mock.calls).toEqual([[true],[false]]);
  });
  it("rejects a monotonic clock rollback and invalidates its outstanding ticket",()=>{
    let elapsed=1000;
    const b=new GpsRecoveryBuffer(()=>{},()=>elapsed),old=b.snapshot();
    expect(b.offer(old,scope,capture,now)).toBe(true);
    elapsed+=500;
    expect(b.has(scope,now+500)).toBe(true);
    elapsed-=1;
    expect(b.take(scope,now+500)).toBeNull();
    elapsed+=1;
    expect(b.offer(old,scope,capture,now+500)).toBe(false);
  });
  it.each([now-1,now+60_000,NaN])("ignores stale ticket timestamps without changing the current recovery (%s)",lateNow=>{
    const changed=vi.fn(),b=new GpsRecoveryBuffer(changed),old=b.snapshot();
    b.clear();
    const current=b.snapshot();
    expect(b.offer(current,scope,capture,now)).toBe(true);
    expect(b.offer(old,scope,capture,lateNow)).toBe(false);
    expect(b.snapshot()).toBe(current);
    expect(b.take(scope,now+1)).toEqual(capture);
    expect(b.take(scope,now+2)).toBeNull();
    expect(changed.mock.calls).toEqual([[true],[false]]);
  });
  it("explicit discard fences late ambiguous responses",()=>{
    const b=new GpsRecoveryBuffer(),old=b.snapshot();
    b.clear();
    expect(b.offer(old,scope,capture,now)).toBe(false);
    expect(b.has(scope,now)).toBe(false);
  });
  it.each([
    {...capture,capturedAtMs:now-30_000}, {...capture,capturedAtMs:now+1},
    {...capture,accuracyMeters:251}, {...capture,latitude:91},
    {...capture,longitude:NaN}, {...capture,captureId:"invalid"},
    {...capture,captureId:capture.captureId+"\n"}, {...capture,capturedAtMs:now-0.5},
    {...capture,sequence:0},{...capture,sequence:2147483648},{...capture,sequence:1.5},
    {...capture,deviceId:"short"},{...capture,deviceId:capture.deviceId+"\n"},
  ])("never queues invalid or stale data",bad=>{
    const b=new GpsRecoveryBuffer();
    expect(b.offer(b.snapshot(),scope,bad,now)).toBe(false);
  });
});
