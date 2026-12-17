import { Geolocation } from "@capacitor/geolocation";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { isAccessRevoked } from "../lib/sessionAccess";
import type { SessionEpoch } from "../lib/sessionEpoch";
import { GpsAttemptLedger, GpsTransmissionGate, isRecentLocationSample, validLocation } from "../lib/gpsAttemptLedger";
import { assessGpsPrecision } from "../lib/gpsPrecision";
import {appendGpsQualitySample,type GpsQualitySample} from "../lib/gpsQualityIntelligence";
export { shouldTransmitLocation, validLocation, shouldAttemptFreshLocation } from "../lib/gpsAttemptLedger";

type Args = { enabled:boolean; teamId:number|null|undefined; organizationId:number|null; sessionEpoch?:SessionEpoch;
  onAccessRevoked?:()=>void; onUnconfirmedTransmission?:(cause:unknown)=>void };
export function useFieldLocation({enabled,teamId,organizationId,sessionEpoch,onAccessRevoked,onUnconfirmedTransmission}:Args) {
  const [status,setStatus]=useState<"idle"|"requesting"|"sharing"|"error">("idle");
  const [message,setMessage]=useState("");
  // Quality only: never store or expose coordinates outside the guarded API call.
  const [accuracyMeters,setAccuracyMeters]=useState<number|null>(null);
  const [measuredAt,setMeasuredAt]=useState<number|null>(null);
  const [qualityHistory,setQualityHistory]=useState<GpsQualitySample[]>([]);
  // Never persist positions, location permission or geolocation state.
  const requestRef=useRef(0);
  // Volatile across GPS toggle, reconnection and foreground effect restarts.
  const attemptLedger=useRef(new GpsAttemptLedger()).current;
  const transmissionGate=useRef(new GpsTransmissionGate()).current;
  useEffect(()=>{
    const generation=++requestRef.current;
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
    const stop=()=>stopped || requestRef.current!==generation || !authCurrent();
    // An offline/previous watcher fix is not eligible for the new consent.
    // Start fresh after the authorization and connectivity fence.
    const watcherStartedAt=Date.now();
    void Geolocation.watchPosition({ enableHighAccuracy:true, timeout:20_000, maximumAge:0 },(position,error)=>{
      if(stop()) return;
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
      const ticket=transmissionGate.tryAcquire();
      if(ticket===null)return;
      if(!attemptLedger.beginAttempt(organizationId,teamId,point,now)){
        transmissionGate.release(ticket);
        return;
      }
      void api.recordPosition(organizationId,teamId,{
        latitude:point.latitude,longitude:point.longitude,
        accuracyMeters:point.accuracy,capturedAt:new Date(point.timestamp),
      }).then(()=>{
        if(stop())return;
        setStatus("sharing");
        setMessage("Posição transmitida às "+new Date().toLocaleTimeString("pt-BR")+".");
      }).catch((cause:unknown)=>{
        if(stop()){
          // Definitive denials survive reconnect within the same authorization.
          // Ambiguous write outcomes also require revalidation when the work
          // epoch is still current (e.g. sharing was toggled off and on).
          // Never invalidate a newer authenticated identity or work epoch.
          if(sameAuthorizedScope()){
            if(isAccessRevoked(cause))onAccessRevoked?.();
            else if(authCurrent())onUnconfirmedTransmission?.(cause);
          }
          return;
        }
        // Stop synchronously, before React rerenders or another GNSS fix arrives.
        // A rejected response may hide a committed write at the Central.
        stopped=true;
        if(watchId){void Geolocation.clearWatch({id:watchId}).catch(()=>{});watchId=undefined;}
        setAccuracyMeters(null);setMeasuredAt(null);setStatus("error");
        if(isAccessRevoked(cause)){
          // Location transport is authenticated too. A 401/403 here must
          // revoke the whole field UI immediately, not await the next poll.
          setMessage("A central revogou as permissões de localização.");
          onAccessRevoked?.();
          return;
        }
        setMessage("Envio GPS não confirmado. Valide a central e reative o compartilhamento.");
        onUnconfirmedTransmission?.(cause);
      }).finally(()=>{transmissionGate.release(ticket);});
    }).then(id=>{
      if(stop())void Geolocation.clearWatch({id}).catch(()=>{});
      else watchId=id;
    }).catch((cause:unknown)=>{
      if(stop())return;
      setAccuracyMeters(null);setMeasuredAt(null);
      setStatus("error");
      setMessage(cause instanceof Error?cause.message:"Não foi possível iniciar GPS.");
    });
    return ()=>{
      stopped=true;
      if(watchId)void Geolocation.clearWatch({id:watchId}).catch(()=>{});
      setStatus("idle");
    };
  },[enabled,teamId,organizationId,sessionEpoch,onAccessRevoked,onUnconfirmedTransmission,attemptLedger,transmissionGate]);
  return {status,message,accuracyMeters,measuredAt,qualityHistory};
}
