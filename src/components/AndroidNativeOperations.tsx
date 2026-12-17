import {Capacitor,registerPlugin} from "@capacitor/core";
import {useCallback,useEffect,useRef,useState} from "react";
import {validateCandidateFieldSnapshot} from "../lib/candidateFieldSnapshot";
import {statusLabels,type Incident} from "../lib/contracts";
import type {TeamSnapshot} from "../lib/teamSnapshot";
import {isFieldSnapshotFresh} from "../lib/clientFreshness";

type Action="accept"|"decline"|"start"|"pause"|"resume"|"close";
const Bridge=registerPlugin<{
  status():Promise<{ready:boolean}>;
  refresh():Promise<unknown>;
  command(input:{incidentId:number;revision:number;action:Action;note:string}):Promise<unknown>;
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
function validate(raw:unknown):TeamSnapshot{
  // Candidate only. The backend supplies the scoped rows; a separate reviewed
  // native identity/permission contract is required before either gate opens.
  const first=(raw as {rows?:{incident?:{assignedTeamId?:number}}[]}|null)?.rows?.[0];
  return validateCandidateFieldSnapshot(raw,first?.incident?.assignedTeamId??1);
}
export function AndroidNativeOperations(){
  const android=Capacitor.getPlatform()==="android";
  const [ready,setReady]=useState(false);
  const [snapshot,setSnapshot]=useState<TeamSnapshot|null>(null);
  const [selected,setSelected]=useState<number|null>(null);
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [verified,setVerified]=useState<number|null>(null);
  const [clock,setClock]=useState(Date.now);
  const epoch=useRef(0),lock=useRef(false);
  const usable=()=>navigator.onLine&&document.visibilityState==="visible";
  const invalidate=useCallback(()=>{epoch.current++;setSnapshot(null);setVerified(null);setSelected(null);setNote("");},[]);
  const read=useCallback(async(command?:{incidentId:number;revision:number;action:Action;note:string})=>{
    if(!android||!usable()||lock.current)return;
    const ticket=epoch.current;
    lock.current=true;setBusy(true);setVerified(null);setMessage("");
    try{
      const state=await Bridge.status();
      if(ticket!==epoch.current)return;
      setReady(state.ready===true);
      if(state.ready!==true){setSnapshot(null);return;}
      if(!usable())return;
      const raw=command?await Bridge.command(command):await Bridge.refresh();
      if(ticket!==epoch.current||!usable())return;
      setSnapshot(validate(raw));setVerified(Date.now());setNote("");
    }catch{
      if(ticket===epoch.current){setSnapshot(null);setMessage("Operação não confirmada. Atualize as ocorrências; não repita automaticamente.");}
    }finally{lock.current=false;setBusy(false);}
  },[android]);
  useEffect(()=>{
    if(!android)return;
    const change=()=>{invalidate();if(usable())void read();};
    void read();
    window.addEventListener("online",change);window.addEventListener("offline",change);
    document.addEventListener("visibilitychange",change);
    const timer=window.setInterval(()=>{setClock(Date.now());if(usable())void read();},15000);
    return()=>{epoch.current++;window.removeEventListener("online",change);window.removeEventListener("offline",change);
      document.removeEventListener("visibilitychange",change);window.clearInterval(timer);};
  },[android,invalidate,read]);
  if(!android)return null;
  const incident=snapshot?.rows.find(row=>row.incident.id===selected)?.incident??snapshot?.rows[0]?.incident;
  const enabled=ready&&!busy&&usable()&&isFieldSnapshotFresh(verified,clock)&&snapshot!==null&&snapshot.activeCount<=1;
  return <section className="panel" aria-label="Operações nativas Android">
    <h2>Integração operacional Android</h2>
    {!ready?<p className="notice warning" role="status">Operação bloqueada até aprovação da autenticação e das permissões da Central.</p>:<>
      <button className="secondary" type="button" disabled={busy||!usable()} onClick={()=>void read()}>Atualizar ocorrências</button>
      <p>{snapshot?.total??0} ocorrência(s) confirmada(s)</p>
      {snapshot?.rows.map(({incident:i})=><button type="button" className="incident-card" key={i.id} disabled={busy} onClick={()=>{setSelected(i.id);setNote("");}}>{i.code} · {statusLabels[i.status]}</button>)}
      {incident&&<><h3>{incident.code} · {incident.category}</h3><p>{incident.address}</p><p>{incident.description}</p>
        <label>Registro<textarea value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/></label>
        <div className="button-grid">{actions(incident).map(action=><button key={action} type="button" className="secondary"
          disabled={!enabled||!incident.statusRevision||(!["accept","decline"].includes(action)&&note.trim().length<3)}
          onClick={()=>{if(!enabled||!incident.statusRevision||!isFieldSnapshotFresh(verified,Date.now()))return;
            if((action==="decline"||action==="close")&&!window.confirm("Confirma a operação?"))return;
            void read({incidentId:incident.id,revision:incident.statusRevision,action,note:note.trim()});}}>{labels[action]}</button>)}</div>
      </>}
    </>}
    {message&&<p role="status" className="notice">{message}</p>}
  </section>;
}
