import { describe, expect, it } from "vitest";
import { GpsAttemptLedger, GpsTransmissionGate, validLocation } from "./gpsAttemptLedger";

const fix=(timestamp:number)=>({latitude:-27.6,longitude:-48.6,accuracy:15,timestamp});

// Existing scenarios advance wall and monotonic clocks together.
function simulatedLedger(){
  let elapsed=0;
  const ledger=new GpsAttemptLedger(()=>elapsed);
  const begin=ledger.beginAttempt.bind(ledger);
  ledger.beginAttempt=(org,team,point,now)=>{
    if(Number.isFinite(now))elapsed=Math.max(elapsed,now);
    return begin(org,team,point,now);
  };
  return ledger;
}

describe("GPS monotonic throttle",()=>{
  it("blocks forward wall-clock jumps until 20 seconds really elapsed",()=>{
    let elapsed=100;
    const ledger=new GpsAttemptLedger(()=>elapsed);
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    elapsed+=19_999;
    expect(ledger.beginAttempt(1,9,fix(900_000),900_000)).toBe(false);
    elapsed++;
    expect(ledger.beginAttempt(1,9,fix(900_001),900_001)).toBe(true);
  });
  it("rejects a monotonic rollback and invalid readings",()=>{
    let elapsed=100;
    const ledger=new GpsAttemptLedger(()=>elapsed);
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    elapsed=99;
    expect(ledger.beginAttempt(2,9,fix(140_000),140_000)).toBe(false);
    elapsed=NaN;
    expect(ledger.beginAttempt(2,9,fix(140_001),140_001)).toBe(false);
  });
  it("does not evict scopes on a forward wall-clock jump alone",()=>{
    let elapsed=100;
    const ledger=new GpsAttemptLedger(()=>elapsed);
    for(let org=1;org<=16;org++)expect(ledger.beginAttempt(org,9,fix(100_000),100_000)).toBe(true);
    expect(ledger.beginAttempt(17,9,fix(900_000),900_000)).toBe(false);
    elapsed+=30_000;
    expect(ledger.beginAttempt(17,9,fix(900_001),900_001)).toBe(true);
  });
});

describe("GPS: no replay after reconnect, app pause, or consent toggle",()=>{
  it("books an ambiguous attempt before its HTTP response and never repeats that fix",()=>{
    const ledger=simulatedLedger();
    expect(ledger.beginAttempt(1,9,fix(100_000),100_100)).toBe(true);
    // The component's sharing effect can be torn down/restarted here.
    expect(ledger.beginAttempt(1,9,fix(100_000),121_000)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(120_900),121_000)).toBe(true);
  });
  it("blocks a newer point until 20 seconds since the last ATTEMPT",()=>{
    const ledger=simulatedLedger();
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    expect(ledger.beginAttempt(1,9,fix(119_999),119_999)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(120_000),120_000)).toBe(true);
  });
  it("retains last attempt when switching away and back to the same tenant/team",()=>{
    const ledger=simulatedLedger();
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    expect(ledger.beginAttempt(2,9,fix(100_100),100_100)).toBe(true);
    expect(ledger.beginAttempt(1,9,fix(100_000),140_000)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(139_900),140_000)).toBe(true);
  });
  it("never mutates the ledger for invalid scopes or invalid GPS fixes",()=>{
    const ledger=simulatedLedger();
    expect(ledger.beginAttempt(0,9,fix(100_000),100_000)).toBe(false);
    expect(ledger.beginAttempt(1,NaN,fix(100_000),100_000)).toBe(false);
    expect(ledger.beginAttempt(1,9,{...fix(100_000),accuracy:251},100_000)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    expect(ledger.beginAttempt(1,9,fix(100_000),120_000)).toBe(false);
  });
  it("fails closed under scope saturation instead of evicting a replayable fix",()=>{
    const ledger=simulatedLedger();
    for(let org=1;org<=16;org++)
      expect(ledger.beginAttempt(org,9,fix(100_000),100_000)).toBe(true);
    expect(ledger.beginAttempt(17,9,fix(100_000),100_000)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(100_000),120_000)).toBe(false);
    expect(ledger.beginAttempt(17,9,fix(130_000),130_000)).toBe(false);
    expect(ledger.beginAttempt(17,9,fix(130_001),130_001)).toBe(true);
    expect(ledger.beginAttempt(1,9,fix(100_000),130_001)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(100_000),120_000)).toBe(false);
  });
  it("rejects invalid clock readings and prehistoric GPS captures",()=>{
    expect(validLocation(fix(-1),0)).toBe(false);
    expect(validLocation(fix(0),Number.NaN)).toBe(false);
    expect(validLocation(fix(0),-1)).toBe(false);
  });
  it("rejects fractional or out-of-Date-range timestamps before a write",()=>{
    const ledger=simulatedLedger();
    expect(validLocation(fix(100_000.5),100_001)).toBe(false);
    expect(validLocation(fix(100_000),100_000.5)).toBe(false);
    expect(validLocation(fix(8_640_000_000_000_001),8_640_000_000_000_001)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(100_000.5),100_001)).toBe(false);
    expect(ledger.beginAttempt(1,9,fix(100_001),100_001)).toBe(true);
  });
  it("rejects replay from another effect after an uncertain timeout",()=>{
    const ledger=simulatedLedger();
    expect(ledger.beginAttempt(3,27,fix(1_000_000),1_000_000)).toBe(true);
    // Simulate a lost response + second effect with the same GNSS timestamp.
    expect(ledger.beginAttempt(3,27,fix(1_000_000),1_020_000)).toBe(false);
    expect(ledger.beginAttempt(3,27,fix(1_020_000),1_020_000)).toBe(true);
  });
});

describe("GPS ownership across watcher generations",()=>{
  it("does not start a new upload while the previous watcher still has an ambiguous request",()=>{
    const gate=new GpsTransmissionGate();
    const ledger=simulatedLedger();
    const original=gate.tryAcquire();
    expect(original).not.toBeNull();
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    // The app goes offline/on or changes organization. The earlier HTTP
    // request is not confirmed yet and the new watcher cannot acquire.
    expect(gate.tryAcquire()).toBeNull();
    gate.release(original!);
    const next=gate.tryAcquire();
    expect(next).not.toBeNull();
    expect(ledger.beginAttempt(1,9,fix(120_000),120_000)).toBe(true);
    // Neither cleanup nor delayed callbacks from the first watcher can unlock the new request.
    gate.release(original!);
    expect(gate.tryAcquire()).toBeNull();
    gate.release(next!);
    expect(gate.tryAcquire()).not.toBeNull();
  });
  it("can release a rejected local attempt without erasing the existing replay ledger",()=>{
    const gate=new GpsTransmissionGate(),ledger=simulatedLedger();
    const first=gate.tryAcquire()!;
    expect(ledger.beginAttempt(1,9,fix(100_000),100_000)).toBe(true);
    gate.release(first);
    const retry=gate.tryAcquire()!;
    expect(ledger.beginAttempt(1,9,fix(100_000),120_000)).toBe(false);
    gate.release(retry);
    const fresh=gate.tryAcquire()!;
    expect(ledger.beginAttempt(1,9,fix(120_000),120_000)).toBe(true);
    gate.release(fresh);
  });
});
