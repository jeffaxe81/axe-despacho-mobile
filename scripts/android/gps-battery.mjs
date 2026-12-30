// Read-only Android GPS lab. Node 24 + one authorized wireless ADB device.
// Start/stop the debug GPS service manually, lock the screen, then run:
// node scripts/android/gps-battery.mjs idle 60
// node scripts/android/gps-battery.mjs active 60
// Repeat under similar conditions. Compare device-wide percentage points/hour.
// Sampling cannot prove continuous operation, GPS fixes or GPS-only consumption.
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const pkg = "com.axesistemas.axedespacho";
function requireState(ok, reason) {
  if (!ok) throw new Error(reason);
}

function snapshot(read, mode) {
  requireState(["idle","active"].includes(mode), "INVALID_MODE");
  const battery = read("dumpsys","battery");
  requireState(!/updates stopped/i.test(battery), "SIMULATED_BATTERY");
  // Parse literal field names; never build a regular expression from a key.
  // Contradictory duplicates cannot establish a valid battery sample.
  const allowed = new Set(["ac powered","usb powered","wireless powered","dock powered","status","level","scale"]);
  const fields = new Map();
  for (const line of battery.split(/\r?\n/)) {
    const match = /^[ \t]*([^:\r\n]+):[ \t]*(\S+)/.exec(line);
    if (!match) continue;
    const key = match[1].trim().toLowerCase();
    if (!allowed.has(key)) continue;
    requireState(!fields.has(key), "AMBIGUOUS_BATTERY");
    fields.set(key, match[2]);
  }
  const field = key => fields.get(key.toLowerCase());
  requireState(["AC","USB","Wireless"].every(k => field(k+" powered")==="false")
    && field("Dock powered")!=="true" && field("status")==="3", "NOT_DISCHARGING");
  const level = Number(field("level")), scale = Number(field("scale"));
  requireState(Number.isInteger(level) && Number.isInteger(scale) && scale>0 &&
    level>=0 && level<=scale, "INVALID_BATTERY");
  const states = [...read("dumpsys","power").matchAll(/^[ \t]*mWakefulness=(\S+)/gm)];
  requireState(states.length>0 && states.every(m=>m[1]==="Asleep"), "SCREEN_NOT_ASLEEP");
  const dump = read("dumpsys","activity","services",pkg);
  requireState(/^ACTIVITY MANAGER SERVICES\b/m.test(dump), "UNKNOWN_SERVICE_STATE");
  const records = dump.split(/^[ \t]*\* ServiceRecord\{/m).slice(1);
  const entries = records.map(record=>{
    const header = record.split(/\r?\n/)[0].match(/^([a-fA-F0-9]+)\s+u\d+\s+([^\s}]+)[^}]*\}/);
    return {id:header?.[1],component:header?.[2],record};
  });
  const targets = entries.filter(e=>e.component===pkg+"/.AxeLocationLabService" ||
    e.component===pkg+"/"+pkg+".AxeLocationLabService");
  if (mode==="active") {
    const flags = [...(targets[0]?.record ?? "").matchAll(/^[ \t]*isForeground=(\S+)/gm)];
    requireState(targets.length===1 && flags.length===1 && flags[0][1]==="true", "GPS_NOT_FOREGROUND");
  } else {
    requireState(!dump.includes("AxeLocationLabService") &&
      (entries.length ? entries.every(e=>e.component?.startsWith(pkg+"/")) :
        /^[ \t]*\(nothing\)[ \t]*\r?$/m.test(dump)), "IDLE_NOT_CONFIRMED");
  }
  return {percent:100*level/scale,service:targets[0]?.id};
}

export function sample(read,mode) {
  return snapshot(read,mode).percent;
}

export function createSampler(read,mode) {
  let previous;
  return ()=>{
    const current = snapshot(read,mode);
    if (previous) {
      requireState(previous.service===current.service,"GPS_SERVICE_CHANGED");
      requireState(current.percent<=previous.percent,"BATTERY_LEVEL_INCREASED");
    }
    previous=current;
    return current.percent;
  };
}

async function run(mode, minutes) {
  requireState(["idle","active"].includes(mode) && Number.isInteger(minutes) &&
    minutes>=1 && minutes<=480, "Use idle ou active e duração de 1 a 480 minutos.");
  function adb(...args) {
    try {
      return execFileSync("adb",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],
        timeout:10000,maxBuffer:4194304}).trim();
    } catch { throw new Error("ADB_UNAVAILABLE"); }
  }
  const devices = adb("devices","-l").split(/\r?\n/).slice(1).filter(Boolean);
  requireState(devices.length===1,"CONNECT_ONE_DEVICE");
  const transport = devices[0].match(/^\S+\s+device\s+.*\btransport_id:(\d+)\b/)?.[1] ?? "";
  requireState(/^\d+$/.test(transport),"UNKNOWN_TRANSPORT");
  const read = (...args) => adb("-t",transport,"shell",...args);
  requireState(read("getprop","ro.kernel.qemu")!=="1" &&
    read("getprop","ro.boot.qemu")!=="1","EMULATOR");
  const api = Number(read("getprop","ro.build.version.sdk"));
  requireState(Number.isInteger(api) && api>=34,"UNSUPPORTED_API");
  requireState(read("pm","path",pkg).startsWith("package:") &&
    /\bDEBUGGABLE\b/.test(read("dumpsys","package",pkg)),"DEBUG_APP_REQUIRED");
  const measure = createSampler(read,mode);
  const first = measure();
  const start = performance.now();
  let last = first, count = 1, previous = start;
  do {
    await wait(Math.max(0,Math.min(60000,start+minutes*60000-performance.now())));
    last = measure();
    const now = performance.now();
    requireState(now-previous<=90000,"SAMPLING_GAP");
    previous = now;
    count++;
  } while (previous-start<minutes*60000);
  const hours = (previous-start)/3600000;
  console.log(JSON.stringify({mode,api,samples:count,seconds:Math.round(hours*3600),
    startPercent:first,endPercent:last,
    devicePointsPerHour:last<first ? Number(((first-last)/hours).toFixed(2)) : null,
    productionApproved:false}));
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  run(process.argv[2],Number(process.argv[3])).catch(error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
