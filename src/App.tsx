import { DurableQueueLabPanel } from "./components/DurableQueueLabPanel";
import { durableLabTransportAllowed, type DurableMobileDescriptor } from "./lib/durableTransitionContract";
import { Capacitor } from "@capacitor/core";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { incidentDraftKey } from "./lib/incidentDraft";
import { api, ClosureFormError, incidentSnapshotEnabled } from "./lib/api";
import { activeAssigned, isFieldUser, statusLabels } from "./lib/contracts";
import type { Access, AssignmentRow, FieldUser, IncidentStatus, TenantSelection } from "./lib/contracts";
import { agentOfflineKey, discardStoredAssignmentSummaries, loadAuthorizedAssignmentSnapshot, saveLastAuthorizedAssignments } from "./lib/agentOffline";
import type { AgentOfflineAssignment, AgentOfflineScope } from "./lib/agentOffline";
import { clearFieldSession } from "./lib/deviceStorage";
import { useFieldLocation } from "./hooks/useFieldLocation";
import { useForegroundLifecycle } from "./hooks/useForegroundLifecycle";
const AndroidGpsLab = lazy(() => import("./components/AndroidGpsLab").then(m => ({default:m.AndroidGpsLab})));
const AndroidFieldDemo = lazy(() => import("./components/AndroidFieldDemo").then(module => ({ default: module.AndroidFieldDemo })));
const AndroidAuthLab = lazy(() => import("./components/AndroidAuthLab").then(m => ({default:m.AndroidAuthLab})));
const HelpCenter = lazy(() => import("./components/HelpCenter").then(m => ({default:m.HelpCenter})));
import { filterLoadedAssignments,MAX_ASSIGNMENT_QUERY_CHARS } from "./lib/assignmentSearch";
import type { AssignmentViewFilter } from "./lib/assignmentSearch";
import { markPendingLogout,hasPendingLogout,clearPendingLogout,assertSessionFenceWritable,shouldRevokeForLogoutFenceEvent } from "./lib/sessionFence";
import { loadVerifiedTeamSnapshot } from "./lib/teamSnapshot";
import { isAccessRevoked, shouldDiscardAssignmentSnapshot } from "./lib/sessionAccess";
import { SessionEpoch } from "./lib/sessionEpoch";
import { FIELD_REFRESH_INTERVAL_MS,isFieldSnapshotFresh,operationalFieldVerificationTime,shouldQueryLiveAssignments,timeSinceVerification } from "./lib/clientFreshness";
import {fieldOperationalState} from "./lib/fieldOperationalState";
const GpsPrecisionMonitor = lazy(() => import("./components/GpsPrecisionMonitor").then(m => ({default:m.GpsPrecisionMonitor})));
const GpsQualityAssistant = lazy(() => import("./components/GpsQualityAssistant").then(m => ({default:m.GpsQualityAssistant})));

function priorityLabel(priority:string):string {return ({baixa:"Baixa",media:"Média",alta:"Alta",critica:"Crítica"} as Record<string,string>)[priority]??"Não informada";}
function errorText(_cause:unknown):string {
  if(!networkAvailable())return "Sem conexão. Restabeleça a rede e atualize os despachos.";
  return "Não foi possível concluir a operação. Verifique a conexão com a central e tente atualizar.";
}
function redacted(rows:AssignmentRow[]):AgentOfflineAssignment[] {
  return rows.map(({incident})=>({id:incident.id,code:incident.code,category:incident.category,status:incident.status}));
}
function networkAvailable() {
  return typeof navigator==="undefined" ? true : navigator.onLine;
}
export default function App() {
  const [fieldScreen,setFieldScreen]=useState<"menu"|"incidents"|"attendance"|"gps"|"settings"|"notes"|"history"|"help">("menu");
  const [introDismissed,setIntroDismissed]=useState(()=>{try{return window.localStorage.getItem("axe.field.intro.v1")==="1";}catch{return false;}});
  const [pendingAction,setPendingAction]=useState<string|null>(null);
  function dismissIntro(){setIntroDismissed(true);try{window.localStorage.setItem("axe.field.intro.v1","1");}catch{/* preference only */}}
  const [historyQuery,setHistoryQuery]=useState("");
  const [historyStatus,setHistoryStatus]=useState<"all"|"concluida"|"cancelada">("all");
  const [user,setUser]=useState<FieldUser|null>(null);
  const [tenant,setTenant]=useState<TenantSelection|null>(null);
  const [orgId,setOrgId]=useState<number|null>(null);
  const [access,setAccess]=useState<Access|null>(null);
  const [rows,setRows]=useState<AssignmentRow[]>([]);
  const [selectedId,setSelectedId]=useState<number|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [loading,setLoading]=useState(true);
  const [working,setWorking]=useState(false);
  const commandOwner=useRef<symbol|null>(null);
  const [online,setOnline]=useState(networkAvailable);
  const [mustValidate,setMustValidate]=useState(true);
  const [logoutPending,setLogoutPending]=useState(()=>{
    try { return hasPendingLogout(window.localStorage); }
    catch { return true; } // refuse a session when logout state is unreadable
  });
  const focusAfterRevocation=useRef(false);
  const sessionRecoveryHeading=useRef<HTMLHeadingElement>(null);
  const [lastVerifiedAt,setLastVerifiedAt]=useState<number|null>(null);
  // Bind the timestamp and rendered incidents to the epoch which actually
  // verified them. A fresh epoch created by a network/scope event is not a
  // substitute for a new verified snapshot before React commits its updates.
  const [verifiedSnapshotEpoch,setVerifiedSnapshotEpoch]=useState<symbol|null>(null);
  const [clock,setClock]=useState(Date.now());
  const [refreshSequence,setRefreshSequence]=useState(0);
  const [totalOccurrences,setTotalOccurrences]=useState(0);
  const [activeCount,setActiveCount]=useState(0);
  const [sharing,setSharing]=useState(false);
  const sessionEpoch=useRef(new SessionEpoch()).current;
  // Only a numeric binding from the last verified snapshot survives a transient
  // network interruption; actual assignment rows are still erased offline.
  const gpsIncidentBinding=useRef<{authorization:symbol;organizationId:number;teamId:number;incidentId:number}|null>(null);
  const foreground=useForegroundLifecycle(()=>{
    gpsIncidentBinding.current=null;
    sessionEpoch.invalidateSnapshot();
    setSharing(false);
    setMustValidate(true);
    setLastVerifiedAt(null);
  });
  const [persistOnDevice,setPersistOnDevice]=useState(false);
  const invalidatedSummaries=useRef(new Set<string>());
  const [savedRows,setSavedRows]=useState<AgentOfflineAssignment[]|null>(null);
  const [savedUntil,setSavedUntil]=useState<number|null>(null);
  const [message,setMessage]=useState("");
  const [copyMessage,setCopyMessage]=useState("");
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [draft,setDraft]=useState<{key:string;text:string}|null>(null);
  const [incidentQuery,setIncidentQuery]=useState("");
  const [incidentView,setIncidentView]=useState<AssignmentViewFilter>("all");
  const assignmentSearchRef=useRef<HTMLInputElement|null>(null);
  const native=Capacitor.isNativePlatform();
  const canField=isFieldUser(user,access,orgId) &&
    Array.isArray(tenant?.organizations) &&
    tenant.organizations.some(org=>org.id===orgId);
  useEffect(()=>{setFieldScreen("menu");setHistoryQuery("");setHistoryStatus("all");},[user?.id,orgId,canField,logoutPending]);
  const fieldFocusPending=useRef(false);
  const fieldHeadingRef=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(fieldFocusPending.current){
      fieldFocusPending.current=false;
      if(canField&&!logoutPending)fieldHeadingRef.current?.focus();
    }
  },[fieldScreen,canField,logoutPending]);
  function navigateField(screen:typeof fieldScreen){
    if(screen===fieldScreen){fieldHeadingRef.current?.focus();return;}
    fieldFocusPending.current=true;
    setFieldScreen(screen);
  }
  const active=useMemo(()=>activeAssigned(rows),[rows]);
  // Global active counts come from status-filtered reads, NOT only the first page.
  const conflict=activeCount>1;
  // Filters only affect visibility; server-derived activeCount and GPS/action
  // authorization continue to use the complete verified snapshot.
  const historyMatches=useMemo(()=>{const query=historyQuery.trim().toLocaleLowerCase("pt-BR");const matches=rows.filter(({incident})=>["concluida","cancelada"].includes(incident.status)&&(historyStatus==="all"||incident.status===historyStatus)&&(!query||[incident.code,incident.address].some(value=>String(value??"").toLocaleLowerCase("pt-BR").includes(query))));return matches;},[rows,historyQuery,historyStatus]);
  const visibleRows=useMemo(()=>filterLoadedAssignments(rows,incidentQuery,incidentView),[rows,incidentQuery,incidentView]);
  const selected=visibleRows.find(r=>r.incident.id===selectedId) ??
    visibleRows.find(r=>r.incident.status==="aceita"||r.incident.status==="em_atendimento"||r.incident.status==="pausada") ??
    visibleRows.find(r=>r.incident.status==="despachada") ?? visibleRows[0];
  const draftKey=incidentDraftKey(orgId,user,selected?.incident);
  const note=draft && draft.key===draftKey ? draft.text : "";
  const recentlyVerified=verifiedSnapshotEpoch!==null&&
    sessionEpoch.isOperational(verifiedSnapshotEpoch)&&isFieldSnapshotFresh(lastVerifiedAt,clock);
  const controlsEnabled=Boolean(!native && !logoutPending && canField && online && foreground && recentlyVerified && !mustValidate && !working && !conflict);
  const operationState=fieldOperationalState({
    native,logoutPending,online,foreground,authorized:canField,
    conflict,needsValidation:mustValidate,snapshotFresh:recentlyVerified,working
  });
  const canSendGPS=Boolean(controlsEnabled && activeCount===1 && active.length===1 && sharing);
  const scope:AgentOfflineScope|null=useMemo(()=>{
    if (!user?.teamId || !orgId || !user.active) return null;
    return {userId:user.id,organizationId:orgId,teamId:user.teamId};
  },[user?.id,user?.teamId,user?.active,orgId]);

  const durableLabEnabled=durableLabTransportAllowed(import.meta.env.VITE_DISPATCH_F284_LAB_ENABLED,native,window.location.origin);
  const labTicket=sessionEpoch.authorizationSnapshot();
  const durableLabAuthorized=()=>sessionEpoch.isAuthorizedScope(labTicket);
  const durableLabCanOperate=()=>durableLabEnabled&&durableLabAuthorized()&&commandOwner.current===null&&operationalFieldVerificationTime(
    controlsEnabled,!document.hidden,networkAvailable(),lastVerifiedAt,Date.now(),verifiedSnapshotEpoch,sessionEpoch
  )!==null;
  const durableCandidates:Omit<DurableMobileDescriptor,"commandId">[]=[];
  const labIncident=selected?.incident;
  if(durableLabEnabled&&controlsEnabled&&scope&&labIncident&&labIncident.assignedTeamId===scope.teamId&&
    typeof labIncident.statusRevision==="number"&&note.trim().length>=3&&
    (labIncident.status==="aceita"||labIncident.status==="em_atendimento"||labIncident.status==="pausada")){
    const nexts:DurableMobileDescriptor["nextStatus"][]=labIncident.status==="em_atendimento"?
      (access?.permissions.includes("occurrences.close")?["pausada","concluida"]:["pausada"]):["em_atendimento"];
    for(const nextStatus of nexts)durableCandidates.push({incidentId:labIncident.id,expectedStatus:labIncident.status,
      expectedStatusRevision:labIncident.statusRevision,expectedAssignedTeamId:scope.teamId,nextStatus,note});
  }

  const discardOfflineSummary=useCallback(()=>{
    if(scope){
      invalidatedSummaries.current.add(agentOfflineKey(scope,"list"));
      discardStoredAssignmentSummaries(scope,[()=>window.sessionStorage,()=>window.localStorage]);
    }
    setSavedRows(null);setSavedUntil(null);setCopyMessage("");
  },[scope]);

  // Revoking a session must erase incident details and all offline summaries,
  // not merely disable command buttons. No automatic write/retry is attempted.
  const revokeLocalAccess=useCallback((reason:string)=>{
    // Capture protected focus before revoking it, including restricted
    // accounts, and preserve the persistent public help and skip link.
    const focused=document.activeElement;
    const protectedControls="[data-field-navigation],.operational-home,.field-intro,.organization,.header-actions button";
    if(document.querySelector(protectedControls) &&
      (focused===document.body || focused===document.documentElement ||
        focused?.closest(protectedControls)))focusAfterRevocation.current=true;
    // Fence in-flight auth, incident reads and mutations before React renders.
    gpsIncidentBinding.current=null;
    sessionEpoch.revoke();
    commandOwner.current=null;
    setLoading(false);setLoaded(true);
    setWorking(false);
    setSharing(false);setMustValidate(true);setLastVerifiedAt(null);
    setUser(null);setTenant(null);setOrgId(null);setAccess(null);
    setRows([]);setTotalOccurrences(0);setActiveCount(0);setSelectedId(null);
    setSavedRows(null);setSavedUntil(null);setPersistOnDevice(false);
    setCopyMessage("");setDraft(null);setPassword("");
    setIncidentQuery("");setIncidentView("all");
    clearFieldSession();
    setMessage(reason);
  },[sessionEpoch]);

  const onLocationAccessRevoked=useCallback(()=>{
    revokeLocalAccess("A central revogou a sessão ou o acesso ao GPS. Faça login novamente.");
  },[revokeLocalAccess]);
  const onLocationUnconfirmed=useCallback((cause:unknown)=>{
    sessionEpoch.invalidateSnapshot();
    setSharing(false);setMustValidate(true);setLastVerifiedAt(null);
    // A suspicious acknowledgement cannot leave a potentially mismatched
    // incident snapshot or its offline summary visible.
    if(shouldDiscardAssignmentSnapshot(cause)){
      gpsIncidentBinding.current=null;
      setRows([]);setTotalOccurrences(0);setActiveCount(0);setSelectedId(null);
      discardOfflineSummary();setDraft(null);
    }
    setRefreshSequence(current=>current+1);
    setMessage("Envio GPS não confirmado. Valide a central e reative o compartilhamento.");
  },[sessionEpoch,discardOfflineSummary]);
  const gpsBinding=gpsIncidentBinding.current;
  const recoveryIncidentId=foreground&&canField&&!logoutPending&&gpsBinding&&
    gpsBinding.organizationId===orgId&&gpsBinding.teamId===user?.teamId&&
    sessionEpoch.isAuthorizedScope(gpsBinding.authorization)?gpsBinding.incidentId:null;
  const onWatchFailed=useCallback(()=>{
    setSharing(false);
    setMessage("GPS indisponível. Verifique a permissão de localização e reative o compartilhamento.");
  },[]);
  const location=useFieldLocation({
    onWatchFailed,
    enabled:canSendGPS&&recoveryIncidentId!==null,teamId:user?.teamId,organizationId:orgId,sessionEpoch,
    incidentId:recoveryIncidentId,
    onAccessRevoked:onLocationAccessRevoked,onUnconfirmedTransmission:onLocationUnconfirmed
  });

  const bootstrap=useCallback(async()=>{
    const ticket=sessionEpoch.beginAuthentication();
    commandOwner.current=null;
    setWorking(false);
    // Do not attempt API auth from a different-origin Android/iOS WebView.
    if(Capacitor.isNativePlatform()){
      setUser(null);setTenant(null);setOrgId(null);setAccess(null);
      setLoading(false);setLoaded(true);return;
    }
    // Identity may have changed in a different tab while this PWA was open.
    // Hide details before refreshing auth.me / tenant.selection / access.me.
    setSharing(false);setMustValidate(true);setLastVerifiedAt(null);
    // Never show the previous identity during an asynchronous revalidation.
    setUser(null);setTenant(null);setOrgId(null);setAccess(null);
    setRows([]);setSelectedId(null);setTotalOccurrences(0);setActiveCount(0);
    setSavedRows(null);setSavedUntil(null);setPersistOnDevice(false);
    setCopyMessage("");setDraft(null);setIncidentQuery("");setIncidentView("all");
    setLoading(true);setMessage("");
    try {
      // Refuse all cookie-based authentication when the persistent logout fence
      // cannot be reliably written and read by this browser.
      assertSessionFenceWritable(window.localStorage);
      // A failed logout must be completed remotely before any cookie is reused.
      let pending=true;
      try{ pending=hasPendingLogout(window.localStorage); }
      catch{ pending=true; }
      setLogoutPending(pending);
      if(pending){
        if(!networkAvailable()) {
          setUser(null);setAccess(null);setTenant(null);setOrgId(null);
          setMessage("Saída remota pendente: conecte à central e tente confirmar o encerramento.");
          return;
        }
        try {
          await api.logout();
          if(!sessionEpoch.isCurrent(ticket))return;
          clearPendingLogout(window.localStorage);
          setLogoutPending(false);
        } catch {
          if(!sessionEpoch.isCurrent(ticket))return;
          setUser(null);setAccess(null);setTenant(null);setOrgId(null);
          setMessage("Saída remota ainda não confirmada. Os comandos estão bloqueados.");
          return;
        }
      }
      const current=await api.me();
      if(!sessionEpoch.isCurrent(ticket))return;
      if(!current){setUser(null);setTenant(null);setOrgId(null);setAccess(null);setRows([]);return;}
      const selection=await api.tenant();
      if(!sessionEpoch.isCurrent(ticket))return;
      const permissions=await api.access();
      if(!sessionEpoch.isCurrent(ticket))return;
      // Only a current, fully checked authentication can unlock live work.
      if(!sessionEpoch.grant(ticket))return;
      setUser(current);setTenant(selection);setAccess(permissions);
      setOrgId(selection.activeOrganizationId);
    } catch(cause){
      if(!sessionEpoch.isCurrent(ticket))return;
      if(isAccessRevoked(cause)){
        revokeLocalAccess("A sessão expirou ou a central revogou o acesso. Faça login novamente.");
        setLoading(false);setLoaded(true);
      } else {
        setMessage(errorText(cause));
        setUser(null);setTenant(null);setAccess(null);setOrgId(null);
      }
    } finally {
      // A stale bootstrap cannot dismiss the loading state of a newer login.
      if(sessionEpoch.isCurrent(ticket)){setLoading(false);setLoaded(true);}
    }
  },[revokeLocalAccess,sessionEpoch]);
  useEffect(()=>{void bootstrap();},[bootstrap]);
  useEffect(()=>{
    const onFence=(event:StorageEvent)=>{
      // Any non-null fence value (including malformed values) blocks this tab.
      if(event.storageArea !== window.localStorage ||
        !shouldRevokeForLogoutFenceEvent(event.key,event.newValue))return;
      // A cross-tab localStorage.clear() removes the durable logout marker.
      // Re-establish it before revoking the UI so a reload cannot reuse a
      // still-valid HttpOnly cookie without remote logout confirmation.
      if(event.key===null){
        try{markPendingLogout(window.localStorage);}
        catch{/* Fail closed in this tab even when storage is unavailable. */}
      }
      setLogoutPending(true);
      revokeLocalAccess("Outra aba solicitou a saída. A sessão de campo foi bloqueada.");
    };
    window.addEventListener("storage",onFence);
    return()=>window.removeEventListener("storage",onFence);
  },[revokeLocalAccess]);
  useEffect(()=>{
    const offline=()=>{
      sessionEpoch.invalidateSnapshot();
      setOnline(false);setMustValidate(true);setLastVerifiedAt(null);setSharing(false);
    };
    const onlineAgain=()=>{
      sessionEpoch.invalidateSnapshot();
      setOnline(true);setMustValidate(true);setLastVerifiedAt(null);setSharing(false);
    };
    window.addEventListener("offline",offline);
    window.addEventListener("online",onlineAgain);
    return ()=>{window.removeEventListener("offline",offline);window.removeEventListener("online",onlineAgain);};
  },[sessionEpoch]);
  useEffect(()=>{
    const interval=window.setInterval(()=>setClock(Date.now()),5000);
    return()=>window.clearInterval(interval);
  },[]);
  useEffect(()=>{
    if(!shouldQueryLiveAssignments(canField,online,foreground,native) || !orgId){
      setRows([]);setSelectedId(null);setMustValidate(true);
      setLastVerifiedAt(null);setTotalOccurrences(0);setActiveCount(0);
      return;
    }
    // Suspend polling while a mutation or login/logout transition is pending.
    if(working)return;
    let cancelled=false;
    let inFlight=false;
    let controller:AbortController|null=null;
    const poll=async()=>{
      const ticket=sessionEpoch.snapshot();
      if(cancelled || inFlight || !sessionEpoch.isOperational(ticket))return;
      const authorizationTicket=sessionEpoch.authorizationSnapshot();
      const nextController=new AbortController();
      controller=nextController;
      inFlight=true;
      try {
        const result=await loadVerifiedTeamSnapshot(
          user?.teamId,
          (status,signal)=>api.assignments(orgId,signal,status),
          nextController.signal,
          incidentSnapshotEnabled()?(status,cursor,signal)=>api.assignmentSnapshotPage(orgId,status,cursor,signal):undefined
        );
        if(cancelled || nextController.signal.aborted || !sessionEpoch.isOperational(ticket))return;
        const verifiedActive=activeAssigned(result.rows);
        const previousBinding=gpsIncidentBinding.current;
        const nextIncidentId=result.activeCount===1&&verifiedActive.length===1?verifiedActive[0].incident.id:null;
        if(previousBinding&&previousBinding.incidentId!==nextIncidentId)setSharing(false);
        gpsIncidentBinding.current=nextIncidentId&&user?.teamId&&orgId
          ?{authorization:authorizationTicket,organizationId:orgId,teamId:user.teamId,incidentId:nextIncidentId}:null;
        setRows(result.rows);
        setTotalOccurrences(result.total);
        setActiveCount(result.activeCount);
        setClock(Date.now());
        setLastVerifiedAt(Date.now());
        setVerifiedSnapshotEpoch(ticket);
        setMustValidate(false);
        setMessage(current=>current.startsWith("Atualizando as ocorrências") ||
          current.startsWith("Não foi possível validar as atribuições") ? "" : current);
      } catch(cause) {
        // Ignore obsolete data, not a definite denial of the still-active
        // authorization scope that arrived during a connectivity transition.
        if(isAccessRevoked(cause)&&sessionEpoch.isAuthorizedScope(authorizationTicket)){
          revokeLocalAccess("A central revogou a sessão ou as permissões da equipe. Faça login novamente.");
          return;
        }
        if(cancelled || nextController.signal.aborted || !sessionEpoch.isOperational(ticket))return;
        setMustValidate(true);setLastVerifiedAt(null);setSharing(false);
        if(shouldDiscardAssignmentSnapshot(cause)) {
          gpsIncidentBinding.current=null;
          setRows([]);setTotalOccurrences(0);setActiveCount(0);setSelectedId(null);
          discardOfflineSummary();setDraft(null);
        }
        setMessage("Não foi possível validar as atribuições na central: "+errorText(cause));
      } finally {
        inFlight=false;
        if(controller===nextController)controller=null;
      }
    };
    setMustValidate(true);setLastVerifiedAt(null);setSavedRows(null);
    void poll();
    const timer=window.setInterval(()=>{if(!document.hidden)void poll();},FIELD_REFRESH_INTERVAL_MS);
    return()=>{
      cancelled=true;
      controller?.abort();
      window.clearInterval(timer);
    };
  },[canField,orgId,online,foreground,native,user?.id,user?.teamId,working,refreshSequence,revokeLocalAccess,sessionEpoch,discardOfflineSummary]);
  useEffect(()=>{
    if(!focusAfterRevocation.current || loading || working)return;
    focusAfterRevocation.current=false;
    // Focus may have moved to a persistent public control before React
    // committed the revoked view; do not steal it.
    if(!native && !user && (document.activeElement===document.body || document.activeElement===document.documentElement)){
      sessionRecoveryHeading.current?.focus();
    }
  },[loading,working,native,user,logoutPending]);
  useEffect(()=>{setDraft(previous=>previous?.key===draftKey?previous:null);},[draftKey]);
  useEffect(()=>{
    if(savedUntil===null)return;
    const remaining=Math.max(0,savedUntil-Date.now());
    const timeout=window.setTimeout(()=>{setSavedRows(null);setSavedUntil(null);},remaining);
    return()=>window.clearTimeout(timeout);
  },[savedUntil]);

  function refresh() {
    if(!shouldQueryLiveAssignments(canField,online,foreground,native) || !orgId || working)return;
    sessionEpoch.invalidateSnapshot();
    setSharing(false);setMustValidate(true);setLastVerifiedAt(null);
    setRefreshSequence(current=>current+1);
    setMessage("Atualizando as ocorrências com a central...");
  }
  async function signIn(e:React.FormEvent) {
    e.preventDefault();
    const ticket=sessionEpoch.snapshot();
    if(logoutPending){setMessage("Confirme o encerramento remoto da sessão antes de entrar.");return;}
    if(native){setMessage("O login no Android exige a etapa de autenticação nativa. Utilize a PWA da central por enquanto.");return;}
    if(working)return;
    try {
      assertSessionFenceWritable(window.localStorage);
      if(hasPendingLogout(window.localStorage)){
        setLogoutPending(true);
        revokeLocalAccess("Existe uma saída remota pendente. Confirme o encerramento na central.");
        return;
      }
    } catch {
      setMessage("Armazenamento seguro de sessão indisponível. Não é possível iniciar uma sessão neste navegador.");
      return;
    }
    setWorking(true);setMessage("");
    try {
      await api.login(username.trim(),password);
      if(!sessionEpoch.isCurrent(ticket))return;
      setPassword("");
      // Bootstrap owns a new epoch and its own loading state.
      setWorking(false);
      await bootstrap();
    } catch(cause){
      if(sessionEpoch.isCurrent(ticket))setMessage(errorText(cause));
    }
    finally{if(sessionEpoch.isCurrent(ticket))setWorking(false);}
  }
  async function signOut() {
    // Erase data immediately; remote logout may take seconds or time out.
    revokeLocalAccess("Encerrando sessão na central...");
    const ticket=sessionEpoch.snapshot();
    setWorking(true);
    setLogoutPending(true);
    try { markPendingLogout(window.localStorage); }
    catch { setMessage("Armazenamento indisponível: o encerramento deve ser confirmado na central."); }
    try {
      await api.logout();
      if(!sessionEpoch.isCurrent(ticket))return;
      clearPendingLogout(window.localStorage);
      setLogoutPending(false);
      setMessage("Sessão encerrada e confirmada na central.");
    } catch {
      if(!sessionEpoch.isCurrent(ticket))return;
      setLogoutPending(true);
      setMessage("Saída remota não confirmada. A sessão foi bloqueada neste dispositivo. Reconecte e confirme o logout.");
    } finally {
      if (sessionEpoch.isCurrent(ticket)) {
      clearFieldSession();
      setUser(null);setAccess(null);setOrgId(null);setTenant(null);setRows([]);setTotalOccurrences(0);setActiveCount(0);setLastVerifiedAt(null);
      setPassword("");setSelectedId(null);setSavedRows(null);setSavedUntil(null);
      setIncidentQuery("");setIncidentView("all");
      setPersistOnDevice(false);
      setWorking(false);
      }
    }
  }
  async function command(fn:()=>Promise<unknown>,action:string) {
    // Do not rely solely on previously rendered controls: the authorization
    // epoch, browser connectivity, visibility or wall clock may have changed.
    if(commandOwner.current!==null || operationalFieldVerificationTime(
      controlsEnabled,!document.hidden,networkAvailable(),lastVerifiedAt,Date.now(),
      verifiedSnapshotEpoch,sessionEpoch
    )===null)return;
    const owner=Symbol("field-command");
    commandOwner.current=owner;
    setPendingAction(action);
    // Fence an already in-flight poll synchronously, before React effect cleanup.
    // The command must own a new epoch; a late pre-write read cannot restore controls.
    gpsIncidentBinding.current=null;
    location.discardPending();
    const ticket=sessionEpoch.invalidateSnapshot();
    const authorizationTicket=sessionEpoch.authorizationSnapshot();
    setWorking(true);setSharing(false);setMustValidate(true);setLastVerifiedAt(null);setMessage("");
    // Even a lost response could have committed: the pre-write offline summary
    // is no longer reliable. Never replay automatically on reconnect.
    discardOfflineSummary();
    try {
      await fn();
      if(!sessionEpoch.isOperational(ticket))return;
      if(!orgId)throw new Error("Organização não selecionada.");
      const updated=await loadVerifiedTeamSnapshot(
        user?.teamId,(status,signal)=>api.assignments(orgId,signal,status),undefined,
        incidentSnapshotEnabled()?(status,cursor,signal)=>api.assignmentSnapshotPage(orgId,status,cursor,signal):undefined
      );
      if(!sessionEpoch.isOperational(ticket))return;
      setRows(updated.rows);
      setTotalOccurrences(updated.total);
      setActiveCount(updated.activeCount);
      setLastVerifiedAt(Date.now());setClock(Date.now());
      setVerifiedSnapshotEpoch(ticket);
      setMustValidate(false);
      setDraft(null);
      setMessage("Ação registrada. Situação atualizada com dados do servidor.");
    } catch(cause) {
      if(isAccessRevoked(cause)&&sessionEpoch.isAuthorizedScope(authorizationTicket)){
        revokeLocalAccess("A central rejeitou a sessão ou as permissões durante a ação. Faça login novamente.");
      } else if(sessionEpoch.isOperational(ticket)) {
        // Unknown outcomes require an explicit fresh read and fresh GPS consent.
        setSharing(false);
        if(shouldDiscardAssignmentSnapshot(cause)){
          setRows([]);setTotalOccurrences(0);setActiveCount(0);setSelectedId(null);
          discardOfflineSummary();setDraft(null);
        }
        setMessage(cause instanceof ClosureFormError ? cause.message : "Não foi possível confirmar o resultado da ação. Ela pode ter sido registrada na central. Atualize os despachos antes de tentar novamente; não envie a ação em duplicidade.");
      }
    } finally {
      // Scope changes invalidate results, but do not transfer command ownership.
      if(commandOwner.current===owner){
        commandOwner.current=null;
        setPendingAction(null);
        setWorking(false);
      }
    }
  }
  function saveSummary() {
    const verifiedAt=operationalFieldVerificationTime(
      controlsEnabled,!document.hidden,networkAvailable(),lastVerifiedAt,Date.now(),
      verifiedSnapshotEpoch,sessionEpoch);
    if(!scope || verifiedAt===null)return;
    try {
      const key=agentOfflineKey(scope,"list");
      if(invalidatedSummaries.current.has(key) &&
        !discardStoredAssignmentSummaries(scope,[()=>window.sessionStorage,()=>window.localStorage])){
        setCopyMessage("Não foi possível apagar a cópia inválida. O resumo permanece bloqueado.");
        return;
      }
      saveLastAuthorizedAssignments(persistOnDevice?localStorage:sessionStorage,scope,redacted(rows),verifiedAt);
      invalidatedSummaries.current.delete(key);
      setCopyMessage("Resumo mínimo salvo por até 15 minutos, sem endereços ou dados de GPS.");
    } catch {setCopyMessage("Não foi possível salvar a cópia temporária.");}
  }
  function openSummary() {
    if(!scope || !canField || logoutPending ||
      !sessionEpoch.isOperational(sessionEpoch.snapshot()))return;
    try {
      if(invalidatedSummaries.current.has(agentOfflineKey(scope,"list"))){
        setSavedRows(null);setSavedUntil(null);
        setCopyMessage("Resumo anterior descartado. Valide e salve um novo resumo.");
        return;
      }
      const snapshot=loadAuthorizedAssignmentSnapshot(persistOnDevice?localStorage:sessionStorage,scope);
      setSavedRows(snapshot?.rows??null);
      setSavedUntil(snapshot?.expiresAt??null);
      setCopyMessage(snapshot?"Cópia somente leitura. Revalide com a central antes de operar.":"Não existe resumo válido ou ele expirou.");
    } catch {setSavedRows(null);setSavedUntil(null);setCopyMessage("Cópia indisponível.");}
  }
  function togglePersistence(enabled:boolean) {
    if(!enabled && scope){
      try{localStorage.removeItem(agentOfflineKey(scope,"list"));}catch{/* storage unavailable */}
    }
    setPersistOnDevice(enabled);
    setSavedRows(null);setSavedUntil(null);
    setCopyMessage(enabled?"Modo persistente opcional. O resumo expira em 15 minutos.":"Persistência desativada e cópia do dispositivo apagada.");
  }
  function chooseOrg(value:number) {
    // Do not allow a forged or stale selector value to unlock scoped calls.
    if(!Number.isSafeInteger(value) || !tenant?.organizations?.some(o=>o.id===value)){
      setMessage("Organização não autorizada. Selecione uma organização da sua conta.");
      return;
    }
    sessionEpoch.changeScope();
    setSharing(false);setMustValidate(true);setLastVerifiedAt(null);setRows([]);setSavedRows(null);
    setSelectedId(null);setPersistOnDevice(false);setOrgId(value);
    setIncidentQuery("");setIncidentView("all");
  }
  const fieldProblem=loaded && user && !canField && Boolean(tenant && orgId);

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Ir para o conteúdo principal</a>
    <header className="topbar">
      <div className="brand"><span className="brand-mark">AXE</span><span><strong>Despacho Mobile</strong><small>Agente de campo · Android / iOS</small></span></div>
      <div className="header-actions"><span role="status" aria-live="polite" className={online?"net-online":"net-offline"}>{online?"Rede disponível":"Sem rede"}</span>{user&&<button className="link-button" onClick={()=>void signOut()} disabled={working}>Sair</button>}</div>
    </header>
    <main className="main" id="main-content" tabIndex={-1}>
      <div className="hero" hidden={canField}><div><span className="eyebrow">Operação em campo</span><h1>Despachos no seu dispositivo</h1><p>Receba ocorrências, atualize a equipe e compartilhe sua localização com a central quando autorizado.</p></div><span className="device-label">{native?"Aplicativo nativo":"Aplicativo web"}</span></div>
      {loaded&&!native&&<section className="overview-strip" hidden={canField&&fieldScreen!=="settings"} aria-label="Resumo operacional">
        <div className="overview-item"><span className="overview-label">Conexão</span><strong className={online?"overview-value online":"overview-value offline"}>{online?"Online":"Sem rede"}</strong><small>{foreground?"Aplicativo ativo":"Em segundo plano"}</small></div>
        <div className="overview-item"><span className="overview-label">Ocorrências</span><strong className="overview-value">{user?totalOccurrences:"—"}</strong><small>{user?"da equipe autorizada":"aguardando login"}</small></div>
        <div className="overview-item"><span className="overview-label">Ativas</span><strong className={activeCount>0?"overview-value attention":"overview-value"}>{user?activeCount:"—"}</strong><small>{conflict?"conflito requer atenção":"dentro do escopo atual"}</small></div>
        <div className="overview-item"><span className="overview-label">Validação</span><strong className={recentlyVerified&&!mustValidate?"overview-value online":"overview-value pending"}>{user?(recentlyVerified&&!mustValidate?"Confirmada":"Pendente"):"—"}</strong><small>{user?timeSinceVerification(lastVerifiedAt,clock):"sem sessão"}</small></div>
      </section>}
      {loaded&&(user||logoutPending||native)&&<p className={"operational-banner "+operationState.kind}
        role="status" aria-live="polite" aria-atomic="true">
        <strong>Situação operacional</strong> <span>{operationState.message}</span>
      </p>}
      {(!canField||fieldScreen==="help")&&<Suspense fallback={<p role="status">Carregando…</p>}><HelpCenter environment={native?"android":"web"} /></Suspense>}
      {!online&&<p className="notice warning" role="alert">Sem rede. Nenhuma alteração de status ou transmissão de GPS será iniciada. O resumo temporário só pode ser consultado após autenticação válida.</p>}
      {native&&<p className="notice warning" role="status">Prévia Android de homologação: a interface nativa está disponível, porém o login operacional e o GPS em segundo plano ainda exigem integração segura na central. Nenhuma senha será solicitada nesta versão nativa.</p>}
      {!foreground&&<p className="notice warning" role="status">O aplicativo foi colocado em segundo plano. O envio de GPS foi desligado e as ocorrências devem ser revalidadas ao retornar.</p>}
      {message&&<p className="notice" role="status">{message}</p>}
      {loading&&<p className="notice">Verificando sessão autenticada...</p>}
      {!loading&&logoutPending&&!native&&<section className="panel login-panel" role="alert">
        <h2 ref={sessionRecoveryHeading} tabIndex={-1}>Saída remota pendente</h2>
        <p>O aplicativo bloqueou todas as operações porque o encerramento da sessão na central ainda não foi confirmado. A liberação exige uma nova comunicação HTTPS com o servidor.</p>
        <button className="primary" type="button" disabled={!online||working} onClick={()=>void bootstrap()}>Confirmar saída na central</button>
        <p className="hint">Não é necessário informar senha. Nenhuma operação será enviada enquanto o bloqueio estiver ativo.</p>
      </section>}
      {!loading&&!user&&!native&&!logoutPending&&<section className="panel login-panel"><h2 ref={sessionRecoveryHeading} tabIndex={-1}>Entrar na central</h2><p>Acesse sua equipe para receber e atender despachos.</p><p className="hint">Use suas credenciais do AXE Despacho. Senhas e tokens não são armazenados pelo aplicativo.</p><form onSubmit={e=>void signIn(e)} className="login-form">
        <label>Usuário<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" minLength={3} maxLength={64} required /></label>
        <label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" minLength={12} required /></label>
        <button className="primary" type="submit" disabled={!online||working}>{working?"Conectando...":"Entrar"}</button>
      </form><p className="hint">Para acesso web, publique sob a mesma origem HTTPS da API. O acesso nativo exige integração adicional de autenticação.</p></section>}
      {native&&<section className="panel login-panel"><h2>Android · prévia técnica</h2><p>O APK de desenvolvimento permite validar instalação, layout e inicialização da WebView. Para operar ocorrências, utilize por enquanto a versão web da central em HTTPS.</p><p className="hint">Não use este APK para atendimento real. A próxima integração será a autenticação do dispositivo com credenciais protegidas e escopo de equipe.</p></section>}
      {native&&<Suspense fallback={<p role="status">Carregando demonstração…</p>}><AndroidFieldDemo /></Suspense>}
      {native&&<Suspense fallback={<p role="status">Carregando…</p>}><AndroidAuthLab /></Suspense>}
      {native&&<Suspense fallback={<p role="status">Carregando…</p>}><AndroidGpsLab /></Suspense>}
      {user&&tenant&&tenant.organizations.length>0&&<section className="panel" hidden={canField&&fieldScreen!=="settings"}>
        <div className="section-head"><h2>Equipe e organização</h2><span className="pill">{user.name}</span></div>
        <div className="organization">
          <label htmlFor="organization">Empresa ativa</label>
          <select id="organization" value={orgId??""} onChange={e=>chooseOrg(Number(e.target.value))} disabled={working}>
            <option value="">Selecione a empresa</option>
            {tenant.organizations.map(o=><option value={o.id} key={o.id}>{o.name}</option>)}
          </select>
        </div>
        <p className="hint">Perfil: {user.operationalRole} · Equipe: {user.teamId??"não vinculada"} · Todos os comandos são autorizados no servidor.</p>
      </section>}
      {user&&tenant&&tenant.organizations.length===0&&<p className="notice warning">Nenhuma organização autorizada para a conta. Solicite acesso à central.</p>}
      {fieldProblem&&<p className="notice warning">Este aplicativo é exclusivo do agente ativo vinculado a uma equipe e com permissões de consulta/transição. Confirme o perfil e o escopo na central.</p>}
      {canField&&<p className={"notice "+(recentlyVerified&&!mustValidate?"":"warning")} role="status">{!online?"Sem conexão. Ações aguardam nova validação; não há envio automático de atendimento.":recentlyVerified&&!mustValidate?"Dados confirmados pela central.":"Aguardando confirmação da central."} · {timeSinceVerification(lastVerifiedAt,clock)}. {totalOccurrences>rows.length?`Exibindo ${rows.length} de ${totalOccurrences} registros. Consulte a central para os demais.`:""}</p>}
      {canField&&!logoutPending&&<nav aria-label="Menu operacional" className="panel field-bottom-nav" data-field-navigation>
        <div className="button-grid">{([["incidents","Despachos"],["history","Histórico"],["help","Ajuda"]] as const).map(([screen,label])=><button key={screen} type="button" className={fieldScreen===screen?"primary":"secondary"} aria-current={fieldScreen===screen?"page":undefined} style={{minHeight:48}} onClick={()=>navigateField(screen)}>{label}</button>)}</div>
      </nav>}
      {canField&&!logoutPending&&<details className="panel field-profile" data-field-navigation><summary>Perfil e ferramentas</summary><div className="button-grid">{([["menu","Início"],["gps","Geolocalização"],["settings","Configurações"]] as const).map(([screen,label])=><button key={screen} type="button" className="secondary" onClick={()=>navigateField(screen)}>{label}</button>)}</div></details>}
      {canField&&!logoutPending&&<section className="field-navigation-status" data-field-navigation>
        <h2 ref={fieldHeadingRef} tabIndex={-1}>{({menu:"Despachos",incidents:"Despachos",attendance:"Atendimento",gps:"Geolocalização",settings:"Configurações",notes:"Anotações",history:"Histórico",help:"Ajuda"})[fieldScreen]}</h2>
        <p className="field-gps-status" role="status" aria-live="polite" aria-atomic="true">{!sharing?"GPS: desativado":!canSendGPS?"GPS: bloqueado":location.accuracyMeters==null||location.measuredAt==null||clock-location.measuredAt>30000?"GPS: sem sinal recente":location.accuracyMeters<=10?"GPS: excelente":location.accuracyMeters<=30?"GPS: boa":"GPS: instável"}</p><p className="hint">{!sharing?"Ative o compartilhamento na tela GPS quando autorizado.":!canSendGPS?"Confirme a conexão e a ocorrência na central.":location.accuracyMeters==null||location.measuredAt==null||clock-location.measuredAt>30000?"Aguarde uma posição recente em área aberta.":location.accuracyMeters>30?"Procure uma área aberta para melhorar a precisão.":"Localização recente disponível."}</p>
        {fieldScreen!=="gps"&&<button className="secondary" type="button" onClick={()=>navigateField("gps")}>Ver GPS e recuperação</button>}
        {fieldScreen!=="menu"&&<button className="secondary field-back" type="button" onClick={()=>navigateField(fieldScreen==="notes"?"attendance":fieldScreen==="attendance"?"incidents":"menu")}>Voltar</button>}
      </section>}
      {canField&&!logoutPending&&fieldScreen==="menu"&&!introDismissed&&<section className="panel field-intro"><h2>Como começar</h2><p>Abra um despacho, aceite e registre o atendimento. Ative a localização quando autorizado. Sem conexão, aguarde a confirmação da central antes de enviar ações. Confira a situação da atualização na tela de despachos.</p><button type="button" className="secondary" onClick={dismissIntro}>Dispensar orientação</button></section>}
      {canField&&!logoutPending&&fieldScreen==="menu"&&<section className="panel operational-home"><h2>Despacho atual</h2>{active.length===1? <><h3>{active[0].incident.code} · {active[0].incident.category}</h3><p className="status-chip" data-status={active[0].incident.status}>{statusLabels[active[0].incident.status]}</p><p><strong>Endereço:</strong> {active[0].incident.address}</p><p><strong>Prioridade:</strong> <span className="priority" data-priority={active[0].incident.priority}>{priorityLabel(active[0].incident.priority)}</span></p><p className="detail description">{active[0].incident.description}</p><p><strong>Próximo passo:</strong> {active[0].incident.status==="aceita"?"Iniciar atendimento":active[0].incident.status==="pausada"?"Retomar atendimento":"Registrar evolução do atendimento"}</p><button className="primary" type="button" onClick={()=>{setIncidentQuery("");setIncidentView("all");setSelectedId(active[0].incident.id);navigateField("attendance");}}>Abrir atendimento</button></>:<p>{conflict?"Conflito de ocorrências: consulte a lista antes de operar.":"Você não possui despachos ativos no momento. Consulte os despachos atribuídos."}</p>}<button className="secondary" type="button" onClick={()=>navigateField("incidents")}>Ver despachos</button></section>}
      {canField&&!logoutPending&&fieldScreen!=="menu"&&<div className="field-column" data-field-navigation>
        <section className="panel" hidden={fieldScreen!=="incidents"}>
          <div className="section-head"><div><h2>Ocorrências atribuídas</h2><p>{totalOccurrences} ocorrência(s) da equipe</p></div><button className="secondary" type="button" onClick={refresh} disabled={!online||working||!foreground}>{working?"Atualizando...":"Atualizar"}</button></div>
          {(mustValidate||!recentlyVerified)&&<p className="notice warning">Atribuições sem confirmação recente. Ações e GPS bloqueados até nova consulta à central.</p>}
          {conflict&&<p className="notice danger">Conflito: {activeCount} ocorrências ativas encontradas na equipe, inclusive fora da primeira página. Ações e localização bloqueadas.</p>}
          <div className="assignment-filters" role="group" aria-label="Filtros locais das ocorrências carregadas">
            <label htmlFor="assignment-search">Buscar por código ou categoria
              <input id="assignment-search" ref={assignmentSearchRef} type="search" maxLength={MAX_ASSIGNMENT_QUERY_CHARS}
                autoComplete="off" value={incidentQuery} placeholder="Ex.: OCO-101 ou resgate"
                onChange={e=>{setIncidentQuery(e.target.value);setSelectedId(null);}} />
            </label>
            <label htmlFor="assignment-view">Situação
              <select id="assignment-view" value={incidentView}
                onChange={e=>{setIncidentView(e.target.value as AssignmentViewFilter);setSelectedId(null);}}>
                <option value="all">Todas as carregadas</option>
                <option value="dispatched">Aguardando aceite</option>
                <option value="active">Em atendimento / ativas</option>
                <option value="finished">Concluídas / canceladas</option>
              </select>
            </label>
          </div>
          <p className="hint" role="status">Exibindo {visibleRows.length} de {rows.length} registros carregados. A pesquisa não consulta outras páginas da central.</p>
          {(incidentQuery||incidentView!=="all")&&<button className="secondary filter-reset" type="button"
            onClick={event=>{if(event.detail===0)assignmentSearchRef.current?.focus();setIncidentQuery("");setIncidentView("all");setSelectedId(null);}}>
            Limpar filtros
          </button>}
          <div className="assignment-list">{visibleRows.map(({incident})=><button key={incident.id} type="button" className={"incident-card "+(selected?.incident.id===incident.id?"selected":"")} aria-pressed={selected?.incident.id===incident.id} aria-label={`Abrir ocorrência ${incident.code}, categoria ${incident.category}, prioridade ${incident.priority}, situação ${statusLabels[incident.status]}`} onClick={()=>{setSelectedId(incident.id);setDraft(null);navigateField("attendance");}}>
            <span className="incident-heading"><strong>{incident.code}</strong><span className="priority" data-priority={incident.priority}>Prioridade {priorityLabel(incident.priority)}</span></span>
            <span className="incident-category">{incident.category}</span><span className="incident-address">{incident.address}</span><span className="incident-status status-chip" data-status={incident.status}>{statusLabels[incident.status]}</span>
          </button>)}</div>
          {!visibleRows.length&&!mustValidate&&<p className="empty">{rows.length>0?"Nenhum registro corresponde aos filtros. Limpe a busca para consultar os demais itens carregados.":"Nenhuma ocorrência atribuída a esta equipe."}</p>}
        </section>
        <div className="field-column">
          <section className="panel" hidden={fieldScreen!=="attendance"}>
            <div className="section-head"><h2>Atendimento</h2>{selected&&<span className="pill">{selected.incident.code}</span>}</div>
            {selected?<>
              <h3>{selected.incident.category}</h3><p className="detail"><strong>Prioridade:</strong> <span className="priority" data-priority={selected.incident.priority}>{priorityLabel(selected.incident.priority)}</span> · {statusLabels[selected.incident.status]}</p>
              <p className="detail"><strong>Endereço:</strong> {selected.incident.address}</p>
              <p className="detail description">{selected.incident.description}</p>
              {selected.incident.status==="despachada"&&<div className="button-grid field-action-dock"><button className="primary" disabled={!controlsEnabled||selected.incident.statusRevision===undefined} onClick={()=>void command(()=>api.respond(orgId!,selected.incident.id,true,selected.incident.statusRevision),"accept")} aria-busy={pendingAction==="accept"}>{pendingAction==="accept"?"Aceitando…":"Aceitar despacho"}</button><details className="field-context"><summary>Mais ações</summary><button className="secondary" disabled={!controlsEnabled||selected.incident.statusRevision===undefined} onClick={()=>{if(window.confirm("Confirma recusar o despacho real?"))void command(()=>api.respond(orgId!,selected.incident.id,false,selected.incident.statusRevision),"refuse");}} aria-busy={pendingAction==="refuse"}>{pendingAction==="refuse"?"Recusando…":"Recusar"}</button></details></div>}
              {["aceita","em_atendimento","pausada"].includes(selected.incident.status)&&<>
                <p className="hint">Etapa: {selected.incident.status==="aceita"?"Iniciar atendimento":selected.incident.status==="pausada"?"Retomar atendimento":"Registrar evolução ou concluir"}. Preencha a anotação antes de confirmar.</p>
                <button type="button" className="secondary" style={{minHeight:48}} onClick={()=>navigateField("notes")}>Editar anotação ({note.trim().length} caracteres)</button>
                {!durableLabEnabled&&<div className="button-grid field-action-dock">{(selected.incident.status==="aceita"?["em_atendimento"]:selected.incident.status==="pausada"?["em_atendimento"]:["pausada",...(access?.permissions.includes("occurrences.close")?["concluida"]:[])]).map(next=>{const secondary=next==="pausada"&&access?.permissions.includes("occurrences.close");const action=<button className={secondary?"secondary":"primary"} key={next} type="button" disabled={!controlsEnabled||selected.incident.statusRevision===undefined||note.trim().length<3} onClick={()=>{if(next!=="concluida"||window.confirm("Confirma concluir a ocorrência real?"))void command(()=>api.transition(orgId!,selected.incident.id,selected.incident.status,next as IncidentStatus,note,selected.incident.statusRevision),next);}} aria-busy={pendingAction===next}>{pendingAction===next?"Confirmando…":next==="em_atendimento"?(selected.incident.status==="pausada"?"Retomar atendimento":"Iniciar atendimento"):next==="pausada"?"Pausar atendimento":"Concluir atendimento"}</button>;return secondary?<details key={next} className="field-context"><summary>Mais ações</summary>{action}</details>:action;})}</div>}
              </>}
            </>:<p className="empty">Selecione uma ocorrência para consultar detalhes.</p>}
            {durableLabEnabled&&scope&&canField&&!logoutPending&&<DurableQueueLabPanel
              key={scope.userId+":"+scope.organizationId+":"+scope.teamId} organizationId={scope.organizationId}
              actorUserId={scope.userId} teamId={scope.teamId} authorized={durableLabAuthorized}
              canOperate={durableLabCanOperate} online={online} enabled={controlsEnabled}
              candidates={durableCandidates} runCommand={command}
              onAccessDenied={cause=>{if(isAccessRevoked(cause)&&durableLabAuthorized())revokeLocalAccess("A central rejeitou a sessão da fila. Faça login novamente.");}}/>}
          </section>
          <section className="panel" hidden={fieldScreen!=="notes"}>
            <h2>Anotações da ocorrência</h2>
            {selected&&["aceita","em_atendimento","pausada"].includes(selected.incident.status)?<>
              <p className="hint">{selected.incident.code} · Rascunho local, enviado somente ao confirmar uma transição no atendimento.</p>
                <label className="note-label">Registro da ocorrência<textarea value={note} disabled={!draftKey||working} onChange={e=>setDraft(draftKey?{key:draftKey,text:e.target.value}:null)} maxLength={1000} placeholder="Descreva o que foi realizado, o resultado do atendimento e qualquer pendência." aria-describedby="note-feedback" aria-invalid={note.length>0&&note.trim().length<3} rows={5}/></label><p id="note-feedback" className="hint" aria-live="polite">{note.length}/1000 caracteres. {note.trim().length<3?"Informe pelo menos 3 caracteres úteis.":"Anotação pronta para confirmar no atendimento."}</p>
              <button type="button" className="primary" style={{minHeight:48}} onClick={()=>navigateField("attendance")}>Voltar ao atendimento</button>
            </>:<p className="empty">Selecione uma ocorrência em atendimento para registrar uma anotação.</p>}
          </section>
          <section className="panel" hidden={fieldScreen!=="history"}>
            <h2>Histórico de ocorrências</h2>
            <p className="hint">Somente ocorrências concluídas ou canceladas no conjunto autorizado atualmente carregado. Não representa o histórico completo da central.</p>
            <div className="assignment-filters"><label>Buscar no histórico<input type="search" value={historyQuery} maxLength={MAX_ASSIGNMENT_QUERY_CHARS} onChange={e=>setHistoryQuery(e.target.value)} placeholder="Código ou endereço"/></label><label>Situação<select value={historyStatus} onChange={e=>setHistoryStatus(e.target.value as typeof historyStatus)}><option value="all">Todas</option><option value="concluida">Concluídas</option><option value="cancelada">Canceladas</option></select></label></div>
            {(()=>{const matches=historyMatches;return <><p className="hint" role="status">{matches.length} registro(s) encontrado(s).</p><div className="field-history-list">{matches.map(({incident})=><article className="field-history-card" key={incident.id}><strong>{incident.code} · {incident.category}</strong><span className="incident-category">{incident.address}</span><span className="status-chip" data-status={incident.status}>{statusLabels[incident.status]}</span></article>)}</div>{!matches.length&&<p className="empty">Nenhum registro finalizado corresponde à consulta.</p>}</>;})()}
          </section>
          <section className="panel" hidden={fieldScreen!=="gps"}>
            <div className="section-head"><h2>Localização da equipe</h2><span className="pill">GPS</span></div>
            <p className="hint">O GPS é compartilhado somente quando houver exatamente uma ocorrência ativa, após seu comando. O mapa da central marca posições desatualizadas.</p>
            <label className="toggle"><input type="checkbox" checked={sharing&&controlsEnabled} disabled={!controlsEnabled||active.length!==1} onChange={e=>{if(!e.target.checked)location.discardPending();setSharing(e.target.checked);}}/>Compartilhar localização enquanto o aplicativo estiver ativo</label>
            {location.pendingRecovery&&<div className="location-message">
              <p role="status">Há um envio GPS sem confirmação, válido por até 30 segundos. Valide a central e reative o compartilhamento antes de tentar novamente.</p>
              <div className="button-grid" role="group" aria-label="Recuperação do envio GPS">
                <button className="primary" type="button" disabled={!canSendGPS||!location.watchReady} onClick={location.retryPending}>Confirmar nova tentativa</button>
                <button className="secondary" type="button" onClick={location.discardPending}>Descartar</button>
              </div>
            </div>}
            {fieldScreen==="gps"&&<><Suspense fallback={<p role="status">Carregando indicadores GPS…</p>}><GpsPrecisionMonitor active={canSendGPS} accuracyMeters={location.accuracyMeters}
              measuredAt={location.measuredAt} now={clock}/></Suspense>
            <Suspense fallback={<p role="status">Carregando…</p>}><GpsQualityAssistant active={canSendGPS} history={location.qualityHistory} now={clock}/></Suspense></>}
            <p className={"location-message "+(location.status==="error"?"error":"")} role="status">{sharing?location.message||"Aguardando posição...":"Compartilhamento desativado."}</p>
            <p className="hint">Segundo plano com tela bloqueada requer serviço nativo homologado, permissões e notificação persistente. Não está ativo na versão atual.</p>
          </section>
          <section className="panel" hidden={fieldScreen!=="settings"}>
            <div className="section-head"><h2>Persistência opcional</h2><span className="pill">15 min</span></div>
            <p className="hint">Salva só código, categoria e estado; nunca coordenadas, descrição, endereço, credenciais ou anexos. Não autoriza operação sem rede.</p>
            <label className="toggle"><input type="checkbox" checked={persistOnDevice} onChange={e=>togglePersistence(e.target.checked)}/>Manter resumo após fechar a aba</label>
            <div className="button-grid"><button className="secondary" disabled={!controlsEnabled} type="button" onClick={saveSummary}>Salvar resumo</button><button className="secondary" type="button" onClick={openSummary}>Ver resumo</button></div>
            {copyMessage&&<p className="hint" role="status">{copyMessage}</p>}
            {savedRows&&<div className="snapshot">{savedRows.map(x=><p key={x.id}>{x.code} · {x.category} · {statusLabels[x.status as IncidentStatus]}</p>)}{savedRows.length===0&&<p>Resumo vazio.</p>}</div>}
          </section>
        </div>
      </div>}
    </main>
    <footer className="footer">AXE Despacho Mobile · API autenticada · Sem acesso direto ao banco de dados</footer>
  </div>;
}
