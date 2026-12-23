import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const mock=vi.hoisted(()=>({
  refs:[] as {current:unknown}[], states:[] as unknown[],refIndex:0,stateIndex:0,
  cleanup:undefined as undefined|(()=>void),
  layoutCleanup:undefined as undefined|(()=>void),
  layoutIndex:0, layouts:[] as {deps:readonly unknown[];cleanup?:()=>void}[],
  watch:vi.fn(),clear:vi.fn(),record:vi.fn(),reserve:vi.fn(),
}));
vi.mock("react",()=>({
  useRef:(initial:unknown)=>{
    const index=mock.refIndex++;
    return mock.refs[index]??(mock.refs[index]={current:initial});
  },
  useState:(initial:unknown)=>{
    const index=mock.stateIndex++;
    if(!(index in mock.states))mock.states[index]=initial;
    return [mock.states[index],(value:unknown)=>{mock.states[index]=typeof value==="function"?(value as (old:unknown)=>unknown)(mock.states[index]):value;}];
  },
  useLayoutEffect:(run:()=>undefined|void|(()=>void),deps:readonly unknown[])=>{
    const i=mock.layoutIndex++;
    const previous=mock.layouts[i];
    if(previous&&deps.length===previous.deps.length&&deps.every((value,j)=>Object.is(value,previous.deps[j])))return;
    previous?.cleanup?.();
    mock.layouts[i]={deps,cleanup:run()||undefined};
    mock.layoutCleanup=()=>{for(const layout of mock.layouts)layout.cleanup?.();mock.layouts=[];};
  },
  useEffect:(run:()=>undefined|void|(()=>void))=>{mock.cleanup?.();mock.cleanup=run()||undefined;},
}));
vi.mock("@capacitor/geolocation",()=>({Geolocation:{watchPosition:mock.watch,clearWatch:mock.clear}}));
vi.mock("../lib/api",async(original)=>({...await original<typeof import("../lib/api")>(),api:{recordPosition:mock.record}}));
vi.mock("../lib/gpsSequence",async(original)=>({...await original<typeof import("../lib/gpsSequence")>(),reserveGpsSequence:mock.reserve}));
import {ApiError} from "../lib/api";
import {SessionEpoch} from "../lib/sessionEpoch";
import {useFieldLocation} from "./useFieldLocation";

describe("GPS recovery only after fresh consent in the same work scope",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();mock.refs=[];mock.states=[];mock.cleanup=undefined;mock.layoutCleanup=undefined;mock.layouts=[];
    vi.stubGlobal("navigator",{onLine:true});
    mock.watch.mockResolvedValue("watch");mock.clear.mockResolvedValue(undefined);
    mock.reserve.mockResolvedValue({sequence:17,deviceId:"synthetic_gps_device_01"});
  });
  afterEach(()=>{mock.layoutCleanup?.();mock.cleanup?.();mock.cleanup=undefined;mock.layoutCleanup=undefined;vi.unstubAllGlobals();});
  const render=(epoch:SessionEpoch,enabled:boolean,incidentId:number)=>{
    mock.refIndex=0;mock.stateIndex=0;mock.layoutIndex=0;
    return useFieldLocation({enabled,teamId:9,organizationId:8,sessionEpoch:epoch,incidentId});
  };
  it("does not reopen recovery after a stalled Central request and frozen wall clock",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let elapsed=0;
    const clock=vi.spyOn(Date,"now").mockReturnValue(1_000_000);
    try{
      vi.stubGlobal("performance",{now:()=>elapsed});
      let reject!:(cause:unknown)=>void;
      mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
      render(epoch,true,11);
      await Promise.resolve();
      mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
      await Promise.resolve();
      expect(mock.record).toHaveBeenCalledTimes(1);
      elapsed=20_000;
      reject(new ApiError("Timeout","TIMEOUT"));
      await new Promise<void>(resolve=>setImmediate(resolve));
      expect(render(epoch,false,11).pendingRecovery).toBe(true);
      elapsed=30_000;
      const online=render(epoch,true,11);
      await Promise.resolve();
      online.retryPending();
      expect(mock.record).toHaveBeenCalledTimes(1);
      expect(render(epoch,true,11).pendingRecovery).toBe(false);
    }finally{clock.mockRestore();}
  });
  it("holds an ambiguous capture across loss of connectivity; retries exact UUID/payload only once",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let reject!:(cause:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;})).mockResolvedValueOnce({success:true});
    render(epoch,true,11);
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await Promise.resolve();
    expect(mock.record).toHaveBeenCalledTimes(1);
    const args=mock.record.mock.calls[0];
    expect(args[2].captureId).toMatch(/^[0-9a-f-]{36}$/);
    expect(args[2]).toMatchObject({sequence:17,deviceId:"synthetic_gps_device_01"});
    epoch.invalidateSnapshot();render(epoch,false,11);
    reject(new ApiError("Network lost","NETWORK_ERROR"));
    await vi.waitFor(()=>expect(render(epoch,false,11).pendingRecovery).toBe(true));
    render(epoch,false,11).retryPending();
    expect(mock.record).toHaveBeenCalledTimes(1);
    epoch.invalidateSnapshot();
    const online=render(epoch,true,11);
    expect(online.pendingRecovery).toBe(true);
    expect(mock.record).toHaveBeenCalledTimes(1);
    // Re-enabling sharing is insufficient until watchPosition resolves.
    online.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(1);
    await new Promise<void>(resolve=>setImmediate(resolve));
    // The physical network disappears before React processes the offline
    // event. The explicit retry must not consume the exact pending UUID.
    vi.stubGlobal("navigator",{onLine:false});
    online.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(1);
    vi.stubGlobal("navigator",{onLine:true});
    online.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(2);
    expect(mock.record.mock.calls[1]).toEqual(args);
    expect(mock.reserve).toHaveBeenCalledTimes(1);
    online.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(2);
    await Promise.resolve();
  });
  it("holds the transmission gate until the reservation commits and sends only once",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let commit!:(value:{sequence:number;deviceId:string})=>void;
    mock.reserve.mockReturnValueOnce(new Promise(resolve=>{commit=resolve;}));
    mock.record.mockResolvedValue({success:true});
    render(epoch,true,11);await Promise.resolve();
    const sample={timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}};
    mock.watch.mock.calls[0][1](sample);
    mock.watch.mock.calls[0][1](sample);
    expect(mock.reserve).toHaveBeenCalledTimes(1);
    expect(mock.record).not.toHaveBeenCalled();
    commit({sequence:21,deviceId:"synthetic_gps_device_01"});
    await Promise.resolve();
    expect(mock.record).toHaveBeenCalledTimes(1);
    expect(mock.record.mock.calls[0][2]).toMatchObject({sequence:21,deviceId:"synthetic_gps_device_01"});
  });
  it("does not dispatch a reserved number after authorization is revoked",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let commit!:(value:{sequence:number;deviceId:string})=>void;
    mock.reserve.mockReturnValueOnce(new Promise(resolve=>{commit=resolve;}));
    render(epoch,true,11);await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:0,longitude:0,accuracy:10}});
    epoch.revoke();
    commit({sequence:22,deviceId:"synthetic_gps_device_01"});
    await Promise.resolve();
    expect(mock.record).not.toHaveBeenCalled();
  });
  it.each(["registered","delayed registration"])("fails closed on a failed durable reservation (%s)",async registration=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let resolveWatcher!:(id:string)=>void;
    if(registration==="delayed registration"){
      mock.watch.mockReturnValueOnce(new Promise<string>(resolve=>{resolveWatcher=resolve;}));
    }
    mock.reserve.mockRejectedValueOnce(new Error("Storage unavailable"));
    render(epoch,true,11);
    if(registration==="registered"){
      await vi.waitFor(()=>expect(mock.states[1]).toBe(true));
    }
    const callback=mock.watch.mock.calls[0][1];
    const sample=()=>({timestamp:Date.now(),coords:{latitude:0,longitude:0,accuracy:10}});
    callback(sample());
    // Observe the actual terminal storage error instead of assuming a single
    // microtask also settled the asynchronous Capacitor watcher registration.
    await vi.waitFor(()=>{
      expect(mock.states[0]).toBe("error");
      expect(mock.states[1]).toBe(false);
      expect(mock.states[2]).toBe("Sequência GPS persistente indisponível. Nenhuma posição enviada.");
    });
    expect(mock.record).not.toHaveBeenCalled();
    if(registration==="delayed registration"){
      expect(mock.clear).not.toHaveBeenCalled();
      resolveWatcher("watch");
    }
    await vi.waitFor(()=>expect(mock.clear).toHaveBeenCalledWith({id:"watch"}));
    expect(mock.clear).toHaveBeenCalledTimes(1);
    // A provider callback still racing with clearWatch cannot reopen GPS.
    callback(sample());
    await new Promise<void>(resolve=>setImmediate(resolve));
    expect(mock.reserve).toHaveBeenCalledTimes(1);
    expect(mock.record).not.toHaveBeenCalled();
  });
  it("never sends a fresh capture while offline or without a secure UUID",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    mock.record.mockResolvedValue({success:true});
    render(epoch,true,11);await Promise.resolve();
    const sample=()=>({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    vi.stubGlobal("navigator",{onLine:false});
    mock.watch.mock.calls[0][1](sample());
    expect(mock.record).not.toHaveBeenCalled();
    vi.stubGlobal("navigator",{onLine:true});
    vi.stubGlobal("crypto",{});
    mock.watch.mock.calls[0][1](sample());
    expect(mock.record).not.toHaveBeenCalled();
  });
  it("does not transmit malformed capture UUIDs",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    mock.record.mockResolvedValue({success:true});
    render(epoch,true,11);await Promise.resolve();
    vi.stubGlobal("navigator",{onLine:true});
    vi.stubGlobal("crypto",{randomUUID:()=>"b65f1ca9-b22c-4fac-94b9-73291cee8ba1\n"});
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await Promise.resolve();
    expect(mock.record).not.toHaveBeenCalled();
  });
  it("discards a late ambiguous response when the field screen unmounts",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let reject!:(cause:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    const original=render(epoch,true,11);await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await Promise.resolve();
    expect(mock.record).toHaveBeenCalledTimes(1);
    // Layout cleanup precedes watcher cleanup on unmount.
    mock.layoutCleanup?.();mock.layoutCleanup=undefined;
    reject(new ApiError("Network lost","TIMEOUT"));
    await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(mock.states).not.toContain(true);
    original.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(1);
    mock.cleanup?.();mock.cleanup=undefined;
  });
  it("clears an already pending GPS capture immediately on screen unmount",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    mock.record.mockRejectedValueOnce(new ApiError("Network lost","TIMEOUT"));
    const original=render(epoch,true,11);await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await Promise.resolve();
    await vi.waitFor(()=>expect(render(epoch,false,11).pendingRecovery).toBe(true));
    mock.layoutCleanup?.();mock.layoutCleanup=undefined;
    expect(mock.states).not.toContain(true);
    original.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(1);
  });
  it("never offers a late capture to a different occurrence, even after returning to the original",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    let reject!:(cause:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    render(epoch,true,11);await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await Promise.resolve();
    epoch.invalidateSnapshot();render(epoch,false,12);render(epoch,false,11);
    reject(new ApiError("Network lost","TIMEOUT"));
    await Promise.resolve();await Promise.resolve();await Promise.resolve();
    const online=render(epoch,true,11);
    expect(online.pendingRecovery).toBe(false);
    online.retryPending();
    expect(mock.record).toHaveBeenCalledTimes(1);
  });
});
