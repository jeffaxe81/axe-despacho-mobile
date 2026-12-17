import { ApiError } from "./api";

/**
 * A rejected session/permission is different from a transient network outage.
 * In those cases any previously rendered incident details must be revoked.
 *
 * Never infer revocation from TIMEOUT or NETWORK_ERROR: a disconnected agent
 * can still display a non-operational warning without claiming auth failure.
 */
const REVOKED_CODES = new Set([
  "UNAUTHORIZED", "UNAUTHENTICATED", "SESSION_EXPIRED",
  "FORBIDDEN", "PERMISSION_DENIED", "401", "403"
]);

export function isAccessRevoked(error: unknown): boolean {
  return error instanceof ApiError && typeof error.code === "string" && REVOKED_CODES.has(error.code.toUpperCase());
}

/** A malformed or wrong-scope snapshot must not leave incident details visible.
 * A disconnected agent is not automatically logged out, but invalid data
 * is never treated as the last known authorized snapshot.
 */
const INVALID_SNAPSHOT_CODES = new Set([
  "INVALID_RESPONSE", "INVALID_TENANT_SELECTION", "INVALID_ASSIGNMENTS",
  "TEAM_SCOPE_MISMATCH", "INCONSISTENT_TEAM_SNAPSHOT", "CONFLICT",
  "INCIDENT_UNCONFIRMED", "GPS_UNCONFIRMED"
]);
export function shouldDiscardAssignmentSnapshot(error: unknown): boolean {
  return isAccessRevoked(error) ||
    (error instanceof ApiError && typeof error.code === "string" &&
      INVALID_SNAPSHOT_CODES.has(error.code.toUpperCase()));
}
