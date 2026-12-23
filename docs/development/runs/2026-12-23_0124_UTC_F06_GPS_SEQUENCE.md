# F06 — integração Mobile da sequência GPS persistente (#266)

Coleta: 2026-12-23 01:24 UTC (22/12/2026 22:24 BRT).
Branch: `integration/master-30-frentes`. Produção: **NO_GO**.

## Baselines preservadas
- Central funcional `85c52e86035e6e7dcd797417fd3bb19d598fdb94`; rollback MySQL 8.4.13 já comprovado em [R004 51210392576](https://github.com/jeffaxe81/dispatch/actions/runs/51210392576), 37/37. Não repetido nem alterado.
- Mobile funcional anterior `aef497e7bf2eb2db9301a8e0ae8c673163755c6b`; 3/3 emuladores na [execução 51124400223](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51124400223), evidência histórica, não do novo candidato.
- [fa7f37e](https://github.com/jeffaxe81/axe-despacho-mobile/commit/fa7f37e010b7128e1f58bb6c65438541e92c14bb): integração do hook oficial com reserva durável de sequência/deviceId em IndexedDB, transação readwrite e espera do commit; recusa se indisponível/corrompido/exaurido. UUID original, timestamp de milissegundos e payload imutável no replay manual. Sem GPS/coordenadas, UUID de pacote ou credenciais persistidos no IDB; recuperação em memória, limitada ao consentimento e à sessão. DeviceId lógico por origem, não atestação de aparelho.
- [42a3804](https://github.com/jeffaxe81/axe-despacho-mobile/commit/42a3804e04bce858495a963e8ecebcf2b948696d): aguarda registro/limpeza assíncronos de watcher no teste; sem alteração funcional adicional.
- [baaab29](https://github.com/jeffaxe81/axe-despacho-mobile/commit/baaab293ff2e2113e0087667755ba408473bf910): reforço posterior apenas em teste: watcher registrado e tardio, erro terminal, recusa de callbacks tardios.

## Evidência real
| Execução | SHA | Resultado |
| --- | --- | --- |
| [Mobile quality 51216818029](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51216818029) | fa7f37e | 3810 aprovados, 1 falha em assert de sincronismo do teste; sanada em 42a3804 |
| [Mobile quality 51217050284](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217050284) | 42a3804 | 3811/3811; 48/48 arquivos; Chromium real PASS |
| [Mobile quality 51217388682](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217388682) | baaab29 | 3812/3812; 48/48 arquivos; Chromium real PASS |
| [Android 51217050322](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217050322) | 42a3804 | job APK debug aprovado; API 34/35 em execução, API 36 em fila na coleta |
| [Android 51217388650](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217388650) | baaab29 | pendente na coleta |

Chromium: 64 reservas concorrentes entre janela e iframe sem duplicidade, sequência seguinte após reinício, metadados mínimos, bloqueio de armazenamento indisponível/corrompido/exaurido. Qualidade inclui typecheck, segurança, readiness e build web. Backend não modificado; hash e TIMESTAMP(3) preservados. O APK e as provas de laboratório nativo não constituem prova de tráfego do novo hook PWA até a Central. Evidência de integração PWA autenticada via HTTPS real, resultados Android da nova revisão, aparelho físico e gates externos permanecem pendentes. Não fechar #266 nem promover a produção.

Registro na [issue Central #266](https://github.com/jeffaxe81/dispatch/issues/266#issuecomment-7974758420). Nenhum merge, deploy, force-push ou alteração de main.
