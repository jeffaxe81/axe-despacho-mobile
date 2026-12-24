# Matriz inicial de testes
| ID | Cenário | Estado |
|---|---|---|
| AXD-TEST-000001 | MySQL 8.4: migration, milissegundos, ordem e duplicidade | PENDING |
| AXD-TEST-000002 | Android API 34/35/36: instalação, login, GPS e reconexão | PENDING |
| AXD-TEST-000003 | Central/Mobile ponta a ponta | PENDING |
| AXD-TEST-000004 | Sessões, RBAC, isolamento e concorrência | PENDING |
| AXD-TEST-000005 | Regressão, builds, backup/restore | PENDING |
| Histórico Mobile Quality | Workflow 50501197212 | PASS histórico |
IDs iniciais; reconciliar com testes existentes. Nenhuma execução nova neste registro.

- 24/12/2026 BRT — confirmação definitiva do candidato `310dc71d6b10325cc684e16c2dc600c3748dfecc`: [Mobile quality 51485123793](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123793) SUCCESS (3839/3839 registrados previamente); [Android 51485123716](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123716) SUCCESS, APK job 159109622406 e emuladores API 34/35/36 jobs 159110903118/159110903005/159110903025 com ANDROID_EMULATOR_SMOKE_PASS. [Central #265 CI atual 51515338480](https://github.com/jeffaxe81/dispatch/actions/runs/51515338480) inicia homologação HTTPS/MySQL com este pin. Smoke de laboratório não comprova hardware/TalkBack/aceite de campo; sem merge/deploy, NO_GO.

- 24/12/2026 BRT — F10 #32 [eb879ae](https://github.com/jeffaxe81/axe-despacho-mobile/commit/eb879ae0db6916ed244b92fdb50a3fc6799b2877): contraste de borda dos campos 1,4724→3,9626:1; regressão numérica local PASS 5/5 via adaptador Node; Chromium local BLOCKED, [Mobile quality](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018) e [Android](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987) IN_PROGRESS. [#265 HTTPS/MySQL](https://github.com/jeffaxe81/dispatch/actions/runs/51515338480/job/159206206286) SUCCESS, par exato Central 149f327 / Mobile 310dc71; sem reexecução desnecessária. [Relatório](runs/2026-12-24_101723_UTC_F10_ISSUE32_FORM_BOUNDARIES.md). NO_GO.
