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

export type GpsLabObservation<T> =
  | {kind:"available";status:T}
  | {kind:"unavailable"};

/** A transient read failure is an observation, not the result of a command. */
export async function pollGpsLabStatus<T>(
  order:GpsLabReadOrder,
  read:()=>Promise<T>,
  publish:(observation:GpsLabObservation<T>)=>void
):Promise<void> {
  const ticket=order.beginPoll();
  if(ticket===null)return;
  let observation:GpsLabObservation<T>;
  try {
    observation={kind:"available",status:await read()};
  } catch {
    observation={kind:"unavailable"};
  }
  if(order.finishPoll(ticket))publish(observation);
}
