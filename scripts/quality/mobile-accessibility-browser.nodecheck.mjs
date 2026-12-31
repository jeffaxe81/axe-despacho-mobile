// Render the actual built PWA in Chromium with a disposable, read-only RPC fixture.
// This validates a small #32 reflow/contrast/keyboard subset, not TalkBack or WCAG certification.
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

const dist=fileURLToPath(new URL("../../dist/",import.meta.url));
const executable=process.env.ACCESSIBILITY_TEST_CHROME||["google-chrome","chromium","chromium-browser"].find(
  x=>spawnSync(x,["--version"],{stdio:"ignore"}).status===0);
assert.ok(executable,"A real Chrome/Chromium executable is required");
const rows=[1,2].map(id=>({incident:{
  id,code:"OCO-"+String(id)+"-"+"CODIGO-DE-HOMOLOGACAO".repeat(3),
  category:"Categoria demonstrativa de ocorrência",description:"Registro sintético, sem dados reais.",
  address:"Endereço de laboratório",priority:"alta",assignedTeamId:1,statusRevision:1,
  status:id===1?"aceita":"em_atendimento"
}}));

// Fixed browser fixture, authored as JavaScript instead of a source string.
function markRemoteLogoutPending(){
  localStorage.setItem("dispatch.mobile.pendingLogout.v1","pending");
  window.dispatchEvent(new StorageEvent("storage",{key:"dispatch.mobile.pendingLogout.v1",newValue:"pending",storageArea:localStorage}));
  return true;
}
const pendingLogoutExpression="("+markRemoteLogoutPending.toString()+")()";

test("Mobile #32: actual PWA contrast, reflow and keyboard skip link", {timeout:120_000},async()=>{
  await readFile(join(dist,"index.html"));
  const profile=await mkdtemp(join(tmpdir(),"axe-mobile-a11y-"));
  let authenticated=false,denied=false,fieldPermissions=true,unexpectedWrites=0;
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,"http://127.0.0.1");
      if(url.pathname.startsWith("/api/trpc/")){
        if(req.method!=="GET"){unexpectedWrites++;res.writeHead(403).end();return;}
        const rpc=url.pathname.slice("/api/trpc/".length);
        let data;
        if(rpc==="auth.me")data=authenticated?{id:1,name:"AGENTE-DE-HOMOLOGACAO-".repeat(5),operationalRole:"agente",teamId:1,active:true}:null;
        else if(authenticated&&rpc==="tenant.selection")data={organizations:[{id:1,code:"LAB",name:"Organização fictícia"}],activeOrganizationId:1,requiresSelection:false};
        else if(authenticated&&rpc==="access.me")data={permissions:fieldPermissions?["occurrences.view","occurrences.transition","occurrences.close"]:[]};
        else if(authenticated&&rpc==="incidents.list"&&req.headers["x-organization-id"]==="1"){
          if(denied){res.writeHead(401,{"content-type":"application/json"});res.end(JSON.stringify({error:{json:{message:"Fixture session revoked",data:{code:"UNAUTHORIZED",httpStatus:401}}}}));return;}
          const input=JSON.parse(url.searchParams.get("input")||"{}").json;
          const selected=input?.status?rows.filter(row=>row.incident.status===input.status):rows;
          data={rows:selected,total:selected.length};
        }else{res.writeHead(403).end();return;}
        res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});
        res.end(JSON.stringify({result:{data:{json:data}}}));return;
      }
      const file=resolve(dist,"."+ (url.pathname==="/"?"/index.html":url.pathname));
      if(!file.startsWith(resolve(dist)+sep)){res.writeHead(403).end();return;}
      const type={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml",".webmanifest":"application/manifest+json"}[extname(file)]||"application/octet-stream";
      const contents=await readFile(file);
      res.writeHead(200,{"content-type":type,"cache-control":"no-store"});res.end(contents);
    }catch{if(!res.headersSent)res.writeHead(404);res.end();}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  const child=spawn(executable,["--headless","--no-sandbox","--disable-dev-shm-usage","--no-first-run",
    "--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
  const exited=once(child,"exit");
  let ws,send;
  const defects=[];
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
    let seq=0;const pending=new Map();
    ws.addEventListener("message",event=>{
      const msg=JSON.parse(event.data),callback=pending.get(msg.id);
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
      for(let i=0;i<150;i++){
        try{if(await evaluate(expression))return;}catch{/* navigation */}
        await delay(100);
      }
      assert.fail("PWA did not render expected fixture");
    };
    const viewport=async width=>{
      await send("Emulation.setDeviceMetricsOverride",{width,height:850,deviceScaleFactor:1,mobile:false});
      await waitFor("innerWidth==="+width);
      await delay(75);
    };
    const measure=async()=>evaluate("("+function(){
      const rgb=v=>(v.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
      const lum=v=>rgb(v).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4)
        .reduce((sum,x,i)=>sum+x*[0.2126,0.7152,0.0722][i],0);
      const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
      const items=[...document.querySelectorAll(".primary:enabled,.overview-label,.overview-item small")];
      const contrasts=items.map(e=>{
        const css=getComputedStyle(e);
        const bg=e.matches(".primary")?css.backgroundColor:getComputedStyle(e.closest(".overview-item")).backgroundColor;
        return {text:e.textContent,ratio:ratio(css.color,bg)};
      });
      const fields=[...document.querySelectorAll(".login-form input:enabled,.organization select:enabled,.note-label textarea:enabled,.assignment-filters input:enabled,.assignment-filters select:enabled")].map(e=>{
        const css=getComputedStyle(e);
        const surface=getComputedStyle(e.closest(".panel")).backgroundColor;
        return {field:e.id||e.type,inner:ratio(css.borderTopColor,css.backgroundColor),outer:ratio(css.borderTopColor,surface)};
      });
      const overflow=[...document.querySelectorAll(".overview-item small,.section-head .pill,.incident-heading strong")]
        .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>({text:e.textContent,width:e.clientWidth,scroll:e.scrollWidth}));
      const wide=[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>document.documentElement.clientWidth+1).slice(0,12)
        .map(e=>({tag:e.tagName,cls:e.className?.toString?.()||"",id:e.id||"",scroll:e.scrollWidth,client:e.clientWidth}));
      return {width:innerWidth,root:document.documentElement.scrollWidth,contrasts,fields,overflow,wide};
    }.toString()+")()");
    const check=(m,label)=>{
      if(m.root>m.width+1)defects.push(label+" horizontal overflow "+m.root+"/"+m.width+" "+JSON.stringify(m.wide));
      for(const e of m.overflow)defects.push(label+" clipped "+e.text);
      for(const e of m.contrasts)if(e.ratio<4.5)defects.push(label+" contrast "+e.text+" "+e.ratio.toFixed(2));
      for(const e of m.fields)if(e.inner<3||e.outer<3)defects.push(label+" field boundary "+e.field+" "+e.inner.toFixed(2)+"/"+e.outer.toFixed(2));
    };
    await send("Page.navigate",{url:origin+"/"});
    await waitFor("Boolean(document.querySelector('.login-form .primary:enabled') && document.querySelector('.overview-item small'))");
    await viewport(320);
    const login=await measure();
    assert.ok(login.contrasts.some(x=>x.text==="Entrar"),"Enabled login CTA absent");
    assert.ok(login.fields.some(x=>x.field==="text")&&login.fields.some(x=>x.field==="password"),"Enabled login fields absent");
    check(login,"login 320px");
    // Real keyboard input, not programmatic click or forced focus.
    for(const type of ["keyDown","keyUp"])await send("Input.dispatchKeyEvent",{type,key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    await waitFor("document.activeElement?.classList.contains('skip-link')");
    for(const type of ["keyDown","keyUp"])await send("Input.dispatchKeyEvent",{type,key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
    await waitFor("document.activeElement?.id==='main-content'");
    // The public help reset disables itself after clearing the current trail.
    // Keyboard/screen-reader activation must not leave focus on the disabled button.
    await waitFor("Boolean(document.querySelector('.help-summary'))");
    // Inspect the native disclosure's actual Chromium accessibility tree.
    const helpName=async()=>{
      const {root}=await send("DOM.getDocument");
      const {nodeId}=await send("DOM.querySelector",{nodeId:root.nodeId,selector:".help-summary"});
      const {node}=await send("DOM.describeNode",{nodeId});
      const {nodes}=await send("Accessibility.getPartialAXTree",{backendNodeId:node.backendNodeId,fetchRelatives:false});
      const summary=nodes.find(n=>n.backendDOMNodeId===node.backendNodeId);
      assert.ok(summary&&!summary.ignored,"Help summary must be exposed to accessibility APIs");
      return summary.name?.value??"";
    };
    assert.equal(await evaluate("!document.querySelector('.help-details').open"),true);
    assert.match(await helpName(),/Abrir ajuda/);
    assert.doesNotMatch(await helpName(),/Fechar ajuda/);
    // Fixture setup only: opening the native disclosure is not the reset behavior under test.
    await evaluate("document.querySelector('.help-details').open=true; true");
    await waitFor("document.querySelector('.help-details').open && Boolean(document.querySelector('.help-step input'))");
    assert.match(await helpName(),/Fechar ajuda/);
    assert.doesNotMatch(await helpName(),/Abrir ajuda/);
    console.log("AXD_MOBILE_A11Y_HELP_DISCLOSURE_NAME_PASS");
    assert.equal(await evaluate("document.querySelector('.help-step input').focus(); document.activeElement===document.querySelector('.help-step input')"),true);
    await send("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",windowsVirtualKeyCode:32,text:" ",unmodifiedText:" "});
    await send("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});
    await waitFor("document.querySelector('.help-step input').checked && !document.querySelector('.help-reset').disabled");
    const stepCount=await evaluate("document.querySelectorAll('.help-step input').length");
    for(let i=0;i<stepCount;i++)for(const type of ["keyDown","keyUp"])await send("Input.dispatchKeyEvent",{type,key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    assert.equal(await evaluate("document.activeElement.matches('.help-reset')"),true,"Keyboard must reach the help reset");
    await send("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",windowsVirtualKeyCode:32,text:" ",unmodifiedText:" "});
    await send("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});
    await waitFor("document.querySelector('.help-reset').disabled && !Array.from(document.querySelectorAll('.help-step input')).some(e=>e.checked)");
    assert.equal(await evaluate("document.activeElement===document.querySelector('.help-step input')"),true,"Resetting the help trail must restore focus to the first step");
    console.log("AXD_MOBILE_A11Y_HELP_RESET_FOCUS_PASS");
    authenticated=true;
    await send("Page.navigate",{url:origin+"/?fixture=field"});
    await waitFor("Boolean(document.querySelector('nav[data-field-navigation]'))");
    await waitFor("Boolean(document.querySelector('.field-intro button'))");
    await evaluate("document.querySelector('.field-intro button').click()");
    await waitFor("!document.querySelector('.field-intro')");
    assert.equal(await evaluate("localStorage.getItem('axe.field.intro.v1')"),"1","Onboarding preference must persist");
    await evaluate("Array.from(document.querySelectorAll('nav[data-field-navigation] button')).find(e=>e.textContent==='Histórico').click()");
    await waitFor("document.activeElement?.textContent==='Histórico'");
    assert.equal(await evaluate("Boolean(document.querySelector('.field-history-list'))"),true);
    await viewport(320);
    await evaluate("document.documentElement.style.fontSize='200%'; true");
    await delay(100);
    assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),true,"History must reflow with enlarged root font");
    await evaluate("document.documentElement.style.fontSize=''; true");
    console.log("AXD_MOBILE_M05_HISTORY_ONBOARDING_REFLOW_PASS");
    // GPS diagnostic modules must not be requested until the GPS view opens.
    const gpsResources="performance.getEntriesByType('resource').filter(e=>/GpsPrecisionMonitor|GpsQualityAssistant/i.test(e.name)).length";
    assert.equal(await evaluate(gpsResources),0,"GPS diagnostics must not load on history");
    await evaluate("Array.from(document.querySelectorAll('button')).find(e=>e.textContent==='Ver GPS e recuperação').click()");
    await waitFor("document.activeElement?.textContent==='Geolocalização'");
    await waitFor(gpsResources+">0");
    assert.equal(await evaluate("document.querySelector('.field-column input[type=checkbox]').disabled"),true,"GPS conflict guard must survive lazy loading");
    const gpsLoaded=await evaluate(gpsResources);
    await evaluate("Array.from(document.querySelectorAll('nav[data-field-navigation] button')).find(e=>e.textContent==='Histórico').click()");
    await waitFor("document.activeElement?.textContent==='Histórico'");
    await evaluate("Array.from(document.querySelectorAll('button')).find(e=>e.textContent==='Ver GPS e recuperação').click()");
    await waitFor("document.activeElement?.textContent==='Geolocalização'");
    assert.equal(await evaluate(gpsResources),gpsLoaded,"Reopening GPS must reuse loaded modules");
    console.log("AXD_MOBILE_M051_GPS_DEFERRED_LOAD_PASS");

    await evaluate("Array.from(document.querySelectorAll('nav[data-field-navigation] button')).find(e=>e.textContent==='Despachos').click()");
    await waitFor("document.querySelectorAll('.assignment-list .incident-card').length===2 && Array.from(document.querySelectorAll('.notice.danger')).some(e=>e.textContent.includes('Conflito'))");
    assert.equal(await evaluate("document.activeElement?.textContent==='Despachos' && document.activeElement?.tagName==='H2'"),true,"Navigation must focus the new screen heading");
    // Clearing a filter removes the reset control. Real keyboard activation
    // must return focus to the still-visible search input, not the page body.
    assert.equal(await evaluate("document.querySelector('#assignment-search').focus(); document.activeElement.id==='assignment-search'"),true);
    await send("Input.insertText",{text:"OCO-1"});
    await waitFor("document.querySelectorAll('.assignment-list .incident-card').length===1 && Boolean(document.querySelector('.filter-reset'))");
    for(let i=0;i<2;i++)for(const type of ["keyDown","keyUp"])await send("Input.dispatchKeyEvent",{type,key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    assert.equal(await evaluate("document.activeElement.matches('.filter-reset')"),true,"Keyboard must reach the filter reset button");
    await send("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",windowsVirtualKeyCode:32,text:" ",unmodifiedText:" "});
    await send("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});
    await waitFor("document.querySelectorAll('.assignment-list .incident-card').length===2 && !document.querySelector('.filter-reset')");
    await delay(100);
    assert.deepEqual(await evaluate("({tag:document.activeElement.tagName,id:document.activeElement.id})"),{tag:"INPUT",id:"assignment-search"},"Clearing filters must restore keyboard focus to the search input");
    console.log("AXD_MOBILE_A11Y_FILTER_RESET_FOCUS_PASS");
    for(const width of [290,320,360,390,430]){
      await viewport(width);
      const m=await measure();
      assert.equal(m.width,width);
      assert.ok(m.contrasts.length>=8,"Operational summary not rendered");
      assert.ok(["organization","assignment-search","assignment-view"].every(id=>m.fields.some(x=>x.field===id)),"Enabled organization and filter fields absent");
      check(m,"field "+width+"px");
      const safe=await evaluate("document.querySelector('.field-column input[type=checkbox]').disabled && document.querySelectorAll('.incident-card[aria-pressed=true]').length===1");
      assert.equal(safe,true,"Fixture conflict must keep GPS disabled and selection exposed");
      console.log("AXD_A11Y_FIELD_REFLOW",JSON.stringify(m));
    }
    // A background revalidation denies the current authorization while the agent is focused inside the protected view.
    assert.equal(await evaluate("document.querySelector('.assignment-list .incident-card').focus(); document.activeElement.classList.contains('incident-card')"),true);
    denied=true;
    await evaluate("document.querySelector('#assignment-search').closest('section').querySelector('.section-head button').click()");
    await waitFor("Boolean(document.querySelector('.login-form') && !document.querySelector('nav[data-field-navigation]'))");
    await waitFor("document.activeElement?.matches('.login-panel h2')");
    const focus=await evaluate("({tag:document.activeElement.tagName,text:document.activeElement.tagName==='H2'?document.activeElement.textContent:'',login:Boolean(document.activeElement.closest('.login-panel'))})");
    assert.deepEqual(focus,{tag:"H2",text:"Entrar na central",login:true},"Session revocation must restore focus to the login heading");
    assert.equal(await evaluate("getComputedStyle(document.activeElement).outlineStyle === 'solid' && parseFloat(getComputedStyle(document.activeElement).outlineWidth) >= 3"),true,"Recovery heading must expose the restored focus visually");
    // The focused public help remains available even when authorization is revoked.
    denied=false;
    await send("Page.navigate",{url:origin+"/?fixture=help-focus"});
    await waitFor("Boolean(document.querySelector('nav[data-field-navigation]'))");
    await evaluate("Array.from(document.querySelectorAll('nav[data-field-navigation] button')).find(e=>e.textContent==='Ajuda').click()");
    await waitFor("document.querySelectorAll('.assignment-list .incident-card').length===2 && Boolean(document.querySelector('.help-summary'))");
    assert.equal(await evaluate("document.querySelector('.help-summary').focus(); document.activeElement.matches('.help-summary')"),true);
    denied=true;
    await evaluate("document.querySelector('#assignment-search').closest('section').querySelector('.section-head button').click()");
    await waitFor("Boolean(document.querySelector('.login-form') && !document.querySelector('nav[data-field-navigation]'))");
    assert.equal(await evaluate("document.activeElement.matches('.help-summary')"),true,"Revocation must preserve focus in the public help");
    console.log("AXD_MOBILE_A11Y_SESSION_REVOCATION_FOCUS_PASS");
    // Cross-tab logout must preserve focus in public controls while still
    // removing protected organization/operations and displaying the fence.
    denied=false;
    fieldPermissions=false;
    for(const [label,selector] of [["help",".help-summary"],["skip",".skip-link"]]){
      await send("Page.navigate",{url:origin+"/?fixture=cross-tab-"+label});
      await waitFor("Boolean(document.querySelector('#organization') && document.querySelector('.help-summary'))");
      assert.equal(await evaluate("document.querySelector("+JSON.stringify(selector)+").focus(); document.activeElement.matches("+JSON.stringify(selector)+")"),true);
      await evaluate(pendingLogoutExpression);
      await waitFor("document.querySelector('.login-panel h2')?.textContent==='Saída remota pendente' && !document.querySelector('#organization')");
      assert.equal(await evaluate("document.activeElement.matches("+JSON.stringify(selector)+")"),true,"Cross-tab revocation must preserve public "+label+" focus");
      await evaluate('localStorage.removeItem("dispatch.mobile.pendingLogout.v1"); true');
    }
    console.log("AXD_MOBILE_A11Y_CROSS_TAB_PUBLIC_FOCUS_PASS");
    // An authenticated account without field permission still has a protected
    // organization selector and sign-out action. Revocation in another tab
    // must not strand keyboard focus when no .field-grid was rendered.
    denied=false;
    fieldPermissions=false;
    await send("Page.navigate",{url:origin+"/?fixture=restricted-account-focus"});
    await waitFor("Boolean(document.querySelector('#organization') && !document.querySelector('nav[data-field-navigation]'))");
    assert.equal(await evaluate("document.querySelector('#organization').focus(); document.activeElement.id==='organization'"),true);
    await evaluate(pendingLogoutExpression);
    await waitFor("document.querySelector('.login-panel h2')?.textContent==='Saída remota pendente' && !document.querySelector('#organization')");
    await delay(150);
    const restrictedFocus=await evaluate("({tag:document.activeElement.tagName,text:document.activeElement.matches('.login-panel h2')?document.activeElement.textContent:''})");
    assert.deepEqual(restrictedFocus,{tag:"H2",text:"Saída remota pendente"},"Restricted account revocation must restore focus to the pending sign-out heading");
    console.log("AXD_MOBILE_A11Y_RESTRICTED_ACCOUNT_REVOCATION_FOCUS_PASS");
    assert.equal(unexpectedWrites,0,"Read-only accessibility fixture attempted a mutation");
    assert.deepEqual(defects,[],"Contrast/reflow regressions");
    console.log("AXD_MOBILE_A11Y_CONTRAST_REFLOW_KEYBOARD_PASS");
  }finally{
    try{if(send)await send("Browser.close");else child.kill("SIGKILL");}catch{child.kill("SIGKILL");}
    await exited.catch(()=>{});
    ws?.close();
    await new Promise(resolve=>server.close(resolve));
    await rm(profile,{recursive:true,force:true});
  }
});
