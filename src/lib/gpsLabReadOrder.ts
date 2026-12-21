/** Order laboratory-only UI observations; never change the service or uploads. */
export class GpsLabReadOrder {
  private generation=0;
  private poll:number|null=null;
  private action:number|null=null;

  beginPoll():number|null {
    if(this.poll!==null||this.action!==null)return null;
    return this.poll=++this.generation;
  }

  finishPoll(ticket:number):boolean {
    if(this.poll!==ticket)return false;
    this.poll=null;
    return this.generation===ticket&&this.action===null;
  }

  beginAction():number|null {
    if(this.action!==null)return null;
    // A command supersedes any older observation, even if it has not settled.
    this.poll=null;
    return this.action=++this.generation;
  }

  currentAction(ticket:number):boolean {
    return this.action===ticket&&this.generation===ticket;
  }

  finishAction(ticket:number):boolean {
    if(!this.currentAction(ticket))return false;
    this.action=null;
    return true;
  }

  reset():void {
    ++this.generation;
    this.poll=null;
    this.action=null;
  }
}
