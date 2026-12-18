/** F66: client contract for the future single-statement Central snapshot.
 * Not wired to the current cookie-backed polling or native network.
 */
import {ApiError} from "./api";
import {validateAssignmentResult} from "./assignmentValidation";
import {isNativeWireId} from "./nativeFieldScope";
import {FIELD_ACTIVE_STATUSES,type TeamSnapshot} from "./teamSnapshot";

function deny():never{throw new ApiError("Resumo de ocorrências inconsistente.","INCONSISTENT_TEAM_SNAPSHOT");}
function active(status:string){return FIELD_ACTIVE_STATUSES.some(value=>value===status);}
export function validateCandidateFieldSnapshot(payload:unknown,teamId:number):TeamSnapshot{
  if(!isNativeWireId(teamId)||!payload||typeof payload!=="object"||Array.isArray(payload)||
    Object.keys(payload).sort().join(",")!=="activeCount,rows,total")deny();
  const verified=validateAssignmentResult(payload,teamId);
  const activeCount=(payload as {activeCount?:unknown}).activeCount;
  if(typeof activeCount!=="number"||!Number.isSafeInteger(activeCount)||
    activeCount<0||activeCount>verified.total||
    verified.rows.length!==Math.min(50,verified.total))deny();
  const expectedVisible=Math.min(activeCount,verified.rows.length);
  for(const [index,row] of verified.rows.entries()){
    if(Object.keys(row).join(",")!=="incident"||
      Object.keys(row.incident).sort().join(",")!=="address,assignedTeamId,category,code,description,id,priority,status,statusRevision"||
      !isNativeWireId(row.incident.id)||!isNativeWireId(row.incident.statusRevision)||
      active(row.incident.status)!==(index<expectedVisible))deny();
  }
  return {rows:verified.rows,total:verified.total,activeCount};
}
