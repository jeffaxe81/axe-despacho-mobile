import {isGpsTimestamp,validLocation} from "./gpsAttemptLedger";
import {isGpsSequenceMetadata,type GpsSequenceMetadata} from "./gpsSequence";

export type GpsRecoveryScope={authorization:symbol;contextVersion:symbol;organizationId:number;teamId:number;incidentId:number};
export type GpsRecoveryCapture={latitude:number;longitude:number;accuracyMeters:number;capturedAtMs:number;captureId:string}&GpsSequenceMetadata;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_AGE=30_000;
export function isGpsCaptureId(value:unknown):value is string {
  return typeof value==="string"&&value.length===36&&UUID.test(value);
}
export function sameGpsRecoveryScope(a:GpsRecoveryScope|null,b:GpsRecoveryScope|null){
  return !!a&&!!b&&a.authorization===b.authorization&&a.contextVersion===b.contextVersion&&a.organizationId===b.organizationId&&
    a.teamId===b.teamId&&a.incidentId===b.incidentId;
}
function validScope(scope:GpsRecoveryScope){
  return typeof scope.authorization==="symbol"&&typeof scope.contextVersion==="symbol"&&[scope.organizationId,scope.teamId,scope.incidentId].every(n=>Number.isSafeInteger(n)&&n>0);
}
function validCapture(c: GpsRecoveryCapture, now:number){
  return isGpsCaptureId(c.captureId)&&isGpsSequenceMetadata(c)&&
    Number.isSafeInteger(c.capturedAtMs)&&validLocation({latitude:c.latitude,longitude:c.longitude,
    accuracy:c.accuracyMeters,timestamp:c.capturedAtMs},now)&&now-c.capturedAtMs<MAX_AGE;
}

/** At most ONE ambiguous attempted write, never a persistent location queue.
 * No new capture during an outage; no automatic replay even after reconnect.
 * Consume once before I/O: an uncertain retry requires a fresh GNSS sample. */
export class GpsRecoveryBuffer {
  private generation=Symbol("gps-recovery");
  private entry:{scope:GpsRecoveryScope;capture:GpsRecoveryCapture;expiresAtMonotonic:number}|null=null;
  private timer:ReturnType<typeof setTimeout>|undefined;
  private latestNow:number|null=null;
  private latestMonotonic:number|null=null;
  private transmissionDeadline:number|null=null;
  // The wall clock establishes capture freshness; a monotonic deadline also
  // bounds retention from dispatch, even if wall time freezes or is corrected.
  private observeClock(now:number):number|null{
    const monotonic=this.monotonicNow();
    if(!isGpsTimestamp(now)||(this.latestNow!==null&&now<this.latestNow)||
      !Number.isFinite(monotonic)||monotonic<0||(this.latestMonotonic!==null&&monotonic<this.latestMonotonic)){
      this.clear();return null;
    }
    this.latestNow=now;this.latestMonotonic=monotonic;return monotonic;
  }
  constructor(private readonly changed:(pending:boolean)=>void=()=>{},
    private readonly monotonicNow:()=>number=()=>globalThis.performance?.now()??NaN){}
  snapshot(){return this.generation;}
  // Start the budget before HTTP I/O. Retain no coordinates during the wait.
  beginTransmission(capturedAtMs:number,now:number):symbol{
    if(this.entry)return Symbol("gps-busy");
    const started=this.observeClock(now);
    if(started===null||!isGpsTimestamp(capturedAtMs)||capturedAtMs>now||
       now-capturedAtMs>=MAX_AGE){
      this.clear();
      return Symbol("gps-expired");
    }
    this.generation=Symbol("gps-transmission");
    this.transmissionDeadline=started+(MAX_AGE-(now-capturedAtMs));
    return this.generation;
  }
  clear(){
    this.transmissionDeadline=null;
    this.generation=Symbol("gps-recovery");
    if(this.timer!==undefined)clearTimeout(this.timer);
    this.timer=undefined;
    if(this.entry){this.entry=null;this.changed(false);}
  }
  offer(ticket:symbol,scope:GpsRecoveryScope,capture:GpsRecoveryCapture,now:number):boolean{
    // A discarded request must not advance or invalidate the live clock fence.
    if(ticket!==this.generation)return false;
    const monotonic=this.observeClock(now);
    if(monotonic===null||this.entry||!validScope(scope)||!validCapture(capture,now))return false;
    // Choose the earlier deadline. Normal network latency is counted once.
    const expiresAtMonotonic=Math.min(monotonic+(MAX_AGE-(now-capture.capturedAtMs)),
      this.transmissionDeadline??Infinity);
    const remaining=expiresAtMonotonic-monotonic;
    if(!Number.isFinite(expiresAtMonotonic)||expiresAtMonotonic<=monotonic)return false;
    this.entry={scope:{...scope},capture:{...capture},expiresAtMonotonic};
    this.timer=setTimeout(()=>{
      if(this.generation===ticket)this.clear();
    },remaining);
    this.changed(true);return true;
  }
  has(scope:GpsRecoveryScope|null,now:number):boolean{
    const monotonic=this.observeClock(now);
    if(monotonic===null||!this.entry)return false;
    if(monotonic>=this.entry.expiresAtMonotonic||!sameGpsRecoveryScope(scope,this.entry.scope)||!validCapture(this.entry.capture,now)){
      this.clear();return false;
    }
    return true;
  }
  take(scope:GpsRecoveryScope|null,now:number):GpsRecoveryCapture|null{
    if(!this.has(scope,now)||!this.entry)return null;
    const capture=this.entry.capture;this.clear();return capture;
  }
}
