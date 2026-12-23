import type {FieldUser,Incident} from "./contracts";

// A poll may advance the revision without changing the incident ID or status.
// This key and the draft are used only in component memory.
export function incidentDraftKey(org:number|null,user:Pick<FieldUser,"id"|"teamId">|null,
  incident:Pick<Incident,"id"|"assignedTeamId"|"status"|"statusRevision">|undefined):string|null{
  if(!user||!incident||incident.assignedTeamId!==user.teamId)return null;
  const ids=[org,user.id,user.teamId,incident.id,incident.statusRevision];
  if(!ids.every(id=>typeof id==="number"&&Number.isSafeInteger(id)&&id>0))return null;
  return [...ids,incident.status].join(":");
}
