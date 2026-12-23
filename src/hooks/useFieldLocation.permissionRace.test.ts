import {afterEach,beforeEach,describe,it,vi} from "vitest";
import assert from "node:assert/strict";
import {SessionEpoch} from "../lib/sessionEpoch";
import {useFieldLocation} from "./useFieldLocation";

const doubles=vi.hoisted(()=>{
  const d={
    values:[] as unknown[],
    refs:[] as {current:unknown}[],
    callbacks:[] as ((position:unknown,error?:unknown)=>void)[],
    attempts:[] as {reject:(error:unknown)=>void;resolve:(value:unknown)=>void}[],
    stateIndex:0,refIndex:0,now:1_000_000,elapsed:0,rejectWatch:false,
    effectCleanup:undefined as (()=>void)|undefined,
    layoutCleanup:undefined as (()=>void)|undefined,
    layoutIndex:0,layouts:[] as {deps:readonly unknown[];cleanup?:()=>void}[],
  };
  class ApiError extends Error {
    constructor(message:string,public readonly code:string){super(message);}
  }
  return {
    d,ApiError,
    react:{
      useState<T>(initial:T){
        const i=d.stateIndex++;
        if(!(i in d.values))d.values[i]=initial;
        return [d.values[i],(value:T|((previous:T)=>T))=>{
          d.values[i]=typeof value==="function"?(value as (old:T)=>T)(d.values[i] as T):value;
        }];
      },
      useRef<T>(initial:T){
        const i=d.refIndex++;
        return d.refs[i]??(d.refs[i]={current:initial});
      },
      useEffect(callback:()=>void|(()=>void)){
        d.effectCleanup?.();
        d.effectCleanup=callback()||undefined;
      },
      useLayoutEffect(callback:()=>void|(()=>void),deps:readonly unknown[]){
        const i=d.layoutIndex++;
        const previous=d.layouts[i];
        if(previous&&deps.length===previous.deps.length&&deps.every((value,j)=>Object.is(value,previous.deps[j])))return;
        previous?.cleanup?.();
        d.layouts[i]={deps,cleanup:callback()||undefined};
        d.layoutCleanup=()=>{for(const layout of d.layouts)layout.cleanup?.();d.layouts=[];};
      },
    },
    geolocation:{
      watchPosition(_options:unknown,callback:(position:unknown,error?:unknown)=>void){
        d.callbacks.push(callback);
        if(d.rejectWatch){d.rejectWatch=false;return Promise.reject(new Error("watch startup failed"));}
        return Promise.resolve("watch-"+d.callbacks.length);
      },
      clearWatch:()=>Promise.resolve(),
    },
    api:{
      recordPosition(){
        return new Promise<unknown>((resolve,reject)=>d.attempts.push({resolve,reject}));
      },
    },
  };
});
vi.mock("react",()=>doubles.react);
vi.mock("@capacitor/geolocation",()=>({Geolocation:doubles.geolocation}));
vi.mock("../lib/api",()=>({api:doubles.api,ApiError:doubles.ApiError}));
vi.mock("../lib/gpsSequence",async(original)=>({...await original<typeof import("../lib/gpsSequence")>(),
  reserveGpsSequence:()=>Promise.resolve({sequence:17,deviceId:"synthetic_gps_device_01"})}));

// This harness runs the real hook's effects/callbacks against deterministic
// in-memory hook state, a fake watcher and a deferred HTTP response. It is not
// a device or a React renderer test; the real recovery buffer is not mocked.
const d=doubles.d;
const originalClock=Date.now;
let session:SessionEpoch;
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const render=async()=>{
  d.stateIndex=0;d.refIndex=0;d.layoutIndex=0;
  const result=useFieldLocation({enabled:true,teamId:9,organizationId:7,incidentId:11,sessionEpoch:session});
  await flush();
  return result;
};
const emit=(position:unknown,error?:unknown)=>d.callbacks.at(-1)!(position,error);
const fix=async()=>{emit({coords:{latitude:0,longitude:0,accuracy:10},timestamp:d.now});await flush();};
const deny=(code:number|string)=>emit(null,{code,message:"Permission denied"});
const reject=async(code:string)=>{d.attempts.at(-1)!.reject(new doubles.ApiError("Ambiguous HTTP",code));await flush();};
// The seventh useState slot is the hook's returned pendingRecovery flag.
const pending=()=>d.values[6]===true;
beforeEach(()=>{
  d.values=[];d.refs=[];d.callbacks=[];d.attempts=[];d.effectCleanup=undefined;d.layoutCleanup=undefined;d.layouts=[];
  vi.stubGlobal("navigator",{onLine:true});
  d.now=1_000_000;d.elapsed=0;d.rejectWatch=false;
  vi.spyOn(globalThis.performance,"now").mockImplementation(()=>d.elapsed);
  Date.now=()=>d.now;
  session=new SessionEpoch();session.grant(session.beginAuthentication());
});
afterEach(()=>{
  d.layoutCleanup?.();d.effectCleanup?.();Date.now=originalClock;vi.restoreAllMocks();vi.unstubAllGlobals();
});

describe("GPS watcher failure invalidates ambiguous recovery without revoking session",()=>{
  it("fences a NETWORK_ERROR that arrives after web permission denial",async()=>{
    await render();await fix();assert.equal(d.attempts.length,1);
    deny(1);await reject("NETWORK_ERROR");
    assert.equal(pending(),false);
    assert.equal(session.isOperational(session.snapshot()),true);
  });
  it("fences a TIMEOUT that arrives after plugin permission denial",async()=>{
    await render();await fix();
    deny("OS-PLUG-GLOC-0003");await reject("TIMEOUT");
    assert.equal(pending(),false);
  });
  it("drops an already retained capture if a restarted watcher loses web permission",async()=>{
    await render();await fix();await reject("NETWORK_ERROR");assert.equal(pending(),true);
    await render();deny(1);
    assert.equal(pending(),false);
  });
  it("drops an already retained capture if a restarted watcher loses plugin permission",async()=>{
    await render();await fix();await reject("TIMEOUT");assert.equal(pending(),true);
    await render();deny("OS-PLUG-GLOC-0003");
    assert.equal(pending(),false);
  });
  it("drops an already retained capture when a restarted watcher cannot start",async()=>{
    await render();await fix();await reject("NETWORK_ERROR");assert.equal(pending(),true);
    d.rejectWatch=true;await render();
    assert.equal(pending(),false);
  });
  it("never restores the old ticket after permission denial and same-scope restart",async()=>{
    await render();await fix();deny(1);
    await render();await reject("NETWORK_ERROR");
    assert.equal(pending(),false);
  });
  it("preserves ordinary transport recovery when no watcher failure occurs",async()=>{
    await render();await fix();await reject("NETWORK_ERROR");
    assert.equal(pending(),true);
  });
  it("preserves ordinary timeout recovery when no watcher failure occurs",async()=>{
    await render();await fix();await reject("TIMEOUT");
    assert.equal(pending(),true);
  });
  it("does not discard a pending capture for a transient position-unavailable callback",async()=>{
    await render();await fix();await reject("NETWORK_ERROR");
    await render();deny(2);
    assert.equal(pending(),true);
  });
  it("allows a NEW fresh capture and recovery after permission is restored",async()=>{
    await render();await fix();deny(1);await reject("NETWORK_ERROR");
    assert.equal(pending(),false);
    d.now+=20_001;d.elapsed+=20_001;await render();await fix();
    assert.equal(d.attempts.length,2);
    await reject("TIMEOUT");
    assert.equal(pending(),true);
  });
});
