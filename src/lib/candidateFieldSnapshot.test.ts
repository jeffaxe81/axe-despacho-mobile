import {describe,it,expect} from "vitest";
import {validateCandidateFieldSnapshot} from "./candidateFieldSnapshot";
function row(id:number,status="concluida",team=9){
  return {incident:{id,code:"OCO-"+id,status,priority:"alta",category:"Teste",
    address:"Synthetic",description:"Synthetic",assignedTeamId:team,statusRevision:1}};
}
describe("candidate single-statement mobile snapshot",()=>{
  it("accepts active-first complete bounded page and server global counts",()=>{
    const rows=[row(100,"aceita"),row(101,"pausada"),...Array.from({length:48},(_,i)=>row(i+1))];
    expect(validateCandidateFieldSnapshot({rows,total:51,activeCount:2},9)).toEqual({rows,total:51,activeCount:2});
  });
  it("accepts more than 50 active rows without concealing the conflict",()=>{
    const rows=Array.from({length:50},(_,i)=>row(i+1,"aceita"));
    expect(validateCandidateFieldSnapshot({rows,total:61,activeCount:61},9).activeCount).toBe(61);
  });
  it("accepts terminal signed-int revision for display only",()=>{
    const rows=[{incident:{...row(2147483647).incident,statusRevision:2147483647}}];
    expect(validateCandidateFieldSnapshot({rows,total:1,activeCount:0},9).rows).toEqual(rows);
  });
  it("rejects an out-of-range team even if the page is empty",()=>{
    expect(()=>validateCandidateFieldSnapshot({rows:[],total:0,activeCount:0},2147483648)).toThrow();
  });
  it("accepts empty snapshot",()=>{
    expect(validateCandidateFieldSnapshot({rows:[],total:0,activeCount:0},9)).toEqual({rows:[],total:0,activeCount:0});
  });
  it.each([
    {rows:[row(2147483648)],total:1,activeCount:0},
    {rows:[{incident:{...row(1).incident,statusRevision:2147483648}}],total:1,activeCount:0},
    {rows:[row(1)],total:1,activeCount:1},
    {rows:[row(1),row(2,"aceita")],total:2,activeCount:1},
    {rows:[row(1)],total:2,activeCount:0},
    {rows:[row(1)],total:1,activeCount:2},
    {rows:[row(1,"aceita",10)],total:1,activeCount:1},
    {rows:[row(1),row(1)],total:2,activeCount:0},
    {rows:[{incident:{...row(1).incident,requesterContact:"private"}}],total:1,activeCount:0},
    {rows:[],total:0,activeCount:0,token:"private"},
    {rows:[row(1)],total:1,activeCount:0.5},
    {rows:[{incident:{...row(1).incident,statusRevision:0}}],total:1,activeCount:0},
    {rows:[{incident:{...row(1).incident,statusRevision:-1}}],total:1,activeCount:0},
    {rows:[{incident:{...row(1).incident,statusRevision:undefined}}],total:1,activeCount:0},
  ])("rejects contradictory or out-of-scope payload",payload=>{
    expect(()=>validateCandidateFieldSnapshot(payload,9)).toThrow();
  });
});
