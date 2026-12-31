import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import { mobileCopy } from "./mobileLocale";

/** Structural regression. This does not claim actual screen-reader or WCAG
 * certification; human accessibility testing remains a real-environment gate.
 */
describe("Mobile field accessible controls and status",()=>{
  const app=readFileSync("src/App.tsx","utf8");
  const css=readFileSync("src/styles.css","utf8");

  it("provides a skip link and focusable main content target",()=>{
    expect(app).toContain('href="#main-content"');
    expect(app).toContain('id="main-content" tabIndex={-1}');
    expect(css).toContain(".skip-link:focus-visible");
  });

  it("exposes selected incident state and a non-sensitive spoken label",()=>{
    expect(app).toContain("aria-pressed={selected?.incident.id===incident.id}");
    expect(app).toContain("Abrir ocorrência ${incident.code}");
    expect(app).toContain("prioridade ${incident.priority}");
    expect(app).not.toContain("aria-label={incident.description}");
  });

  it("includes the visible category and translated status in the incident button name (#32)",()=>{
    const label=app.match(/aria-label=\{`Abrir ocorrência [^`]+`\}/)?.[0];
    expect(label).toBe('aria-label={`Abrir ocorrência ${incident.code}, categoria ${incident.category}, prioridade ${incident.priority}, situação ${statusLabels[incident.status]}`}');
  });

  it("uses the translated status of the authorized snapshot in the offline summary (#32)",()=>{
    expect(app).toContain('{x.code} · {x.category} · {statusLabels[x.status as IncidentStatus]}');
    expect(app).not.toContain('{x.code} · {x.category} · {x.status}');
  });

  it("exposes the Android demo selection to assistive technology",()=>{
    const demo=readFileSync("src/components/AndroidFieldDemo.tsx","utf8");
    expect(demo).toContain('className={"incident-card "+(selected.id===i.id?"selected":"")} type="button" key={i.id} aria-pressed={selected.id===i.id}');
  });

  it("gives the signature canvas an explicit accessible name and instructions (#32)",()=>{
    const demo=readFileSync("src/components/TouchSignaturePad.tsx","utf8");
    expect(demo).toContain('role="img"');
    expect(demo).toContain('aria-describedby="touch-signature-help"');
    expect(demo).toContain('id="touch-signature-help"');
  });

  it("announces online state and operational restrictions",()=>{
    expect(app).toContain('role="status" aria-live="polite"');
    expect(app).toContain('aria-atomic="true"');
    expect(app).toContain("operationState.message");
    expect(css).toContain(".operational-banner.blocked");
  });

  it("retains 44px touch targets and narrow phone header reflow",()=>{
    expect(css).toContain(".link-button,.filter-reset,.help-trail-button,.demo-reset{min-height:44px}");
    expect(css).toContain(".help-details>.help-summary{min-height:44px}");
    expect(css).toContain("@media(max-width:375px)");
    expect(css).toContain(".topbar{flex-wrap:wrap}");
    expect(css).toContain("overflow-wrap:anywhere");
  });

  it("restores filter focus only for keyboard activation (#32)",()=>{
    expect(app).toContain("if(event.detail===0)assignmentSearchRef.current?.focus()");
    expect(app).not.toContain("requestAnimationFrame(()=>assignmentSearchRef.current?.focus())");
  });

  it("exposes real mutually exclusive help action labels for the native disclosure (#32)",()=>{
    const help=readFileSync("src/components/HelpCenter.tsx","utf8");
    expect(help).toContain('<span className="help-action-open">{copy.openAction}</span>');
    expect(help).toContain('<span className="help-action-close">{copy.closeAction}</span>');
    expect(mobileCopy.help.openAction).toBe("Abrir ajuda");
    expect(mobileCopy.help.closeAction).toBe("Fechar ajuda");
    expect(css).toContain(".help-action-close{display:none}");
    expect(css).toContain(".help-details[open] .help-action-open{display:none}");
    expect(css).toContain(".help-details[open] .help-action-close{display:inline}");
    expect(css).not.toContain(".help-details[open] .help-summary-action::after");
  });

  it("returns focus to the first help step before disabling a keyboard-activated reset (#32)",()=>{
    const help=readFileSync("src/components/HelpCenter.tsx","utf8");
    expect(help).toContain("ref={index===0?firstStepRef:undefined}");
    const reset=help.split('className="secondary help-reset"')[1]?.split("{copy.resetAction}")[0]??"";
    expect(reset).toContain("disabled={completed.length===0}");
    expect(reset).toContain("if(event.detail===0)firstStepRef.current?.focus();");
    expect(reset.indexOf("firstStepRef.current?.focus()")).toBeLessThan(reset.indexOf("setChecked("));
  });

  it("keeps operational overview details readable instead of clipping them on narrow screens (#32)",()=>{
    const overview=css.match(/\.overview-item small\{([^}]*)\}/)?.[1] ?? "";
    expect(overview).toContain("white-space:normal");
    expect(overview).toContain("overflow-wrap:anywhere");
    expect(overview).not.toContain("text-overflow:ellipsis");
    expect(overview).not.toContain("white-space:nowrap");
  });

  it("keeps GPS recovery controls accessible without weakening authorization (#32/#266)",()=>{
    const recovery=app.split("{location.pendingRecovery&&")[1]?.split("<Suspense")[0]??"";
    expect(recovery).toContain('<p role="status">{copy.haUmEnvioGpsSem}</p>');
    expect(mobileCopy.app.haUmEnvioGpsSem).toContain('Há um envio GPS sem confirmação');
    expect(recovery).toContain('<div className="button-grid" role="group" aria-label={copy.recuperacaoDoEnvioGps}>');
    expect(mobileCopy.app.recuperacaoDoEnvioGps).toBe('Recuperação do envio GPS');
    expect(recovery).toContain('<button className="primary" type="button" disabled={!canSendGPS||!location.watchReady} onClick={location.retryPending}>');
    expect(recovery).toContain('<button className="secondary" type="button" onClick={location.discardPending}>');
    expect(recovery).not.toContain('<div role="status"');
    expect(css).toContain('.primary,.secondary{min-height:44px;');
  });

  it("respects reduced motion and keyboard visibility",()=>{
    expect(css).toContain("@media(prefers-reduced-motion:reduce)");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(".incident-card{min-height:44px}");
  });
});


/** Verify the actual final declarations for the solid-color field controls.
 * This is a palette regression, not a full CSS engine or an accessibility audit.
 */
describe("Mobile field palette contrast (#32)",()=>{
  const css=readFileSync("src/styles.css","utf8").replace(/\/\*[\s\S]*?\*\//g,"");
  const rules=Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g));
  function declaration(selector:string,property:string):string {
    let value="";
    for(const [,selectors,body] of rules){
      if(!selectors.split(",").some(s=>s.trim()===selector))continue;
      for(const item of body.split(";")){
        const colon=item.indexOf(":");
        if(colon>=0&&item.slice(0,colon).trim()===property)value=item.slice(colon+1).trim();
      }
    }
    if(!value)throw new Error("Missing contrast declaration: "+selector+" "+property);
    const variable=/^var\((--[\w-]+)\)$/.exec(value);
    return variable?declaration(":root",variable[1]):value;
  }
  function luminance(value:string):number {
    let hex=value.trim().replace(/^#/,"");
    if(hex.length===3)hex=hex.split("").map(c=>c+c).join("");
    if(!/^[\da-f]{6}$/i.test(hex))throw new Error("Expected solid hex color: "+value);
    const [r,g,b]=[0,2,4].map(i=>{
      const c=parseInt(hex.slice(i,i+2),16)/255;
      return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
    });
    return .2126*r+.7152*g+.0722*b;
  }
  function ratio(a:string,b:string):number {
    const x=luminance(a),y=luminance(b);
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
  }
  const color=(selector:string)=>declaration(selector,"color");
  const background=(selector:string)=>declaration(selector,"background");
  const outline=(selector:string)=>{
    const hex=declaration(selector,"outline").match(/#[\da-f]{3,6}\b/i);
    if(!hex)throw new Error("Missing solid focus color for "+selector);
    return hex[0];
  };

  it("keeps enabled action and field status text at least 4.5:1",()=>{
    const pairs:Array<[string,string,string]>=[
      ["primary",color(".primary"),background(".primary")],
      ["primary hover",color(".primary"),background(".primary:hover:enabled")],
      ["overview label",color(".overview-label"),background(".overview-item")],
      ["overview detail",color(".overview-item small"),background(".overview-item")],
      ["empty list",color(".empty"),background(".panel")],
      ["section description",color(".section-head p"),background(".panel")],
      ["incident status",color(".incident-status"),background(".incident-card")],
      ["selected incident status",color(".incident-status"),background(".incident-card.selected")],
      ["footer",color(".footer"),background("body")]
    ];
    for(const [label,text,surface] of pairs)expect(ratio(text,surface),label).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps enabled form field boundaries distinguishable from their surfaces (#32)",()=>{
    for(const selector of [".organization select",".login-form input",".note-label textarea",".assignment-filters input",".assignment-filters select"]){
      const border=declaration(selector,"border").match(/#[\da-f]{3,6}\b/i)?.[0];
      if(!border)throw new Error("Missing solid field border: "+selector);
      expect(ratio(border,background(selector)),selector+" inner surface").toBeGreaterThanOrEqual(3);
      expect(ratio(border,background(".panel")),selector+" panel surface").toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps signature guidance readable on the tinted demonstration panel",()=>{
    expect(ratio(color(".hint"),background(".demo-signature-report")),"signature guidance").toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the signature canvas boundary distinguishable from both surfaces",()=>{
    const border=declaration(".touch-signature-canvas","border-color");
    for(const surface of [".touch-signature-canvas",".demo-signature-report"])
      expect(ratio(border,background(surface)),surface).toBeGreaterThanOrEqual(3);
  });

  it("keeps keyboard focus distinguishable from light controls and the dark header",()=>{
    const surface=background(".panel");
    for(const selector of ["button:focus-visible","input:focus-visible","select:focus-visible","textarea:focus-visible",".help-summary:focus-visible"])
      expect(ratio(outline(selector),surface),selector).toBeGreaterThanOrEqual(3);
    // The sticky header is translucent; compare against a lighter navy
    // reference than its nominal background, not the entire gradient/backdrop.
    expect(ratio(declaration(".topbar .link-button:focus-visible","outline-color"),"#17324b")).toBeGreaterThanOrEqual(3);
  });
});


describe("Issue #59 modular navigation accessibility contracts",()=>{
  const app=readFileSync("src/App.tsx","utf8");
  const css=readFileSync("src/styles.css","utf8");
  it("focuses the committed screen heading and exposes the active navigation item",()=>{
    expect(app).toContain('ref={fieldHeadingRef} tabIndex={-1}');
    expect(app).toContain('fieldHeadingRef.current?.focus()');
    expect(app).toContain('aria-current={fieldScreen===screen?"page":undefined}');
  });
  it("keeps inactive panels hidden and exposes GPS authorization outside the GPS screen",()=>{
    expect(css).toContain('[hidden]{display:none!important}');
    expect(app).toContain('hidden={fieldScreen!=="gps"}');
    expect(app).toContain('location.accuracyMeters<=10?"GPS: excelente"');
    expect(app).toContain('canField&&!logoutPending&&<section className="field-navigation-status"');
  });
  it("provides a return control and scalable touch targets",()=>{
    expect(app).toContain('className="secondary field-back"');
    expect(css).toContain('.field-back{width:100%;min-height:48px}');
    expect(css).toContain('font-size:1rem;line-height:1.5');
  });
});


describe("Operational navigation and field feedback #59",()=>{
  const app=readFileSync("src/App.tsx","utf8");
  const css=readFileSync("src/styles.css","utf8");
  it("retains three primary destinations and a separate profile menu",()=>{
    expect(app).toContain('[["incidents","Despachos"],["history","Histórico"],["help","Ajuda"]]');
    expect(app).toContain('{copy.perfilEFerramentas}');
    expect(mobileCopy.app.perfilEFerramentas).toBe('Perfil e ferramentas');
    expect(css).toContain('env(safe-area-inset-bottom,0px)');
  });
  it("does not label disabled or blocked GPS as a valid fix",()=>{
    expect(app).toContain('!sharing?"GPS: desativado":!canSendGPS?"GPS: bloqueado"');
    expect(app).toContain('clock-location.measuredAt>30000');
    expect(app).toContain('{copy.verGpsERecuperacao}');
    expect(mobileCopy.app.verGpsERecuperacao).toBe('Ver GPS e recuperação');
  });
  it("exposes note length and validation feedback",()=>{
    expect(app).toContain('aria-describedby="note-feedback"');
    expect(app).toContain('{note.length}{copy.text1000Caracteres}');
    expect(mobileCopy.app.text1000Caracteres).toBe('/1000 caracteres. ');
  });
});


describe("Field design tokens and viewport accessibility #59",()=>{
  it("shares touch and spacing tokens across navigation and actions",()=>{
    const css=readFileSync("src/styles.css","utf8");
    expect(css).toContain("--field-space:8px");
    expect(css).toContain("--field-touch:48px");
    expect(css).toContain("min-height:var(--field-touch)");
  });
  it("provides short viewport and reduced motion fallbacks",()=>{
    const css=readFileSync("src/styles.css","utf8");
    expect(css).toContain("@media(max-height:480px){.field-bottom-nav{position:static}");
    expect(css).toContain("@media(prefers-reduced-motion:reduce)");
    expect(css).toContain("scroll-margin-bottom:calc(var(--field-nav-clearance)");
  });
});

 it("keeps onboarding optional and offline guidance truthful",()=>{const app=readFileSync("src/App.tsx","utf8");expect(app).toContain("setIntroDismissed(true)");expect(app).toContain("não há envio automático de atendimento");expect(app).toContain("field-history-card");});

describe("M03 field feedback",()=>{const app=readFileSync("src/App.tsx","utf8");it("stores only a versioned onboarding preference",()=>{expect(app).toContain('localStorage.setItem("axe.field.intro.v1","1")');expect(app).toContain('localStorage.getItem("axe.field.intro.v1")');});it("retains command ownership while showing individual progress",()=>{expect(app).toContain('commandOwner.current!==null');expect(app).toContain('aria-busy={pendingAction===next}');expect(app).toContain('setPendingAction(null)');expect(app).toContain('não envie a ação em duplicidade');});});

describe("M04 dispatch presentation",()=>{const app=readFileSync("src/App.tsx","utf8");const css=readFileSync("src/styles.css","utf8");it("labels priority without relying on color",()=>{expect(app).toContain('priorityLabel(incident.priority)');expect(app).toContain('media:"Média"');expect(css).toContain('.priority[data-priority="critica"]');});it("shows address and memoizes active rows",()=>{expect(app).toContain('className="incident-address"');expect(app).toContain('useMemo(()=>activeAssigned(rows),[rows])');});});

describe("M04.2 scoped history and deferred GPS",()=>{
 const app=readFileSync("src/App.tsx","utf8");
 it("clears history search on authorization scope changes",()=>{
  expect(app).toContain('setFieldScreen("menu");setHistoryQuery("");setHistoryStatus("all");},[user?.id,orgId,canField,logoutPending]');
 });
 it("memoizes history against rows and both filters",()=>{
  expect(app).toContain('const historyMatches=useMemo(');
  expect(app).toContain('[rows,historyQuery,historyStatus]');
  expect(app).toContain('String(value??"").toLocaleLowerCase');
 });
 it("mounts GPS diagnostics only on the GPS screen",()=>{
  expect(app).toContain('{fieldScreen==="gps"&&<><Suspense');
  expect(app).toContain('history={location.qualityHistory} now={clock}/></Suspense></>}');
 });
 it("does not expose arbitrary exception messages in generic operation feedback",()=>{
  const body=app.slice(app.indexOf("function errorText("),app.indexOf("function redacted("));
  expect(body).not.toContain("cause.message");
  expect(body).toContain("Restabeleça a rede");
 });
});
