import {describe,it,expect} from "vitest";
import {GpsLabReadOrder,pollGpsLabStatus,type GpsLabObservation} from "./gpsLabReadOrder";

describe("GPS laboratory status availability",()=>{
  it("replaces transient unavailability with a successful observation",async()=>{
    const order=new GpsLabReadOrder();
    const observations:GpsLabObservation<boolean>[]=[];
    const publish=(value:GpsLabObservation<boolean>)=>observations.push(value);
    await pollGpsLabStatus(order,()=>Promise.reject(new Error("bridge busy")),publish);
    await pollGpsLabStatus(order,()=>Promise.resolve(true),publish);
    expect(observations).toEqual([{kind:"unavailable"},{kind:"available",status:true}]);
  });
  it("does not publish an older failure after a successful command",async()=>{
    const order=new GpsLabReadOrder();
    const observations:GpsLabObservation<boolean>[]=[];
    let rejectOld!:(error:Error)=>void;
    const pending=new Promise<boolean>((_,reject)=>{rejectOld=reject;});
    const poll=pollGpsLabStatus(order,()=>pending,value=>observations.push(value));
    const ticket=order.beginAction()!;
    expect(order.finishAction(ticket)).toBe(true);
    await pollGpsLabStatus(order,()=>Promise.resolve(true),value=>observations.push(value));
    rejectOld(new Error("old request"));
    await poll;
    expect(observations).toEqual([{kind:"available",status:true}]);
  });
  it("discards a successful observation after cleanup",async()=>{
    const order=new GpsLabReadOrder();
    const observations:GpsLabObservation<boolean>[]=[];
    let resolveOld!:(value:boolean)=>void;
    const pending=new Promise<boolean>(resolve=>{resolveOld=resolve;});
    const poll=pollGpsLabStatus(order,()=>pending,value=>observations.push(value));
    order.reset();
    resolveOld(true);
    await poll;
    expect(observations).toEqual([]);
  });
  it("does not query the native bridge while a command is in progress",async()=>{
    const order=new GpsLabReadOrder();
    const ticket=order.beginAction()!;
    let calls=0;
    const observations:GpsLabObservation<boolean>[]=[];
    await pollGpsLabStatus(order,async()=>{calls++;return true;},value=>observations.push(value));
    expect(calls).toBe(0);
    expect(observations).toEqual([]);
    expect(order.finishAction(ticket)).toBe(true);
  });
});
