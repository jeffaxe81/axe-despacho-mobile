import {afterEach,describe,expect,it,vi} from "vitest";
import {Capacitor} from "@capacitor/core";
import {api} from "./api";
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("Frente 09 — mensagens de API sem segredos nem dados de outro tenant",()=>{
  it.each([
    [401,"401","Sessão expirada"],
    [403,"403","Acesso não autorizado"],
    [500,"SERVER_ERROR","falha temporária"],
    [503,"SERVER_ERROR","falha temporária"],
  ] as const)("redige resposta HTTP %s e não repete a requisição",async(status,code,message)=>{
    vi.stubGlobal("window",{location:{origin:"https://central.example"}});
    vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
    const fetchMock=vi.fn().mockResolvedValue({
      ok:false,status,
      json:async()=>({error:{json:{message:"SECRET user=42 org=99 token=abc",data:{code:"FORBIDDEN"}}}}),
    });
    vi.stubGlobal("fetch",fetchMock);
    let captured:unknown;
    try{await api.respond(10,123,true,1);}catch(error){captured=error;}
    expect(captured).toMatchObject({code});
    expect((captured as Error).message).toContain(message);
    expect((captured as Error).message).not.toMatch(/SECRET|token|org=99|user=42/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("logical RPC failures never disclose server diagnostics",()=>{
  it.each([[200,"UNAUTHORIZED"],[200,"FORBIDDEN"],[400,"BAD_REQUEST"],[409,"CONFLICT"],[200,"SECRET_CODE"]] as const)(
    "sanitizes HTTP %s / RPC %s",async(status,rpcCode)=>{
      vi.stubGlobal("window",{location:{origin:"https://central.example"}});
      vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
      const fetchMock=vi.fn().mockResolvedValue({ok:status===200,status,
        json:async()=>({error:{json:{message:"SECRET org=99",data:{code:rpcCode}}}})});
      vi.stubGlobal("fetch",fetchMock);
      let captured:unknown;
      try{await api.respond(10,123,true,1);}catch(error){captured=error;}
      expect(captured).toMatchObject({code:rpcCode==="SECRET_CODE"?"RPC_ERROR":rpcCode});
      expect((captured as Error).message).not.toMatch(/SECRET|org=99/);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
