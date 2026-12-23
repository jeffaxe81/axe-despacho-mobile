import { Geolocation } from "@capacitor/geolocation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { isAccessRevoked } from "../lib/sessionAccess";
import type { SessionEpoch } from "../lib/sessionEpoch";
import { GpsAttemptLedger, GpsTransmissionGate, isRecentLocationSample, validLocation } from "../lib/gpsAttemptLedger";
import { GpsRecoveryBuffer,isGpsCaptureId,sameGpsRecoveryScope,type GpsRecoveryScope,type GpsRecoveryCapture } from "../lib/gpsRecoveryBuffer";
import { assessGpsPrecision } from "../lib/gpsPrecision";
import { reserveGpsSequence } from "../lib/gpsSequence";
import {appendGpsQualitySample,type GpsQualitySample} from "../lib/gpsQualityIntelligence";
export { shouldTransmitLocation, validLocation, shouldAttemptFreshLocation } from "../lib/gpsAttemptLedger";

type Args = { enabled:boolean; teamId:number|null|undefined; organizationId:number|null; sessionEpoch?:SessionEpoch; incidentId?:number|null;
  onWatchFailed?:()=>void; onAccessRevoked?:()=>void; onUnconfirmedTransmission?:(cause:unknown)=>void };
export function useFieldLocation({enabled,teamId,organizationId,sessionEpoch,incidentId,onWatchFailed,onAccessRevoked,onUnconfirmedTransmission}:Args) {
  const [status,setStatus]=useState<"idle"|"requesting"|"sharing"|"error">("idle");
  const [watchReady,setWatchReady]=useState(false);
  const [message,setMessage]=useState("");
  // Expose quality only; an ambiguous write may use the bounded private RAM slot below.
  const [accuracyMeters,setAccuracyMeters]=useState<number|null>(null);
  const [measuredAt,setMeasuredAt]=useState<number|null>(null);
  const [qualityHistory,setQualityHistory]=useState<GpsQualitySample[]>([]);
  // Never persist positions, location permission or geolocation state.
  // Only an ambiguous already-attempted fix can enter a single volatile slot.
  const [pendingRecovery,setPendingRecovery]=useState(false);
  const recovery=useRef(new GpsRecoveryBuffer(setPendingRecovery)).current;
  const retryRef=useRef<()=>void>(()=>{});
  const currentScope=useRef<GpsRecoveryScope|null>(null);
  const previousScope=currentScope.current;
  const nextScope=sessionEpoch&&organizationId&&teamId&&incidentId&&sessionEpoch.isAuthorizedScope(sessionEpoch.authorizationSnapshot())
    ? {authorization:sessionEpoch.authorizationSnapshot(),contextVersion:previousScope?.contextVersion??Symbol("gps-context"),organizationId,teamId,incidentId}:null;
  // Invalidate even an A→B→A scope change before an old Promise settles.
  if(nextScope&&!sameGpsRecoveryScope(previousScope,nextScope))nextScope.contextVersion=Symbol("gps-context");
  currentScope.current=nextScope;
  const requestRef=useRef(0);
  // Fence the previous watcher at commit time, before passive effect cleanup.
  // Do not release its in-flight transmission gate: only the POST owns it.
  useLayoutEffect(()=>{
    return ()=>{
      requestRef.current++;
      retryRef.current=()=>{};
    };
  },[enabled,teamId,organizationId,sessionEpoch,incidentId]);
  // Volatile across GPS toggle, reconnection and foreground effect restarts.
  const attemptLedger=useRef(new GpsAttemptLedger()).current;
  const transmissionGate=useRef(new GpsTransmissionGate()).current;
  // Recovery survives watcher restarts, not the lifetime of the field screen.
  // Layout cleanup fences a late transport rejection before passive cleanup.
  const lifetime=useRef<symbol|null>(null);
  useLayoutEffect(()=>{
    lifetime.current=Symbol("gps-screen");
    return ()=>{
      lifetime.current=null;
      retryRef.current=()=>{};
      recovery.clear();
    };
  },[recovery]);
  useEffect(()=>{
    setWatchReady(false);
    const screen=lifetime.current;
    const screenCurrent=()=>screen!==null&&lifetime.current===screen;
    const generation=++requestRef.current;
    retryRef.current=()=>{};
    const recoveryScope=currentScope.current;
    recovery.has(recoveryScope,Date.now());
    // React effect cleanup is asynchronous; the session fence is not.
    const epochTicket=sessionEpoch?.snapshot();
    const authorizationTicket=sessionEpoch?.authorizationSnapshot();
    const sameAuthorizedScope=()=>sessionEpoch&&authorizationTicket!==undefined&&sessionEpoch.isAuthorizedScope(authorizationTicket);
    const authCurrent=()=>!sessionEpoch || (epochTicket!==undefined&&sessionEpoch.isOperational(epochTicket));
    if (!enabled || !teamId || !organizationId || !authCurrent()) {
      setStatus("idle"); setMessage("");
      setAccuracyMeters(null);setMeasuredAt(null);setQualityHistory([]);
      return;
    }
    let stopped=false;
    let watchId:string|undefined;
    setStatus("requesting");
    setMessage("Solicitando permissão de localização...");
    setAccuracyMeters(null);setMeasuredAt(null);setQualityHistory([]);
    // An offline/previous watcher fix is not eligible for the new consent.
    // Start fresh after the authorization and connectivity fence.
    const watcherStartedAt=Date.now();
    const scopeCurrent=()=>screenCurrent()&&!!recoveryScope&&sameGpsRecoveryScope(recoveryScope,currentScope.current)&&
      !!sessionEpoch?.isAuthorizedScope(recoveryScope.authorization);
    // navigator.onLine can change before the parent offline event/React
    // cleanup. Never consume an idempotent retry or start a new capture
    // during this gap. A connected flag is not authorization on its own.
    const networkAvailable=()=>globalThis.navigator?.onLine!==false;
    const stop=()=>!screenCurrent() || stopped || requestRef.current!==generation || !authCurrent() || (incidentId!=null&&!scopeCurrent());
    const submit=(capture:GpsRecoveryCapture|null,point:{latitude:number;longitude:number;accuracy:number;timestamp:number},
      ticket:symbol,recoveryTicket:symbol,allowRecovery:boolean)=>{
      void api.recordPosition(organizationId,teamId,{
        latitude:point.latitude,longitude:point.longitude,
        accuracyMeters:point.accuracy,capturedAt:new Date(point.timestamp),
        ...(capture?{captureId:capture.captureId,sequence:capture.sequence,deviceId:capture.deviceId}:{}),
      }).then(()=>{
        if(stop())return;
        setStatus("sharing");
        setMessage("Posição transmitida às "+new Date().toLocaleTimeString("pt-BR")+".");
      }).catch((cause:unknown)=>{
        // Only a typed transport outage/timeout is recoverable. Definitive
        // denials, invalid payloads, conflicts and rate limits are not replayed.
        if(allowRecovery&&capture&&scopeCurrent()&&cause instanceof ApiError&&
          ["NETWORK_ERROR","TIMEOUT"].includes(cause.code)){
          recovery.offer(recoveryTicket,recoveryScope!,capture,Date.now());
        }
        if(isAccessRevoked(cause)&&sameAuthorizedScope())recovery.clear();
        if(stop()){
          // A disposed field screen must not notify its former parent.
          if(screenCurrent()&&sameAuthorizedScope()){
            if(isAccessRevoked(cause))onAccessRevoked?.();
            else onUnconfirmedTransmission?.(cause);
          }
          return;
        }
        stopped=true;setWatchReady(false);
        if(watchId!==undefined){void Geolocation.clearWatch({id:watchId}).catch(()=>{});watchId=undefined;}
        setAccuracyMeters(null);setMeasuredAt(null);setStatus("error");
        if(isAccessRevoked(cause)){
          recovery.clear();
          setMessage("A central revogou as permissões de localização.");
          onAccessRevoked?.();return;
        }
        setMessage("Envio GPS não confirmado. Valide a central e reative o compartilhamento.");
        onUnconfirmedTransmission?.(cause);
      }).finally(()=>{transmissionGate.release(ticket);});
    };
    // Explicit action only, after the parent freshly validates Central and
    // the user re-enables foreground sharing. Consume BEFORE dispatch.
    retryRef.current=()=>{
      if(watchId===undefined)return;
      if(stop()||!networkAvailable()||!scopeCurrent()||!recovery.has(recoveryScope,Date.now()))return;
      const ticket=transmissionGate.tryAcquire();if(ticket===null)return;
      const capture=recovery.take(recoveryScope,Date.now());
      if(!capture){transmissionGate.release(ticket);return;}
      submit(capture,{latitude:capture.latitude,longitude:capture.longitude,
        accuracy:capture.accuracyMeters,timestamp:capture.capturedAtMs},
        ticket,recovery.snapshot(),false);
    };

    const failWatch=()=>{
      if(stop())return;
      stopped=true;
      retryRef.current=()=>{};
      // A failed watcher/denied permission is not a network outage. Discard
      // the retained capture and invalidate tickets for POSTs still in flight.
      // A late transport rejection must not recreate recovery after GPS access
      // was lost, even if the incident/authorization scope is unchanged.
      recovery.clear();
      setWatchReady(false);
      if(watchId!==undefined){void Geolocation.clearWatch({id:watchId}).catch(()=>{});watchId=undefined;}
      setAccuracyMeters(null);setMeasuredAt(null);setStatus("error");
      setMessage("Não foi possível iniciar o GPS. Verifique a permissão e reative o compartilhamento.");
      onWatchFailed?.();
    };
    const startWatch=async()=>Geolocation.watchPosition({ enableHighAccuracy:true, timeout:20_000, maximumAge:0 },(position,error)=>{
      if(stop())return;
      if(error&&(error.code===1||error.code==="OS-PLUG-GLOC-0003")){failWatch();return;}
      if(stop()||!networkAvailable()) return;
      if(error){
        setAccuracyMeters(null);setMeasuredAt(null);
        setStatus("error");setMessage(error.message ?? "GPS indisponível.");return;
      }
      if(!position)return;
      const now=Date.now();
      const point={
        latitude:position.coords.latitude,
        longitude:position.coords.longitude,
        accuracy:position.coords.accuracy,
        timestamp:position.timestamp,
      };
      if(point.timestamp<watcherStartedAt || !isRecentLocationSample(point,now)){
        setAccuracyMeters(null);setMeasuredAt(null);
        setStatus("error");
        setMessage("Localização inválida ou antiga; posição não enviada.");
        return;
      }
      const precision=assessGpsPrecision(point.accuracy);
      // Store quality only in volatile memory, never the underlying coordinates.
      setQualityHistory(previous=>appendGpsQualitySample(previous,{
        accuracyMeters:point.accuracy,capturedAt:point.timestamp
      },now));
      setAccuracyMeters(typeof point.accuracy==="number" && Number.isFinite(point.accuracy) && point.accuracy>=0
        ? point.accuracy : null);
      setMeasuredAt(point.timestamp);
      if(!precision.operational || !validLocation(point,now)){
        setStatus("error");
        setMessage(precision.level==="unreliable"
          ? "Precisão acima de 250 m: posição não enviada. Tente uma área aberta e aguarde um sinal melhor."
          : "Precisão do GPS indisponível: posição não enviada.");
        return;
      }
      // Record an ATTEMPT across re-mounted watchers. A timeout or revoked
      // watcher must not cause the same GNSS fix to be sent again.
      // A stopped watcher must not free an HTTP request that is still
      // pending. Only that request's finally block releases its ownership.
      // While a pending explicit recovery decision exists, do not send a
      // different new point before the user retries/discards it or it expires.
      if(recovery.has(recoveryScope,now))return;
      const ticket=transmissionGate.tryAcquire();
      if(ticket===null)return;
      if(!attemptLedger.beginAttempt(organizationId,teamId,point,now)){
        transmissionGate.release(ticket);
        return;
      }
      // UUID is generated BEFORE the attempted write; a single explicitly
      // confirmed retry can reuse only this exact capture and identifier.
      let captureId:string|undefined;
      try{captureId=scopeCurrent()?globalThis.crypto?.randomUUID?.():undefined;}catch{/* fail closed below */}
      // In the verified field scope, never fall back to legacy tuple writes.
      // A missing UUID would make a lost acknowledgement unrecoverable.
      if(incidentId!=null&&!isGpsCaptureId(captureId)){
        transmissionGate.release(ticket);
        setStatus("error");setMessage("Identificador seguro da captura indisponível. Nenhuma posição enviada.");
        return;
      }
      const recoveryTicket=recovery.beginTransmission(point.timestamp,now);
      // Legacy callers without an incident do not have a verified recovery
      // scope. The official field UI always supplies an authorized incident.
      if(!isGpsCaptureId(captureId)){
        submit(null,point,ticket,recoveryTicket,false);
        return;
      }
      const started=globalThis.performance.now();
      void reserveGpsSequence().then(metadata=>{
        // IndexedDB is asynchronous. Recheck all consent/session/watcher and
        // clock fences after commit; an abandoned reservation is only a gap.
        const wall=Date.now(),elapsed=globalThis.performance.now()-started;
        if(stop()||!scopeCurrent()||!networkAvailable()||recovery.snapshot()!==recoveryTicket||
          wall<now||!validLocation(point,wall)||!Number.isFinite(elapsed)||elapsed<0||
          elapsed>=30_000-(now-point.timestamp)){
          transmissionGate.release(ticket);return;
        }
        const capture:GpsRecoveryCapture={latitude:point.latitude,longitude:point.longitude,
          accuracyMeters:point.accuracy,capturedAtMs:point.timestamp,captureId,...metadata};
        submit(capture,point,ticket,recoveryTicket,true);
      },()=>{
        transmissionGate.release(ticket);
        if(stop())return;
        // Never send in legacy mode after a failed durable reservation.
        failWatch();
        setMessage("Sequência GPS persistente indisponível. Nenhuma posição enviada.");
      });
    });
    void startWatch().then(id=>{
      if(stop())void Geolocation.clearWatch({id}).catch(()=>{});
      else {watchId=id;setWatchReady(true);}
    }).catch(failWatch);
    return ()=>{
      stopped=true;
      retryRef.current=()=>{};
      if(watchId!==undefined)void Geolocation.clearWatch({id:watchId}).catch(()=>{});
      setStatus("idle");
    };
  },[enabled,teamId,organizationId,sessionEpoch,incidentId,onWatchFailed,onAccessRevoked,onUnconfirmedTransmission,attemptLedger,transmissionGate,recovery]);
  return {status,message,watchReady,accuracyMeters,measuredAt,qualityHistory,pendingRecovery,
    retryPending:()=>retryRef.current(),discardPending:()=>recovery.clear()};
}
