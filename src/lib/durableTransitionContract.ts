/** F284 — DTO only. Laboratory contract reconciled against Central
 * 9e7bd463; no storage, session authority or network access in this module.
 */
export const DURABLE_LAB_NEXT_STATUSES = ["em_atendimento", "pausada", "concluida"] as const;
const EXPECTED_STATUSES = ["aceita", "em_atendimento", "pausada"] as const;
type NextStatus = typeof DURABLE_LAB_NEXT_STATUSES[number];
type ExpectedStatus = typeof EXPECTED_STATUSES[number];
export type DurableMobileDescriptor = {
  commandId: string;
  incidentId: number;
  expectedStatus: ExpectedStatus;
  expectedStatusRevision: number;
  expectedAssignedTeamId: number;
  nextStatus: NextStatus;
  note: string;
};
export type DurableMobileAck = {
  kind: "applied" | "replay";
  ack: {
    id: number;
    status: NextStatus;
    statusRevision: number;
    assignedTeamId: number;
    responsibleAgentId?: number | null;
    replayed: boolean;
  };
};
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const positive = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
const record = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === "object" && !Array.isArray(v));
const allowed = (v: Record<string, unknown>, keys: readonly string[]) => Object.keys(v).every(k => keys.includes(k));
const own = (v: Record<string, unknown>, keys: readonly string[]) => keys.every(k => Object.prototype.hasOwnProperty.call(v,k));
const descriptorKeys = ["commandId","incidentId","expectedStatus","expectedStatusRevision","expectedAssignedTeamId","nextStatus","note"] as const;

export function parseDurableMobileDescriptor(value: unknown): DurableMobileDescriptor | null {
  if (!record(value) || !allowed(value,descriptorKeys) || !own(value,descriptorKeys)) return null;
  const {commandId,incidentId,expectedStatus,expectedStatusRevision,expectedAssignedTeamId,nextStatus,note}=value;
  if (typeof commandId!=="string" || !UUID_V4.test(commandId) || !positive(incidentId)
      || !positive(expectedStatusRevision) || expectedStatusRevision>=2147483647 || !positive(expectedAssignedTeamId)
      || !EXPECTED_STATUSES.includes(expectedStatus as ExpectedStatus)
      || !DURABLE_LAB_NEXT_STATUSES.includes(nextStatus as NextStatus)
      || typeof note!=="string" || note.trim().length<3 || note.trim().length>1000) return null;
  const validTransition = (expectedStatus==="aceita" || expectedStatus==="pausada") ? nextStatus==="em_atendimento"
    : expectedStatus==="em_atendimento" && (nextStatus==="pausada" || nextStatus==="concluida");
  if (!validTransition) return null;
  return {commandId,incidentId,expectedStatus:expectedStatus as ExpectedStatus,expectedStatusRevision,
    expectedAssignedTeamId,nextStatus:nextStatus as NextStatus,note:note.trim()};
}

/** A success envelope must prove the original revision, team, status and replay kind. */
export function parseDurableMobileAck(value: unknown, command: DurableMobileDescriptor): DurableMobileAck | null {
  if (!record(value) || !allowed(value,["kind","ack"]) || !own(value,["kind","ack"])
      || (value.kind!=="applied" && value.kind!=="replay") || !record(value.ack)) return null;
  const ack=value.ack;
  if (!allowed(ack,["id","status","statusRevision","assignedTeamId","responsibleAgentId","replayed"])
      || !own(ack,["id","status","statusRevision","assignedTeamId","replayed"])
      || ack.id!==command.incidentId || ack.status!==command.nextStatus
      || ack.statusRevision!==command.expectedStatusRevision+1
      || ack.assignedTeamId!==command.expectedAssignedTeamId
      || ack.replayed!==(value.kind==="replay")
      || (ack.responsibleAgentId!==undefined && ack.responsibleAgentId!==null && !positive(ack.responsibleAgentId))) return null;
  return {kind:value.kind,ack:{id:command.incidentId,status:command.nextStatus,
    statusRevision:command.expectedStatusRevision+1,assignedTeamId:command.expectedAssignedTeamId,
    replayed:value.kind==="replay",...(ack.responsibleAgentId===undefined?{}:{responsibleAgentId:ack.responsibleAgentId as number|null})}};
}

/** Explicit build opt-in AND loopback. A native WebView or remote origin never qualifies. */
export function durableLabTransportAllowed(optIn:unknown, isNative:boolean, origin:string):boolean {
  if (optIn!=="1" || isNative) return false;
  try {
    const url=new URL(origin);
    return (url.protocol==="http:" || url.protocol==="https:") &&
      ["127.0.0.1","localhost","[::1]"].includes(url.hostname) &&
      url.origin===origin;
  } catch { return false; }
}

/** Server-issued equality marker, not an authentication credential. */
export type DurableMobileScope = {
  actorUserId:number;
  organizationId:number;
  teamId:number;
  sessionEpoch:string;
};
export function parseDurableMobileScope(value:unknown):DurableMobileScope|null {
  const keys=["actorUserId","organizationId","teamId","sessionEpoch"];
  if(!record(value)||!allowed(value,keys)||!own(value,keys)
    ||!positive(value.actorUserId)||!positive(value.organizationId)||!positive(value.teamId)
    ||typeof value.sessionEpoch!=="string"||!/^[a-f0-9]{64}$/.test(value.sessionEpoch)) return null;
  return {actorUserId:value.actorUserId,organizationId:value.organizationId,teamId:value.teamId,sessionEpoch:value.sessionEpoch};
}
export function sameDurableMobileScope(a:DurableMobileScope,b:DurableMobileScope):boolean {
  return a.actorUserId===b.actorUserId&&a.organizationId===b.organizationId&&a.teamId===b.teamId&&a.sessionEpoch===b.sessionEpoch;
}
