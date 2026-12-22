import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthLabStatusOrder } from "../lib/authLabStatusOrder";

export type NativeAuthLabStatus = {
  nativeLoginEnabled:boolean;
  authorizationEndpointEnabled:boolean;
  tokenExchangeEnabled:boolean;
  labOnly:boolean;
  hasPendingLabChallenge:boolean;
  hasEncryptedVaultData:boolean;
};
type LabChallenge = {
  mode:"offline-lab";
  codeChallengeMethod:"S256";
  codeChallenge:string;
  state:string;
  expiresAtMs:number;
  nativeLoginEnabled:false;
};
type NativeAuthLabPlugin = {
  status():Promise<NativeAuthLabStatus>;
  prepareLab():Promise<LabChallenge>;
  clearLab():Promise<{cleared:boolean;nativeLoginEnabled:boolean}>;
};
const Lab=registerPlugin<NativeAuthLabPlugin>("AxeNativeAuthLab");
const PREPARED="Desafio PKCE S256 gerado no Android. Apenas teste local; nenhum login ou envio à central.";

/**
 * Explicit offline demo only. Never uses the challenge/state for a login:
 * the backend OAuth endpoints and verified App Links do not exist yet.
 * The verifier never crosses the Java bridge into the WebView.
 */
export function AndroidAuthLab() {
  const [status,setStatus]=useState<NativeAuthLabStatus|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [foreground,setForeground]=useState(false);
  const android=Capacitor.getPlatform()==="android";
  const order=useRef(new AuthLabStatusOrder()).current;
  const mounted=useRef(false);
  const refresh=useCallback(async()=>{
    const ticket=order.beginRead();
    if(ticket===null)return;
    try{
      const current=await Lab.status();
      if(order.finishRead(ticket)){
        setStatus(current);
        if(!current.hasPendingLabChallenge)setMessage(previous=>previous===PREPARED?"":previous);
      }
    }catch{
      if(order.finishRead(ticket)){
        setStatus(null);
        setMessage("Laboratório de autenticação indisponível neste APK.");
      }
    }
  },[order]);
  useEffect(()=>{
    if(!android)return;
    let disposed=false;
    mounted.current=true;
    const apply=(active:boolean)=>{
      if(disposed)return;
      order.setActive(active);
      setForeground(active);
      if(active)void refresh();
      else {setStatus(null);setMessage("");}
    };
    const visibility=()=>apply(document.visibilityState!=="hidden");
    document.addEventListener("visibilitychange",visibility);
    let listener:{remove:()=>Promise<void>}|undefined;
    void App.addListener("appStateChange",({isActive})=>apply(isActive&&document.visibilityState!=="hidden"))
      .then(handle=>{if(disposed)void handle.remove().catch(()=>{});else listener=handle;})
      .catch(()=>{apply(false);});
    visibility();
    return()=>{
      disposed=true;mounted.current=false;order.setActive(false);
      document.removeEventListener("visibilitychange",visibility);
      if(listener)void listener.remove().catch(()=>{});
    };
  },[android,order,refresh]);
  // Native status erases expired PKCE; only poll while a challenge is pending.
  useEffect(()=>{
    if(!android||!foreground||!status?.hasPendingLabChallenge)return;
    const timer=window.setInterval(()=>void refresh(),5000);
    return()=>window.clearInterval(timer);
  },[android,foreground,status?.hasPendingLabChallenge,refresh]);
  if(!android)return null;

  async function runPrepare(){
    const ticket=order.beginCommand();
    if(ticket===null)return;
    setBusy(true);setStatus(null);setMessage("");
    try {
      const result=await Lab.prepareLab();
      if(!order.currentCommand(ticket))return;
      // Public PKCE challenge and state are not persisted or displayed.
      // The private verifier remains exclusively in Java process memory.
      const current=await Lab.status();
      if(!order.currentCommand(ticket))return;
      setStatus(current);
      setMessage(result.nativeLoginEnabled===false&&result.codeChallengeMethod==="S256"&&current.hasPendingLabChallenge
        ? PREPARED
        : "Desafio não confirmado. A autenticação permanece bloqueada.");
    }catch(error){
      if(order.currentCommand(ticket))setMessage(error instanceof Error?error.message:"Preparação nativa indisponível.");
    }finally{
      const completion=order.finishCommand(ticket);
      if(completion.released&&mounted.current){
        setBusy(false);
        if(completion.refresh)void refresh();
      }
    }
  }
  async function erase(){
    const ticket=order.beginCommand();
    if(ticket===null)return;
    setBusy(true);setStatus(null);setMessage("");
    try{
      await Lab.clearLab();
      if(!order.currentCommand(ticket))return;
      const current=await Lab.status();
      if(!order.currentCommand(ticket))return;
      setStatus(current);
      setMessage("Desafio de teste e cofre local apagados. Nenhuma sessão na central foi alterada.");
    }catch(error){
      if(order.currentCommand(ticket))setMessage(error instanceof Error?error.message:"Não foi possível limpar o laboratório.");
    }finally{
      const completion=order.finishCommand(ticket);
      if(completion.released&&mounted.current){
        setBusy(false);
        if(completion.refresh)void refresh();
      }
    }
  }
  return <section className="panel login-panel" aria-label="Autenticação Android laboratório">
    <div className="section-head">
      <h2>Autenticação Android · laboratório</h2>
      <span className="pill">Sem login</span>
    </div>
    <p className="hint">
      Exercício local da geração de PKCE S256 e da proteção de credenciais pelo
      Android Keystore. Não abre navegador, não conecta à central e não concede acesso operacional.
    </p>
    <p className="detail"><strong>Autenticação nativa:</strong> bloqueada</p>
    <p className="detail"><strong>Desafio PKCE local:</strong> {status===null?"não confirmado":status.hasPendingLabChallenge?"gerado em memória":"não preparado"}</p>
    <p className="detail"><strong>API de troca de token:</strong> desabilitada</p>
    <div className="button-grid">
      <button className="secondary" type="button" onClick={()=>void runPrepare()} disabled={busy||!foreground}>
        Gerar desafio PKCE de teste
      </button>
      <button className="secondary" type="button" onClick={()=>void erase()} disabled={busy||!foreground}>
        Limpar laboratório
      </button>
    </div>
    {message&&<p className="notice" role="status">{message}</p>}
    <p className="hint">
      A versão Android operacional depende de App Link verificado, endpoints autorizados,
      vínculo criptográfico de dispositivo, Keystore e homologação da central.
    </p>
  </section>;
}
