import { Capacitor, registerPlugin } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useEffect, useRef, useState } from "react";
import { GpsLabStartTransition, gpsLabControls, gpsLabDisplayLabels, gpsLabDisplayState, type GpsLabReadState } from "../lib/gpsLabStatus";
import { GpsLabReadOrder, pollGpsLabStatus } from "../lib/gpsLabReadOrder";

type LabStatus = {
  running:boolean;
  lastFixAt:number;
  uploadsEnabled:boolean;
};
type LabPlugin = {
  start():Promise<{requested:boolean}>;
  stop():Promise<void>;
  status():Promise<LabStatus>;
};
const Lab = registerPlugin<LabPlugin>("AxeLocationLab");
const EMPTY:LabStatus = {running:false,lastFixAt:0,uploadsEnabled:false};

/**
 * Android debug-only. These local tests NEVER send a location to dispatch.
 * The production network-enabled service awaits native auth + user consent.
 */
export function AndroidGpsLab() {
  const [status,setStatus]=useState<LabStatus>(EMPTY);
  const [readState,setReadState]=useState<GpsLabReadState>("pending");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const android=Capacitor.getPlatform()==="android";
  const readOrder=useRef(new GpsLabReadOrder()).current;
  const startTransition=useRef(new GpsLabStartTransition()).current;
  useEffect(()=>{
    if(!android)return;
    const read=()=>{
      void pollGpsLabStatus(readOrder,()=>Lab.status(),observation=>{
        if(observation.kind==="available"){
          setStatus(observation.status);
          setReadState(startTransition.observe(observation.status.running,performance.now()));
        }else setReadState("unavailable");
      });
    };
    read();
    const interval=window.setInterval(read,5000);
    return()=>{readOrder.reset();startTransition.clear();window.clearInterval(interval);};
  },[android,readOrder,startTransition]);
  if(!android)return null;
  const fixState=gpsLabDisplayState(status.running,status.lastFixAt,Date.now());
  const controls=gpsLabControls(readState,status.running,busy);

  const refresh=async(ticket:number)=>{
    try {
      const result=await Lab.status();
      if(readOrder.currentAction(ticket)){
        setStatus(result);
        setReadState(startTransition.observe(result.running,performance.now()));
      }
    } catch(error) {
      if(readOrder.currentAction(ticket))setReadState("unavailable");
      throw error;
    }
  };
  const start=async()=>{
    if(!controls.canStart)return;
    const confirmed=window.confirm(
      "Iniciar o teste local de GPS? O Android exibirá uma notificação enquanto o serviço estiver ativo. " +
      "Nenhuma coordenada será enviada à central nem armazenada.");
    if(!confirmed)return;
    const ticket=readOrder.beginAction();
    if(ticket===null)return;
    setBusy(true);setMessage("");
    try {
      const permissions=await Geolocation.requestPermissions();
      if(permissions.location!=="granted"&&permissions.coarseLocation!=="granted"){
        throw new Error("Autorize a localização durante o uso do aplicativo para iniciar o teste.");
      }
      if(!readOrder.currentAction(ticket))return;
      setReadState("unavailable");
      const result=await Lab.start();
      if(!readOrder.currentAction(ticket))return;
      if(!result.requested)throw new Error("Início do serviço GPS não confirmado pelo Android.");
      startTransition.requested(performance.now());
      setReadState("pending");
      await refresh(ticket);
      if(readOrder.currentAction(ticket))setMessage("Início solicitado. Confira a notificação Android e o estado do serviço.");
    } catch(e) {
      if(readOrder.currentAction(ticket))setMessage(e instanceof Error?e.message:"Não foi possível iniciar o teste de GPS.");
    } finally {if(readOrder.finishAction(ticket))setBusy(false);}
  };
  const stop=async()=>{
    if(!controls.canStop)return;
    const ticket=readOrder.beginAction();
    if(ticket===null)return;
    setBusy(true);setMessage("");
    try {
      setReadState("unavailable");
      await Lab.stop();
      if(!readOrder.currentAction(ticket))return;
      startTransition.clear();
      await refresh(ticket);
      if(readOrder.currentAction(ticket))setMessage("Solicitação de encerramento enviada ao Android.");
    } catch(e){
      if(readOrder.currentAction(ticket))setMessage(e instanceof Error?e.message:"Não foi possível encerrar o teste.");
    } finally {if(readOrder.finishAction(ticket))setBusy(false);}
  };

  return <section className="panel login-panel" aria-label="GPS Android de laboratório">
    <div className="section-head"><h2>GPS Android · laboratório</h2><span className="pill">Somente teste</span></div>
    <p className="hint">
      Permite testar a recepção de localização com a tela bloqueada. O serviço mantém
      somente o horário da última posição válida em memória; não registra latitude,
      longitude, histórico, identificação ou credenciais e não transmite à central.
    </p>
    <p className="detail" role="status">
      <strong>Serviço:</strong> {readState==="pending"?"consultando":readState==="unavailable"?"não confirmado":status.running?"ativo, com notificação do Android":"desligado"}
    </p>
    <p className="detail" role="status">
      <strong>Qualidade da captura:</strong> {readState==="available"?gpsLabDisplayLabels[fixState]:"Não confirmada"}.
      {readState==="available"&&fixState==="stale"?" Uma captura antiga não deve ser apresentada como posição atual.":""}
    </p>
    <p className="detail">
      <strong>Última captura válida:</strong>{" "}
      {readState==="available" && status.running && status.lastFixAt>0 && Number.isFinite(status.lastFixAt) && status.lastFixAt<=Date.now()
        ?new Date(status.lastFixAt).toLocaleTimeString("pt-BR"):"nenhuma posição recente confirmada"}
    </p>
    <p className="detail"><strong>Envio à central:</strong> desabilitado</p>
    <div className="button-grid">
      <button className="primary" type="button" onClick={()=>void start()}
        disabled={!controls.canStart}>Iniciar teste GPS</button>
      <button className="secondary" type="button" onClick={()=>void stop()}
        disabled={!controls.canStop}>Encerrar teste GPS</button>
    </div>
    {readState==="unavailable"&&!busy&&<p className="notice" role="status">Não foi possível consultar o GPS de laboratório. Nova tentativa automática em breve.</p>}
    {message&&<p className="notice" role="status">{message}</p>}
    <p className="hint">
      O rastreamento operacional permanece bloqueado até autenticação nativa,
      autorização da equipe e integração segura à API. Se o aplicativo for encerrado,
      o serviço de teste deverá parar. Também é possível encerrá-lo pela notificação.
    </p>
  </section>;
}
