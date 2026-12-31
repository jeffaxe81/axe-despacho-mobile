// Real browser storage proof; no IndexedDB mock, no position or credentials.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const source=stripTypeScriptTypes(await readFile(new URL("../../src/lib/gpsSequence.ts",import.meta.url),"utf8"));
const executable=process.env.GPS_TEST_CHROME||["google-chrome","chromium","chromium-browser"].find(
  binary=>spawnSync(binary,["--version"],{stdio:"ignore"}).status===0);
assert.ok(executable,"A real Chrome/Chromium executable is required.");

async function startBrowser(profile){
  // Disposable profile, loopback fixture only; no production session.
  const child=spawn(executable,["--headless","--no-sandbox","--disable-dev-shm-usage",
    "--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],
    {stdio:"ignore"});
  const end=once(child,"exit");
  let ws;
  try{
    let port;
    for(let i=0;i<100;i++){
      try{port=Number((await readFile(join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0]);}
      catch{/* wait for browser */}
      if(port){
        try{
          const targets=await (await fetch("http://127.0.0.1:"+port+"/json/list",{signal:AbortSignal.timeout(500)})).json();
          const target=targets.find(t=>t.type==="page");
          if(target){ws=new WebSocket(target.webSocketDebuggerUrl);break;}
        }catch{/* wait for DevTools */}
      }
      await delay(100);
    }
    assert.ok(ws,"Chrome DevTools startup failed");
    await once(ws,"open",{signal:AbortSignal.timeout(5_000)});
    let id=0;
    const pending=new Map();
    ws.addEventListener("message",event=>{
      const message=JSON.parse(event.data);
      const resolve=pending.get(message.id);
      if(resolve){pending.delete(message.id);resolve(message);}
    });
    const send=async(method,params={})=>{
      const request=++id;
      const result=await Promise.race([
        new Promise(resolve=>{pending.set(request,resolve);ws.send(JSON.stringify({id:request,method,params}));}),
        delay(15_000,undefined,{ref:false}).then(()=>{throw Error("CDP timeout: "+method);}),
      ]);
      assert.ok(!result.error,JSON.stringify(result.error));
      return result.result;
    };
    return {
      async navigate(url){
        await send("Page.navigate",{url});
        for(let i=0;i<100;i++){
          try{
            const r=await send("Runtime.evaluate",{expression:"location.href"});
            if(r.result.value===url)return;
          }catch{/* navigation replaced execution context */}
          await delay(50);
        }
        assert.fail("Could not navigate to the disposable loopback origin");
      },
      async evaluate(expression){
        const result=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
        assert.ok(!result.exceptionDetails,result.exceptionDetails?.exception?.description??"Browser evaluation failed");
        return result.result.value;
      },
      async close(){
        try{await send("Browser.close");}catch{/* browser may close before ACK */}
        await end;
      }
    };
  }catch(error){
    ws?.close();child.kill("SIGKILL");await end.catch(()=>{});throw error;
  }
}

test("GPS sequence metadata in real Chromium", {timeout:90_000},async t=>{
  const profile=await mkdtemp(join(tmpdir(),"axe-gps-seq-"));
  const server=createServer((req,res)=>{
    if(req.url==="/gpsSequence.js"){res.writeHead(200,{"content-type":"text/javascript"});res.end(source);}
    else{res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><title>Disposable GPS sequence fixture</title>");}
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port+"/";
  let browser;
  let deviceId;
  try{
    browser=await startBrowser(profile);await browser.navigate(origin);
    await t.test("64 concurrent reservations across window/iframe use a single device and unique sequences",async()=>{
      const result=await browser.evaluate("("+(async()=>{
        const iframe=document.createElement("iframe");
        const loaded=new Promise(resolve=>iframe.onload=resolve);
        iframe.src="/frame";document.body.append(iframe);await loaded;
        const first=await import("/gpsSequence.js");
        const second=await iframe.contentWindow.eval('import("/gpsSequence.js")');
        return await Promise.all(Array.from({length:64},(_,i)=>
          (i%2===0?first:second).reserveGpsSequence()));
      }).toString()+")()");
      assert.equal(new Set(result.map(r=>r.deviceId)).size,1);
      assert.deepEqual(result.map(r=>r.sequence).sort((a,b)=>a-b),Array.from({length:64},(_,i)=>i+1));
      deviceId=result[0].deviceId;
    });
    await t.test("closed browser and fresh process continue the durable counter",async()=>{
      await browser.close();browser=undefined;
      await rm(join(profile,"DevToolsActivePort"),{force:true});
      browser=await startBrowser(profile);await browser.navigate(origin);
      const result=await browser.evaluate('(async()=>{const m=await import("/gpsSequence.js");return await m.reserveGpsSequence()})()');
      assert.deepEqual(result,{deviceId,sequence:65});
    });
    await t.test("storage contains only logical device and counter; corruption and exhaustion fail closed",async()=>{
      const result=await browser.evaluate("("+(async()=>{
        const m=await import("/gpsSequence.js");
        const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open("axe-gps-sequence-v1",1);r.onsuccess=()=>resolve(r.result);r.onerror=reject;});
        const read=async()=>{const db=await open();try{return await new Promise((resolve,reject)=>{const r=db.transaction("metadata").objectStore("metadata").get("stream");r.onsuccess=()=>resolve(r.result);r.onerror=reject;});}finally{db.close();}};
        const write=async value=>{const db=await open();try{await new Promise((resolve,reject)=>{const tx=db.transaction("metadata","readwrite");tx.oncomplete=resolve;tx.onerror=reject;tx.objectStore("metadata").put(value,"stream");});}finally{db.close();}};
        const before=await read();
        const invalid={deviceId:before.deviceId,sequence:0};
        await write(invalid);
        let invalidRejected=false;try{await m.reserveGpsSequence();}catch{invalidRejected=true;}
        const afterInvalid=await read();
        const exhausted={deviceId:before.deviceId,sequence:m.GPS_MAX_SEQUENCE};
        await write(exhausted);
        let exhaustedRejected=false;try{await m.reserveGpsSequence();}catch{exhaustedRejected=true;}
        return {before,invalidRejected,afterInvalid,exhaustedRejected,afterExhausted:await read()};
      }).toString()+")()");
      assert.deepEqual(result.before,{deviceId,sequence:65});
      assert.equal(result.invalidRejected,true);
      assert.deepEqual(result.afterInvalid,{deviceId,sequence:0});
      assert.equal(result.exhaustedRejected,true);
      assert.deepEqual(result.afterExhausted,{deviceId,sequence:2147483647});
    });
    await t.test("unavailable database never returns a volatile sequence",async()=>{
      const result=await browser.evaluate("("+(async()=>{
        const m=await import("/gpsSequence.js");
        Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:undefined});
        try{await m.reserveGpsSequence();return false;}catch{return true;}
      }).toString()+")()");
      assert.equal(result,true);
    });
  }finally{
    if(browser)await browser.close();
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
    await rm(profile,{recursive:true,force:true});
  }
});
