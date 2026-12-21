import {describe,it,expect} from "vitest";
import {GpsLabReadOrder} from "./gpsLabReadOrder";

describe("GPS laboratory status observation order",()=>{
  it("discards a pre-start poll after the command has returned running",async()=>{
    const order=new GpsLabReadOrder();
    let running=false;
    let resolveOld!:(value:boolean)=>void;
    const pending=new Promise<boolean>(resolve=>{resolveOld=resolve;});
    const poll=order.beginPoll()!;
    const old=pending.then(value=>{if(order.finishPoll(poll))running=value;});
    const action=order.beginAction()!;
    if(order.currentAction(action))running=true;
    expect(order.finishAction(action)).toBe(true);
    resolveOld(false);
    await old;
    expect(running).toBe(true);
  });
  it("discards a pre-stop result that would re-enable the running indicator",()=>{
    const order=new GpsLabReadOrder();
    const poll=order.beginPoll()!;
    const action=order.beginAction()!;
    expect(order.currentAction(action)).toBe(true);
    expect(order.finishAction(action)).toBe(true);
    expect(order.finishPoll(poll)).toBe(false);
  });
  it("coalesces polling while the previous request is in flight",()=>{
    const order=new GpsLabReadOrder();
    const poll=order.beginPoll()!;
    expect(order.beginPoll()).toBeNull();
    expect(order.finishPoll(poll)).toBe(true);
    expect(order.beginPoll()).not.toBeNull();
  });
  it("pauses polling and duplicate commands while a command is in flight",()=>{
    const order=new GpsLabReadOrder();
    const action=order.beginAction()!;
    expect(order.beginPoll()).toBeNull();
    expect(order.beginAction()).toBeNull();
    expect(order.finishAction(action)).toBe(true);
    expect(order.beginPoll()).not.toBeNull();
  });
  it("a late completion does not release a newer poll",()=>{
    const order=new GpsLabReadOrder();
    const old=order.beginPoll()!;
    const action=order.beginAction()!;
    expect(order.finishAction(action)).toBe(true);
    const next=order.beginPoll()!;
    expect(order.finishPoll(old)).toBe(false);
    expect(order.beginPoll()).toBeNull();
    expect(order.finishPoll(next)).toBe(true);
  });
  it("invalidates responses on cleanup without affecting later reads",()=>{
    const order=new GpsLabReadOrder();
    const action=order.beginAction()!;
    order.reset();
    const poll=order.beginPoll()!;
    expect(order.currentAction(action)).toBe(false);
    expect(order.finishAction(action)).toBe(false);
    expect(order.finishPoll(poll)).toBe(true);
    const old=order.beginPoll()!;
    order.reset();
    expect(order.finishPoll(old)).toBe(false);
  });
});
