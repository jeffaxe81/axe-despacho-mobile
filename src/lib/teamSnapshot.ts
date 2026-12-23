import { ApiError } from "./api";
import { isAccessRevoked } from "./sessionAccess";
import { validateAssignmentResult } from "./assignmentValidation";
import type { AssignmentResult, AssignmentRow } from "./contracts";
import { loadCursorAssignments } from "./incidentCursor";
import type { FetchCursorPage } from "./incidentCursor";

export const FIELD_ACTIVE_STATUSES = ["aceita", "em_atendimento", "pausada"] as const;
export const TEAM_SNAPSHOT_PAGE_SIZE = 100;
export type FieldActiveStatus = typeof FIELD_ACTIVE_STATUSES[number];
export type TeamSnapshot = AssignmentResult & { activeCount: number };
export type FetchAssignments = (status?:FieldActiveStatus, signal?:AbortSignal)=>Promise<unknown>;

function invalid(reason:string): never {
  throw new ApiError(reason,"INCONSISTENT_TEAM_SNAPSHOT");
}
function sameIncident(a:AssignmentRow,b:AssignmentRow):boolean {
  const x=a.incident,y=b.incident;
  // A concurrent update of details, not only the status, can leave a
  // misleading view of an incident's address/category/priority. Treat any
  // mismatch within the returned first-page overlap as an unverified read.
  return x.id===y.id && x.status===y.status && x.statusRevision===y.statusRevision &&
    x.assignedTeamId===y.assignedTeamId && x.assignedVehicleId===y.assignedVehicleId && x.code===y.code &&
    x.priority===y.priority && x.category===y.category &&
    x.address===y.address && x.description===y.description;
}

/**
 * The first unfiltered page can contain 100 closed/historical incidents while
 * another active incident is on page 2+. Check separate server-side status
 * totals for ALL three active states before enabling operations or GPS.
 *
 * This is a guarded read, NOT a transactionally consistent server snapshot:
 * mismatched counts/versions found across calls fail closed. Backend-supplied
 * snapshot revisions are a future requirement for strict atomic consistency.
 */
export async function loadVerifiedTeamSnapshot(
  teamId:number|null|undefined,
  fetchAssignments:FetchAssignments,
  signal?:AbortSignal,
  fetchCursorPage?:FetchCursorPage
):Promise<TeamSnapshot> {
  if(signal?.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
  if(typeof teamId!=="number" || !Number.isSafeInteger(teamId) || teamId<=0){
    throw new ApiError("Equipe do agente não validada.","INVALID_ASSIGNMENTS");
  }
  // A verified snapshot is an all-or-nothing read. Abort outstanding
  // sibling GETs if any page fails, instead of leaving old requests running
  // alongside the next reconnect/poll. Never pass this signal to mutations.
  const group = new AbortController();
  const cancel = () => group.abort();
  signal?.addEventListener("abort",cancel,{once:true});
  let pages:unknown[];
  const complete=fetchCursorPage!==undefined;
  const read=(status?:FieldActiveStatus):Promise<unknown>=>{
    if(fetchCursorPage)return loadCursorAssignments(teamId,status,fetchCursorPage,group.signal);
    return fetchAssignments(status,group.signal);
  };
  try {
    if(signal?.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
    pages=await Promise.all([
      read(),
      ...FIELD_ACTIVE_STATUSES.map(status=>read(status))
    ]);
    if(signal?.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
  } catch(cause) {
    group.abort();
    // Cancelling a read epoch invalidates success, not a denial already
    // received for the same authorization scope. The caller checks that scope.
    if(isAccessRevoked(cause))throw cause;
    if(signal?.aborted)throw new ApiError("Consulta cancelada.","ABORTED");
    throw cause;
  } finally {
    signal?.removeEventListener("abort",cancel);
  }
  const [rawMain,...rawActive]=pages;

  // Complete results were validated page by page by loadCursorAssignments.
  const main=complete?rawMain as AssignmentResult:validateAssignmentResult(rawMain,teamId);
  if(main.rows.length !== (complete?main.total:Math.min(TEAM_SNAPSHOT_PAGE_SIZE,main.total))){
    invalid("A central devolveu uma primeira página incompleta da equipe.");
  }
  const statuses=rawActive.map((payload,index)=>{
    const verified=complete?payload as AssignmentResult:validateAssignmentResult(payload,teamId);
    const expected=FIELD_ACTIVE_STATUSES[index];
    if(verified.rows.some(row=>row.incident.status!==expected)) {
      invalid("A central misturou situações de ocorrências no filtro ativo.");
    }
    // A first page of at most 100 cannot be short unless the result count
    // actually matches; otherwise the central's pagination is inconsistent.
    if(verified.rows.length !== (complete?verified.total:Math.min(TEAM_SNAPSHOT_PAGE_SIZE,verified.total))){
      invalid("A central devolveu uma página incompleta de ocorrências ativas.");
    }
    return verified;
  });
  const activeCount=statuses.reduce((acc,p)=>acc+p.total,0);
  if(!Number.isSafeInteger(activeCount) || activeCount>main.total){
    invalid("Quantidade de ocorrências ativas excede o total da equipe.");
  }

  const activeRows=statuses.flatMap(p=>p.rows);
  const activeIndex=new Map<number,AssignmentRow>();
  for(const row of activeRows){
    if(activeIndex.has(row.incident.id))invalid("Ocorrência ativa duplicada entre situações.");
    activeIndex.set(row.incident.id,row);
  }
  const seen=new Map(main.rows.map(row=>[row.incident.id,row]));
  // If the whole team fits in one page, filtered active incidents MUST
  // already be present in that same page. A fabricated/stale extra active row
  // cannot be treated as an authorized assignment in this case.
  if((complete||main.total<=TEAM_SNAPSHOT_PAGE_SIZE) && activeRows.some(row=>!seen.has(row.incident.id))){
    invalid("Filtro ativo retornou ocorrência ausente da listagem completa da equipe.");
  }
  for(const row of main.rows){
    const filtered=activeIndex.get(row.incident.id);
    if(filtered && !sameIncident(row,filtered)){
      invalid("A ocorrência mudou durante a validação de equipe.");
    }
    if(FIELD_ACTIVE_STATUSES.some(status=>status===row.incident.status) &&
       !filtered && (complete||statuses[FIELD_ACTIVE_STATUSES.findIndex(status=>status===row.incident.status)].total<=TEAM_SNAPSHOT_PAGE_SIZE)){
      invalid("Ocorrência ativa não encontrada nos filtros de validação.");
    }
  }
  // Even when a filtered page is incomplete, the union of its visible
  // incidents and same-status incidents from the main page cannot exceed
  // the server's count for that particular status.
  FIELD_ACTIVE_STATUSES.forEach((status,index)=>{
    const ids=new Set(statuses[index].rows.map(row=>row.incident.id));
    for(const row of main.rows){
      if(row.incident.status===status)ids.add(row.incident.id);
    }
    if(ids.size>statuses[index].total){
      invalid("A união de ocorrências ativas excede o total da situação informado pela central.");
    }
  });
  // Ensure an active incident beyond the first 100 historical rows is
  // visible to the agent, without fabricating/duplicating any assignment.
  const extra=activeRows.filter(row=>!seen.has(row.incident.id));
  const rows=[...extra,...main.rows];
  if(rows.length>main.total){
    invalid("A união das ocorrências excede o total informado pela central.");
  }
  return {rows,total:main.total,activeCount};
}
