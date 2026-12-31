import { mobileCopy } from "../lib/mobileLocale";
import { useRef, useState } from "react";
import { availableHelpTrails, type HelpEnvironment } from "../lib/helpTrails";
const copy = mobileCopy.help;

/** Progressive help: no session, coordinates, incident data or progress persists. */
export function HelpCenter({ environment }: { environment: HelpEnvironment }) {
  const trails = availableHelpTrails(environment);
  const [selectedId,setSelectedId] = useState("");
  const [checked,setChecked] = useState<Record<string, number[]>>({});
  const firstStepRef=useRef<HTMLInputElement>(null);
  const current = trails.find(trail=>trail.id===selectedId) ?? trails[0];
  const completed = current ? (checked[current.id] ?? []) : [];
  if (!current) return null;

  const toggleStep = (index:number,enabled:boolean) => {
    setChecked(previous=>{
      const values=new Set(previous[current.id] ?? []);
      if(enabled) values.add(index); else values.delete(index);
      return {...previous,[current.id]:[...values]};
    });
  };

  return <section className="panel help-panel" aria-label={copy.title}>
    <details className="help-details">
      <summary className="help-summary">
        <span><strong>{copy.title}</strong><small>{copy.subtitle}</small></span>
        <span className="help-summary-action"><span className="help-action-open">{copy.openAction}</span><span className="help-action-close">{copy.closeAction}</span></span>
      </summary>
      <div className="help-content">
        <p className="hint">{copy.instructions}</p>
        <nav className="help-trail-nav" aria-label={copy.selectTrail}>
          {trails.map(trail=><button type="button" key={trail.id}
            className={"help-trail-button"+(current.id===trail.id?" selected":"")}
            aria-pressed={current.id===trail.id}
            onClick={()=>setSelectedId(trail.id)}>{trail.title}</button>)}
        </nav>
        <div className="help-trail-body">
          <div className="section-head">
            <div><h3>{current.title}</h3><p>{current.audience}</p></div>
            <span className="pill" role="status" aria-live="polite">{completed.length}/{current.steps.length}{copy.stepSuffix}</span>
          </div>
          <p className="detail">{current.summary}</p>
          <ol className="help-step-list">
            {current.steps.map((step,index)=><li key={index}>
              <label className="help-step">
                <input type="checkbox" ref={index===0?firstStepRef:undefined} checked={completed.includes(index)}
                  onChange={event=>toggleStep(index,event.target.checked)}/>
                <span>{step}</span>
              </label>
            </li>)}
          </ol>
          <p className="notice warning" role="note">{current.caution}</p>
          <button type="button" className="secondary help-reset" disabled={completed.length===0}
            onClick={event=>{
              if(event.detail===0)firstStepRef.current?.focus();
              setChecked(old=>({...old,[current.id]:[]}));
            }}>{copy.resetAction}</button>
        </div>
      </div>
    </details>
  </section>;
}
