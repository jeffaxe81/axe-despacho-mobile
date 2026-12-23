import {describe,it} from "vitest";
import assert from "node:assert/strict";
import {appendGpsQualitySample,analyzeGpsQuality,GPS_QUALITY_MAX_SAMPLES} from "./gpsQualityIntelligence";
const now=100_000;
const sample=(capturedAt:number,accuracyMeters=25)=>({capturedAt,accuracyMeters});
describe("GPS quality history: bounded retention even when a candidate is rejected",()=>{
  it("removes expired samples when the next candidate has invalid accuracy",()=>{
    assert.deepEqual(appendGpsQualitySample([sample(69_999),sample(95_000)],sample(now,NaN),now),[sample(95_000)]);
  });
  it("removes expired samples when the next candidate is from the future",()=>{
    assert.deepEqual(appendGpsQualitySample([sample(69_999),sample(95_000)],sample(now+1),now),[sample(95_000)]);
  });
  it("removes all history when the clock becomes invalid",()=>{
    assert.deepEqual(appendGpsQualitySample([sample(95_000)],sample(now),NaN),[]);
  });
  it("removes samples that become future-dated after a clock rollback",()=>{
    assert.deepEqual(appendGpsQualitySample([sample(99_000)],sample(98_000,NaN),98_000),[]);
  });
  it("bounds oversized history for a rejected candidate",()=>{
    const history=Array.from({length:20},(_,i)=>sample(90_000+i));
    assert.deepEqual(appendGpsQualitySample(history,sample(now,-1),now),history.slice(-GPS_QUALITY_MAX_SAMPLES));
  });
  it("bounds oversized history for a duplicate candidate",()=>{
    const history=Array.from({length:20},(_,i)=>sample(90_000+i));
    assert.deepEqual(appendGpsQualitySample(history,history.at(-1)!,now),history.slice(-GPS_QUALITY_MAX_SAMPLES));
  });
  it("bounds oversized history for an out-of-order candidate",()=>{
    const history=Array.from({length:20},(_,i)=>sample(90_000+i));
    assert.deepEqual(appendGpsQualitySample(history,sample(90_005),now),history.slice(-GPS_QUALITY_MAX_SAMPLES));
  });
  it("preserves inclusive freshness boundary and rejects one millisecond older",()=>{
    assert.deepEqual(appendGpsQualitySample([sample(69_999),sample(70_000)],sample(now,NaN),now),[sample(70_000)]);
  });
  it("retains only the newest bounded samples on a valid append without mutating input",()=>{
    const history=Object.freeze(Array.from({length:20},(_,i)=>sample(90_000+i)));
    const next=appendGpsQualitySample(history,sample(now),now);
    assert.equal(next.length,GPS_QUALITY_MAX_SAMPLES);
    assert.deepEqual(next.at(-1),sample(now));
    assert.equal(history.length,20);
  });
  it("keeps the indicator waiting after all retained samples expire and the candidate is rejected",()=>{
    const result=appendGpsQualitySample([sample(69_999)],sample(now,Infinity),now);
    assert.equal(result.length,0);
    assert.equal(analyzeGpsQuality(result,now).recommendation,"waiting");
  });
});
