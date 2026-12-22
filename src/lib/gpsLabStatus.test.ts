import { describe, expect, it } from "vitest";
import { GPS_LAB_MAX_FIX_AGE_MS, gpsLabControls, gpsLabDisplayState, type GpsLabReadState } from "./gpsLabStatus";

describe("Android GPS laboratory diagnostics without coordinates", () => {
  it("does not call an active service a valid fix by itself", () => {
    expect(gpsLabDisplayState(false, 20_000, 30_000)).toBe("stopped");
    expect(gpsLabDisplayState(true, 0, 30_000)).toBe("waiting");
    expect(gpsLabDisplayState(true, -1, 30_000)).toBe("waiting");
    expect(gpsLabDisplayState(true, Number.NaN, 30_000)).toBe("waiting");
  });
  it("labels fresh, stale and future timestamps safely", () => {
    expect(gpsLabDisplayState(true, 100_000, 100_000)).toBe("current");
    expect(gpsLabDisplayState(true, 100_000, 100_000 + GPS_LAB_MAX_FIX_AGE_MS)).toBe("current");
    expect(gpsLabDisplayState(true, 100_000, 100_001 + GPS_LAB_MAX_FIX_AGE_MS)).toBe("stale");
    expect(gpsLabDisplayState(true, 100_001, 100_000)).toBe("waiting");
    expect(gpsLabDisplayState(true, 100_000, Number.NaN)).toBe("waiting");
  });
});

describe("Android GPS laboratory action controls", () => {
  it("permits start only after confirming that the service is stopped", () => {
    expect(gpsLabControls("available", false, false)).toEqual({ canStart: true, canStop: false });
    expect(gpsLabControls("available", true, false)).toEqual({ canStart: false, canStop: true });
  });

  it("blocks start and permits safe stop even if the last known state was stopped", () => {
    for (const state of ["pending", "unavailable"] as const) {
      for (const running of [true, false]) {
        expect(gpsLabControls(state, running, false)).toEqual({ canStart: false, canStop: true });
      }
    }
  });

  it("disables both actions while a native command is in progress", () => {
    for (const state of ["pending", "available", "unavailable"] as GpsLabReadState[]) {
      for (const running of [true, false]) {
        expect(gpsLabControls(state, running, true)).toEqual({ canStart: false, canStop: false });
      }
    }
  });

  it("restores controls after a successful status retry", () => {
    expect(gpsLabControls("unavailable", false, false).canStart).toBe(false);
    expect(gpsLabControls("available", false, false).canStart).toBe(true);
    expect(gpsLabControls("unavailable", true, false).canStop).toBe(true);
    expect(gpsLabControls("available", false, false).canStop).toBe(false);
  });
});
