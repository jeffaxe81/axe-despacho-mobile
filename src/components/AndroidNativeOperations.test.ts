import {describe,it,expect} from "vitest";
import {trustedNativeTeam} from "./AndroidNativeOperations";

describe("native field UI scope gate",()=>{
  it.each([null,{}, {ready:true}, {ready:false,teamId:1}, {ready:true,teamId:0},
    {ready:true,teamId:-1},{ready:true,teamId:1.5},{ready:true,teamId:"1"},
    {ready:true,rows:[{incident:{assignedTeamId:1}}]}])("rejects unverified scope %j",value=>{
    expect(trustedNativeTeam(value)).toBeNull();
  });
  it("accepts only an explicit positive safe integer team from the native status contract",()=>{
    expect(trustedNativeTeam({ready:true,teamId:55})).toBe(55);
  });
});
