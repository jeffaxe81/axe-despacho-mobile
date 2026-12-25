# Reflow do aviso operacional com fonte ampliada

- Branch integration/master-30-frentes; SHA inicial ae5fa8c.
- Falha: Mobile quality, "History must reflow with enlarged root font"; reproduzida localmente (342px em 320px, fonte 200%).
- Causa: white-space:nowrap em .operational-banner strong ("Situação operacional").
- Correção: permitir quebra (overflow-wrap:anywhere).
- Local: build PASS; Chromium acessibilidade 1/1; Vitest 3857/3857; sequência GPS 5/5.
- Pendente: CI do novo commit. Android API 34 falhou em ae5fa8c com GPS_RELAUNCH_UNSTABLE (34: processo ausente após force_stop; 35/36 passaram); causa não investigada. NO_GO; sem merge/deploy.
