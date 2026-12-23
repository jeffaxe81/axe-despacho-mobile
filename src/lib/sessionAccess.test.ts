import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { isAccessRevoked, shouldDiscardAssignmentSnapshot } from "./sessionAccess";

describe("mobile field session revocation", () => {
  it.each(["UNAUTHORIZED", "UNAUTHENTICATED", "SESSION_EXPIRED", "FORBIDDEN", "PERMISSION_DENIED", "401", "403"])(
    "revokes an authenticated field view on %s", (code) => {
      expect(isAccessRevoked(new ApiError("Acesso negado", code))).toBe(true);
    }
  );
  it.each(["NETWORK_ERROR", "TIMEOUT", "ABORTED", "INVALID_ASSIGNMENTS", "TEAM_SCOPE_MISMATCH", "500"])(
    "does not confuse transient/validation error %s with session revocation", (code) => {
      expect(isAccessRevoked(new ApiError("Erro", code))).toBe(false);
    }
  );
  it("does not infer revocation from arbitrary errors", () => {
    expect(isAccessRevoked(new Error("401"))).toBe(false);
    expect(isAccessRevoked(null)).toBe(false);
  });
});

describe("T09 — descartar snapshot inválido sem inventar revogação",()=>{
  it.each(["INVALID_RESPONSE","INVALID_TENANT_SELECTION","INVALID_ASSIGNMENTS","TEAM_SCOPE_MISMATCH","INCONSISTENT_TEAM_SNAPSHOT","CONFLICT","INCIDENT_UNCONFIRMED","GPS_UNCONFIRMED"])(
    "descarta dados não confiáveis em %s",(code)=>{
      const error=new ApiError("Dados inválidos",code);
      expect(shouldDiscardAssignmentSnapshot(error)).toBe(true);
      expect(isAccessRevoked(error)).toBe(false);
    });
  it.each(["401","403","SESSION_EXPIRED"])("descarta dados após revogação %s",(code)=>{
    expect(shouldDiscardAssignmentSnapshot(new ApiError("Acesso negado",code))).toBe(true);
  });
  it.each(["TIMEOUT","NETWORK_ERROR","ABORTED","RATE_LIMITED"])("não confunde %s com dados de outro escopo",(code)=>{
    expect(shouldDiscardAssignmentSnapshot(new ApiError("Falha temporária",code))).toBe(false);
  });
});
