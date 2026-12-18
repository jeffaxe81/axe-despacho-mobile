import {Capacitor,registerPlugin} from "@capacitor/core";
import {Geolocation} from "@capacitor/geolocation";
import {useCallback,useEffect,useRef,useState} from "react";
import {validateCandidateFieldSnapshot} from "../lib/candidateFieldSnapshot";
import {statusLabels,type Incident} from "../lib/contracts";
import type {TeamSnapshot} from "../lib/teamSnapshot";
import {FIELD_REFRESH_INTERVAL_MS,isFieldSnapshotFresh} from "../lib/clientFreshness";
import {trustedNativeScope,nativeScopeKey,sameNativeScope,confirmedNativeGpsAck,type NativeFieldScope} from "../lib/nativeFieldScope";

type Action="accept"|"decline"|"start"|"pause"|"resume"|"close";
type Command={incidentId:number;revision:number;action:Action;note:string;expectedScope:string};
type Operation=Command|{kind:"gps";expectedScope:string};
const Bridge=registerPlugin<{
  status():Promise<unknown>;
  refresh(input:{expectedScope:string}):Promise<unknown>;
  command(input:Command):Promise<unknown>;
  shareGps(input:{expectedScope:string}):Promise<unknown>;
}>("AxeNativeField");
const labels:Record<Action,string>={accept:"Aceitar",decline:"Recusar",start:"Iniciar",pause:"Pausar",resume:"Retomar",close:"Concluir"};
function actions(incident:Incident):Action[]{
  switch(incident.status){
    case "despachada":return ["accept","decline"];
    case "aceita":return ["start"];
    case "em_atendimento":return ["pause","close"];
    case "pausada":return ["resume"];
    default:return [];
  }
}
const usable=()=>navigator.onLine&&document.visibilityState==="visible";
export function AndroidNativeOperations(){
  const android=Capacitor.getPlatform()==="android";
  const [scope,setScope]=useState<NativeFieldScope|null>(null);
  const [snapshot,setSnapshot]=useState<TeamSnapshot|null>(null);
  const [selected,setSelected]=useState<number|null>(null);
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [verified,setVerified]=useState<number|null>(null);
  const [,setClock]=useState(Date.now);
  const epoch=useRef(0),lock=useRef(false),mounted=useRef(false),pendingRefresh=useRef(false);
  const verifiedScope=useRef<NativeFieldScope|null>(null),permissionPending=useRef(false);
  const invalidate=useCallback(()=>{
    epoch.current++;verifiedScope.current=null;setScope(null);setSnapshot(null);
    setVerified(null);setSelected(null);setNote("");
  },[]);
  const read=useCallback(async(operation?:Operation):Promise<void>=>{
    if(!android||!mounted.current||!usable()||lock.current)return;
    const ticket=epoch.current;
    const current=()=>mounted.current&&ticket===epoch.current&&usable();
    // Invalidate displayed data while the new identity and snapshot are verified.
    lock.current=true;setBusy(true);setVerified(null);setMessage("");
    try{
      const before=trustedNativeScope(await Bridge.status(),Date.now());
      if(!current())return;
      if(before===null){invalidate();return;}
      const expectedScope=nativeScopeKey(before);
      if(operation&&(operation.expectedScope!==expectedScope||
        !sameNativeScope(verifiedScope.current,before)||
        ("action" in operation&&operation.action==="close"&&!before.canClose)))throw Error("Escopo alterado.");
      if(!sameNativeScope(verifiedScope.current,before)){
        verifiedScope.current=null;setScope(null);setSnapshot(null);setSelected(null);setNote("");
      }
      if(!current())return;
      const gps=operation!==undefined&&"kind" in operation;
      let raw:unknown;
      if(gps){
        const ack=await Bridge.shareGps({expectedScope});
        if(!current())return;
        if(!confirmedNativeGpsAck(ack))throw Error("GPS não confirmado.");
        raw=await Bridge.refresh({expectedScope});
      }else raw=operation&&"action" in operation?await Bridge.command(operation):await Bridge.refresh({expectedScope});
      if(!current())return;
      const after=trustedNativeScope(await Bridge.status(),Date.now());
      if(!current())return;
      if(!sameNativeScope(before,after)||after===null)throw Error("Escopo alterado.");
      const confirmed=validateCandidateFieldSnapshot(raw,after.teamId);
      verifiedScope.current=after;setScope(after);setSnapshot(confirmed);setVerified(Date.now());setNote("");
      if(gps)setMessage("Posição confirmada pela Central.");
    }catch{
      if(current()){
        invalidate();
        setMessage("Operação não confirmada. Atualize as ocorrências; não repita automaticamente.");
      }
    }finally{
      lock.current=false;
      if(mounted.current){
        setBusy(false);
        // A reconnect during a request needs a new read once its lock is freed.
        // Never queue or replay a mutation, even when its result was ambiguous.
        const refresh=pendingRefresh.current;pendingRefresh.current=false;
        if(refresh&&usable())void read();
      }
    }
  },[android,invalidate]);
  useEffect(()=>{
    if(!android)return;
    mounted.current=true;
    const requestRefresh=()=>{if(usable()){if(lock.current)pendingRefresh.current=true;else void read();}};
    const change=()=>{pendingRefresh.current=false;invalidate();requestRefresh();};
    requestRefresh();
    window.addEventListener("online",change);window.addEventListener("offline",change);
    document.addEventListener("visibilitychange",change);
    const timer=window.setInterval(()=>{setClock(Date.now());if(usable()&&!lock.current)void read();},FIELD_REFRESH_INTERVAL_MS);
    const clock=window.setInterval(()=>setClock(Date.now()),1000);
    return()=>{mounted.current=false;pendingRefresh.current=false;epoch.current++;verifiedScope.current=null;
      window.removeEventListener("online",change);window.removeEventListener("offline",change);
      document.removeEventListener("visibilitychange",change);window.clearInterval(timer);window.clearInterval(clock);};
  },[android,invalidate,read]);
  if(!android)return null;
  const now=Date.now();
  const visibleSnapshot=scope!==null&&scope.expiresAtMs>now&&usable()&&isFieldSnapshotFresh(verified,now)?snapshot:null;
  const incident=visibleSnapshot?.rows.find(row=>row.incident.id===selected)?.incident??visibleSnapshot?.rows[0]?.incident;
  const enabled=scope!==null&&!busy&&visibleSnapshot!==null&&visibleSnapshot.activeCount<=1;
  async function requestGps(){
    if(!enabled||!scope||permissionPending.current||lock.current)return;
    if(!window.confirm("Enviar uma única posição GPS precisa à Central para a equipe autenticada?"))return;
    permissionPending.current=true;
    const ticket=epoch.current;
    try{
      const permission=await Geolocation.checkPermissions();
      if(permission.location!=="granted"){
        await Geolocation.requestPermissions();
        // A permission dialogue can suspend the Activity. Never transmit as a
        // side effect of granting permission: require a new explicit request.
        if(mounted.current)setMessage("Após autorizar localização precisa, atualize as ocorrências e solicite novo envio.");
        return;
      }
      if(!mounted.current||ticket!==epoch.current||!usable()||lock.current||
        scope.expiresAtMs<=Date.now()||!isFieldSnapshotFresh(verified,Date.now())||
        !sameNativeScope(verifiedScope.current,scope))return;
      void read({kind:"gps",expectedScope:nativeScopeKey(scope)});
    }catch{
      if(mounted.current)setMessage("Permissão de localização precisa não confirmada.");
    }finally{permissionPending.current=false;}
  }
  return <section className="panel" aria-label="Operações nativas Android">
    <h2>Integração operacional Android</h2>
    <button className="secondary" type="button" disabled={busy||!usable()} onClick={()=>void read()}>Atualizar ocorrências</button>
    {!visibleSnapshot?<p className="notice warning" role="status">{busy?"Validando sessão e ocorrências...":"Operação bloqueada ou sem validação recente. Atualize a sessão e as permissões da Central."}</p>:<>
      <p>{visibleSnapshot.total} ocorrência(s) confirmada(s)</p>
      <button className="secondary" type="button" disabled={!enabled} onClick={()=>void requestGps()}>Enviar posição GPS atual</button>
      <p className="hint">Captura única, com sua confirmação. Sem envio em segundo plano.</p>
      {visibleSnapshot.rows.map(({incident:i})=><button type="button" className="incident-card" key={i.id} disabled={busy} onClick={()=>{setSelected(i.id);setNote("");}}>{i.code} · {statusLabels[i.status]}</button>)}
      {incident&&<><h3>{incident.code} · {incident.category}</h3><p>{incident.address}</p><p>{incident.description}</p>
        <label>Registro<textarea value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/></label>
        <div className="button-grid">{actions(incident).filter(action=>action!=="close"||scope?.canClose===true).map(action=><button key={action} type="button" className="secondary"
          disabled={!enabled||!incident.statusRevision||(!["accept","decline"].includes(action)&&note.trim().length<3)}
          onClick={()=>{
            if(!enabled||!scope||!incident.statusRevision)return;
            if((action==="decline"||action==="close")&&!window.confirm("Confirma a operação?"))return;
            const now=Date.now();
            if(!usable()||lock.current||scope.expiresAtMs<=now||!isFieldSnapshotFresh(verified,now)||
              !sameNativeScope(verifiedScope.current,scope))return;
            void read({incidentId:incident.id,revision:incident.statusRevision,action,note:note.trim(),expectedScope:nativeScopeKey(scope)});
          }}>{labels[action]}</button>)}</div>
      </>}
    </>}
    {message&&<p role="status" className="notice">{message}</p>}
  </section>;
}
