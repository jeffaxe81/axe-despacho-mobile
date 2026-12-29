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


- Atualização verificada 24/12/2026 BRT — `eb879ae`: [Qualidade 51563812018/job 159365290859](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018/job/159365290859) **SUCCESS**, 3840/3840 Vitest, 17 testes de acessibilidade, build e Chromium real (320/360/390/430px, campos medidos 3,9626:1, marcador AXD_MOBILE_A11Y_CONTRAST_REFLOW_KEYBOARD_PASS). [APK 51563811987/job 159365291311](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987/job/159365291311) SUCCESS; emuladores API 34/35/36 ainda em execução/fila na coleta; não declarar matriz final. Issue [#32 evidência](https://github.com/jeffaxe81/axe-despacho-mobile/issues/32#issuecomment-8029505922). Não repetir a qualidade aprovada; consultar apenas matriz pendente. NO_GO.

## 2026-12-29 UTC — Lote 1: liberação técnica de laboratório
[Deliberação](runs/2026-12-29_204355_UTC_LOTE1_LIBERACAO_TECNICA_LAB.md): Central 1ed595f qualidade 5231/5231 e auth MySQL PASS; Mobile b54be0e qualidade 3885/3885, Android [52594047774](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52594047774) tentativa 2 SUCCESS (APK + API34/35/36). Reteste exclusivo API34 162794321583 confirmou GPS permission_loss/force_stop e isolamento F284; primeira falha intermitente preservada, causa não comprovada. F284 R004 44/44 no par registrado, PWA lab apenas. GO laboratório no candidato testado; #266/#297 abertas, #273 adiada; scanner bruto FAILURE/aceite anterior, D1–D7, rotação D4, físico/institucional/operacional pendentes. GLOBAL NO_GO produtivo. Nenhum merge/deploy.
