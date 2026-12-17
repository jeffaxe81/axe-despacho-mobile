import {api,ApiError} from "./api";
import {loadVerifiedTeamSnapshot,type TeamSnapshot} from "./teamSnapshot";
import {validateCandidateFieldSnapshot} from "./candidateFieldSnapshot";

/** The default remains the previously homologated four-read path.
 * An explicitly opted-in build must fail closed if the new endpoint fails:
 * never downgrade automatically after a scope or authentication denial.
 */
export async function loadFieldAssignments(
  teamId:number|null|undefined,orgId:number,signal?:AbortSignal,
  consolidated=import.meta.env.VITE_MOBILE_FIELD_SNAPSHOT_ENABLED==="1",
):Promise<TeamSnapshot>{
  if(signal?.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
  if(!consolidated)return loadVerifiedTeamSnapshot(teamId,(status,s)=>api.assignments(orgId,s,status),signal);
  if(typeof teamId!=="number"||!Number.isSafeInteger(teamId)||teamId<=0)
    throw new ApiError("Equipe não validada.","INVALID_ASSIGNMENTS");
  const result=await api.fieldSnapshot(orgId,signal);
  if(signal?.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
  return validateCandidateFieldSnapshot(result,teamId);
}
