import { describe, expect, it } from "vitest";
import { SessionEpoch } from "./sessionEpoch";

function deferred<T>() {
  let resolve!: (value:T)=>void;
  let reject!: (reason:unknown)=>void;
  const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}

describe("session epoch: reject async data after identity or team changes",()=>{
  it("is fail-closed before server identity is checked",()=>{
    const fence=new SessionEpoch();
    const ticket=fence.snapshot();
    expect(fence.isCurrent(ticket)).toBe(true);
    expect(fence.isOperational(ticket)).toBe(false);
  });
  it("only a completed current authentication unlocks requests",()=>{
    const fence=new SessionEpoch();
    const old=fence.beginAuthentication();
    const newer=fence.beginAuthentication();
    expect(fence.grant(old)).toBe(false);
    expect(fence.isOperational(old)).toBe(false);
    expect(fence.grant(newer)).toBe(true);
    expect(fence.isOperational(newer)).toBe(true);
  });
  it("invalidates all previous reads and mutations upon logout",()=>{
    const fence=new SessionEpoch();
    const ticket=fence.beginAuthentication();
    fence.grant(ticket);
    const pending=fence.snapshot();
    fence.revoke();
    expect(fence.isOperational(pending)).toBe(false);
    expect(fence.isCurrent(pending)).toBe(false);
    expect(fence.grant(pending)).toBe(false);
    expect(fence.isOperational(fence.snapshot())).toBe(false);
  });
  it("network notifications during bootstrap do not strand the authentication flow",()=>{
    const fence=new SessionEpoch();
    const pending=fence.beginAuthentication();
    const returned=fence.changeScope();
    expect(returned).toBe(pending);
    expect(fence.isCurrent(pending)).toBe(true);
    expect(fence.grant(pending)).toBe(true);
    expect(fence.isOperational(pending)).toBe(true);
  });
  it("team/organization changes preserve current authorization but invalidate old requests",()=>{
    const fence=new SessionEpoch();
    const first=fence.beginAuthentication();
    fence.grant(first);
    const switched=fence.changeScope();
    expect(fence.isCurrent(first)).toBe(false);
    expect(fence.isOperational(first)).toBe(false);
    expect(fence.isOperational(switched)).toBe(true);
    expect(fence.grant(first)).toBe(false);
  });
  it("re-login after revocation requires a fresh server-checked token",()=>{
    const fence=new SessionEpoch();
    const first=fence.beginAuthentication();
    fence.grant(first);
    fence.revoke();
    const second=fence.beginAuthentication();
    expect(fence.isOperational(second)).toBe(false);
    expect(fence.grant(first)).toBe(false);
    expect(fence.grant(second)).toBe(true);
    expect(fence.isOperational(second)).toBe(true);
  });
  it("can fence an obsolete bootstrap that returns after a newer bootstrap",async()=>{
    const fence=new SessionEpoch();
    const first=fence.beginAuthentication();
    const delayed=deferred<{userId:number}>();
    const pending=delayed.promise.then(value=>fence.isCurrent(first) && fence.grant(first)?value:null);
    const second=fence.beginAuthentication();
    expect(fence.grant(second)).toBe(true);
    delayed.resolve({userId:100});
    expect(await pending).toBeNull();
    expect(fence.isOperational(first)).toBe(false);
    expect(fence.isOperational(second)).toBe(true);
  });
  it("can fence a late incident read after a logout in another tab",async()=>{
    const fence=new SessionEpoch();
    const ticket=fence.beginAuthentication();
    fence.grant(ticket);
    const delayed=deferred<string[]>();
    const pending=delayed.promise.then(rows=>fence.isOperational(ticket)?rows:[]);
    fence.revoke();
    delayed.resolve(["ocorrência antiga"]);
    expect(await pending).toEqual([]);
  });
  it("can fence a completed API mutation after the tenant was switched",async()=>{
    const fence=new SessionEpoch();
    const ticket=fence.beginAuthentication();
    fence.grant(ticket);
    const delayed=deferred<string>();
    const pending=delayed.promise.then(result=>fence.isOperational(ticket)?result:"ignorado");
    const next=fence.changeScope();
    delayed.resolve("mutação concluída");
    expect(await pending).toBe("ignorado");
    expect(fence.isOperational(next)).toBe(true);
  });
  it("revocation prevents showing a late server authorization rejection for an old user",async()=>{
    const fence=new SessionEpoch();
    const ticket=fence.beginAuthentication();
    fence.grant(ticket);
    const delayed=deferred<void>();
    const pending=delayed.promise.catch(()=>fence.isOperational(ticket)?"erro antigo":"descartar");
    fence.revoke();
    delayed.reject(new Error("API 403 old user"));
    expect(await pending).toBe("descartar");
  });
  it("does not accept a stale authorization grant after logout and restart",()=>{
    const fence=new SessionEpoch();
    const old=fence.beginAuthentication();
    fence.revoke();
    fence.beginAuthentication();
    expect(fence.grant(old)).toBe(false);
  });
  it.each(Array.from({length:40},(_,i)=>({label:`async-epoch-race-${i+1}`,turns:i+1})))(
    "ignores older operations across repeated scope rotations: $label",({turns})=>{
      const fence=new SessionEpoch();
      const old=fence.beginAuthentication();
      expect(fence.grant(old)).toBe(true);
      let current=old;
      for(let i=0;i<turns;i++){
        const next=fence.changeScope();
        expect(fence.isOperational(current)).toBe(false);
        current=next;
      }
      expect(fence.isOperational(old)).toBe(false);
      expect(fence.isOperational(current)).toBe(true);
      fence.revoke();
      expect(fence.isOperational(current)).toBe(false);
    }
  );
});

describe("session epoch concurrent authentication regression",()=>{
  it("rejects a delayed grant from a superseded authentication",()=>{
    const epoch=new SessionEpoch();
    const old=epoch.beginAuthentication();
    const current=epoch.beginAuthentication();
    expect(epoch.grant(old)).toBe(false);
    expect(epoch.isOperational(current)).toBe(false);
    expect(epoch.grant(current)).toBe(true);
    expect(epoch.isOperational(old)).toBe(false);
  });
  it("invalidates pending work on consecutive scope changes and logout",()=>{
    const epoch=new SessionEpoch();
    const auth=epoch.beginAuthentication();
    expect(epoch.grant(auth)).toBe(true);
    const first=epoch.changeScope();
    const second=epoch.changeScope();
    expect(epoch.isOperational(first)).toBe(false);
    expect(epoch.isOperational(second)).toBe(true);
    epoch.revoke();
    expect(epoch.grant(second)).toBe(false);
    expect(epoch.isOperational(second)).toBe(false);
  });
});

 it("rejects grants without a pending authentication, including after revocation",()=>{
 const fence=new SessionEpoch();
 expect(fence.grant(fence.snapshot())).toBe(false);
 const ticket=fence.beginAuthentication();
 expect(fence.grant(ticket)).toBe(true);
 expect(fence.grant(ticket)).toBe(false);
 fence.revoke();
 expect(fence.grant(fence.snapshot())).toBe(false);
 expect(fence.isOperational(fence.snapshot())).toBe(false);
 });

describe("logout cleanup race",()=>{
  it.each([true,false])("ignores stale logout completion (success=%s)",async success=>{
    const epoch=new SessionEpoch();
    epoch.revoke();
    const logout=epoch.snapshot();
    const remote=deferred<void>();
    let cleaned=false;
    const pending=remote.promise.catch(()=>{}).finally(()=>{
      if(epoch.isCurrent(logout)) cleaned=true;
    });
    const login=epoch.beginAuthentication();
    expect(epoch.grant(login)).toBe(true);
    if(success) remote.resolve(); else remote.reject(new Error("logout failed"));
    await pending;
    expect(cleaned).toBe(false);
    expect(epoch.isOperational(login)).toBe(true);
  });
  it("permits cleanup for a current logout",()=>{
    const epoch=new SessionEpoch();
    epoch.revoke();
    expect(epoch.isCurrent(epoch.snapshot())).toBe(true);
  });
});

describe("sign-in completion ownership",()=>{
  it.each([true,false])("does not clear newer work after stale login (success=%s)",async success=>{
    const epoch=new SessionEpoch();
    const ticket=epoch.snapshot();
    const remote=deferred<void>();
    let working=true;
    const pending=remote.promise.catch(()=>{}).finally(()=>{
      if(epoch.isCurrent(ticket)) working=false;
    });
    epoch.revoke();
    const newer=epoch.beginAuthentication();
    expect(epoch.grant(newer)).toBe(true);
    if(success) remote.resolve(); else remote.reject(new Error("login failed"));
    await pending;
    expect(working).toBe(true);
  });
  it("allows current failed login to release its own working state",async()=>{
    const epoch=new SessionEpoch();
    const ticket=epoch.snapshot();
    let working=true;
    await Promise.reject(new Error("login failed")).catch(()=>{}).finally(()=>{
      if(epoch.isCurrent(ticket)) working=false;
    });
    expect(working).toBe(false);
  });
});

describe("field command and reconnect fencing",()=>{
  it("rotates scope before a POST so an outstanding pre-write poll cannot authorize the old revision",async()=>{
    const fence=new SessionEpoch();
    expect(fence.grant(fence.beginAuthentication())).toBe(true);
    const readTicket=fence.snapshot();
    const read=deferred<number>();
    const stale=read.promise.then(revision=>fence.isOperational(readTicket)?revision:null);
    const commandTicket=fence.changeScope();
    const write=deferred<void>();
    const current=write.promise.then(()=>fence.isOperational(commandTicket));
    read.resolve(7);
    expect(await stale).toBeNull();
    write.resolve();
    expect(await current).toBe(true);
    expect(fence.isOperational(commandTicket)).toBe(true);
  });
  it("rejects a delayed write confirmation on reconnect without replaying the write",async()=>{
    const fence=new SessionEpoch();
    expect(fence.grant(fence.beginAuthentication())).toBe(true);
    const commandTicket=fence.changeScope();
    const pending=deferred<void>();
    let submissions=0;
    const submit=()=>{submissions++;return pending.promise.then(()=>fence.isOperational(commandTicket));};
    const confirmation=submit();
    fence.changeScope(); // offline
    const reconnect=fence.changeScope(); // online
    pending.resolve();
    expect(await confirmation).toBe(false);
    expect(submissions).toBe(1);
    expect(fence.isOperational(reconnect)).toBe(true);
    fence.revoke();
    expect(fence.isOperational(reconnect)).toBe(false);
  });
});


describe("definitive denial fence during connectivity revalidation",()=>{
  it("invalidates old successes while preserving a definite denial of the same authorized scope",()=>{
    const fence=new SessionEpoch();expect(fence.grant(fence.beginAuthentication())).toBe(true);
    const oldWork=fence.snapshot(),denial=fence.authorizationSnapshot();
    fence.invalidateSnapshot();fence.invalidateSnapshot();
    expect(fence.isOperational(oldWork)).toBe(false);
    expect(fence.isOperational(fence.snapshot())).toBe(true);
    expect(fence.isAuthorizedScope(denial)).toBe(true);
    fence.changeScope();
    expect(fence.isAuthorizedScope(denial)).toBe(false);
  });
  it.each(["revoke","new-login","tenant-switch"] as const)("ignores an old denial after %s",async action=>{
    const fence=new SessionEpoch();expect(fence.grant(fence.beginAuthentication())).toBe(true);
    const denial=fence.authorizationSnapshot(),late=deferred<void>();
    const outcome=late.promise.catch(()=>fence.isAuthorizedScope(denial));
    fence.invalidateSnapshot();
    if(action==="revoke")fence.revoke();
    else if(action==="new-login")expect(fence.grant(fence.beginAuthentication())).toBe(true);
    else fence.changeScope();
    late.reject(new Error("403"));
    expect(await outcome).toBe(false);
  });
  it("does not authorize an old scope or interrupt an in-progress authentication",()=>{
    const fence=new SessionEpoch(),ticket=fence.beginAuthentication(),scope=fence.authorizationSnapshot();
    expect(fence.isAuthorizedScope(scope)).toBe(false);
    expect(fence.invalidateSnapshot()).toBe(ticket);
    expect(fence.grant(ticket)).toBe(true);
    expect(fence.isAuthorizedScope(scope)).toBe(true);
  });
});
