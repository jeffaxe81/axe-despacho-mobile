/**
 * Volatile ownership of the UI's in-flight work indicator.
 * SessionEpoch fences server data, not the lifetime of a settling request.
 * This lock carries no payload and never authorizes or retries a command.
 */
export class FieldWorkLock {
  private owner:symbol|null=null;
  get busy():boolean { return this.owner!==null; }
  begin():symbol|null {
    if(this.owner!==null)return null;
    return this.owner=Symbol("field-work");
  }
  finish(ticket:symbol):boolean {
    if(this.owner!==ticket)return false;
    this.owner=null;
    return true;
  }
  clear():void { this.owner=null; }
}
