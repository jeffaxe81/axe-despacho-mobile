import {afterEach,describe,expect,it,vi} from "vitest";
import {Capacitor} from "@capacitor/core";
import {api,ApiError,ClosureFormError} from "./api";
import {isAccessRevoked} from "./sessionAccess";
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
    try{await api.respond(10,123,true,7);}catch(error){captured=error;}
    expect(captured).toMatchObject({code});
    expect((captured as Error).message).toContain(message);
    expect((captured as Error).message).not.toMatch(/SECRET|token|org=99|user=42/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("contrato RPC Central/Mobile para revogação e erros malformados",()=>{
  it.each(["UNAUTHORIZED","UNAUTHENTICATED","SESSION_EXPIRED","FORBIDDEN","PERMISSION_DENIED"])("reconhece revogação RPC %s mesmo com HTTP 200",async(code)=>{
    vi.stubGlobal("window",{location:{origin:"https://central.example"}});
    vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
    const fetchMock=vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({error:{json:{message:"SECRET tenant=99",data:{code}},data:{code:"RPC_ERROR"}}})});
    vi.stubGlobal("fetch",fetchMock);
    const failure=await api.respond(10,123,true,7).catch(error=>error);
    expect(failure).toBeInstanceOf(ApiError);
    if(!(failure instanceof ApiError))throw new Error("expected ApiError");
    expect(failure).toMatchObject({code});
    expect(failure.message).not.toMatch(/SECRET|tenant=99/);
    expect(isAccessRevoked(failure)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each([{},[],null,7,"\nBAD","x".repeat(65)])("rejeita código não contratual %j sem romper a revogação local",async(code)=>{
    vi.stubGlobal("window",{location:{origin:"https://central.example"}});
    vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,status:200,json:async()=>({error:{json:{message:"SECRET",data:{code}}}})}));
    const failure=await api.assignments(10).catch(error=>error);
    if(!(failure instanceof ApiError))throw new Error("expected ApiError");
    expect(failure).toMatchObject({code:"INVALID_RESPONSE"});
    expect(failure.message).not.toContain("SECRET");
    expect(isAccessRevoked(failure)).toBe(false);
  });
});

describe("redação de mensagens RPC não relacionadas à autenticação",()=>{
  it.each(["CONFLICT","BAD_REQUEST","PRECONDITION_FAILED","INTERNAL_SERVER_ERROR","RPC_ERROR"])(
    "não exibe texto remoto sensível para %s",async(code)=>{
      vi.stubGlobal("window",{location:{origin:"https://central.example"}});
      vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
      const fetchMock=vi.fn().mockResolvedValue({ok:false,status:400,json:async()=>({
        error:{json:{message:"SECRET tenant=99 SQL password=example",data:{code}}}
      })});
      vi.stubGlobal("fetch",fetchMock);
      const failure=await api.respond(10,123,true,7).catch(error=>error);
      expect(failure).toBeInstanceOf(ApiError);
      expect(failure).toMatchObject({code});
      expect((failure as Error).message).not.toMatch(/SECRET|tenant=99|SQL|password/);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

it("identifica a pendência apenas no encerramento com HTTP 412 e código esperado",async()=>{
  vi.stubGlobal("window",{location:{origin:"https://central.example"}});
  vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
  const send=vi.fn().mockResolvedValue({
    ok:false,status:412,json:async()=>({error:{json:{message:"SECRET",data:{code:"PRECONDITION_FAILED"}}}}),
  });
  vi.stubGlobal("fetch",send);
  await expect(api.transition(10,123,"em_atendimento","concluida","Fim",7)).rejects.toBeInstanceOf(ClosureFormError);
  await expect(api.transition(10,123,"em_atendimento","pausada","Pausa",7)).rejects.not.toBeInstanceOf(ClosureFormError);
  expect(send).toHaveBeenCalledTimes(2);
});
