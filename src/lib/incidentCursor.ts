import { ApiError } from "./api";
import { validateAssignmentResult } from "./assignmentValidation";
import type { AssignmentResult, AssignmentRow, IncidentStatus } from "./contracts";
import { isAccessRevoked } from "./sessionAccess";

export const CURSOR_PAGE_SIZE=100;
export const CURSOR_MAX_IDS=5000;
export type FetchCursorPage=(status:IncidentStatus|undefined,cursor:string|undefined,signal:AbortSignal)=>Promise<unknown>;
const invalid=():never=>{throw new ApiError("Consulta de ocorrências inválida ou expirada. Atualize para iniciar uma nova consulta.","INVALID_ASSIGNMENTS");};
const abort=()=>new ApiError("Consulta cancelada.","ABORTED");

/** Collect exactly one bounded, server-defined membership snapshot in memory.
 * Do not decode, persist, log, retry or exchange cursors between queries. */
export async function loadCursorAssignments(teamId:number,status:IncidentStatus|undefined,
  fetchPage:FetchCursorPage,signal:AbortSignal):Promise<AssignmentResult>{
  const rows:AssignmentRow[]=[];
  const ids=new Set<number>(), cursors=new Set<string>();
  let cursor:string|undefined, total:number|undefined;
  const started=performance.now();
  for(let page=0;page<CURSOR_MAX_IDS/CURSOR_PAGE_SIZE;page++){
    if(signal.aborted)throw abort();
    if(performance.now()-started>=120_000)invalid();
    let raw:unknown;
    try{raw=await fetchPage(status,cursor,signal);}
    catch(cause){
      if(isAccessRevoked(cause))throw cause;
      if(signal.aborted)throw abort();
      // Central may reject an expired cursor with a generic server error.
      // In snapshot mode discard all partial and previously displayed data.
      invalid();
    }
    if(signal.aborted)throw abort();
    if(performance.now()-started>=120_000)invalid();
    const result=validateAssignmentResult(raw,teamId);
    if(result.total>CURSOR_MAX_IDS || (total!==undefined&&result.total!==total))invalid();
    total=result.total;
    if(result.rows.length!==Math.min(CURSOR_PAGE_SIZE,total-rows.length))invalid();
    for(const row of result.rows){
      if(ids.has(row.incident.id)||(status!==undefined&&row.incident.status!==status))invalid();
      ids.add(row.incident.id);rows.push(row);
    }
    const next=(raw as {nextCursor?:unknown}).nextCursor;
    if(rows.length===total){
      if(next!==null)invalid();
      return {rows,total};
    }
    if(typeof next!=="string"||!/^([A-Za-z0-9_-]{22})\.([1-9]\d{0,3})\.([A-Za-z0-9_-]{43})$/.test(next)||cursors.has(next))invalid();
    cursors.add(next as string);
    cursor=next as string;
  }
  return invalid();
}
