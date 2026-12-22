import {activeAssigned,type AssignmentRow} from "./contracts";

/** GPS consent is volatile and scoped to the one verified active incident.
 * Global count includes assignments beyond the displayed page.
 */
export function gpsEligibleIncidentId(rows:readonly AssignmentRow[],activeCount:number):number|null{
  if(activeCount!==1)return null;
  const active=activeAssigned(rows);
  if(active.length!==1)return null;
  const id=active[0].incident.id;
  return Number.isSafeInteger(id)&&id>0?id:null;
}

/** A different or absent incident revokes consent, including during polling.
 * A subsequent snapshot cannot restore consent without a new user action.
 */
export function retainGpsConsent(previous:number|null,rows:readonly AssignmentRow[],activeCount:number):number|null{
  const eligible=gpsEligibleIncidentId(rows,activeCount);
  return previous!==null&&previous===eligible?previous:null;
}
