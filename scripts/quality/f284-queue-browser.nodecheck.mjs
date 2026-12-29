// F284 real built PWA in Chromium; synthetic same-origin Central contract fixture.
// Deliberately NOT a claim of an integrated MySQL or physical Android test.
import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {once} from "node:events";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {join,resolve,sep,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {test} from "node:test";
import {setTimeout as delay} from "node:timers/promises";

const dist=fileURLToPath(new URL("../../dist-f284-lab/",import.meta.url));
const executable=process.env.ACCESSIBILITY_TEST_CHROME||["google-chrome","chromium","chromium-browser"].find(
  x=>spawnSync(x,["--version"],{stdio:"ignore"}).status===0);
assert.ok(executable,"A real Chrome/Chromium executable is required");
const key="dispatch.offline.agent.v1.durable-transitions";

test("F284: real PWA manual queue, network loss, missing receipt, restart and matching receipt", {timeout:120_000},async()=>{
  await readFile(join(dist,"index.html"));
  const profile=await mkdtemp(join(tmpdir(),"axe-f284-"));
  let status="aceita",revision=1,epoch="a".repeat(64),commits=0;
  const scope=()=>({actorUserId:1,organizationId:1,teamId:1,sessionEpoch:epoch});
  const writes=[],receipts=new Map(),unexpected=[];
  const row=()=>({incident:{id:42,code:"LAB-42",category:"Ocorrência sintética",description:"Teste de laboratório",address:"Laboratório",priority:"alta",assignedTeamId:1,statusRevision:revision,status}});
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,"http://127.0.0.1");
      if(url.pathname.startsWith("/api/trpc/")){
        const rpc=url.pathname.slice("/api/trpc/".length);
        let data;
        if(req.method==="POST"){
          if(rpc!=="incidents.transitionDurable"){unexpected.push(rpc);res.writeHead(403).end();return;}
          let body="";for await(const chunk of req)body+=chunk;
          const command=JSON.parse(body).json;
          writes.push(command);
          assert.equal(req.headers["x-organization-id"],"1");
          assert.equal(command.sessionEpoch,epoch);
          const old=receipts.get(command.commandId);
          if(old){assert.deepEqual(command,old.command);data={kind:"replay",ack:{...old.ack,replayed:true}};}
          else {
            assert.equal(command.incidentId,42);assert.equal(command.expectedAssignedTeamId,1);
            assert.equal(command.expectedStatus,status);assert.equal(command.expectedStatusRevision,revision);
            assert.equal(command.nextStatus,"em_atendimento");assert.equal(command.note,"Anotação sintética");
            status=command.nextStatus;revision++;commits++;
            const ack={id:42,status,statusRevision:revision,assignedTeamId:1,replayed:false};
            receipts.set(command.commandId,{command,ack});
            // The fixture returns a deterministic receipt-less response after the
            // synthetic commit. Actual transport loss is covered by R004/MySQL.
            data=null;
          }
        }else if(rpc==="auth.me")data={id:1,name:"Agente sintético",operationalRole:"agente",teamId:1,active:true};
        else if(rpc==="tenant.selection")data={organizations:[{id:1,code:"LAB",name:"Organização fictícia"}],activeOrganizationId:1,requiresSelection:false};
        else if(rpc==="access.me")data={permissions:["occurrences.view","occurrences.transition","occurrences.close"]};
        else if(rpc==="incidents.list"){
          assert.equal(req.headers["x-organization-id"],"1");
          const input=JSON.parse(url.searchParams.get("input")||"{}").json;
          const rows=!input?.status||input.status===status?[row()]:[];
          data={rows,total:rows.length};
        }else if(rpc==="incidents.durableQueueScope"){
          assert.equal(req.headers["x-organization-id"],"1");data=scope();
        }else{unexpected.push(rpc);res.writeHead(403).end();return;}
        res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});
        res.end(JSON.stringify({result:{data:{json:data}}}));return;
      }
      const file=resolve(dist,"."+ (url.pathname==="/"?"/index.html":url.pathname));
      if(!file.startsWith(resolve(dist)+sep)){res.writeHead(403).end();return;}
      const type={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml",".webmanifest":"application/manifest+json"}[extname(file)]||"application/octet-stream";
      const contents=await readFile(file);
      res.writeHead(200,{"content-type":type,"cache-control":"no-store"});res.end(contents);
    }catch(error){unexpected.push(String(error));if(!res.headersSent)res.writeHead(500);res.end();}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  const child=spawn(executable,["--headless","--no-sandbox","--disable-dev-shm-usage","--no-first-run",
    "--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
  const exited=once(child,"exit");
  let ws,send;
  try{
    for(let i=0;i<100;i++){
      try{
        const port=Number((await readFile(join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0]);
        const targets=await (await fetch("http://127.0.0.1:"+port+"/json/list",{signal:AbortSignal.timeout(500)})).json();
        const page=targets.find(t=>t.type==="page");
        if(page){ws=new WebSocket(page.webSocketDebuggerUrl);break;}
      }catch{/* startup */}
      await delay(100);
    }
    assert.ok(ws,"DevTools startup failed");
    await once(ws,"open",{signal:AbortSignal.timeout(5000)});
    let seq=0,dialogAccept=false,dialogCount=0;const pending=new Map();
    ws.addEventListener("message",event=>{
      const msg=JSON.parse(event.data),callback=pending.get(msg.id);
      if(msg.method==="Page.javascriptDialogOpening"){
        dialogCount++;
        ws.send(JSON.stringify({id:++seq,method:"Page.handleJavaScriptDialog",params:{accept:dialogAccept}}));
      }
      if(callback){pending.delete(msg.id);callback(msg);}
    });
    send=async(method,params={})=>{
      const id=++seq;
      const result=await Promise.race([
        new Promise(resolve=>{pending.set(id,resolve);ws.send(JSON.stringify({id,method,params}));}),
        delay(15000,undefined,{ref:false}).then(()=>{throw Error("CDP timeout "+method);})
      ]);
      assert.ok(!result.error,JSON.stringify(result.error));return result.result;
    };
    const evaluate=async expression=>{
      const x=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
      assert.ok(!x.exceptionDetails,x.exceptionDetails?.exception?.description||"Browser eval failed");
      return x.result.value;
    };
    const waitFor=async expression=>{
      for(let i=0;i<250;i++){
        try{if(await evaluate(expression))return;}catch{/* navigation */}
        await delay(100);
      }
      assert.fail("PWA did not satisfy condition: "+expression+"; fixture commits="+commits+" posts="+writes.length+"; "+JSON.stringify(await evaluate("({online:navigator.onLine,offlineBanner:!!document.querySelector('.net-offline')})").catch(()=>null)));
    };
    const button=text=>`Array.from(document.querySelectorAll('button')).find(e=>e.textContent===${JSON.stringify(text)} && !e.disabled && e.getClientRects().length && !e.closest('[hidden]'))`;
    const click=async text=>{await waitFor("Boolean("+button(text)+")");await evaluate(button(text)+".click()");};
    const pendingQueue=()=>evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(key)}))?.items ?? []`);
    const enter=async()=>{
      await click("Abrir atendimento");
      await click("Abrir fila de laboratório");
      await waitFor("Boolean(document.querySelector('[aria-label=\"Fila offline de laboratório\"]')?.textContent.includes('Atualizar fila local'))");
    };
    await send("Page.enable");
    await send("Page.navigate",{url:origin+"/"});await enter();
    await click("Editar anotação (0 caracteres)");
    await waitFor("Boolean(document.querySelector('textarea:not([disabled])'))");
    await evaluate("document.querySelector('textarea').focus()");
    await send("Input.insertText",{text:"Anotação sintética"});
    await click("Voltar ao atendimento");
    await click("Guardar: Em atendimento");
    await waitFor("Boolean("+button("Confirmar envio")+")");
    const queued=await pendingQueue();assert.equal(queued.length,1);const uuid=queued[0].command.commandId;
    assert.match(uuid,/^[a-f0-9-]{36}$/);assert.equal(writes.length,0);
    // Real browser network state and explicit user confirmation, never autosend.
    await send("Network.enable");
    await send("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await send("Network.overrideNetworkState",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await waitFor("navigator.onLine===false && Boolean(document.querySelector('.net-offline'))");
    assert.equal(await evaluate("Boolean("+button("Confirmar envio")+")"),false);
    assert.equal((await pendingQueue())[0].command.commandId,uuid);
    await send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await send("Network.overrideNetworkState",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await waitFor("navigator.onLine===true");
    await waitFor("Boolean("+button("Confirmar envio")+")");
    assert.equal(writes.length,0);
    // Resolve the real native browser confirmation dialog through DevTools.
    dialogAccept=false;await click("Confirmar envio");
    assert.equal(dialogCount,1);assert.equal(writes.length,0);
    dialogAccept=true;await click("Confirmar envio");
    assert.equal(dialogCount,2);
    await waitFor("document.body.textContent.includes('Resultado não confirmado')");
    assert.equal(commits,1);assert.equal(writes.length,1);
    assert.equal((await pendingQueue())[0].attempt,"sent-unknown");
    // Reload the actual PWA: server now reports a newer status, and the old UUID
    // may only be replayed through a manually requested receipt.
    await send("Page.navigate",{url:origin+"/?restart=1"});await enter();
    assert.equal((await pendingQueue())[0].command.commandId,uuid);
    assert.equal(writes.length,1);
    dialogAccept=true;await click("Confirmar envio");assert.equal(dialogCount,3);
    await waitFor("document.body.textContent.includes('Recibo confirmado pela central')");
    assert.equal((await pendingQueue()).length,0);
    assert.equal(commits,1);assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);
    assert.deepEqual(unexpected,[]);
    console.log("AXD_F284_PWA_LOOPBACK_MISSING_ACK_REPLAY_PASS");
  }finally{
    try{if(send)await send("Browser.close");else child.kill("SIGKILL");}catch{child.kill("SIGKILL");}
    await exited.catch(()=>{});
    ws?.close();
    await new Promise(resolve=>server.close(resolve));
    await rm(profile,{recursive:true,force:true});
  }
});
