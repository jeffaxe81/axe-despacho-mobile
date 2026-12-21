import { describe, expect, it } from "vitest";
import { ownsSignaturePointer } from "./touchSignature";

describe("touch-signature pointer ownership", () => {
  const active = { pointerId: 7, points: [{ x: 10, y: 20 }] };
  it("allows the original pointer to update, end or cancel the stroke", () => {
    expect(ownsSignaturePointer(active, 7)).toBe(true);
  });
  it("ignores cancel or lost capture from another finger", () => {
    expect(ownsSignaturePointer(active, 8)).toBe(false);
    expect(active.points).toEqual([{ x: 10, y: 20 }]);
  });
  it("ignores late events when no stroke is active", () => {
    expect(ownsSignaturePointer(null, 7)).toBe(false);
  });
  it("does not let a released pointer cancel a new stroke", () => {
    expect(ownsSignaturePointer({ pointerId: 9, points: [] }, 7)).toBe(false);
  });
});
