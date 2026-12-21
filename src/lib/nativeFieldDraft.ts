type Row = {incident:{id:number;statusRevision?:number}};
export type FieldDraft = {scope:string;id:number;revision:number|undefined;text:string};

// Keep edits in memory only while the same verified assignment is present.
export function reconcileDraft(draft:FieldDraft|null, scope:string, rows:readonly Row[], command:boolean):FieldDraft|null {
  if (!draft || command || draft.scope !== scope || draft.revision === undefined) return null;
  return rows.some(({incident}) => incident.id === draft.id &&
    incident.statusRevision === draft.revision) ? draft : null;
}
