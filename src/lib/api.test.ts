import {describe,it,expect,vi} from "vitest";
import {api,ApiError,assertNativeApiAuthenticationReady} from "./api";
describe("falhas de API não devem liberar escrita offline",()=>{
  it("bloqueia qualquer requisição do WebView nativo enquanto não houver auth própria",()=>{
    expect(()=>assertNativeApiAuthenticationReady(true)).toThrowError(/autenticação seguro/);
    expect(()=>assertNativeApiAuthenticationReady(false)).not.toThrow();
    try{assertNativeApiAuthenticationReady(true);}catch(e){expect((e as ApiError).code).toBe("NATIVE_AUTH_PENDING");}
  });
  it("representa falhas sem persistir credenciais",()=>{
    const e=new ApiError("Servidor indisponível","UNAUTHORIZED");
    expect(e.code).toBe("UNAUTHORIZED");
    expect(e.name).toBe("ApiError");
  });
});

describe("dispatch response revision fence",()=>{
  it.each([undefined,0,-1,1.5,NaN,Infinity])("blocks invalid revision %s before transport",async revision=>{
    const fetchSpy=vi.fn();vi.stubGlobal("fetch",fetchSpy);
    try{
      for(const accepted of [true,false])await expect(api.respond(8,9,accepted,revision)).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
      expect(fetchSpy).not.toHaveBeenCalled();
    }finally{vi.unstubAllGlobals();}
  });
});
