import type {Incident} from "./contracts";

type NoteIncident=Pick<Incident,"id"|"status"|"statusRevision">;
export type OccurrenceNote={context:string;text:string};

/** In-memory editing context. A refreshed revision or situation supersedes
 * the previous draft even when the displayed occurrence ID is unchanged. */
export function occurrenceNoteContext(incident:NoteIncident|undefined):string|null {
  return incident?JSON.stringify([incident.id,incident.status,incident.statusRevision]):null;
}

export function reconcileOccurrenceNote(
  draft:OccurrenceNote|null,context:string|null
):OccurrenceNote|null {
  return context!==null&&draft?.context===context?draft:null;
}

export function occurrenceNoteText(draft:OccurrenceNote|null,context:string|null):string {
  return reconcileOccurrenceNote(draft,context)?.text??"";
}
