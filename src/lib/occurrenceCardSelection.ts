/** Presentation only. Explicit selection may pin the automatically displayed
 * row, but reselecting that same row must not discard unfinished UI work. */
export function selectOccurrenceCard(
  displayedId:number|null|undefined,
  requestedId:number,
  select:(id:number)=>void,
  clearTransient:()=>void,
):void {
  select(requestedId);
  if(displayedId!==requestedId)clearTransient();
}
