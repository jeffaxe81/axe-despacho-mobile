import superjson from "superjson";
import { Capacitor } from "@capacitor/core";
import type { Access, AssignmentResult, FieldUser, IncidentStatus, TenantSelection } from "./contracts";
import {isValidTenantSelection} from "./tenantSelectionValidation";

export class ApiError extends Error {
  constructor(message:string, public readonly code:string = "UNKNOWN") { super(message); this.name = "ApiError"; }
}
type RpcErrorShape = { message?:string; json?:{ message?:string; data?:{ code?:string } }; data?:{ code?:string } };
type RpcEnvelope = { result?:{data?:unknown}; error?:RpcErrorShape };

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
      method,headers,credentials:"include",redirect:"error",cache:"no-store",signal:controller.signal,
      ...(method==="POST"?{body:JSON.stringify(serialized)}:{})
    });
    if(controller.signal.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
    let payload:RpcEnvelope;
    try {payload=await response.json() as RpcEnvelope;}
    catch {
      throw new ApiError("Resposta inesperada da central. Verifique a conexão HTTPS.",
        response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    if(controller.signal.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new ApiError("Resposta inválida da central.",
        response.status === 401 || response.status === 403 ? String(response.status) : "INVALID_RESPONSE");
    }
    // HTTP status takes precedence even when the RPC envelope lies or is empty.
    const rpcCode=payload.error?.json?.data?.code ?? payload.error?.data?.code;
    if(response.status===401 || (response.status!==403 && response.status<500 && ["UNAUTHORIZED","UNAUTHENTICATED","SESSION_EXPIRED"].includes(rpcCode??""))){
      throw new ApiError("Sessão expirada ou não autenticada. Faça login novamente.",
        response.status===401?"401":rpcCode);
    }
    if(response.status===403 || (response.status<500 && ["FORBIDDEN","PERMISSION_DENIED"].includes(rpcCode??""))){
      throw new ApiError("Acesso não autorizado. Verifique seu perfil e organização ativa.",
        response.status===403?"403":rpcCode);
    }
    if(response.status>=500)throw new ApiError("A central apresentou uma falha temporária. Tente novamente.","SERVER_ERROR");
    if(payload.error){
      // Unknown server errors may contain personal data; use only known codes.
      const safeCode=typeof rpcCode==="string" &&
        ["BAD_REQUEST","CONFLICT","NOT_FOUND","TOO_MANY_REQUESTS","PRECONDITION_FAILED"].includes(rpcCode)
        ?rpcCode:"RPC_ERROR";
      throw new ApiError("A central não confirmou a operação. Verifique os dados e atualize antes de tentar novamente.",safeCode);
    }
    if(!response.ok||!payload.result||payload.result.data===undefined){
      throw new ApiError("Resposta inválida da central.","INVALID_RESPONSE");
    }
    return superjson.deserialize<T>(payload.result.data as ReturnType<typeof superjson.serialize>);
  } catch(cause) {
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
  fieldSnapshot:(orgId:number,signal?:AbortSignal)=>
    rpc<unknown>("GET","mobileField.snapshot",undefined,orgId,signal),
  assignments:(orgId:number,signal?:AbortSignal,status?:IncidentStatus)=>
    rpc<AssignmentResult>("GET","incidents.list",{page:1,pageSize:50,...(status?{status}:{})},orgId,signal),
  respond:async(orgId:number,incidentId:number,accepted:boolean,revision?:number)=>{
    if(typeof revision!=="number"||!Number.isSafeInteger(revision)||revision<=0)
      throw new ApiError("Atualize a ocorrência antes de responder ao despacho.","INVALID_ASSIGNMENTS");
    return rpc<unknown>("POST","incidents.respondToAssignment",{incidentId,accepted,expectedStatusRevision:revision},orgId);
  },
  transition:(orgId:number,incidentId:number,expectedStatus:IncidentStatus,nextStatus:IncidentStatus,note:string,revision?:number)=>
    rpc<unknown>("POST","incidents.transition",{
      incidentId,expectedStatus,nextStatus,note,...(revision && revision>0?{expectedStatusRevision:revision}:{})
    },orgId),
  recordPosition:async(orgId:number,teamId:number,position:{latitude:number;longitude:number;accuracyMeters?:number;capturedAt:Date})=>{
    const result=await rpc<unknown>("POST","teams.recordLocation",{teamId,...position},orgId);
    // A valid HTTP envelope is not a durable acknowledgement of the write.
    if(!result || typeof result!=="object" || Array.isArray(result) ||
      (result as {success?:unknown}).success!==true)
      throw new ApiError("A central não confirmou o recebimento da posição. Não reenvie a mesma captura.","GPS_UNCONFIRMED");
    return {success:true as const};
  }
};
