import {beforeEach,afterEach,describe,expect,it,vi} from "vitest";
const mock=vi.hoisted(()=>({
  watch:vi.fn(),clear:vi.fn(),record:vi.fn(),
  cleanup:undefined as undefined|(()=>void),
}));
vi.mock("react",()=>({
  useState:(initial:unknown)=>[initial,vi.fn()],
  useRef:(current:unknown)=>({current}),
  useLayoutEffect:(run:()=>undefined|void|(()=>void))=>{run();},
  useEffect:(run:()=>undefined|(()=>void))=>{mock.cleanup=run()||undefined;},
}));
vi.mock("@capacitor/geolocation",()=>({Geolocation:{watchPosition:mock.watch,clearWatch:mock.clear}}));
vi.mock("../lib/api",async(importOriginal)=>({
  ...await importOriginal<typeof import("../lib/api")>(),api:{recordPosition:mock.record},
}));
import {ApiError} from "../lib/api";
import {useFieldLocation} from "./useFieldLocation";
import {SessionEpoch} from "../lib/sessionEpoch";
describe("GPS watcher stops following an unconfirmed Central write",()=>{
  beforeEach(()=>{
    vi.clearAllMocks();
    mock.watch.mockResolvedValue("watch-1");mock.clear.mockResolvedValue(undefined);
  });
  afterEach(()=>{mock.cleanup?.();mock.cleanup=undefined;});
  it("stops the original watcher synchronously, even without a React rerender",async()=>{
    const unconfirmed=vi.fn(),revoked=vi.fn();
    mock.record.mockRejectedValueOnce(new Error("Response lost"));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,onUnconfirmedTransmission:unconfirmed,onAccessRevoked:revoked});
    await Promise.resolve();
    const callback=mock.watch.mock.calls[0][1];
    const fix=(latitude:number)=>({timestamp:Date.now(),coords:{latitude,longitude:-48.6,accuracy:10}});
    callback(fix(-27.1));
    await vi.waitFor(()=>expect(unconfirmed).toHaveBeenCalledTimes(1));
    expect(mock.clear).toHaveBeenCalledWith({id:"watch-1"});
    expect(revoked).not.toHaveBeenCalled();
    callback(fix(-27.2));
    await Promise.resolve();
    expect(mock.record).toHaveBeenCalledTimes(1);
  });
  it("clears a late-resolving watcher after an ambiguous network failure",async()=>{
    let resolveWatch!:(id:string)=>void;
    mock.watch.mockReturnValueOnce(new Promise<string>(resolve=>{resolveWatch=resolve;}));
    const unconfirmed=vi.fn();
    mock.record.mockRejectedValueOnce(new Error("Connection lost"));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,onUnconfirmedTransmission:unconfirmed});
    const callback=mock.watch.mock.calls[0][1];
    const sample=()=>({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    callback(sample());
    await vi.waitFor(()=>expect(unconfirmed).toHaveBeenCalledTimes(1));
    resolveWatch("late-watch");
    await vi.waitFor(()=>expect(mock.clear).toHaveBeenCalledWith({id:"late-watch"}));
    callback(sample());
    await Promise.resolve();
    expect(mock.record).toHaveBeenCalledTimes(1);
  });
  it("blocks a fresh GNSS callback synchronously after session revocation before effect cleanup",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch});
    await Promise.resolve();
    const callback=mock.watch.mock.calls[0][1];
    epoch.revoke();
    callback({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    expect(mock.record).not.toHaveBeenCalled();
  });
  it("honors a late 403 from the same session even when sharing was toggled off",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    const revoked=vi.fn();
    let reject!:(error:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch,onAccessRevoked:revoked});
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    expect(mock.record).toHaveBeenCalledTimes(1);
    mock.cleanup?.();
    reject(new ApiError("Forbidden","403"));
    await vi.waitFor(()=>expect(revoked).toHaveBeenCalledTimes(1));
  });
  it.each(["TIMEOUT","GPS_UNCONFIRMED"])("revalidates a late %s in the same work epoch after watcher cleanup",async(code)=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    const revoked=vi.fn(),unconfirmed=vi.fn();
    const cause=new ApiError("GPS result not confirmed",code);
    let reject!:(error:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch,
      onAccessRevoked:revoked,onUnconfirmedTransmission:unconfirmed});
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    expect(mock.record).toHaveBeenCalledTimes(1);
    mock.cleanup?.();
    reject(cause);
    await vi.waitFor(()=>expect(unconfirmed).toHaveBeenCalledWith(cause));
    expect(revoked).not.toHaveBeenCalled();
  });
  it.each(["403","GPS_UNCONFIRMED","TIMEOUT"])("ignores a delayed %s from an old epoch after a new identity",async(code)=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    const revoked=vi.fn(),unconfirmed=vi.fn();
    let reject!:(error:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch,
      onAccessRevoked:revoked,onUnconfirmedTransmission:unconfirmed});
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    expect(mock.record).toHaveBeenCalledTimes(1);
    const next=epoch.beginAuthentication();epoch.grant(next);
    reject(new ApiError("Delayed result",code));
    await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(revoked).not.toHaveBeenCalled();expect(unconfirmed).not.toHaveBeenCalled();
    expect(epoch.isOperational(next)).toBe(true);
  });
  it("forwards an invalid GPS acknowledgement for snapshot invalidation and stops the watcher",async()=>{
    const error=new ApiError("Not acknowledged","GPS_UNCONFIRMED"),unconfirmed=vi.fn();
    mock.record.mockRejectedValueOnce(error);
    useFieldLocation({enabled:true,teamId:9,organizationId:8,onUnconfirmedTransmission:unconfirmed});
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await vi.waitFor(()=>expect(unconfirmed).toHaveBeenCalledWith(error));
    expect(mock.clear).toHaveBeenCalledWith({id:"watch-1"});
  });
  it("revokes access on HTTP 403 without treating it as a reconnectable error",async()=>{
    const unconfirmed=vi.fn(),revoked=vi.fn();
    mock.record.mockRejectedValueOnce(new ApiError("Forbidden","FORBIDDEN"));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,onUnconfirmedTransmission:unconfirmed,onAccessRevoked:revoked});
    await Promise.resolve();
    const callback=mock.watch.mock.calls[0][1];
    callback({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    await vi.waitFor(()=>expect(revoked).toHaveBeenCalledTimes(1));
    expect(unconfirmed).not.toHaveBeenCalled();
    expect(mock.clear).toHaveBeenCalledWith({id:"watch-1"});
  });
  it("honors late 403 after offline and reconnect invalidated the watcher work ticket",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    const revoked=vi.fn(),unconfirmed=vi.fn();
    let reject!:(error:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch,
      onAccessRevoked:revoked,onUnconfirmedTransmission:unconfirmed});
    await Promise.resolve();
    const callback=mock.watch.mock.calls[0][1];
    const point=()=>({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    callback(point());
    expect(mock.record).toHaveBeenCalledTimes(1);
    epoch.invalidateSnapshot();epoch.invalidateSnapshot();
    callback(point());
    expect(mock.record).toHaveBeenCalledTimes(1);
    reject(new ApiError("Forbidden","403"));
    await vi.waitFor(()=>expect(revoked).toHaveBeenCalledTimes(1));
    expect(unconfirmed).not.toHaveBeenCalled();
  });
  it.each(["TIMEOUT","GPS_UNCONFIRMED"])("requires fresh validation for late %s after reconnect in the same scope",async(code)=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    const revoked=vi.fn(),unconfirmed=vi.fn();
    let reject!:(error:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch,
      onAccessRevoked:revoked,onUnconfirmedTransmission:unconfirmed});
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    expect(mock.record).toHaveBeenCalledTimes(1);
    epoch.invalidateSnapshot();epoch.invalidateSnapshot();
    mock.cleanup?.();
    const error=new ApiError("Delayed unconfirmed write",code);
    reject(error);
    await vi.waitFor(()=>expect(unconfirmed).toHaveBeenCalledWith(error));
    expect(revoked).not.toHaveBeenCalled();
  });
  it.each(["403","TIMEOUT","GPS_UNCONFIRMED"])("ignores late %s after authorized tenant change",async(code)=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    const revoked=vi.fn(),unconfirmed=vi.fn();
    let reject!:(error:unknown)=>void;
    mock.record.mockReturnValueOnce(new Promise((_resolve,r)=>{reject=r;}));
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch,
      onAccessRevoked:revoked,onUnconfirmedTransmission:unconfirmed});
    await Promise.resolve();
    mock.watch.mock.calls[0][1]({timestamp:Date.now(),coords:{latitude:-27.1,longitude:-48.6,accuracy:10}});
    expect(mock.record).toHaveBeenCalledTimes(1);
    const next=epoch.changeScope();
    mock.cleanup?.();
    reject(new ApiError("Old scope response",code));
    await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(unconfirmed).not.toHaveBeenCalled();expect(revoked).not.toHaveBeenCalled();
    expect(epoch.isOperational(next)).toBe(true);
  });
  it("never transmits an offline cached fix at watcher restart; accepts a new fix",async()=>{
    const epoch=new SessionEpoch();epoch.grant(epoch.beginAuthentication());
    mock.record.mockResolvedValueOnce({success:true});
    const before=Date.now()-1000;
    useFieldLocation({enabled:true,teamId:9,organizationId:8,sessionEpoch:epoch});
    await Promise.resolve();
    const [options,callback]=mock.watch.mock.calls[0];
    expect(options.maximumAge).toBe(0);
    const coords={latitude:-27.1,longitude:-48.6,accuracy:10};
    callback({timestamp:before,coords});
    expect(mock.record).not.toHaveBeenCalled();
    callback({timestamp:Date.now(),coords});
    expect(mock.record).toHaveBeenCalledTimes(1);
  });
});
