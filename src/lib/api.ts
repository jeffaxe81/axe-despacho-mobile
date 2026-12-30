import superjson from "superjson";
import { Capacitor } from "@capacitor/core";
import type { Access, AssignmentResult, FieldUser, IncidentStatus, TenantSelection } from "./contracts";
import {isValidTenantSelection} from "./tenantSelectionValidation";
import {validLocation} from "./gpsAttemptLedger";
import {isGpsSequenceMetadata} from "./gpsSequence";
import { durableLabTransportAllowed, parseDurableMobileDescriptor, parseDurableMobileAck, parseDurableMobileScope, sameDurableMobileScope, type DurableMobileAck, type DurableMobileScope } from "./durableTransitionContract";

/** #265: lab opt-in; never change the existing first-page contract by default. */
export function incidentSnapshotEnabled():boolean {
  return import.meta.env.VITE_DISPATCH_INCIDENT_SNAPSHOT_ENABLED === "1";
}

export class ApiError extends Error {
  constructor(message:string, public readonly code:string = "UNKNOWN") { super(message); this.name = "ApiError"; }
}
export class ClosureFormError extends ApiError {
  constructor(){super("Conclusão bloqueada. Regularize o formulário obrigatório na central e atualize os dados.","FORM_REQUIRED");}
}
type RpcErrorShape = { message?:string; json?:{ message?:string; data?:{ code?:string } }; data?:{ code?:string } };
type RpcEnvelope = { result?:{data?:unknown}; error?:RpcErrorShape };
const DENIED_CODES=new Set(["UNAUTHORIZED","UNAUTHENTICATED","SESSION_EXPIRED","FORBIDDEN","PERMISSION_DENIED","401","403"]);

/** Fail closed until a server-approved Android authentication flow is implemented. */
export function assertNativeApiAuthenticationReady(isNative: boolean): void {
  if (isNative) throw new ApiError("O login nativo do Android ainda exige um contrato de autenticação seguro na central.", "NATIVE_AUTH_PENDING");
}
function endpoint(path:string):URL {
  assertNativeApiAuthenticationReady(Capacitor.isNativePlatform());
  if (!/^[a-zA-Z][a-zA-Z0-9_.]*$/.test(path)) throw new ApiError("Procedimento de API inválido.");
  const url = new URL("/api/trpc/" + path, window.location.origin);
  // Passwords and HttpOnly cookies must never traverse a plaintext network.
  // Only explicit loopback HTTP is permitted for local Vite development.
  const localHttp = url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]");
  if (url.protocol !== "https:" && !localHttp) {
    throw new ApiError("Conexão insegura: a central exige HTTPS fora do ambiente local.", "INSECURE_TRANSPORT");
  }
  const configured = import.meta.env.VITE_DISPATCH_API_BASE?.trim();
  // Existing server session cookies must remain same-origin. Cross-origin
  // native authentication requires a new audited contract, not a CORS bypass.
  if (configured && new URL(configured).origin !== url.origin) {
    throw new ApiError("Autenticação mobile nativa ainda não habilitada na central.", "NATIVE_AUTH_PENDING");
  }
  return url;
}
async function rpc<T>(method:"GET"|"POST",path:string,input?:unknown,organizationId?:number,signal?:AbortSignal):Promise<T> {
  const url = endpoint(path);
  const serialized = superjson.serialize(input ?? null);
  if (method==="GET") url.searchParams.set("input",JSON.stringify(serialized));
  const headers:Record<string,string> = { "Accept":"application/json" };
  if (method==="POST") headers["Content-Type"]="application/json";
  if (organizationId !== undefined) {
    if (!Number.isSafeInteger(organizationId) || organizationId<1) throw new ApiError("Organização inválida.");
    headers["x-organization-id"]=String(organizationId);
  }
  // Read-only requests may be cancelled by a tenant switch or app suspension.
  // Timeouts do not retry mutations: their outcome could have reached the server.
  const controller=new AbortController();
  if(signal?.aborted)throw new ApiError("Consulta cancelada.", "ABORTED");
  const abort=()=>controller.abort();
  signal?.addEventListener("abort",abort,{once:true});
  const timeout=setTimeout(()=>controller.abort(),method==="GET"?12_000:20_000);
  try {
    const response=await fetch(url.toString(),{
      // A 307/308 redirect can replay a POST body (including credentials) to
      // another origin; any redirect is therefore rejected instead of followed.
      // Authenticated reads must never reuse a browser HTTP-cache response
      // after a network reconnection, permission change or command conflict.
      method,headers,credentials:"include",redirect:"error",signal:controller.signal,cache:"no-store",
      ...(method==="POST"?{body:JSON.stringify(serialized)}:{})
    });
    // Authentication denial is authoritative in the HTTP status. Do not wait
    // for a potentially stalled, malformed or sensitive response body.
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(response.status === 401
        ? "Sessão expirada ou não autenticada. Faça login novamente."
        : "Acesso não autorizado. Verifique seu perfil e organização ativa.", String(response.status));
    }
    // Conflict is authoritative even when a reverse proxy replaces or stalls
    // the response body. Discard the stale revision without retrying the POST.
    if (response.status === 409) {
      throw new ApiError("A ocorrência foi alterada. Atualize os dados antes de tentar novamente.", "CONFLICT");
    }
    // Admission control is authoritative too. Do not parse a stalled body,
    // trust Retry-After as a command, or automatically resend a mutation.
    if (response.status === 429) {
      throw new ApiError("A central está limitando solicitações. Aguarde e atualize os dados antes de tentar novamente.","RATE_LIMITED");
    }
    // A 5xx may come from an unavailable database or gateway with an HTML,
    // malformed or stalled body. Treat it as an uncertain outcome, never
    // parse it for a denial code or retry a mutation.
    if (response.status >= 500 && response.status <= 599) {
      throw new ApiError("A central apresentou uma falha temporária. Atualize os dados antes de tentar novamente.", "SERVER_ERROR");
    }
    let payload:RpcEnvelope;
    try {payload=await response.json() as RpcEnvelope;}
    catch (cause) {
      // A successful GPS POST can lose its ACK after headers arrive. Only
      // a transport failure qualifies for the existing one-shot manual retry.
      if(path==="teams.recordLocation" && response.ok && cause instanceof TypeError)
        throw new ApiError("Conexão interrompida durante a confirmação GPS.","NETWORK_ERROR");
      throw new ApiError("Resposta inesperada da central. Verifique a conexão HTTPS.",
        response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new ApiError("Resposta inválida da central.",
        response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    if (payload.error !== undefined && payload.result !== undefined) {
      throw new ApiError("Resposta ambígua da central.",
        response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    if (payload.error !== undefined && (!payload.error || typeof payload.error !== "object" || Array.isArray(payload.error))) {
      throw new ApiError("Erro RPC incompatível com o contrato da central.", response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    if(payload.error){
      // A malformed remote code must never reach sessionAccess as an object.
      const nested:unknown=payload.error.json?.data?.code;
      const flat:unknown=payload.error.data?.code;
      const validCode=(value:unknown):value is string=>typeof value==="string" && /^[A-Za-z0-9_]{1,64}$/.test(value);
      const denial=[nested,flat].find(value=>validCode(value)&&DENIED_CODES.has(value.toUpperCase()));
      const code=response.status===401||response.status===403 ? String(response.status)
        : response.status>=500 ? "SERVER_ERROR"
        : typeof denial==="string" ? denial.toUpperCase()
        : (nested!==undefined&&!validCode(nested))||(flat!==undefined&&!validCode(flat)) ? "INVALID_RESPONSE"
        : nested!==undefined&&flat!==undefined&&nested!==flat ? "INVALID_RESPONSE"
        : validCode(nested) ? nested : validCode(flat) ? flat : "RPC_ERROR";
      if(response.status===412 && code==="PRECONDITION_FAILED" && method==="POST" &&
        (path==="incidents.transition" || path==="incidents.transitionDurable") && (input as {nextStatus?:unknown})?.nextStatus==="concluida"){
        throw new ClosureFormError();
      }
      // Remote messages may contain database details or data from another tenant.
      // Display only local, bounded messages, even for non-authentication errors.
      const safeMessage = ["401","UNAUTHORIZED","UNAUTHENTICATED","SESSION_EXPIRED"].includes(code)
        ? "Sessão expirada ou não autenticada. Faça login novamente."
        : ["403","FORBIDDEN","PERMISSION_DENIED"].includes(code)
          ? "Acesso não autorizado. Verifique seu perfil e organização ativa."
          : code==="SERVER_ERROR"
            ? "A central apresentou uma falha temporária. Tente novamente."
            : code==="INVALID_RESPONSE"
              ? "Erro RPC incompatível com o contrato da central."
              : code==="CONFLICT"
                ? "A ocorrência foi alterada. Atualize os dados antes de tentar novamente."
                : code==="BAD_REQUEST" || code==="PRECONDITION_FAILED"
                  ? "A central recusou a operação. Verifique os dados e atualize a ocorrência."
                  : "A central não confirmou a operação. Verifique os dados antes de tentar novamente.";
      // An RPC rejection must never impersonate a local transport failure.
      const reserved = path==="teams.recordLocation" && (code==="NETWORK_ERROR" || code==="TIMEOUT");
      throw new ApiError(safeMessage,reserved?"RPC_ERROR":code);
    }
    if(!response.ok||!payload.result||payload.result.data===undefined){
      throw new ApiError("Resposta inválida da central.",
        response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    const data = payload.result.data;
    if (!data || typeof data !== "object" || Array.isArray(data) || !Object.prototype.hasOwnProperty.call(data, "json")) {
      throw new ApiError("Dados RPC incompatíveis com o contrato da central.", "INVALID_RESPONSE");
    }
    try {
      const decoded = superjson.deserialize<T>(data as ReturnType<typeof superjson.serialize>);
      if (controller.signal.aborted) throw new ApiError("Consulta cancelada.", "ABORTED");
      return decoded;
    } catch {
      throw new ApiError("Dados RPC inválidos.", "INVALID_RESPONSE");
    }
  } catch(cause) {
    // A received authentication/authorization denial is authoritative even
    // when the work epoch was cancelled concurrently. Do not convert a
    // definitive denial into ABORTED/TIMEOUT and retain an invalid session.
    if(cause instanceof ApiError && DENIED_CODES.has(cause.code.toUpperCase()))throw cause;
    if(controller.signal.aborted) {
      throw new ApiError(signal?.aborted?"Consulta cancelada.":"Tempo limite para comunicação com a central.",
        signal?.aborted?"ABORTED":"TIMEOUT");
    }
    if(cause instanceof ApiError)throw cause;
    throw new ApiError("Não foi possível conectar à central. Verifique a rede.", "NETWORK_ERROR");
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort",abort);
  }
}
/** Confirm the exact committed incident revision returned by Central.
 * Do not treat an HTTP 200 or an unrelated/stale incident as a successful write.
 */
function requireIncidentMutationAck(result:unknown,incidentId:number,expectedStatus:IncidentStatus,previousRevision:number):unknown {
  if(!result||typeof result!=="object"||Array.isArray(result))
    throw new ApiError("A central não confirmou a alteração da ocorrência. Atualize os dados antes de tentar novamente.","INCIDENT_UNCONFIRMED");
  const ack=result as {id?:unknown;status?:unknown;statusRevision?:unknown};
  if(!["id","status","statusRevision"].every(key=>Object.prototype.hasOwnProperty.call(ack,key))||
     ack.id!==incidentId||ack.status!==expectedStatus||
     !Number.isSafeInteger(ack.statusRevision)||ack.statusRevision!==previousRevision+1)
    throw new ApiError("A central não confirmou a alteração da ocorrência. Atualize os dados antes de tentar novamente.","INCIDENT_UNCONFIRMED");
  return result;
}
export const api = {
  me:()=>rpc<FieldUser|null>("GET","auth.me"),
  login:(username:string,password:string)=>rpc<unknown>("POST","auth.login",{username,password}),
  logout:async()=>{
    const result=await rpc<{success:boolean}>("POST","auth.logout");
    if (result?.success !== true) {
      throw new ApiError("A central não confirmou o encerramento da sessão.", "LOGOUT_UNCONFIRMED");
    }
    return result;
  },
  tenant:async():Promise<TenantSelection>=>{
    const selection=await rpc<unknown>("GET","tenant.selection");
    if(!isValidTenantSelection(selection)){
      throw new ApiError("A central retornou uma seleção de organização inválida.", "INVALID_TENANT_SELECTION");
    }
    return selection;
  },
  access:()=>rpc<Access>("GET","access.me"),
  assignments:(orgId:number,signal?:AbortSignal,status?:IncidentStatus)=>
    rpc<AssignmentResult>("GET","incidents.list",{page:1,pageSize:100,...(status?{status}:{})},orgId,signal),
  assignmentSnapshotPage:async(orgId:number,status?:IncidentStatus,cursor?:string,signal?:AbortSignal):Promise<unknown>=>{
    if(!incidentSnapshotEnabled())throw new ApiError("Paginação por snapshot desabilitada.","INVALID_ASSIGNMENTS");
    return rpc<unknown>("GET","incidents.list",{
      page:1,pageSize:100,snapshot:true,...(status?{status}:{}),...(cursor!==undefined?{cursor}:{})
    },orgId,signal);
  },
  respond:async(orgId:number,incidentId:number,accepted:boolean,revision?:number)=>{
    // A refused dispatch may be dispatched again to the same team. Require
    // the exact revision observed by the agent rather than accepting by ID.
    assertNativeApiAuthenticationReady(Capacitor.isNativePlatform());
    if(revision===undefined || !Number.isSafeInteger(revision) || revision<=0){
      throw new ApiError("Revisão do despacho ausente ou inválida. Atualize os dados.", "INVALID_ASSIGNMENTS");
    }
    const result=await rpc<unknown>("POST","incidents.respondToAssignment",{
      incidentId,accepted,expectedStatusRevision:revision
    },orgId);
    return requireIncidentMutationAck(result,incidentId,accepted?"aceita":"aguardando_despacho",revision);
  },
  transition:async(orgId:number,incidentId:number,expectedStatus:IncidentStatus,nextStatus:IncidentStatus,note:string,revision?:number)=>{
    // Central keeps a status-only fallback for legacy consumers. This field
    // client must not use that fallback: it cannot detect an ABA transition.
    assertNativeApiAuthenticationReady(Capacitor.isNativePlatform());
    if (revision === undefined || !Number.isSafeInteger(revision) || revision <= 0) {
      throw new ApiError("Revisão da ocorrência ausente ou inválida. Atualize os dados.", "INVALID_ASSIGNMENTS");
    }
    const result=await rpc<unknown>("POST","incidents.transition",{
      incidentId,expectedStatus,nextStatus,note,expectedStatusRevision:revision
    },orgId);
    return requireIncidentMutationAck(result,incidentId,nextStatus,revision);
  },
  /** Fresh equality marker, never used instead of cookie authentication. */
  durableQueueScopeLab:async(orgId:number):Promise<DurableMobileScope>=>{
    assertNativeApiAuthenticationReady(Capacitor.isNativePlatform());
    if(!durableLabTransportAllowed(import.meta.env.VITE_DISPATCH_F284_LAB_ENABLED,false,window.location.origin))
      throw new ApiError("Comando durável indisponível fora do laboratório local.","F284_LAB_DISABLED");
    const result=parseDurableMobileScope(await rpc<unknown>("GET","incidents.durableQueueScope",undefined,orgId));
    if(!result||result.organizationId!==orgId)
      throw new ApiError("Escopo da fila não confirmado.","F284_SCOPE_CHANGED");
    return result;
  },
  /** F284 isolated transport candidate. Pass the ORIGINAL queue binding,
   * never substitute a fresh epoch. Revalidate before each manual send;
   * the Central checks the same marker again on the authenticated write. */
  transitionDurableLab:async(orgId:number,descriptor:unknown,confirmed:boolean,originalScope?:unknown,stillCurrent:()=>boolean=()=>true):Promise<DurableMobileAck>=>{
    assertNativeApiAuthenticationReady(Capacitor.isNativePlatform());
    if(!durableLabTransportAllowed(import.meta.env.VITE_DISPATCH_F284_LAB_ENABLED,false,window.location.origin))
      throw new ApiError("Comando durável indisponível fora do laboratório local.","F284_LAB_DISABLED");
    if(confirmed!==true)throw new ApiError("Confirme o envio desta pendência.","F284_CONFIRMATION_REQUIRED");
    const command=parseDurableMobileDescriptor(descriptor);
    if(!command)throw new ApiError("Comando durável inválido.","F284_INVALID_COMMAND");
    const original=parseDurableMobileScope(originalScope);
    if(!original||original.organizationId!==orgId||original.teamId!==command.expectedAssignedTeamId)
      throw new ApiError("Vínculo de sessão da pendência inválido.","F284_SCOPE_CHANGED");
    if(!stillCurrent())throw new ApiError("Sessão ou pendência alterada.","F284_SCOPE_CHANGED");
    const fresh=await api.durableQueueScopeLab(orgId);
    if(!stillCurrent()||!sameDurableMobileScope(original,fresh))
      throw new ApiError("Sessão ou escopo alterado. Não reenviar a pendência.","F284_SCOPE_CHANGED");
    const result=await rpc<unknown>("POST","incidents.transitionDurable",{...command,sessionEpoch:original.sessionEpoch},orgId);
    const ack=parseDurableMobileAck(result,command);
    if(!ack)throw new ApiError("A central não confirmou a pendência.","INCIDENT_UNCONFIRMED");
    return ack;
  },
  recordPosition:async(orgId:number,teamId:number,position:{latitude:number;longitude:number;accuracyMeters?:number;capturedAt:Date;captureId?:string;sequence?:number;deviceId?:string})=>{
    // Native operational API is still disabled. Never generate or ship a weak ID.
    assertNativeApiAuthenticationReady(Capacitor.isNativePlatform());
    if(!Number.isSafeInteger(orgId)||orgId<=0||!Number.isSafeInteger(teamId)||teamId<=0)
      throw new ApiError("Organização ou equipe inválida para envio GPS.","INVALID_GPS_SCOPE");
    // The API is a second boundary, even when a caller bypasses the watcher.
    // No future/stale fix, unmeasured precision or out-of-bounds coordinate
    // may leave the authenticated client.
    if(!position||!(position.capturedAt instanceof Date)||!validLocation({
      latitude:position.latitude,longitude:position.longitude,
      accuracy:position.accuracyMeters??NaN,timestamp:position.capturedAt.getTime()
    },Date.now()))
      throw new ApiError("A localização não atende à janela de precisão e validade. Capture uma nova posição.","INVALID_GPS_POSITION");
    const sequenced=position.sequence!==undefined||position.deviceId!==undefined;
    if(sequenced&&(!isGpsSequenceMetadata(position)||typeof position.captureId!=="string"))
      throw new ApiError("Sequência GPS inválida.","INVALID_GPS_SEQUENCE");
    const captureId=position.captureId??globalThis.crypto?.randomUUID?.();
    if(typeof captureId!=="string"||captureId.length!==36||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/).test(captureId))
      throw new ApiError("Identificador seguro da captura indisponível.","INVALID_GPS_CAPTURE");
    // Serialize only the contract fields: a structural JS object must never
    // override the authorized teamId or attach arbitrary extra data.
    const result=await rpc<unknown>("POST","teams.recordLocation",{
      teamId,latitude:position.latitude,longitude:position.longitude,
      accuracyMeters:position.accuracyMeters,capturedAt:position.capturedAt,captureId,
      ...(sequenced?{sequence:position.sequence,deviceId:position.deviceId}:{})
    },orgId);
    // HTTP 200 alone cannot confirm a durable GPS write. The Central's
    // operational router must acknowledge this exact capture, including retries.
    if(!result||typeof result!=="object"||Array.isArray(result)||
       !Object.prototype.hasOwnProperty.call(result,"success")||
       (result as {success?:unknown}).success!==true||
       !Object.prototype.hasOwnProperty.call(result,"captureId")||
       (result as {captureId?:unknown}).captureId!==captureId)
      throw new ApiError("Envio GPS não confirmado pela central. Valide a conexão antes de reativar.","GPS_UNCONFIRMED");
    return result;
  }
};
