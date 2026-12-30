import {useEffect,useRef,useState} from "react";
import type {DurableMobileQueue} from "../lib/durableMobileQueue";
import {openDurableMobileQueueLab} from "../lib/durableMobileQueueLab";
import type {DurableMobileDescriptor} from "../lib/durableTransitionContract";
import {statusLabels} from "../lib/contracts";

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
  return <section className="panel" aria-label="Fila offline de laboratório">
    <h3>Fila offline — laboratório</h3>
    <p className="hint">Até 10 transições por 15 minutos. Abra a fila com a sessão validada; guarde uma ação antes da perda de rede. Após reconectar e atualizar, confirme cada envio. Nenhum envio automático.</p>
    {!queue&&<button type="button" className="secondary" disabled={busy||!enabled} onClick={()=>void open()}>Abrir fila de laboratório</button>}
    {queue&&<>
      <div className="button-grid">
        {candidates.map(draft=><button key={draft.nextStatus} type="button" className="secondary" disabled={busy||!enabled} onClick={()=>void stage(draft)}>Guardar: {statusLabels[draft.nextStatus]}</button>)}
      </div>
      {!online&&<p role="status">Sem rede. As pendências guardadas permanecem neste dispositivo.</p>}
      {items.length===0?<p className="hint">Nenhuma pendência guardada.</p>:<ul>
        {items.map(item=><li key={item.command.commandId}>
          <p>Ocorrência {item.command.incidentId} · {statusLabels[item.command.nextStatus]} · {item.attempt==="sent-unknown"?"Resultado não confirmado":"Aguardando envio"}</p>
          <div className="button-grid">
            <button type="button" className="primary" disabled={busy||!enabled} onClick={()=>void transmit(item.command.commandId)}>Confirmar envio</button>
            <button type="button" className="secondary" disabled={busy} onClick={()=>void discard(item.command.commandId)}>Remover cópia local</button>
          </div>
        </li>)}
      </ul>}
      <button type="button" className="secondary" disabled={busy} onClick={()=>void perform(()=>refresh(queue))}>Atualizar fila local</button>
    </>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
