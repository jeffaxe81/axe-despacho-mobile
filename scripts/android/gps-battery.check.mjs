import assert from "node:assert/strict";
import { test } from "node:test";
import { sample, createSampler } from "./gps-battery.mjs";

const battery = "AC powered: false\nUSB powered: false\nWireless powered: false\nstatus: 3\nlevel: 120\nscale: 200";
const active = "* ServiceRecord{abc u0 com.axesistemas.axedespacho/.AxeLocationLabService}\n isForeground=true";
const read = (service=active, power="Asleep", state=battery) => (_,name) =>
  ({battery:state,power:"mWakefulness="+power,activity:"ACTIVITY MANAGER SERVICES\n"+service})[name];
test("active service and idle baseline",()=>{
  assert.equal(sample(read(),"active"),60);
  assert.equal(sample(read("(nothing)"),"idle"),60);
});
test("reject missing or ambiguous service evidence",()=>{
  assert.throws(()=>sample(read("(nothing)"),"active"),/GPS_NOT_FOREGROUND/);
  assert.throws(()=>sample(read(active.replace("true","false")),"active"),/GPS_NOT_FOREGROUND/);
  assert.throws(()=>sample(read(),"idle"),/IDLE_NOT_CONFIRMED/);
  assert.throws(()=>sample(read(""),"idle"),/IDLE_NOT_CONFIRMED/);
});
test("invalidate charging, simulated, malformed and awake samples",()=>{
  assert.throws(()=>sample(read(active,"Awake"),"active"),/SCREEN_NOT_ASLEEP/);
  for(const [state,reason] of [
    [battery.replace("USB powered: false","USB powered: true"),/NOT_DISCHARGING/],
    [battery+"\n(UPDATES STOPPED)",/SIMULATED_BATTERY/],
    [battery.replace("scale: 200","scale: 0"),/INVALID_BATTERY/]
  ]) assert.throws(()=>sample(read(active,"Asleep",state),"active"),reason);
});

test("reject lookalikes and unrelated foreground markers",()=>{
  for (const record of [
    active.replace("LabService","LabServiceBackup"),
    active.replace("com.axesistemas","other.com.axesistemas"),
    active.replace("isForeground=true","isForeground=false\n  * ServiceRecord{other}\n isForeground=true"),
    active.replace("isForeground=true","isForeground=false\n  Other: isForeground=true")
  ]) assert.throws(()=>sample(read(record),"active"),/GPS_NOT_FOREGROUND/);
});
test("reject contradictory power and incomplete service dumps",()=>{
  assert.throws(()=>sample(read(active,"Awake\n  mWakefulness=Asleep"),"active"),/SCREEN_NOT_ASLEEP/);
  assert.throws(()=>sample(read("* ServiceRecord{truncated"),"idle"),/IDLE_NOT_CONFIRMED/);
});

test("detect a replaced service even with foreground active",()=>{
  let reader=read();
  const measure=createSampler((...args)=>reader(...args),"active");
  assert.equal(measure(),60);
  reader=read(active.replace("{abc ","{def "));
  assert.throws(measure,/GPS_SERVICE_CHANGED/);
});
test("reject an intermediate battery increase",()=>{
  let reader=read();
  const measure=createSampler((...args)=>reader(...args),"idle");
  reader=read("(nothing)");
  assert.equal(measure(),60);
  reader=read("(nothing)","Asleep",battery.replace("120","121"));
  assert.throws(measure,/BATTERY_LEVEL_INCREASED/);
});
test("accept a full component name and CRLF",()=>{
  const full=active.replaceAll("/.","/com.axesistemas.axedespacho.").replaceAll("\n","\r\n");
  assert.equal(sample(read(full),"active"),60);
});

test("reject contradictory battery fields and preserve case-insensitive CRLF parsing",()=>{
  assert.throws(()=>sample(read(active,"Asleep",battery+"\nUSB powered: true"),"active"),/AMBIGUOUS_BATTERY/);
  assert.throws(()=>sample(read(active,"Asleep",battery+"\nlevel: 121"),"active"),/AMBIGUOUS_BATTERY/);
  assert.equal(sample(read(active,"Asleep",battery.toUpperCase().replaceAll("\n","\r\n").replaceAll("FALSE","false")),"active"),60);
});
