/** Native field request coordination.
 * Only a fresh READ may be coalesced across a network/lifecycle transition.
 * No operation payload, GPS fix, credential or mutation retry is retained.
 */
export class NativeFieldRecovery {
  private epoch=0;
  private locked=false;
  private pendingRead=false;
  private ambiguous=false;
  private mutationStarted=false;
  get busy(){return this.locked;}
  get generation(){return this.epoch;}
  get needsReconciliation(){return this.ambiguous;}
  begin():number|null{
    if(this.locked)return null;
    this.locked=true;
    this.mutationStarted=false;
    // Every fresh read or write supersedes an older asynchronous UI intent
    // (e.g. GPS permission check). A lifecycle change is not required.
    return ++this.epoch;
  }
  current(ticket:number){return this.locked&&ticket===this.epoch;}
  markMutation(ticket:number){
    if(!this.locked||!this.current(ticket)||this.ambiguous)throw Error("Operação não autorizada.");
    this.mutationStarted=true;
  }
  invalidate(){
    this.epoch++;
    if(this.mutationStarted)this.ambiguous=true;
  }
  /** Coalesce only a read. Failed reads never trigger an immediate retry loop. */
  requestRead():boolean {
    if(this.locked){this.pendingRead=true;return false;}
    return true;
  }
  cancelRead(){this.pendingRead=false;}
  fail(ticket:number){
    if(!this.current(ticket))return;
    if(this.mutationStarted){this.ambiguous=true;this.pendingRead=true;}
    this.invalidate();
  }
  confirm(ticket:number):boolean {
    if(!this.current(ticket)||!this.locked)throw Error("Leitura desatualizada.");
    const recovered=this.ambiguous;
    this.ambiguous=false;
    this.mutationStarted=false;
    return recovered;
  }
  finish(usable:boolean):boolean {
    // Visibility/network status can change before its event is delivered.
    // Any mutation without confirm() remains ambiguous, even on an early return.
    if(this.mutationStarted){this.ambiguous=true;this.pendingRead=true;}
    this.locked=false;
    this.mutationStarted=false;
    const next=this.pendingRead&&usable;
    this.pendingRead=false;
    return next;
  }
}
