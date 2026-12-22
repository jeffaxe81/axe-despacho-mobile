import {describe,it,expect} from "vitest";
import {AuthLabStatusOrder} from "./authLabStatusOrder";

describe("Android offline authentication lab observation lifecycle",()=>{
  it("discards a pre-pause pending challenge read after foreground recovery",()=>{
    const order=new AuthLabStatusOrder();
    order.setActive(true);
    const stale=order.beginRead()!;
    order.setActive(false);
    expect(order.beginRead()).toBeNull();
    expect(order.beginCommand()).toBeNull();
    order.setActive(true);
    const fresh=order.beginRead()!;
    expect(order.finishRead(stale)).toBe(false);
    expect(order.finishRead(fresh)).toBe(true);
  });
  it("never replaces a prepared or cleared result with an earlier status read",()=>{
    const order=new AuthLabStatusOrder();
    order.setActive(true);
    const stale=order.beginRead()!;
    const action=order.beginCommand()!;
    expect(order.finishRead(stale)).toBe(false);
    expect(order.currentCommand(action)).toBe(true);
    expect(order.beginRead()).toBeNull();
    expect(order.finishCommand(action)).toEqual({released:true,refresh:false});
  });
  it("keeps an in-flight command locked across pause and requests fresh status on resume",()=>{
    const order=new AuthLabStatusOrder();
    order.setActive(true);
    const action=order.beginCommand()!;
    order.setActive(false);
    order.setActive(true);
    expect(order.currentCommand(action)).toBe(false);
    expect(order.beginCommand()).toBeNull();
    expect(order.beginRead()).toBeNull();
    expect(order.finishCommand(action)).toEqual({released:true,refresh:true});
    const read=order.beginRead()!;
    expect(order.finishRead(read)).toBe(true);
  });
  it("coalesces expiration reads without releasing a newer read on stale completion",()=>{
    const order=new AuthLabStatusOrder();
    order.setActive(true);
    const stale=order.beginRead()!;
    expect(order.beginRead()).toBeNull();
    order.setActive(false);
    order.setActive(true);
    const fresh=order.beginRead()!;
    expect(order.finishRead(stale)).toBe(false);
    expect(order.beginRead()).toBeNull();
    expect(order.finishRead(fresh)).toBe(true);
  });
  it("never publishes a command result after backgrounding",()=>{
    const order=new AuthLabStatusOrder();
    order.setActive(true);
    const action=order.beginCommand()!;
    order.setActive(false);
    expect(order.currentCommand(action)).toBe(false);
    expect(order.finishCommand(action)).toEqual({released:true,refresh:false});
    order.setActive(true);
    expect(order.beginRead()).not.toBeNull();
  });
});
