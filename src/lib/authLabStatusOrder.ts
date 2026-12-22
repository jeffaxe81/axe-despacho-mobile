/** Tracks only offline laboratory observations, never credentials or authorization. */
export class AuthLabStatusOrder {
  private active=false;
  private generation=0;
  private read:number|null=null;
  private command:number|null=null;

  setActive(active:boolean):void {
    if(this.active===active)return;
    this.active=active;
    ++this.generation;
    this.read=null;
  }

  beginRead():number|null {
    if(!this.active||this.read!==null||this.command!==null)return null;
    return this.read=++this.generation;
  }

  finishRead(ticket:number):boolean {
    if(this.read!==ticket)return false;
    this.read=null;
    return this.active&&this.generation===ticket;
  }

  beginCommand():number|null {
    if(!this.active||this.command!==null)return null;
    this.read=null;
    return this.command=++this.generation;
  }

  currentCommand(ticket:number):boolean {
    return this.active&&this.command===ticket&&this.generation===ticket;
  }

  finishCommand(ticket:number):{released:boolean;refresh:boolean} {
    if(this.command!==ticket)return {released:false,refresh:false};
    this.command=null;
    return {released:true,refresh:this.active&&this.generation!==ticket};
  }
}
