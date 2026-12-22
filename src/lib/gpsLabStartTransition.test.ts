import {describe,it,expect} from "vitest";
import {GpsLabStartTransition,GPS_LAB_START_GRACE_MS,gpsLabControls} from "./gpsLabStatus";

describe("GPS laboratory native start acknowledgement",()=>{
  it("keeps stop available and blocks duplicate starts during asynchronous startup",()=>{
    const transition=new GpsLabStartTransition();
    transition.requested(100);
    for(const now of [100,5100,100+GPS_LAB_START_GRACE_MS-1]){
      expect(gpsLabControls(transition.observe(false,now),false,false)).toEqual({canStart:false,canStop:true});
    }
  });
  it("accepts confirmed activation immediately and does not mask a later stop",()=>{
    const transition=new GpsLabStartTransition();
    transition.requested(100);
    expect(transition.observe(true,101)).toBe("available");
    expect(transition.observe(false,102)).toBe("available");
  });
  it("allows retry after a bounded startup window and a fresh stopped observation",()=>{
    const transition=new GpsLabStartTransition();
    transition.requested(100);
    expect(gpsLabControls(transition.observe(false,100+GPS_LAB_START_GRACE_MS),false,false)).toEqual({canStart:true,canStop:false});
  });
  it("allows explicit stop to cancel the pending start",()=>{
    const transition=new GpsLabStartTransition();
    transition.requested(100);
    transition.clear();
    expect(transition.observe(false,101)).toBe("available");
  });
  it("keeps stop available when the subsequent observation fails",()=>{
    expect(gpsLabControls("unavailable",false,false)).toEqual({canStart:false,canStop:true});
  });
});
