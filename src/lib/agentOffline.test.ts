import { describe, expect, it } from "vitest";
import { offlineSummaryVerificationTime } from "./clientFreshness";
import {
  agentOfflineKey, AGENT_OFFLINE_TTL_MS, loadLastAuthorizedAssignments,
  saveLastAuthorizedAssignments, saveAgentNoteDraft, loadAgentNoteDraft,
  deleteAgentNoteDraft, discardStoredAssignmentSummaries,
} from "./agentOffline";
const scope = { userId: 9, organizationId: 2, teamId: 3 };
function memory() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    raw: store,
  };
}
const rows = [{ id: 15, code: "OCO-15", category: "Atendimento", status: "aceita", address: "NÃO PERSISTIR", description: "SEGREDO" }];
describe("AXED-F041/F042/F045/F046 — campo offline contido e sem replay", () => {
  it("salva somente quatro campos da lista autorizada, sem endereço/descrição", () => {
    const s = memory();
    saveLastAuthorizedAssignments(s, scope, rows, 1000);
    const raw = JSON.stringify([...s.raw.values()]);
    expect(raw).not.toContain("NÃO PERSISTIR");
    expect(raw).not.toContain("SEGREDO");
    expect(loadLastAuthorizedAssignments(s, scope, 1200)).toEqual([{ id: 15, code: "OCO-15", category: "Atendimento", status: "aceita" }]);
  });
  it("isola usuário, organização e equipe por chave e por envelope", () => {
    const s = memory();
    saveLastAuthorizedAssignments(s, scope, rows, 1000);
    expect(loadLastAuthorizedAssignments(s, { ...scope, organizationId: 4 }, 1001)).toEqual([]);
    expect(loadLastAuthorizedAssignments(s, { ...scope, userId: 10 }, 1001)).toEqual([]);
    const otherKey = agentOfflineKey({ ...scope, organizationId: 4 }, "list");
    s.setItem(otherKey, s.getItem(agentOfflineKey(scope, "list"))!);
    expect(loadLastAuthorizedAssignments(s, { ...scope, organizationId: 4 }, 1001)).toEqual([]);
  });
  it("expira em 15 minutos, remove payload expirado e rejeita relógio retrocedendo", () => {
    const s = memory();
    saveLastAuthorizedAssignments(s, scope, rows, 2000);
    expect(loadLastAuthorizedAssignments(s, scope, 1999)).toEqual([]);
    saveLastAuthorizedAssignments(s, scope, rows, 2000);
    expect(loadLastAuthorizedAssignments(s, scope, 2000 + AGENT_OFFLINE_TTL_MS)).toEqual([]);
    expect(s.getItem(agentOfflineKey(scope, "list"))).toBeNull();
  });
  it("rejeita cache adulterado e listas com campos inesperados", () => {
    const s = memory();
    const key = agentOfflineKey(scope, "list");
    s.setItem(key, JSON.stringify({ version: 1, scope, createdAt: 100, expiresAt: 100 + AGENT_OFFLINE_TTL_MS,
      payload: [{ id: 8, code: "OCO-8", category: "x", status: "inválido" }] }));
    expect(loadLastAuthorizedAssignments(s, scope, 110)).toEqual([]);
    expect(s.getItem(key)).toBeNull();
  });
  it("rascunho exige ação explícita; leitura não efetua envio remoto", () => {
    const s = memory();
    expect(loadAgentNoteDraft(s, scope, 15, 100)).toBeNull();
    saveAgentNoteDraft(s, scope, 15, "Atualização local", 100);
    expect(loadAgentNoteDraft(s, scope, 15, 101)).toBe("Atualização local");
    expect(loadAgentNoteDraft(s, scope, 16, 101)).toBeNull();
    deleteAgentNoteDraft(s, scope, 15);
    expect(loadAgentNoteDraft(s, scope, 15, 101)).toBeNull();
  });
  it("nega escopo inválido e notas muito grandes", () => {
    const s = memory();
    expect(() => saveAgentNoteDraft(s, { ...scope, teamId: 0 }, 15, "abc", 100)).toThrow();
    expect(() => saveAgentNoteDraft(s, scope, 15, "a".repeat(1001), 100)).toThrow();
  });
});

  // Regression: validation on the read side must reject stale or modified
  // envelopes with unredacted personal information.
describe("offline snapshots fail closed on unexpected fields and duplicates", () => {
  function writePayload(payload: unknown) {
    const store = memory();
    const key = agentOfflineKey(scope, "list");
    store.setItem(key, JSON.stringify({
      version:1,scope,createdAt:100,
      expiresAt:100 + AGENT_OFFLINE_TTL_MS,payload
    }));
    return {store,key};
  }
  it("removes envelopes containing address, descriptions or coordinates",()=>{
    const {store,key}=writePayload([{id:1,code:"OCO-1",category:"Vistoria",status:"aceita",
      address:"private",latitude:-27.5}]);
    expect(loadLastAuthorizedAssignments(store,scope,101)).toEqual([]);
    expect(store.getItem(key)).toBeNull();
  });
  it("refuses duplicate incidents and clears the snapshot",()=>{
    const item={id:1,code:"OCO-1",category:"Vistoria",status:"aceita"};
    const {store,key}=writePayload([item,{...item,status:"concluida"}]);
    expect(loadLastAuthorizedAssignments(store,scope,101)).toEqual([]);
    expect(store.getItem(key)).toBeNull();
  });
  it("refuses whitespace-only and control-character categories",()=>{
    const item={id:1,code:"OCO-1",category:" ",status:"aceita"};
    const {store}=writePayload([item]);
    expect(loadLastAuthorizedAssignments(store,scope,101)).toEqual([]);
    expect(()=>saveLastAuthorizedAssignments(store,scope,[{...item,category:"A\\nB"}],101)).not.toThrow();
    expect(()=>saveLastAuthorizedAssignments(store,scope,[{...item,category:"A\nB"}],101)).toThrow();
  });
});

describe("offline cache retention and tamper-proof envelope",()=>{
  const normal={version:1,scope,createdAt:1000,expiresAt:1000+AGENT_OFFLINE_TTL_MS,
    payload:[{id:15,code:"OCO-15",category:"Atendimento",status:"aceita"}]};
  const cases=[
    ["additional GPS field",{...normal,latitude:-27.5}],
    ["unexpected token",{...normal,token:"FORBIDDEN"}],
    ["nested scope secret",{...normal,scope:{...scope,password:"FORBIDDEN"}}],
    ["negative timestamp",{...normal,createdAt:-1,expiresAt:-1+AGENT_OFFLINE_TTL_MS}],
    ["fractional timestamp",{...normal,createdAt:1000.5,expiresAt:1000.5+AGENT_OFFLINE_TTL_MS}],
    ["oversized timestamp",{...normal,createdAt:Number.MAX_SAFE_INTEGER+1}],
    ["unexpected version",{...normal,version:2}],
  ] as const;
  it.each(cases)("rejects %s and scrubs unauthorized data",(_label,payload)=>{
    const s=memory();
    const key=agentOfflineKey(scope,"list");
    s.setItem(key,JSON.stringify(payload));
    expect(loadLastAuthorizedAssignments(s,scope,1001)).toEqual([]);
    expect(s.getItem(key)).toBeNull();
  });
  it("preserves valid redacted snapshot and exact expiry boundary",()=>{
    const s=memory();
    saveLastAuthorizedAssignments(s,scope,rows,2000);
    expect(loadLastAuthorizedAssignments(s,scope,2001)).toHaveLength(1);
    expect(loadLastAuthorizedAssignments(s,scope,2000+AGENT_OFFLINE_TTL_MS-1)).toHaveLength(1);
    expect(loadLastAuthorizedAssignments(s,scope,2000+AGENT_OFFLINE_TTL_MS)).toHaveLength(0);
  });
});

describe("F09/F10 — paridade de gravação offline", () => {
  it.each([-1, NaN, Infinity, 1000.5, Number.MAX_SAFE_INTEGER])("rejeita relógio inválido %s antes de persistir", now => {
    const s = memory();
    expect(() => saveLastAuthorizedAssignments(s, scope, rows, now)).toThrow(/Relógio/);
    expect(s.raw.size).toBe(0);
  });
  it("não persiste campos adicionais do escopo recebido", () => {
    const s = memory();
    const extendedScope = { ...scope, token: "NUNCA_PERSISTIR" };
    saveLastAuthorizedAssignments(s, extendedScope, rows, 1000);
    expect(s.getItem(agentOfflineKey(scope, "list"))).not.toContain("NUNCA_PERSISTIR");
    expect(loadLastAuthorizedAssignments(s, scope, 1001)).toHaveLength(1);
  });
});

it("repeated offline saves preserve the original server verification deadline",()=>{
  const s=memory();
  const verifiedAt=1000;
  for(const clickedAt of [1001,45_999,46_000]){
    const capture=offlineSummaryVerificationTime(true,true,verifiedAt,clickedAt);
    expect(capture).toBe(verifiedAt);
    if(capture===null)throw new Error("expected fresh snapshot");
    saveLastAuthorizedAssignments(s,scope,rows,capture);
  }
  expect(loadLastAuthorizedAssignments(s,scope,verifiedAt+AGENT_OFFLINE_TTL_MS-1)).toHaveLength(1);
  expect(loadLastAuthorizedAssignments(s,scope,verifiedAt+AGENT_OFFLINE_TTL_MS)).toHaveLength(0);
  expect(s.getItem(agentOfflineKey(scope,"list"))).toBeNull();
});

describe("rejected live snapshot invalidates both offline stores", () => {
  it("removes both copies while preserving another scope and draft", () => {
    const tab = memory(), device = memory();
    const other = { ...scope, organizationId: 4 };
    for (const store of [tab, device]) {
      saveLastAuthorizedAssignments(store, scope, rows, 1000);
      saveLastAuthorizedAssignments(store, other, rows, 1000);
      saveAgentNoteDraft(store, scope, 15, "Rascunho local", 1000);
    }
    expect(discardStoredAssignmentSummaries(scope, [() => tab, () => device])).toBe(true);
    for (const store of [tab, device]) {
      expect(loadLastAuthorizedAssignments(store, scope, 1001)).toEqual([]);
      expect(loadLastAuthorizedAssignments(store, other, 1001)).toHaveLength(1);
      expect(loadAgentNoteDraft(store, scope, 15, 1001)).toBe("Rascunho local");
    }
  });
  it("continues clearing accessible stores when another fails", () => {
    const device = memory();
    saveLastAuthorizedAssignments(device, scope, rows, 1000);
    expect(discardStoredAssignmentSummaries(scope, [
      () => { throw new Error("storage unavailable"); }, () => device,
    ])).toBe(false);
    expect(loadLastAuthorizedAssignments(device, scope, 1001)).toEqual([]);
  });
  it("rejects a silent removal failure", () => {
    const tab = memory();
    saveLastAuthorizedAssignments(tab, scope, rows, 1000);
    expect(discardStoredAssignmentSummaries(scope, [
      () => ({ getItem: tab.getItem, removeItem: () => {} }),
    ])).toBe(false);
  });
});
