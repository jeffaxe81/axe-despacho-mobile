import {afterEach,describe,expect,it,vi} from "vitest";
import superjson from "superjson";
import {Capacitor} from "@capacitor/core";
import {api,ApiError} from "./api";

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe("authenticated field queries",()=>{
  const prepare=(origin="https://central.example")=>{
    vi.stubGlobal("window",{location:{origin}});
    vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(false);
  };
  it("Android WebView remains blocked before any authenticated network request",async()=>{
    vi.stubGlobal("window",{location:{origin:"capacitor://localhost"}});
    vi.spyOn(Capacitor,"isNativePlatform").mockReturnValue(true);
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    const attempts=[
      ()=>api.me(),
      ()=>api.login("agent","example-password"),
      ()=>api.logout(),
      ()=>api.tenant(),
      ()=>api.access(),
      ()=>api.assignments(8),
      ()=>api.respond(8,100,true),
      ()=>api.transition(8,100,"aceita","em_atendimento","Equipe assumiu"),
      ()=>api.recordPosition(8,9,{latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date()})
    ];
    for(const execute of attempts) {
      await expect(execute()).rejects.toMatchObject({code:"NATIVE_AUTH_PENDING"});
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses same-origin cookie, tenant-scoped read and SuperJSON",async()=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({rows:[],total:0})}})
    });
    vi.stubGlobal("fetch",fetchMock);
    expect(await api.assignments(8)).toEqual({rows:[],total:0});
    const [url,options]=fetchMock.mock.calls[0] as [string,RequestInit];
    expect(new URL(url).origin).toBe("https://central.example");
    expect(new URL(url).pathname).toBe("/api/trpc/incidents.list");
    expect((options.headers as Record<string,string>)["x-organization-id"]).toBe("8");
    expect(options.credentials).toBe("include");
    expect(options.cache).toBe("no-store");
  });
  it.each(["http://central.example","http://192.168.1.50:5173","file://"])(
    "refuses cookie-backed API over insecure origin %s before network access",async(origin)=>{
      prepare(origin);
      const fetchMock=vi.fn();
      vi.stubGlobal("fetch",fetchMock);
      await expect(api.login("agent","example-password")).rejects.toMatchObject({code:"INSECURE_TRANSPORT"});
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );
  it.each(["http://localhost:5173","http://127.0.0.1:5173","http://[::1]:5173"])(
    "allows loopback HTTP strictly for local development: %s",async(origin)=>{
      prepare(origin);
      const fetchMock=vi.fn().mockResolvedValue({
        ok:true,status:200,json:async()=>({result:{data:superjson.serialize(null)}})
      });
      vi.stubGlobal("fetch",fetchMock);
      await expect(api.me()).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((fetchMock.mock.calls[0][1] as RequestInit).redirect).toBe("error");
    }
  );
  it("rejects automatic redirects of credential-bearing login requests",async()=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({})}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await api.login("agent","example-password");
    const [url,options]=fetchMock.mock.calls[0] as [string,RequestInit];
    expect(new URL(url).origin).toBe("https://central.example");
    expect(options.credentials).toBe("include");
    expect(options.redirect).toBe("error");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("does not retry a rejected redirect or ambiguous HTTP failure",async()=>{
    prepare();
    const fetchMock=vi.fn().mockRejectedValue(new TypeError("fetch redirect rejected"));
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.login("agent","example-password")).rejects.toMatchObject({code:"NETWORK_ERROR"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][1] as RequestInit).redirect).toBe("error");
  });
  it("sends a team active-status filter supported by the central",async()=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({rows:[],total:0})}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await api.assignments(8,undefined,"pausada");
    const [url,options]=fetchMock.mock.calls[0] as [string,RequestInit];
    const input=superjson.deserialize<Record<string,unknown>>(
      JSON.parse(new URL(url).searchParams.get("input")!)
    );
    expect(input).toEqual({page:1,pageSize:100,status:"pausada"});
    expect((options.headers as Record<string,string>)["x-organization-id"]).toBe("8");
  });
  it.each([1,2])("always sends the central's positive status revision: %s",async(revision)=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({
        id:100,status:"em_atendimento",statusRevision:revision+1
      })}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",revision);
    const [url,options]=fetchMock.mock.calls[0] as [string,RequestInit];
    expect(new URL(url).pathname).toBe("/api/trpc/incidents.transition");
    const input=superjson.deserialize<Record<string,unknown>>(JSON.parse(options.body as string));
    expect(input.expectedStatusRevision).toBe(revision);
  });
  it.each([undefined,0,-1,1.5,Number.NaN,Number.MAX_SAFE_INTEGER+1])("rejects absent or invalid status revision %s before network mutation",async(revision)=>{
    prepare();
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    await expect(Promise.resolve().then(()=>api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",revision)))
      .rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([true,false])("includes observed revision in accept/decline (accepted=%s)",async(accepted)=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({
        id:100,status:accepted?"aceita":"aguardando_despacho",statusRevision:8
      })}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await api.respond(8,100,accepted,7);
    const [url,options]=fetchMock.mock.calls[0] as [string,RequestInit];
    expect(new URL(url).pathname).toBe("/api/trpc/incidents.respondToAssignment");
    const input=superjson.deserialize<Record<string,unknown>>(JSON.parse(options.body as string));
    expect(input).toEqual({incidentId:100,accepted,expectedStatusRevision:7});
    expect((options.headers as Record<string,string>)["x-organization-id"]).toBe("8");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each([undefined,0,-1,1.5,Number.NaN,Number.MAX_SAFE_INTEGER+1])("rejects missing or invalid dispatch revision %s before write",async(revision)=>{
    prepare();
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.respond(8,100,true,revision)).rejects.toMatchObject({code:"INVALID_ASSIGNMENTS"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([null,{},[],{success:true},{id:101,status:"em_atendimento",statusRevision:8},
    {id:100,status:"aceita",statusRevision:8},{id:100,status:"em_atendimento",statusRevision:7},
    {id:100,status:"em_atendimento",statusRevision:9},{id:100,status:"em_atendimento",statusRevision:"8"}])(
      "rejects an unconfirmed transition without retry: %j",async(data)=>{
        prepare();
        const fetchMock=vi.fn().mockResolvedValue({
          ok:true,status:200,json:async()=>({result:{data:superjson.serialize(data)}})
        });
        vi.stubGlobal("fetch",fetchMock);
        await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7))
          .rejects.toMatchObject({code:"INCIDENT_UNCONFIRMED"});
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });
  it.each([true,false])("rejects a stale acknowledgement of accept/decline (accepted=%s)",async(accepted)=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({
        id:100,status:accepted?"aceita":"aguardando_despacho",statusRevision:7
      })}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.respond(8,100,accepted,7)).rejects.toMatchObject({code:"INCIDENT_UNCONFIRMED"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("accepts the exact incident acknowledgement with the new revision",async()=>{
    prepare();
    const data={id:100,status:"em_atendimento",statusRevision:8};
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize(data)}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7)).resolves.toEqual(data);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("never retries a stale accept after the central returns conflict",async()=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({
      ok:false,status:409,json:async()=>({error:{json:{data:{code:"CONFLICT"}}}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.respond(8,100,true,7)).rejects.toMatchObject({code:"CONFLICT"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("does not replay GPS after an unavailable Central; a fresh read precedes an explicit new fix",async()=>{
    prepare();
    const success=(data:unknown)=>({ok:true,status:200,json:async()=>({result:{data:superjson.serialize(data)}})});
    const fetchMock=vi.fn().mockResolvedValueOnce({ok:false,status:503,json:async()=>({})})
      .mockResolvedValueOnce(success({rows:[],total:0}))
      .mockImplementationOnce(async(_url:unknown,options:RequestInit)=>{
        const {captureId}=superjson.deserialize<{captureId:string}>(JSON.parse(String(options.body)));
        return success({success:true,captureId});
      });
    vi.stubGlobal("fetch",fetchMock);
    const point={latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(Date.now()-15000)};
    await expect(api.recordPosition(8,9,point)).rejects.toMatchObject({code:"SERVER_ERROR"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await api.assignments(8);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await api.recordPosition(8,9,{...point,capturedAt:new Date()});
    expect(fetchMock.mock.calls.map(([,options])=>options.method)).toEqual(["POST","GET","POST"]);
    const first=superjson.deserialize<{captureId:string}>(JSON.parse(fetchMock.mock.calls[0][1].body));
    const second=superjson.deserialize<{captureId:string}>(JSON.parse(fetchMock.mock.calls[2][1].body));
    expect(first.captureId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second.captureId).not.toBe(first.captureId);
  });
  it.each([null,{},false,[],{success:false},{success:"true"},{success:1},
    {success:true},{success:true,captureId:null},
    {success:true,captureId:"b52453cb-98ca-44ca-8e7e-a6de1aa7c042"}])(
    "rejects GPS HTTP 200 without an explicit affirmative Central acknowledgement: %j",async(data)=>{
      prepare();
      const fetchMock=vi.fn().mockResolvedValue({
        ok:true,status:200,json:async()=>({result:{data:superjson.serialize(data)}})
      });
      vi.stubGlobal("fetch",fetchMock);
      await expect(api.recordPosition(8,9,{
        latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(),
        captureId:"b52453cb-98ca-44ca-8e7e-a6de1aa7c041"
      })).rejects.toMatchObject({code:"GPS_UNCONFIRMED"});
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  it("accepts only an affirmative GPS acknowledgement with the original capture ID and no retry",async()=>{
    prepare();
    const captureId="b52453cb-98ca-44ca-8e7e-a6de1aa7c041";
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({success:true,captureId})}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(),captureId}))
      .resolves.toEqual({success:true,captureId});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(superjson.deserialize(JSON.parse(fetchMock.mock.calls[0][1].body))).toMatchObject({captureId});
  });
  it("sends the exact durable sequence and device with the original UUID on explicit replay",async()=>{
    prepare();
    const captureId="b52453cb-98ca-44ca-8e7e-a6de1aa7c041";
    const position={latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(Date.now()-1234),
      captureId,sequence:21,deviceId:"synthetic_gps_device_01"};
    const fetchMock=vi.fn().mockRejectedValueOnce(new TypeError("response lost")).mockResolvedValueOnce({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({success:true,captureId})}})
    });
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,position)).rejects.toMatchObject({code:"NETWORK_ERROR"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(api.recordPosition(8,9,position)).resolves.toEqual({success:true,captureId});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for(const [,options] of fetchMock.mock.calls){
      expect(superjson.deserialize(JSON.parse(options.body))).toEqual({teamId:9,...position});
    }
  });
  it.each([
    {sequence:1},{deviceId:"synthetic_gps_device_01"},
    {sequence:0,deviceId:"synthetic_gps_device_01"},
    {sequence:2147483648,deviceId:"synthetic_gps_device_01"},
    {sequence:1.5,deviceId:"synthetic_gps_device_01"},
    {sequence:1,deviceId:"short"},
    {sequence:1,deviceId:"synthetic_gps_device_01\n"},
    {sequence:1,deviceId:"synthetic_gps_device_01",captureId:undefined},
  ])("rejects invalid sequenced GPS metadata before network: %j",async(patch)=>{
    prepare();
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{latitude:0,longitude:0,accuracyMeters:10,capturedAt:new Date(),
      captureId:"b52453cb-98ca-44ca-8e7e-a6de1aa7c041",...patch})).rejects.toMatchObject({code:"INVALID_GPS_SEQUENCE"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects malformed GPS capture IDs without an authenticated write",async()=>{
    prepare();
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(),captureId:"malformed"})).rejects.toMatchObject({code:"INVALID_GPS_CAPTURE"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("passes an explicit capture ID unchanged, and never retries a lost response",async()=>{
    prepare();
    const captureId="b52453cb-98ca-44ca-8e7e-a6de1aa7c041";
    const fetchMock=vi.fn().mockRejectedValue(new TypeError("response lost"));
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(),captureId})).rejects.toMatchObject({code:"NETWORK_ERROR"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(superjson.deserialize(JSON.parse(fetchMock.mock.calls[0][1].body))).toMatchObject({captureId});
  });
  it.each([
    {latitude:91},{latitude:NaN},{longitude:-181},{longitude:Infinity},
    {accuracyMeters:undefined},{accuracyMeters:-1},{accuracyMeters:251},
    {capturedAt:new Date(NaN)},{capturedAt:new Date(0)},{capturedAt:new Date("2100-01-01")}
  ])("rejects invalid GPS data before opening the authenticated network: %j",async(patch)=>{
    prepare();
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{
      latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date(),...patch
    })).rejects.toMatchObject({code:"INVALID_GPS_POSITION"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([[0,9],[8,0],[8,-9],[1.5,9],[8,Number.MAX_SAFE_INTEGER+1]])(
    "rejects invalid GPS scope %s/%s without a network request",async(org,team)=>{
      prepare();
      const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
      await expect(api.recordPosition(org,team,{
        latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date()
      })).rejects.toMatchObject({code:"INVALID_GPS_SCOPE"});
      expect(fetchMock).not.toHaveBeenCalled();
    });
  it("does not allow extraneous runtime properties to override the GPS tenant or team",async()=>{
    prepare();
    const capturedAt=new Date(),captureId="b52453cb-98ca-44ca-8e7e-a6de1aa7c041";
    const fetchMock=vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>({result:{data:superjson.serialize({success:true,captureId})}})
    });
    vi.stubGlobal("fetch",fetchMock);
    const injected={latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt,captureId,
      organizationId:999,teamId:999,foreignMetadata:"discard"};
    await expect(api.recordPosition(8,9,injected)).resolves.toEqual({success:true,captureId});
    const [,options]=fetchMock.mock.calls[0] as [string,RequestInit];
    expect((options.headers as Record<string,string>)["x-organization-id"]).toBe("8");
    expect(superjson.deserialize(JSON.parse(options.body as string))).toEqual({
      teamId:9,latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt,captureId
    });
  });
  it("does not parse or retry rate-limited GPS and incident mutations",async()=>{
    prepare();
    const json=vi.fn(()=>new Promise<never>(()=>{}));
    const fetchMock=vi.fn().mockResolvedValue({ok:false,status:429,json});
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7))
      .rejects.toMatchObject({code:"RATE_LIMITED"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(api.recordPosition(8,9,{latitude:-27.1,longitude:-48.6,accuracyMeters:10,capturedAt:new Date()}))
      .rejects.toMatchObject({code:"RATE_LIMITED"});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(json).not.toHaveBeenCalled();
  });
  it("treats HTTP conflict as authoritative without parsing or retrying the response",async()=>{
    prepare();
    const json=vi.fn(()=>new Promise<never>(()=>{}));
    const fetchMock=vi.fn().mockResolvedValue({ok:false,status:409,json});
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7))
      .rejects.toMatchObject({code:"CONFLICT"});
    expect(json).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("does not replay an ambiguous transition on reconnect; only a fresh read observes the committed revision",async()=>{
    prepare();
    let revision=7, status="aceita", writes=0;
    const fetchMock=vi.fn(async (url:string,options:RequestInit)=>{
      if(options.method==="POST"){
        writes++;
        const input=superjson.deserialize<{expectedStatusRevision:number;nextStatus:string}>(JSON.parse(options.body as string));
        if(input.expectedStatusRevision!==revision)return {ok:false,status:409,json:async()=>({})};
        revision++;status=input.nextStatus;
        throw new TypeError("Response lost after simulated Central commit");
      }
      expect(new URL(url).pathname).toBe("/api/trpc/incidents.list");
      return {ok:true,status:200,json:async()=>({result:{data:superjson.serialize({rows:[{incident:{id:100,status,statusRevision:revision}}],total:1})}})};
    });
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7))
      .rejects.toMatchObject({code:"NETWORK_ERROR"});
    expect(writes).toBe(1);
    const fresh=await api.assignments(8);
    expect(fresh.rows[0].incident).toMatchObject({status:"em_atendimento",statusRevision:8});
    expect(writes).toBe(1);
    // A manually repeated old revision conflicts, and never mutates again.
    await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7))
      .rejects.toMatchObject({code:"CONFLICT"});
    expect(writes).toBe(2);
    expect(revision).toBe(8);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it.each([500,502,503,504])("never replays a mutation after HTTP %s or trusts the error body",async(status)=>{
    prepare();
    const json=vi.fn(()=>new Promise<never>(()=>{}));
    const get=vi.fn().mockResolvedValueOnce({ok:false,status,json})
      .mockResolvedValueOnce({ok:true,status:200,json:async()=>({result:{data:superjson.serialize({
        rows:[{incident:{id:100,status:"aceita",statusRevision:7}}],total:1
      })}})});
    vi.stubGlobal("fetch",get);
    await expect(api.transition(8,100,"aceita","em_atendimento","Equipe assumiu",7))
      .rejects.toMatchObject({code:"SERVER_ERROR"});
    expect(json).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
    const fresh=await api.assignments(8);
    expect(fresh.rows[0].incident).toMatchObject({status:"aceita",statusRevision:7});
    expect(get.mock.calls.map(([,options])=>options.method)).toEqual(["POST","GET"]);
  });
  it("rejects a successful-looking RPC payload from a failed gateway",async()=>{
    prepare();
    const json=vi.fn(async()=>({result:{data:superjson.serialize({rows:[],total:0})}}));
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false,status:503,json}));
    await expect(api.assignments(8)).rejects.toMatchObject({code:"SERVER_ERROR"});
    expect(json).not.toHaveBeenCalled();
  });
  it("reconnect reads request fresh Central data rather than an HTTP cache entry",async()=>{
    prepare();
    let revision=7;
    const fetchMock=vi.fn(async (_url:string,options:RequestInit)=>{
      expect(options.cache).toBe("no-store");
      expect(options.method).toBe("GET");
      return {ok:true,status:200,json:async()=>({result:{data:superjson.serialize({
        rows:[{incident:{id:100,status:"despachada",statusRevision:revision}}],total:1,
      })}})};
    });
    vi.stubGlobal("fetch",fetchMock);
    expect((await api.assignments(8)).rows[0].incident.statusRevision).toBe(7);
    revision=8;
    expect((await api.assignments(8)).rows[0].incident.statusRevision).toBe(8);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("cancels queries before sending anything if switching tenant",async()=>{
    prepare();
    const fetchMock=vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    const controller=new AbortController();controller.abort();
    await expect(api.assignments(8,controller.signal)).rejects.toMatchObject({code:"ABORTED"});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([401,403])("preserves HTTP %s when structured tRPC code is missing",async(status)=>{
    prepare();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({
      ok:false,status,json:async()=>({error:{message:"Acesso negado"}})
    }));
    await expect(api.assignments(8)).rejects.toMatchObject({code:String(status)});
  });
  it.each([401,403])("revokes access on HTTP %s even with unparseable body",async(status)=>{
    prepare();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({
      ok:false,status,json:async()=>{throw new SyntaxError("unexpected response");}
    }));
    await expect(api.assignments(8)).rejects.toMatchObject({code:String(status)});
  });
  it.each([401,403])("rejects HTTP %s before attempting to parse the body",async(status)=>{
    prepare();
    const json=vi.fn(()=>new Promise<never>(()=>{}));
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false,status,json}));
    await expect(api.assignments(8)).rejects.toMatchObject({code:String(status)});
    expect(json).not.toHaveBeenCalled();
  });
  it("prefers HTTP authentication denial over an inconsistent RPC body",async()=>{
    prepare();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({
      ok:false,status:401,
      json:async()=>({error:{message:"Acesso negado",json:{data:{code:"RPC_ERROR"}}}})
    }));
    await expect(api.assignments(8)).rejects.toMatchObject({code:"401"});
  });
  it("rejects a malformed 200 response instead of trusting it",async()=>{
    prepare();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({
      ok:true,status:200,json:async()=>null
    }));
    await expect(api.assignments(8)).rejects.toMatchObject({code:"INVALID_RESPONSE"});
  });
  it("returns a controlled network error, never a queued write",async()=>{
    prepare();
    vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(api.assignments(8)).rejects.toMatchObject({code:"NETWORK_ERROR"});
    expect(new ApiError("x","UNKNOWN").name).toBe("ApiError");
  });
  it.each([
    [200,new TypeError("stream interrupted"),"NETWORK_ERROR"],
    [200,new SyntaxError("malformed JSON"),"INVALID_RESPONSE"],
    [400,new TypeError("stream interrupted"),"INVALID_RESPONSE"],
    [403,new TypeError("stream interrupted"),"403"],
    [409,new TypeError("stream interrupted"),"CONFLICT"]
  ] as const)("classifies GPS body loss after HTTP %s as appropriate",async(status,error,code)=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({status,ok:status===200,json:async()=>{throw error;}});
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{latitude:-27,longitude:-48,accuracyMeters:10,
      capturedAt:new Date(),captureId:"a1111111-1111-4111-8111-111111111111"})).rejects.toMatchObject({code});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each(["NETWORK_ERROR","TIMEOUT"])("does not offer recovery for remote GPS rejection %s",async(code)=>{
    prepare();
    const fetchMock=vi.fn().mockResolvedValue({status:400,ok:false,
      json:async()=>({error:{json:{data:{code}}}})});
    vi.stubGlobal("fetch",fetchMock);
    await expect(api.recordPosition(8,9,{latitude:-27,longitude:-48,accuracyMeters:10,
      capturedAt:new Date(),captureId:"a1111111-1111-4111-8111-111111111111"})).rejects.toMatchObject({code:"RPC_ERROR"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("carries the Central revision through acceptance, start, pause, resume and completion",async()=>{
    prepare();
    const steps=["despachada","aceita","em_atendimento","pausada","em_atendimento","concluida"] as const;
    let index=0;
    const transport=vi.fn(async(url:string,options:RequestInit)=>{
      const input=superjson.deserialize<Record<string,unknown>>(JSON.parse(String(options.body)));
      expect(new URL(url).pathname).toBe("/api/trpc/incidents."+(index===0?"respondToAssignment":"transition"));
      expect(new Headers(options.headers).get("x-organization-id")).toBe("8");
      expect(input.incidentId).toBe(100);
      expect(input.expectedStatusRevision).toBe(7+index);
      if(index===0)expect(input.accepted).toBe(true);
      else{
        expect(input.expectedStatus).toBe(steps[index]);
        expect(input.nextStatus).toBe(steps[index+1]);
      }
      index++;
      return {ok:true,status:200,json:async()=>({result:{data:superjson.serialize({
        id:100,status:steps[index],statusRevision:7+index
      })}})};
    });
    vi.stubGlobal("fetch",transport);
    let ack=await api.respond(8,100,true,7) as {statusRevision:number};
    for(let i=1;i<steps.length-1;i++){
      ack=await api.transition(8,100,steps[i],steps[i+1],"Registro de teste",ack.statusRevision) as {statusRevision:number};
    }
    expect(ack).toEqual({id:100,status:"concluida",statusRevision:12});
    expect(transport).toHaveBeenCalledTimes(5);
  });
});
