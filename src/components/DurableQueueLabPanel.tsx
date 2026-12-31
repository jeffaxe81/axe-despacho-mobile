import { mobileCopy } from "../lib/mobileLocale";
import {useEffect,useRef,useState} from "react";
import type {DurableMobileQueue} from "../lib/durableMobileQueue";
import {openDurableMobileQueueLab} from "../lib/durableMobileQueueLab";
import type {DurableMobileDescriptor} from "../lib/durableTransitionContract";
import {statusLabels} from "../lib/contracts";
const copy = mobileCopy.queueLab;

type Draft=Omit<DurableMobileDescriptor,"commandId">;
type Props={
  organizationId:number; actorUserId:number; teamId:number;
  authorized:()=>boolean; canOperate:()=>boolean; online:boolean; enabled:boolean;
  candidates:Draft[];
  runCommand:(fn:()=>Promise<unknown>,action:string)=>Promise<void>;
  onAccessDenied:(cause:unknown)=>void;
};

/** Explicit lab-only UI. Opening, staging and transmitting are distinct actions.
 * Never automatically send or restore a pending command on reconnection.
 */
export function DurableQueueLabPanel({organizationId,actorUserId,teamId,authorized,canOperate,online,enabled,candidates,runCommand,onAccessDenied}:Props){
  const [queue,setQueue]=useState<DurableMobileQueue|null>(null);
  const [items,setItems]=useState<Awaited<ReturnType<DurableMobileQueue["list"]>>>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const running=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const live=()=>mounted.current&&authorized();
  async function refresh(q:DurableMobileQueue){
    const list=await q.list();if(live())setItems(list);
  }
  async function perform(work:()=>Promise<void>){
    if(running.current||!live())return;
    running.current=true;setBusy(true);setMessage("");
    try{await work();}
    catch(cause){
      onAccessDenied(cause);
      if(live())setMessage("Pendência não confirmada. Verifique a sessão, a rede e a validade da fila.");
    }
    finally{running.current=false;if(live())setBusy(false);}
  }
  async function open(){
    if(!canOperate())return;
    await perform(async()=>{
      const q=await openDurableMobileQueueLab(organizationId,live,{actorUserId,teamId});
      if(!live())return;
      await refresh(q);if(live())setQueue(q);
    });
  }
  async function stage(draft:Draft){
    if(!queue||!canOperate())return;
    await perform(async()=>{
      await queue.enqueue(draft);await refresh(queue);
      if(live())setMessage("Pendência guardada; nenhum comando enviado.");
    });
  }
  async function transmit(id:string){
    if(!queue||!canOperate()||!window.confirm("Confirma o envio manual desta pendência de laboratório?"))return;
    await perform(async()=>{
      await runCommand(async()=>{
        try{
          await queue.send(id,true);if(live())setMessage("Recibo confirmado pela central.");
        }catch(cause){
          if(live())setMessage("Resultado não confirmado. O UUID original será mantido enquanto válido.");
          throw cause;
        }finally{if(live()){try{await refresh(queue);}catch{/* session or storage changed */}}}
      },"f284");
    });
  }
  async function discard(id:string){
    if(!queue||!window.confirm("Remover somente a cópia local? Um envio anterior pode ter sido registrado na central."))return;
    await perform(async()=>{await queue.discard(id);await refresh(queue);});
  }
  if(!authorized())return null;
  return <section className="panel" aria-label={copy.filaOfflineDeLaboratorio}>
    <h3>{copy.filaOfflineLaboratorio}</h3>
    <p className="hint">{copy.ate10TransicoesPor15}</p>
    {!queue&&<button type="button" className="secondary" disabled={busy||!enabled} onClick={()=>void open()}>{copy.abrirFilaDeLaboratorio}</button>}
    {queue&&<>
      <div className="button-grid">
        {candidates.map(draft=><button key={draft.nextStatus} type="button" className="secondary" disabled={busy||!enabled} onClick={()=>void stage(draft)}>{copy.guardar}{statusLabels[draft.nextStatus]}</button>)}
      </div>
      {!online&&<p role="status">{copy.semRedeAsPendenciasGuardadas}</p>}
      {items.length===0?<p className="hint">{copy.nenhumaPendenciaGuardada}</p>:<ul>
        {items.map(item=><li key={item.command.commandId}>
          <p>{copy.ocorrencia}{item.command.incidentId} · {statusLabels[item.command.nextStatus]} · {item.attempt==="sent-unknown"?"Resultado não confirmado":"Aguardando envio"}</p>
          <div className="button-grid">
            <button type="button" className="primary" disabled={busy||!enabled} onClick={()=>void transmit(item.command.commandId)}>{copy.confirmarEnvio}</button>
            <button type="button" className="secondary" disabled={busy} onClick={()=>void discard(item.command.commandId)}>{copy.removerCopiaLocal}</button>
          </div>
        </li>)}
      </ul>}
      <button type="button" className="secondary" disabled={busy} onClick={()=>void perform(()=>refresh(queue))}>{copy.atualizarFilaLocal}</button>
    </>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
