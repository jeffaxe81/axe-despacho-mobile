import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {FieldWorkLock} from "./fieldWorkLock";
import {SessionEpoch} from "./sessionEpoch";

describe("PWA work ownership across reconnection",()=>{
  it("keeps the original request locked until settlement even when its data epoch is obsolete",async()=>{
    const epoch=new SessionEpoch();
    const lock=new FieldWorkLock();
    const old=epoch.beginAuthentication();
    expect(epoch.grant(old)).toBe(true);
    const pending=lock.begin()!;
    let settle!:()=>void;
    const request=new Promise<void>(resolve=>{settle=resolve;});
    const completion=request.then(()=>epoch.isOperational(old)).finally(()=>{lock.finish(pending);});
    epoch.changeScope();
    epoch.revoke();
    const fresh=epoch.beginAuthentication();
    expect(epoch.grant(fresh)).toBe(true);
    expect(lock.busy).toBe(true);
    expect(lock.begin()).toBeNull();
    settle();
    expect(await completion).toBe(false);
    expect(lock.busy).toBe(false);
    expect(epoch.isOperational(fresh)).toBe(true);
    expect(lock.begin()).not.toBeNull();
  });
  it("cannot let an old completion unlock newer work after explicit revocation",()=>{
    const lock=new FieldWorkLock();
    const old=lock.begin()!;
    lock.clear();
    const fresh=lock.begin()!;
    expect(lock.finish(old)).toBe(false);
    expect(lock.busy).toBe(true);
    expect(lock.finish(fresh)).toBe(true);
    expect(lock.busy).toBe(false);
  });
  it("rejects duplicate starts and duplicate completions",()=>{
    const lock=new FieldWorkLock();
    const work=lock.begin()!;
    expect(lock.begin()).toBeNull();
    expect(lock.finish(work)).toBe(true);
    expect(lock.finish(work)).toBe(false);
    expect(lock.busy).toBe(false);
  });
  it("wires settling commands to the independent lock and retains the polling and authorization gates",()=>{
    const app=readFileSync("src/App.tsx","utf8");
    const command=app.slice(app.indexOf("async function command("),app.indexOf("async function saveSummary("));
    expect(command).toContain("const workTicket=beginWorking()");
    expect(command).toContain("if(!sessionEpoch.isOperational(ticket))return;");
    expect(command).toContain("finishWorking(workTicket);");
    expect(command).not.toContain("if(sessionEpoch.isCurrent(ticket))setWorking(false)");
    expect(app).toContain("if(working)return;\n    let cancelled=false;");
    expect(app).toContain("workLock.clear();setWorking(false);");
    const signIn=app.slice(app.indexOf("async function signIn("),app.indexOf("async function signOut("));
    const signOut=app.slice(app.indexOf("async function signOut("),app.indexOf("async function command("));
    expect(signIn).toContain("finally{finishWorking(workTicket);}");
    expect(signOut).toContain("if(sessionEpoch.isCurrent(ticket)){\n        clearFieldSession();");
    expect(signOut).toContain("finishWorking(workTicket);");
  });
});
