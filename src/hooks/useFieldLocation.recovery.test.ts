import {beforeEach,afterEach,describe,expect,it,vi} from "vitest";
const mock=vi.hoisted(()=>({
  watch:vi.fn(),clear:vi.fn(),record:vi.fn(),
  cleanup:undefined as undefined|(()=>void),
}));
vi.mock("react",()=>({
  useState:(initial:unknown)=>[initial,vi.fn()],
  useRef:(current:unknown)=>({current}),
  useEffect:(run:()=>undefined|(()=>void))=>{mock.cleanup=run()||undefined;},
}));
vi.mock("@capacitor/geolocation",()=>({Geolocation:{watchPosition:mock.watch,clearWatch:mock.clear}}));
vi.mock("../lib/api",async(importOriginal)=>({
  ...await importOriginal<typeof import("../lib/api")>(),api:{recordPosition:mock.record},
}));
import {ApiError} from "../lib/api";
import {useFieldLocation} from "./useFieldLocation";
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
});
