/** Non-secret scope assertion for the native bridge. It is never authorization:
 * Android must independently resolve its current server identity and compare it.
 * No session handle, token, device ID or coordinates cross this boundary. */
export type NativeFieldScope={
  userId:number;organizationId:number;teamId:number;canClose:boolean;expiresAtMs:number;
};
/** Signed 32-bit Central/Android wire contract. */
export const NATIVE_WIRE_MAX_ID=2147483647;
export function isNativeWireId(value:unknown):value is number{
  return typeof value==="number"&&Number.isInteger(value)&&value>0&&value<=NATIVE_WIRE_MAX_ID;
}
/** A terminal revision can be displayed, but must not be incremented. */
export function isNativeCommandRevision(value:unknown):value is number{
  return isNativeWireId(value)&&value<NATIVE_WIRE_MAX_ID;
}
export function trustedNativeScope(state:unknown,now:number):NativeFieldScope|null{
  if(!state||typeof state!=="object"||Array.isArray(state)||!Number.isSafeInteger(now)||now<=0)return null;
  const value=state as Record<string,unknown>;
  if(Object.keys(value).sort().join(",")!=="canClose,expiresAtMs,organizationId,ready,teamId,userId"||value.ready!==true||!isNativeWireId(value.userId)||!isNativeWireId(value.organizationId)||!isNativeWireId(value.teamId)||
    typeof value.canClose!=="boolean"||typeof value.expiresAtMs!=="number"||
    !Number.isSafeInteger(value.expiresAtMs)||value.expiresAtMs<=now||
    value.expiresAtMs-now>900_000)return null;
  return {userId:value.userId,organizationId:value.organizationId,teamId:value.teamId,
    canClose:value.canClose,expiresAtMs:value.expiresAtMs};
}
export function nativeScopeKey(scope:NativeFieldScope):string{
  return [scope.userId,scope.organizationId,scope.teamId,scope.expiresAtMs,scope.canClose].join(":");
}
export function sameNativeScope(first:NativeFieldScope|null,second:NativeFieldScope|null):boolean{
  return first!==null&&second!==null&&nativeScopeKey(first)===nativeScopeKey(second);
}
/** Native GPS bridge acknowledges delivery, not location or credentials. */
export function confirmedNativeGpsAck(ack:unknown):boolean{
  return !!ack&&typeof ack==="object"&&!Array.isArray(ack)&&
    Object.keys(ack).join(",")==="confirmed"&&(ack as {confirmed?:unknown}).confirmed===true;
}

/** Only a compiled block is permanent. Lost focus must remain recoverable. */
export function nativeBuildDisabled(state:unknown):boolean{
  if(!state||typeof state!=="object"||Array.isArray(state))return false;
  const value=state as Record<string,unknown>;
  return Object.keys(value).sort().join(",")==="buildDisabled,ready" &&
    value.ready===false && value.buildDisabled===true;
}
