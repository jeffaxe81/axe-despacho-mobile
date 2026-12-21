import {describe,it,expect,vi} from "vitest";
import {selectOccurrenceCard} from "./occurrenceCardSelection";

describe("Selecting loaded occurrence cards",()=>{
  it("pins the automatically selected occurrence without clearing the note",()=>{
    const select=vi.fn(),clear=vi.fn();
    selectOccurrenceCard(7,7,select,clear);
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith(7);
    expect(clear).not.toHaveBeenCalled();
  });
  it("keeps the Android demo signature and PDF when reselecting the shown incident",()=>{
    const signature={incidentId:90003},pdf={incidentId:90003};
    let preview:typeof signature|null=signature,hash:typeof pdf|null=pdf;
    selectOccurrenceCard(90003,90003,()=>{},()=>{preview=null;hash=null;});
    expect(preview).toBe(signature);
    expect(hash).toBe(pdf);
  });
  it("clears transient work when switching to another incident",()=>{
    const select=vi.fn(),clear=vi.fn();
    selectOccurrenceCard(7,8,select,clear);
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith(8);
    expect(clear).toHaveBeenCalledTimes(1);
  });
  it("clears obsolete transient work when no incident is currently displayed",()=>{
    const select=vi.fn(),clear=vi.fn();
    selectOccurrenceCard(undefined,7,select,clear);
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith(7);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
