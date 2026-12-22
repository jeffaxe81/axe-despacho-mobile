export type GpsLabReadState = "pending" | "available" | "unavailable";

/** Unknown or stale service status cannot authorize a new GPS test.
 * Native stop is idempotent, so keep it available when the state is unknown.
 */
export function gpsLabControls(
  readState: GpsLabReadState,
  running: boolean,
  busy: boolean
): { canStart: boolean; canStop: boolean } {
  return {
    canStart: !busy && readState === "available" && !running,
    canStop: !busy && (readState !== "available" || running)
  };
}

export type GpsLabDisplayState = "stopped" | "waiting" | "current" | "stale";

/**
 * Android lab reports only a timestamp, never coordinates. Running service
 * alone does not imply a current fix, and an old fix must never be shown as
 * a live position in the field.
 */
export const GPS_LAB_MAX_FIX_AGE_MS = 60_000;

export function gpsLabDisplayState(
  running: boolean,
  lastFixAt: number,
  now: number
): GpsLabDisplayState {
  if (!running) return "stopped";
  if (!Number.isFinite(now) || !Number.isFinite(lastFixAt) ||
      lastFixAt <= 0 || lastFixAt > now) return "waiting";
  return now - lastFixAt <= GPS_LAB_MAX_FIX_AGE_MS ? "current" : "stale";
}

export const gpsLabDisplayLabels: Record<GpsLabDisplayState, string> = {
  stopped: "Desligado",
  waiting: "Aguardando uma posição válida",
  current: "Captura recente",
  stale: "Sem captura recente (atrasada)"
};

/** The native start response confirms scheduling, not service activation.
 * Allow one bounded startup window; an explicit stop cancels it immediately.
 * Use monotonic time so wall-clock corrections cannot extend the window.
 */
export const GPS_LAB_START_GRACE_MS = 10_000;

export class GpsLabStartTransition {
  private requestedAt:number|null=null;

  requested(now:number):void { this.requestedAt=now; }
  clear():void { this.requestedAt=null; }

  observe(running:boolean,now:number):GpsLabReadState {
    if(!running && this.requestedAt!==null &&
       now-this.requestedAt<GPS_LAB_START_GRACE_MS) return "pending";
    this.clear();
    return "available";
  }
}
