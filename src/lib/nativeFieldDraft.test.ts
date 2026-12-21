import {describe,it,expect} from "vitest";
import {reconcileDraft} from "./nativeFieldDraft";

describe("native field draft during synchronization",()=>{
  const draft={scope:"session",id:7,revision:2,text:"Registro parcial"};
  const row={incident:{id:7,statusRevision:2}};
  const other={incident:{id:8,statusRevision:2}};
  it("keeps the same edit across refresh and GPS even after reordering",()=>{
    expect(reconcileDraft(draft,"session",[other,row],false)).toBe(draft);
  });
  it("drops edits on session change, missing incident, revision change or command",()=>{
    expect(reconcileDraft(draft,"new",[row],false)).toBeNull();
    expect(reconcileDraft(draft,"session",[other],false)).toBeNull();
    expect(reconcileDraft(draft,"session",[{incident:{id:7,statusRevision:3}}],false)).toBeNull();
    expect(reconcileDraft(draft,"session",[row],true)).toBeNull();
    expect(reconcileDraft({...draft,revision:undefined},"session",[{incident:{id:7}}],false)).toBeNull();
  });
});
