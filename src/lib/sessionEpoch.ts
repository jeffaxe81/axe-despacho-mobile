/**
 * Volatile epoch for authenticated work in the field client.
 *
 * A new epoch invalidates every pending Promise continuation from the old
 * identity, organization or logout attempt. Epochs are Symbols and are never
 * persisted, transmitted or derived from personal data.
 *
 * This is a client-side defense in depth; backend authorization remains
 * mandatory for every query and mutation.
 */
export class SessionEpoch {
  private epoch: symbol = Symbol("field-session");
  // A scope ticket survives connectivity/foreground invalidation, but not
  // changes to the authorized identity or tenant. Only definitive denials
  // may use it; successful results must still match the work epoch.
  private authorizationScope: symbol = Symbol("field-authorization-scope");
  private authorized = false;
  private authenticationPending = false;

  snapshot(): symbol {
    return this.epoch;
  }

  isCurrent(ticket: symbol): boolean {
    return ticket === this.epoch;
  }

  isOperational(ticket: symbol): boolean {
    return this.isCurrent(ticket) && this.authorized;
  }

  authorizationSnapshot(): symbol {
    return this.authorizationScope;
  }

  isAuthorizedScope(ticket: symbol): boolean {
    return this.authorized && ticket === this.authorizationScope;
  }

  beginAuthentication(): symbol {
    this.authorizationScope = Symbol("field-authorization-scope");
    this.authorized = false;
    this.authenticationPending = true;
    this.epoch = Symbol("field-authentication");
    return this.epoch;
  }

  grant(ticket: symbol): boolean {
    if (!this.authenticationPending || !this.isCurrent(ticket)) return false;
    this.authenticationPending = false;
    this.authorized = true;
    return true;
  }

  changeScope(): symbol {
    if (this.authorized) this.authorizationScope = Symbol("field-authorization-scope");
    return this.invalidateSnapshot();
  }

  invalidateSnapshot(): symbol {
    // A network/visibility notification during initial login must not cancel
    // authentication and leave the initial loading view stranded. Until the
    // server grants the identity, no operational snapshot exists to invalidate.
    if (this.authorized) this.epoch = Symbol("field-scope");
    return this.epoch;
  }

  revoke(): void {
    this.authorizationScope = Symbol("field-authorization-scope");
    this.authorized = false;
    this.authenticationPending = false;
    this.epoch = Symbol("field-revoked");
  }
}
