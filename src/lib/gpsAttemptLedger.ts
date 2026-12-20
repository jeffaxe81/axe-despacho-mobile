/**
 * Safety gate for foreground GPS attempts. The ledger is volatile and stores
 * only timestamps keyed by numeric tenant/team IDs — never coordinates,
 * tokens, secrets or an offline upload queue.
 *
 * A write timeout is ambiguous: the central may have received the point.
 * Retain the attempted fix across effect restarts (network/foreground/toggle)
 * so the same capture is not automatically sent a second time.
 */
import {assessGpsPrecision} from "./gpsPrecision";

const INTERVAL_MS = 20_000;
const MAX_AGE_MS = 30_000;
const MAX_SCOPES = 16;
const MAX_DATE_MS = 8_640_000_000_000_000;
export function isGpsTimestamp(value:number):boolean {
  return Number.isSafeInteger(value)&&value>=0&&value<=MAX_DATE_MS;
}

type LocationFix = {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
};
type Attempt = { sentAt: number; fixAt: number; monotonicAt: number };

export function shouldTransmitLocation(lastSentAt:number, now:number) {
  return Number.isFinite(now) && now>=0 &&
    (lastSentAt===0 || (now>=lastSentAt && now-lastSentAt>=INTERVAL_MS));
}

/** Geometry and freshness gate; allows reporting poor-quality GPS to the UI
 * without accidentally treating it as a position authorized for transmission.
 */
export function isRecentLocationSample(position:LocationFix, now:number):boolean {
  return isGpsTimestamp(now) &&
    Number.isFinite(position.latitude) && Math.abs(position.latitude)<=90 &&
    Number.isFinite(position.longitude) && Math.abs(position.longitude)<=180 &&
    isGpsTimestamp(position.timestamp) &&
    position.timestamp<=now && now-position.timestamp<=MAX_AGE_MS;
}

export function validLocation(position:LocationFix, now:number):boolean {
  return isRecentLocationSample(position,now) &&
    assessGpsPrecision(position.accuracy).operational;
}

/** Minimum delay between attempts, not just successful uploads. */
export function shouldAttemptFreshLocation(
  lastAttemptAt: number | null,
  lastAttemptFixAt: number | null,
  point: LocationFix,
  now: number
): boolean {
  if (!validLocation(point,now)) return false;
  if (lastAttemptFixAt !== null &&
      (!Number.isFinite(lastAttemptFixAt) || point.timestamp <= lastAttemptFixAt)) return false;
  if (lastAttemptAt === null) return true;
  return Number.isFinite(lastAttemptAt) && lastAttemptAt >= 0 &&
    now >= lastAttemptAt && now-lastAttemptAt >= INTERVAL_MS;
}

/**
 * Reused for the lifetime of the mounted field UI, including GPS off/on and
 * temporary loss of foreground/network. Switching back to an earlier scope
 * does not forget its last attempted fix. The size cap bounds memory use.
 */
export class GpsAttemptLedger {
  private readonly attempts = new Map<string, Attempt>();
  private latestNow: number | null = null;
  private latestMonotonic: number | null = null;
  constructor(private readonly monotonicNow:()=>number=()=>globalThis.performance?.now()??NaN){}

  beginAttempt(organizationId:number, teamId:number, fix:LocationFix, now:number):boolean {
    if (!Number.isSafeInteger(organizationId) || organizationId<=0 ||
        !Number.isSafeInteger(teamId) || teamId<=0) return false;
    if(!Number.isFinite(now)||now<0||(this.latestNow!==null&&now<this.latestNow))return false;
    if(!validLocation(fix,now))return false;
    const elapsed=this.monotonicNow();
    if(!Number.isFinite(elapsed)||elapsed<0||(this.latestMonotonic!==null&&elapsed<this.latestMonotonic))return false;
    this.latestMonotonic=elapsed;
    // Clock rollback must not reopen a freshness window after pruning.
    this.latestNow=now;
    const key=`${organizationId}:${teamId}`;
    const previous=this.attempts.get(key);
    if (!shouldAttemptFreshLocation(previous?.sentAt??null, previous?.fixAt??null, fix, now)) return false;
    if(previous&&elapsed-previous.monotonicAt<INTERVAL_MS)return false;
    // Never evict a scope whose previous fix is still eligible for replay.
    // Only reclaim a record once both its throttle and freshness windows end.
    for(const [scope,attempt] of this.attempts){
      if(elapsed-attempt.monotonicAt>=MAX_AGE_MS && now-attempt.sentAt>=INTERVAL_MS && now-attempt.fixAt>MAX_AGE_MS)
        this.attempts.delete(scope);
    }
    if(!this.attempts.has(key) && this.attempts.size>=MAX_SCOPES)return false;
    // Book before asynchronous I/O; an uncertain response must not replay.
    this.attempts.set(key,{sentAt:now,fixAt:fix.timestamp,monotonicAt:elapsed});
    return true;
  }
}

/**
 * A request may still be in flight when a watcher stops or is recreated.
 * Keep ownership outside the watcher lifecycle; only that request may
 * release the gate, including after scope/foreground/consent changes.
 */
export class GpsTransmissionGate {
  private owner:symbol|null=null;
  tryAcquire():symbol|null {
    if(this.owner!==null)return null;
    this.owner=Symbol("gps-attempt");
    return this.owner;
  }
  release(ticket:symbol):void {
    if(this.owner===ticket)this.owner=null;
  }
}
