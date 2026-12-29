import { Capacitor } from "@capacitor/core";
import { api } from "./api";
import { durableLabTransportAllowed } from "./durableTransitionContract";
import { DurableMobileQueue, DurableMobileQueueError, DURABLE_MOBILE_QUEUE_KEY } from "./durableMobileQueue";
import { assertSessionFenceWritable, hasPendingLogout } from "./sessionFence";

/** Actual browser storage/transport adapter, strictly laboratory-only.
 * The caller must bind isAuthorizedScope to its volatile authenticated scope
 * ticket. No automatic transmission, background worker or legacy fallback.
 */
export async function openDurableMobileQueueLab(organizationId:number,isAuthorizedScope:()=>boolean,expected?:{actorUserId:number;teamId:number}){
  if(!durableLabTransportAllowed(import.meta.env.VITE_DISPATCH_F284_LAB_ENABLED,Capacitor.isNativePlatform(),window.location.origin))
    throw new DurableMobileQueueError("lab_disabled");
  if(!navigator.locks||typeof navigator.locks.request!=="function")
    throw new DurableMobileQueueError("exclusive_lock_unavailable");
  const storage=window.localStorage;
  assertSessionFenceWritable(storage);
  const current=()=>{
    try{return isAuthorizedScope()&&!hasPendingLogout(storage);}
    catch{return false;}
  };
  return DurableMobileQueue.open({
    storage,current,now:()=>Date.now(),uuid:()=>globalThis.crypto.randomUUID().toLowerCase(),
    // Await the Web Locks result to flatten the DOM generic promise type.
    lock:async <T>(work:()=>T|Promise<T>):Promise<T>=>await navigator.locks.request(DURABLE_MOBILE_QUEUE_KEY,{mode:"exclusive"},()=>work()),
    transport:(command,scope,stillCurrent)=>api.transitionDurableLab(organizationId,command,true,scope,
      ()=>stillCurrent()&&navigator.onLine===true&&!document.hidden),
  },async()=>{
    const scope=await api.durableQueueScopeLab(organizationId);
    if(expected&&(scope.actorUserId!==expected.actorUserId||scope.teamId!==expected.teamId))
      throw new DurableMobileQueueError("session_changed");
    return scope;
  });
}
