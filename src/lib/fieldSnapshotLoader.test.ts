import {describe,it,expect,vi,afterEach} from "vitest";
import {api,ApiError} from "./api";
import {loadFieldAssignments} from "./fieldSnapshotLoader";
afterEach(()=>vi.restoreAllMocks());
describe("F72 field snapshot rollout",()=>{
  it("keeps legacy four reads when rollout is disabled",async()=>{
    const legacy=vi.spyOn(api,"assignments").mockResolvedValue({rows:[],total:0});
    const consolidated=vi.spyOn(api,"fieldSnapshot");
    expect(await loadFieldAssignments(9,8,undefined,false)).toEqual({rows:[],total:0,activeCount:0});
    expect(legacy).toHaveBeenCalledTimes(4);
    expect(consolidated).not.toHaveBeenCalled();
  });
  it("makes one consolidated query when explicitly enabled",async()=>{
    const legacy=vi.spyOn(api,"assignments");
    const consolidated=vi.spyOn(api,"fieldSnapshot").mockResolvedValue({rows:[],total:0,activeCount:0});
    expect(await loadFieldAssignments(9,8,undefined,true)).toEqual({rows:[],total:0,activeCount:0});
    expect(consolidated).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
  });
  it.each(["FORBIDDEN","UNAUTHORIZED","NOT_FOUND","NETWORK_ERROR"])("never downgrades after %s",async code=>{
    const legacy=vi.spyOn(api,"assignments");
    vi.spyOn(api,"fieldSnapshot").mockRejectedValue(new ApiError("Denied",code));
    await expect(loadFieldAssignments(9,8,undefined,true)).rejects.toMatchObject({code});
    expect(legacy).not.toHaveBeenCalled();
  });
  it("rejects a cancelled response",async()=>{
    const controller=new AbortController();
    vi.spyOn(api,"fieldSnapshot").mockImplementation(async()=>{
      controller.abort();return {rows:[],total:0,activeCount:0};
    });
    await expect(loadFieldAssignments(9,8,controller.signal,true)).rejects.toMatchObject({code:"ABORTED"});
  });
});
