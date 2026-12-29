# Lote 1 — Android: candidato Central da integração atual

29/12/2026 19:01 UTC. Branch `integration/master-30-frentes`. Mobile base `2a626a5fc9de8dd71c6ff0418d0eb806f5055ffa`. Central nova `1ed595fe5656b361858ea78f15ecb5d4e5302015`, fixture corrigida ([relatório](https://github.com/jeffaxe81/dispatch/blob/1ed595fe5656b361858ea78f15ecb5d4e5302015/docs/development/runs/2026-12-29_185958_UTC_LOTE1_ANDROID_CURRENT_PAIR.md)).
 
## Evidência anterior confirmada
- [52555451298](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52555451298): SUCCESS, 3885/3885 Vitest, acessibilidade em Chromium, AXD_F284_PWA_LOOPBACK_MISSING_ACK_REPLAY_PASS.
- [52555451307](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52555451307): SUCCESS APK + APIs 34/35/36; logs ANDROID_CENTRAL_E2E_PASS e ANDROID_CENTRAL_E2E_EVIDENCE_VERIFIED comprovam MySQL 8.4, HTTPS pela CA do runner, autenticação nativa laboratorial, GPS cookie, interrupção force_stop e permission_loss. A Central era c7920f594037e6207a55afa5c160e180cfa820f9.
- [Central R004 52556054798](https://github.com/jeffaxe81/dispatch/actions/runs/52556054798): SUCCESS 44/44, PWA opt-in real com perda de retorno pós-commit, recarga, replay do UUID e recibo único no MySQL; par a6671455/3c2f2ba. Diff 3c2f2ba..2a626a5: apenas CI, teste Chromium e docs; runtime equivalente.
 
## Correção e verificação
A autorização atual do GPS exige incidente aceito com responsável individual, assignment aceito e tenant explícito. Central corrigida somente no broker sintético. Atualizado exclusivamente o pin EXPECTED_CENTRAL_SHA em .github/workflows/android-debug.yml para validar o par novo: checkout, script, SHA da evidência, matriz, condição de execução, permissões e todas as asserções permanecem idênticos. YAML parseado/validado, pin único, diff de uma linha e cheque whitespace PASS; CI do novo SHA PENDING. Nenhum runtime Mobile nem habilitação operacional.
 
## Pendências
O novo E2E Android exerce autenticação/GPS, não prova por si só a fila F284 no APK. A F284 PWA opt-in permanece homologada no laboratório no par descrito; não converter essa prova em aceite de Android físico nem liberar transições operacionais. #266/#297 abertas, #273 sem gateway IA; D1-D7, D4 verificação externa, HTTPS/issuer e App Links, dispositivo físico/TalkBack e aceite operacional independente pendentes. GLOBAL NO_GO. Sem merge/deploy.
