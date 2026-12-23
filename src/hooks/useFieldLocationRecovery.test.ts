import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {SessionEpoch} from "../lib/sessionEpoch";
import {useFieldLocation} from "./useFieldLocation";

// Recreate passive effects while retaining the screen's refs across reconnects.
const harness=vi.hoisted(()=>({
  refs:[] as {current:unknown}[], index:0,
  cleanup:undefined as undefined|(()=>void),
  unmount:undefined as undefined|(()=>void),
  layoutIndex:0,layouts:[] as {deps:readonly unknown[];cleanup?:()=>void}[],
  watch:vi.fn(), clear:vi.fn(), send:vi.fn(), failed:vi.fn(),
}));
vi.mock("react",()=>({
  useState:(initial:unknown)=>[initial,()=>{}],
  useRef:(current:unknown)=>harness.refs[harness.index++]??={current},
  useEffect:(start:()=>()=>void)=>{harness.cleanup=start();},
  useLayoutEffect:(start:()=>()=>void,deps:readonly unknown[])=>{
    const i=harness.layoutIndex++;
    const previous=harness.layouts[i];
    if(previous&&deps.length===previous.deps.length&&deps.every((value,j)=>Object.is(value,previous.deps[j])))return;
    previous?.cleanup?.();
    harness.layouts[i]={deps,cleanup:start()};
    harness.unmount=()=>{for(const layout of harness.layouts)layout.cleanup?.();harness.layouts=[];};
  },
}));
vi.mock("@capacitor/geolocation",()=>({Geolocation:{watchPosition:harness.watch,clearWatch:harness.clear}}));
vi.mock("../lib/api",()=>({
  api:{recordPosition:harness.send},
  ApiError:class extends Error {code="NETWORK_ERROR";},
}));
vi.mock("../lib/gpsSequence",async(original)=>({...await original<typeof import("../lib/gpsSequence")>(),
  reserveGpsSequence:()=>Promise.resolve({sequence:17,deviceId:"synthetic_gps_device_01"})}));
import {ApiError} from "../lib/api";

const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
let epoch:SessionEpoch;
function mount(){
  harness.cleanup?.();
  harness.index=0;harness.layoutIndex=0;
  return useFieldLocation({enabled:true,organizationId:3,teamId:2,incidentId:4,
    sessionEpoch:epoch,onWatchFailed:harness.failed});
}
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubGlobal("navigator",{onLine:true});
  epoch=new SessionEpoch();
  epoch.grant(epoch.beginAuthentication());
  harness.watch.mockResolvedValue("watch");
  harness.clear.mockResolvedValue(undefined);
  harness.send.mockResolvedValue(undefined);
});
afterEach(()=>{
  harness.unmount?.();harness.cleanup?.();
  harness.cleanup=harness.unmount=undefined;
  harness.refs.length=0;
  vi.unstubAllGlobals();
});

it("retains one ambiguous capture through successful restart until explicit online retry",async()=>{
  harness.send.mockRejectedValueOnce(new ApiError("offline"));
  mount();await flush();
  harness.watch.mock.calls[0][1]({coords:{latitude:-27,longitude:-48,accuracy:5},timestamp:Date.now()});
  await flush();
  expect(harness.send).toHaveBeenCalledTimes(1);
  epoch.invalidateSnapshot();
  const restarted=mount();
  restarted.retryPending();
  await flush();
  vi.stubGlobal("navigator",{onLine:false});
  restarted.retryPending();
  expect(harness.send).toHaveBeenCalledTimes(1);
  vi.stubGlobal("navigator",{onLine:true});
  restarted.retryPending();restarted.retryPending();await flush();
  expect(harness.send).toHaveBeenCalledTimes(2);
  expect(harness.send.mock.calls[1]).toEqual(harness.send.mock.calls[0]);
});

it("discards an ambiguous capture after a failed watcher restart even if a later start succeeds",async()=>{
  harness.send.mockRejectedValueOnce(new ApiError("offline"));
  mount();await flush();
  harness.watch.mock.calls[0][1]({coords:{latitude:0,longitude:0,accuracy:5},timestamp:Date.now()});
  await flush();
  expect(harness.send).toHaveBeenCalledTimes(1);
  epoch.invalidateSnapshot();
  harness.watch.mockRejectedValueOnce(new Error("GPS unavailable"));
  const failed=mount();await flush();
  failed.retryPending();
  expect(harness.failed).toHaveBeenCalledTimes(1);
  const restarted=mount();await flush();
  restarted.retryPending();await flush();
  expect(harness.send).toHaveBeenCalledTimes(1);
});

it("closes a late watch after permission denial and ignores its callbacks",async()=>{
  mount();
  const callback=harness.watch.mock.calls[0][1];
  callback(null,{code:1});
  await flush();
  callback({coords:{latitude:-27,longitude:-48,accuracy:5},timestamp:Date.now()});
  expect(harness.clear).toHaveBeenCalledWith({id:"watch"});
  expect(harness.failed).toHaveBeenCalledTimes(1);
  expect(harness.send).not.toHaveBeenCalled();
});

it("ignores rejection from the previous watcher after revalidation",async()=>{
  harness.watch.mockRejectedValueOnce(new Error("old watcher"));
  mount();epoch.invalidateSnapshot();mount();await flush();
  expect(harness.failed).not.toHaveBeenCalled();
});
