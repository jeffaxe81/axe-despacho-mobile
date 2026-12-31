import { mobileCopy } from "../lib/mobileLocale";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useEffect, useState } from "react";
import { gpsLabDisplayLabels, gpsLabDisplayState } from "../lib/gpsLabStatus";
const copy = mobileCopy.androidGps;

type LabStatus = {
  running:boolean;
  lastFixAt:number;
  uploadsEnabled:boolean;
  powerSaving?:boolean;
  stopReason?:string;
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
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const android=Capacitor.getPlatform()==="android";
  useEffect(()=>{
    if(!android)return;
    let disposed=false;
    const read=()=>{
      void Lab.status().then(result=>{if(!disposed)setStatus(result);})
        .catch(()=>{if(!disposed)setMessage("Laboratório GPS indisponível neste APK.");});
    };
    read();
    const interval=window.setInterval(read,5000);
    return()=>{disposed=true;window.clearInterval(interval);};
  },[android]);
  if(!android)return null;
  const fixState=gpsLabDisplayState(status.running,status.lastFixAt,Date.now());

  const reason=status.running?"":({
    permission:"Permissão de localização indisponível. Autorize o acesso e reinicie o teste.",
    provider:"Localização indisponível. Ligue a localização e reinicie o teste.",
    interrupted:"Teste interrompido. Inicie novamente quando desejar.",
    unavailable:"O Android interrompeu o serviço. Confira as configurações e reinicie o teste."
  } as Record<string,string>)[status.stopReason??""];
  const refresh=async()=>setStatus(await Lab.status());
  const start=async()=>{
    if(busy)return;
    const confirmed=window.confirm(
      "Iniciar o teste local de GPS? O Android exibirá uma notificação enquanto o serviço estiver ativo. " +
      "Nenhuma coordenada será enviada à central nem armazenada.");
    if(!confirmed)return;
    setBusy(true);setMessage("");
    try {
      const permissions=await Geolocation.requestPermissions();
      if(permissions.location!=="granted"&&permissions.coarseLocation!=="granted"){
        throw new Error("Autorize a localização durante o uso do aplicativo para iniciar o teste.");
      }
      await Lab.start();
      await refresh();
      setMessage("");
    } catch(e) {
      setMessage(e instanceof Error?e.message:"Não foi possível iniciar o teste de GPS.");
    } finally {setBusy(false);}
  };
  const stop=async()=>{
    if(busy)return;
    setBusy(true);setMessage("");
    try {
      await Lab.stop();
      await refresh();
      setMessage("");
    } catch(e){
      setMessage(e instanceof Error?e.message:"Não foi possível encerrar o teste.");
    } finally {setBusy(false);}
  };

  return <section className="panel login-panel" aria-label={copy.gpsAndroidDeLaboratorio}>
    <div className="section-head"><h2>{copy.gpsAndroidLaboratorio}</h2><span className="pill">{copy.somenteTeste}</span></div>
    <p className="hint">{copy.permiteTestarARecepcaoDe}</p>
    <p className="detail" role="status">
      <strong>{copy.servico}</strong> {status.running?"ativo, com notificação do Android":"desligado"}
    </p>
    <p className="detail" role="status">
      <strong>{copy.qualidadeDaCaptura}</strong> {gpsLabDisplayLabels[fixState]}.
      {fixState==="stale"?" Uma captura antiga não deve ser apresentada como posição atual.":""}
    </p>
    <p className="detail">
      <strong>{copy.ultimaCapturaValida}</strong>{" "}
      {status.running && status.lastFixAt>0 && Number.isFinite(status.lastFixAt) && status.lastFixAt<=Date.now()
        ?new Date(status.lastFixAt).toLocaleTimeString("pt-BR"):"nenhuma posição recente confirmada"}
    </p>
    <p className="detail"><strong>{copy.envioACentral}</strong>{copy.desabilitado}</p>
    <div className="button-grid">
      <button className="primary" type="button" onClick={()=>void start()}
        disabled={busy||status.running}>{copy.iniciarTesteGps}</button>
      <button className="secondary" type="button" onClick={()=>void stop()}
        disabled={busy||!status.running}>{copy.encerrarTesteGps}</button>
    </div>
    {status.running&&<p className="hint">{status.powerSaving
      ?"Economia de bateria ativa. Intervalo mínimo solicitado de 45 segundos."
      :"Intervalos mínimos solicitados de 15 segundos para GPS e 20 segundos para rede."}</p>}
    {(reason||message)&&<p className="notice" role="status">{reason||message}</p>}
    <p className="hint">{copy.oRastreamentoOperacionalPermaneceBloqueado}</p>
  </section>;
}
