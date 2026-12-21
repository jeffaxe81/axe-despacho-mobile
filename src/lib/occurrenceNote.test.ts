import {describe,it,expect} from "vitest";
import {occurrenceNoteContext,reconcileOccurrenceNote,occurrenceNoteText} from "./occurrenceNote";
const current={id:7,status:"aceita" as const,statusRevision:2};
const context=occurrenceNoteContext(current)!;
const draft={context,text:"Registro da revisão 2"};
describe("Occurrence note editing across refreshed assignments",()=>{
  it("preserves the note after the same revision is refreshed",()=>{
    const next=occurrenceNoteContext({...current});
    expect(occurrenceNoteText(draft,next)).toBe(draft.text);
    expect(reconcileOccurrenceNote(draft,next)).toBe(draft);
  });
  it("hides the old note immediately for an updated revision of the same incident",()=>{
    const next=occurrenceNoteContext({...current,statusRevision:3});
    expect(occurrenceNoteText(draft,next)).toBe("");
    expect(reconcileOccurrenceNote(draft,next)).toBeNull();
  });
  it("clears the draft on a situation change",()=>{
    const next=occurrenceNoteContext({...current,status:"em_atendimento"});
    expect(occurrenceNoteText(draft,next)).toBe("");
  });
  it("handles legacy occurrences without a revision",()=>{
    const old=occurrenceNoteContext({id:7,status:"aceita"})!;
    const legacy={context:old,text:"Registro parcial"};
    expect(occurrenceNoteText(legacy,occurrenceNoteContext({id:7,status:"aceita"}))).toBe(legacy.text);
    expect(occurrenceNoteText(legacy,occurrenceNoteContext({id:7,status:"em_atendimento"}))).toBe("");
  });
  it("clears the old note when another occurrence or no occurrence is displayed",()=>{
    expect(reconcileOccurrenceNote(draft,occurrenceNoteContext({...current,id:8}))).toBeNull();
    expect(reconcileOccurrenceNote(draft,occurrenceNoteContext(undefined))).toBeNull();
  });
  it("does not restore discarded work when an earlier context reappears",()=>{
    const cleared=reconcileOccurrenceNote(draft,occurrenceNoteContext({...current,statusRevision:3}));
    expect(occurrenceNoteText(cleared,context)).toBe("");
  });
});
