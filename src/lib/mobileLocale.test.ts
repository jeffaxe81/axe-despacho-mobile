import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpCenter } from "../components/HelpCenter";
import { DEFAULT_MOBILE_LOCALE, mobileCopy, resolveMobileCopy } from "./mobileLocale";

describe("Mobile UI pt-BR catalog (#64)", () => {
  it("provides a deterministic, complete Portuguese fallback without a network or locale-dependent permission", () => {
    expect(DEFAULT_MOBILE_LOCALE).toBe("pt-BR");
    for (const locale of ["pt-BR", "en-US", "", "__proto__", "constructor"]) {
      expect(resolveMobileCopy(locale)).toBe(mobileCopy);
    }
    expect(Object.keys(mobileCopy)).toHaveLength(9);
    for (const section of Object.values(mobileCopy)) {
      for (const value of Object.values(section)) expect(value.trim()).not.toBe("");
    }
  });

  it("renders both real help action labels and the accessible region and navigation names", () => {
    for (const environment of ["web", "android"] as const) {
      const html = renderToStaticMarkup(createElement(HelpCenter, { environment }));
      expect(html).toContain('aria-label="Manual e trilhas guiadas"');
      expect(html).toContain('aria-label="Selecione uma trilha de orientação"');
      expect(html).toContain('<span class="help-action-open">Abrir ajuda</span>');
      expect(html).toContain('<span class="help-action-close">Fechar ajuda</span>');
      expect(html).toContain("Reiniciar esta trilha");
    }
  });

  it("retains the fail-closed operational notices in the catalog", () => {
    expect(mobileCopy.app.naoUseEsteApkPara).toContain("Não use este APK para atendimento real");
    expect(mobileCopy.app.oAplicativoBloqueouTodasAs).toContain("bloqueou todas as operações");
    expect(mobileCopy.help.instructions).toContain("não autoriza operação");
  });
});
