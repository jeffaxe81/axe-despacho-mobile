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

  it("exposes the Android demo selection to assistive technology",()=>{
    const demo=readFileSync("src/components/AndroidFieldDemo.tsx","utf8");
    expect(demo).toContain('className={"incident-card "+(selected.id===i.id?"selected":"")} type="button" key={i.id} aria-pressed={selected.id===i.id}');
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

  it("respects reduced motion and keyboard visibility",()=>{
    expect(css).toContain("@media(prefers-reduced-motion:reduce)");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(".incident-card{min-height:44px}");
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

});
