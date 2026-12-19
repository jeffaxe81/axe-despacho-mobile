import { describe, expect, it, vi } from "vitest";
import { api, ApiError } from "./api";
import { isAccessRevoked } from "./sessionAccess";
import { loadVerifiedTeamSnapshot } from "./teamSnapshot";

describe("authoritative session denial survives concurrent read cancellation",()=>{
  it.each([401,403])("preserves received HTTP %s after cancellation",async(status)=>{
    const parent=new AbortController();
    let fulfill!:(response:Response)=>void;
    const fetchPage=vi.fn(()=>new Promise<Response>(resolve=>{fulfill=resolve;}));
    vi.stubGlobal("window",{location:{origin:"http://127.0.0.1"}});
    vi.stubGlobal("fetch",fetchPage);
    try{
      const pending=api.assignments(1,parent.signal);
      // Headers arrived; cancellation occurs before the continuation consumes them.
      fulfill(new Response(null,{status}));
      parent.abort();
      await expect(pending).rejects.toMatchObject({code:String(status)});
      expect(fetchPage).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllGlobals();}
  });

  it.each(["UNAUTHORIZED","UNAUTHENTICATED","SESSION_EXPIRED","FORBIDDEN","PERMISSION_DENIED","401","403"])(
    "propagates received %s through grouped cancellation",async(code)=>{
      const parent=new AbortController();
      let deny!:(error:ApiError)=>void;
      const read=vi.fn((status?:string,signal?:AbortSignal)=>{
        if(status===undefined)return new Promise<unknown>((_resolve,reject)=>{deny=reject;});
        return new Promise<unknown>((_resolve,reject)=>{
          signal!.addEventListener("abort",()=>reject(new Error("Sibling cancelled")),{once:true});
        });
      });
      const pending=loadVerifiedTeamSnapshot(1,read,parent.signal);
      const denial=new ApiError("Definitive rejection",code);
      deny(denial);
      parent.abort();
      await expect(pending).rejects.toBe(denial);
      expect(isAccessRevoked(denial)).toBe(true);
      expect(read).toHaveBeenCalledTimes(4);
    });

  it("does not turn ordinary cancellation into a session denial",async()=>{
    const parent=new AbortController();
    const pending=loadVerifiedTeamSnapshot(1,(_status,signal)=>new Promise(
      (_resolve,reject)=>signal!.addEventListener("abort",()=>reject(new Error("Cancelled")),{once:true})
    ),parent.signal);
    parent.abort();
    await expect(pending).rejects.toMatchObject({code:"ABORTED"});
  });
});
