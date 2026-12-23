# Pendências priorizadas
| ID | Prioridade | Trabalho | Estado |
|---|---|---|---|
| AXD-REQ-000001 | P0 | MySQL 8.4 real e precisão GPS | PENDING |
| AXD-REQ-000002 | P0 | Android API 34/35/36 | PENDING |
| AXD-REQ-000003 | P0 | Integração Central/Mobile e reconexão GPS | PENDING |
| AXD-REQ-000004 | P0 | Regressão sessões, RBAC, concorrência e idempotência | PENDING |
| AXD-REQ-000005 | P1 | Interface, segurança, PRs, builds e documentação | PENDING |
| AXD-REQ-000006 | P0 | Gate V1.0 | PENDING |
IDs iniciais deste registro; reconciliar com registros anteriores antes de expandir. PENDING significa ausência de evidência atual consolidada, não necessariamente ausência de implementação.

## Atualização parcial em 2026-12-19
Mobile 8c69cd24f8d36cc157a4ade754ddd9686fadf9cf · [Qualidade](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50521711350) PASS (3734 testes) · [Android](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50521711345) PASS no laboratório, APIs 34/35/36, MySQL 8.4 e GPS com precisão de 1 ms. [Relatório](runs/2026-12-19_180303_UTC_F04_GPS.md).

Os itens 1 a 3 continuam abertos apenas quanto ao escopo adicional não coberto pelo ensaio. PENDING: medição em aparelho físico, login institucional fora do laboratório, cenários de despacho em campo e regressão concorrente completa. Produção NO-GO.

## 2026-12-19 · PWA integrada
[AXD-TEST-000005](runs/2026-12-19_190716_UTC_F05_PWA.md) PASS em Chrome com Mobile a8afc339c3c7, Central f4cafc2e4838 e MySQL 8.4.13. Verificado o ciclo desde o aceite até a conclusão, inclusive descarte de rascunho após alteração externa. Despacho preparado pelo backend. Android nativo permanece em laboratório. Produção NO-GO. Pendências de AXD-REQ-000003: formulário obrigatório, interrupção de rede durante comando e observação em campo.

## 2026-12-19 · Formulário obrigatório
[AXD-TEST-000006](runs/2026-12-19_1919_UTC_F06_FORM.md) · PASS [PWA e MySQL 8.4.13](https://github.com/jeffaxe81/dispatch/actions/runs/50528961641/job/155910890621), 21/21. HTTP 412 sem mudança de estado, revisão, evento ou auditoria de transição. Após regularização sintética e atualização, uma conclusão e uma nova auditoria.
Pendente verificar perda de resposta após a gravação, sem reenvio automático. Regularização simulada no banco. Produção NO-GO.

## 2026-12-19 · AXD-20261219-2203-P10
[Relatório de execução](runs/2026-12-19_2203_UTC_PARALLEL10.md): concluída correção GPS de retenção com dez regressões Node locais (escopo AXD-REQ-000003). Teste de perda de resposta implementado no R004; execução integrada MySQL/Chrome e Vitest/build integral PENDING. Manter abertas homologação pós-commit, dispositivo físico, autenticação institucional e regressão concorrente; produção NO-GO.

## 2026-12-19 · AXD-20261219-2214-P10
[Relatório P10](runs/2026-12-19_2214_UTC_PARALLEL10_SECURITY.md): perda de ACK e concorrência status/jornada homologadas em MySQL 8.4.13; sessão concorrente corrigida e 3760 testes Mobile PASS. Correção preventiva de ADB em API 36 implementada, 8 testes sintéticos PASS, falta confirmar execução real após patch. R004 com pin Mobile novo, builds finais, aparelho físico, login institucional e restante de regressão/segurança PENDING; gate V1.0 NO-GO.

## 2026-12-19 · AXD-20261219-2227-ADB36
[Relatório ADB API36](runs/2026-12-19_2227_UTC_ANDROID_ADBD_API36.md): recuperação ADB reforçada e regressões locais aprovadas. Execução real Android API36 pós-patch em andamento (50547843476); manter aberta somente homologação de emulador e hardware/login institucional. Produção NO-GO.

## 2026-12-19 · AXD-20261219-2227-ADB36 — homologação concluída
[Evidência final ADB API36](runs/2026-12-19_2227_UTC_ANDROID_ADBD_API36.md): recuperação de ADB/API36 e matriz de emulador 34/35/36 pós-correção encerradas (PASS), no par Mobile a8fa8066/Central f47c3a9. Manter abertas somente as demais lacunas de integração do candidato, aparelho físico, autenticação institucional, concorrência/segurança residual e gate V1.0. Produção NO-GO.

## 2026-12-19 · AXD-20261219-2250-P10 — pendências V1.0
[Relatório P10](runs/2026-12-19_2250_UTC_P10_REMAINING_V1.md): correções de manifesto inválido, viatura/tenant/audit atômicos e epoch Mobile publicadas. Remover das pendências de implementação; ainda falta resultado real do R004 no par novo, qualidade Central, teste operacional físico e autenticação institucional, iOS conforme escopo da release, segurança/regressões comprovadas restantes. Não reabrir Android API 34/35/36 nem perda ACK já aprovada por padrão. Gate externo 0/4; produção NO-GO.

## AXD-20261219-2250-P10 — adendo verificado 22:52 UTC
[Relatório atualizado](runs/2026-12-19_2250_UTC_P10_REMAINING_V1.md). [R004 50550078033/job 155976993394](https://github.com/jeffaxe81/dispatch/actions/runs/50550078033/job/155976993394) **PASS 23/23 em MySQL 8.4.13 real**; criação atômica, rollback/retry e transferência concorrente de equipe PASS; Chrome/PWA no pin exato `116c6d69fbb34f11be44777c773a64eb07ccb64c` e Central `664cd79307ef67d1a335d20e6038ed65f0c94d57`. Marcadores de integração e checkout confirmados. R004 desse candidato encerrado; não repetir. Qualidade Central cancelada nos SHAs anteriores; consultar execução do HEAD documental. Manter apenas lacunas de qualidade final, físico/institucional e gates externos. Produção NO-GO.


## 2026-12-20 · F06 — regressão de GPS/CI
[Relatório F06](runs/2026-12-20_103701_UTC_F06_GPS_CI.md) · Mobile `826f679c70c83905ce4672fbc614c00f679591a1`. HEAD anterior `fe01c3faeadda620ad24fac2fe5d457e576c5c51`: 18 testes FAIL em quatro suites GPS, [qualidade 50563053097](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50563053097), APK 50563053051 bloqueado nos testes. Corrigidos os harnesses de layout independentes, sincronização da resolução do watcher e expectativa de descarte após falha de reinício; acrescentados dois cenários sem relaxar travas de produção. [Qualidade 50614225716/job 156177228731](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50614225716/job/156177228731) PASS 3787/3787, 48/48 suites, TypeScript e bundle. [Android 50614225726](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50614225726): etapa Web compile and unit tests PASS; APK/emuladores PENDING na coleta. Central `6c52b80750bee5ace577fe9fb9ad3e3f3ff96075`: Qualidade 50552894214, R004 50552894186 e sessões MySQL 50552894178 com jobs success. Próxima prioridade: confirmar APK novo e gates externos; não repetir CI aprovada sem alteração relevante. Produção NO-GO.


## 2026-12-20 · F04/F08 — Android confirmado e novo gate Central
[Relatório F04/F08](runs/2026-12-20_104648_UTC_F04_ANDROID_F08_TEAM.md). [Android 50614225726](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50614225726) PASS 4/4 jobs (APK 156177229063; API34 156177986976, API35 156177986957, API36 156177986970). Logs verificam ANDROID_CENTRAL_E2E_PASS, GPS de milissegundos, energia, force_stop, permission_loss e UID shell. Mobile `826f679c70c83905ce4672fbc614c00f679591a1` / Central `f47c3a9780d1858d9b712bd9e6d769548e494233` / MySQL 8.4. Não repetir matriz aprovada nem confundir com aparelho físico ou HEAD Central posterior. Correção transacional Central `b325f2cfd80d4dda63a6a7b3be3fa555e27f5845` (status/jornada de equipe; sessão, RBAC, escopo e auditoria) e R004 com pin Mobile aprovado: [50617047992](https://github.com/jeffaxe81/dispatch/actions/runs/50617047992) PENDING na coleta. Produção NO-GO; autenticação institucional permanece em laboratório e gates externos abertos.


## 2026-12-20 · F04 — GPS relaunch e evidência API34
[Relatório](runs/2026-12-20_154857_UTC_F04_API34_RELAUNCH_EVIDENCE.md). Central `8263f79633582c6bc5de3f337fe5950fa31bfa13`: [qualidade](https://github.com/jeffaxe81/dispatch/actions/runs/50642511224) PASS 4848/4848, [R004](https://github.com/jeffaxe81/dispatch/actions/runs/50642511439) PASS 34/34 MySQL 8.4.13 e [sessões](https://github.com/jeffaxe81/dispatch/actions/runs/50642511270) PASS. Mobile [50631640979](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50631640979): APK/API35/API36 PASS; API34 retry FAIL GPS_RELAUNCH_UNSTABLE após permission_loss. Correção `eb858a155aeb52c3d381fcb4018b671c4d725829` no harness: estado real de lançamento, observação inequívoca de processo, três amostras consecutivas e diagnóstico numérico sanitizado, sem reduzir gates. Testes shell e YAML PASS, homologação do novo candidato PENDING. Próximo: verificar novo workflow, classificar motivo de saída Android se persistir e corrigir somente causa comprovada. Produção NO-GO.


## 2026-12-20 · F04/F05/F20 — consolidação do par integrado
[Relatório](runs/2026-12-20_161533_UTC_F04_CENTRAL_CANDIDATE_PAIR.md). [Android 50646203583](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50646203583) PASS APK e APIs34/35/36, inclusive force_stop/permission_loss, no Mobile `4bb59db32c5cd1746b4412184dd2f2d8e4ff1756` com Central anterior `f47c3a9780d1858d9b712bd9e6d769548e494233`. Central `55ac98aeafbe5f608213cbd8d4584633938ffeb9` [qualidade 50646730626](https://github.com/jeffaxe81/dispatch/actions/runs/50646730626) PASS 4848/4848 e [R004 50646730622](https://github.com/jeffaxe81/dispatch/actions/runs/50646730622) PASS 35/35. Nova correção `edd145ab37509ee1f39606926d115b14891d81e0` fixa a Central `e908a3bc66cdb3c6503d60670ed554c9350e499d`, confirma checkout Mobile contra GITHUB_SHA antes/depois e verifica MySQL 8.4 pela consulta VERSION() antes da prova GPS. R004 Central novo fixa Mobile fonte `4bb59db32c5cd1746b4412184dd2f2d8e4ff1756`; Mobile deste lote difere somente por CI/harness/testes/docs, sem mudança de runtime PWA/nativo. YAML, shell e contrato local PASS; novo APK/matriz e PWA PENDING. Próximo: validar o par efetivo e gates externos, sem repetir testes de candidatos inalterados. Produção NO-GO.


## 2026-12-21 · F07/F08/F09/F05/F20 — consultas RBAC e homologação do par
[Relatório](runs/2026-12-21_132000_UTC_F08_FORMS_READ_SCOPES.md). Central `dc92724dcfb252c33fd28bbbe20977c73ef08c43`: correção de list/get/forIncident com autorização transacional, grant do destino, categoria persistida e revalidação; probe local 5 PASS (3 falhas reproduzidas antes), MySQL 8.4.13 [50810061550](https://github.com/jeffaxe81/dispatch/actions/runs/50810061550) PASS 12/12, [R004 50810061321](https://github.com/jeffaxe81/dispatch/actions/runs/50810061321) PASS 36/36 com Mobile fonte 9bc548c, [Qualidade Central 50810061281](https://github.com/jeffaxe81/dispatch/actions/runs/50810061281) PASS 4904/4904 e Docker. Mobile `f7623803da1ad26f14d5376d23b851ee2166453e` muda somente pin do workflow Android para Central funcional; [Qualidade 50810422750](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50810422750) PASS 3793/3793; [Android 50810422684](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50810422684) APK PASS, matriz API34/35/36 ainda PENDING na coleta. Gates externos Central 0/3, Mobile 0/4; produção NO_GO. Conferir matriz para fechar laboratório; não repetir aprovados nem apresentar fase externa como homologada.


### 2026-12-21 13:34 UTC — homologação Android concluída
[Workflow 50810422684](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50810422684) SUCCESS: APK e três emuladores, API 34/35/36 (3/3). Logs reais ANDROID_CENTRAL_E2E_PASS confirmam Central `dc92724dcfb252c33fd28bbbe20977c73ef08c43`, Mobile workflow `f7623803da1ad26f14d5376d23b851ee2166453e`, MySQL 8.4, native auth + cookie GPS lab. Todos os três também confirmaram ANDROID_MYSQL_8_4_CONFIRMED, ANDROID_GPS_MILLISECOND_ORDER_PASS, ANDROID_GPS_BATTERY_TRANSITION_PASS, interrupção force_stop e permission_loss, ANDROID_GPS_LIFECYCLE_PASS, gate obrigatório de evidência E2E. Homologação automatizada do candidato no laboratório aprovada; gates institucionais e revisão/aceite externos continuam pendentes. Produção NO_GO. Não repetir testes aprovados sem mudança funcional pertinente.


## 2026-12-22 — F13 conciliação seletiva das seis issues
[Relatório](runs/2026-12-22_1730_UTC_F13_SIX_ISSUES.md). Commit corretivo `aef497e7bf2eb2db9301a8e0ae8c673163755c6b`. #32: seletor Android demonstrativo não expunha estado selecionado; portado aria-pressed e apenas a regressão correspondente de 6a43ebf. Checagem estrutural reproduziu ausência e validou diferença exata (1/1 PASS local); TalkBack/aparelho físico pendente. #4/#5: integração oficial possui evidência de laboratório Android 34/35/36 de 21/12 (50810422684); não portar componentes de arquitetura antiga indiscriminadamente. Login institucional/GPS físico pendentes. PWA já possui descarte de rascunho por chave/revisão; componente AndroidNativeOperations antigo não existe na integração atual; não duplicar.
CI no SHA corretivo: [Android APK (debug)](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51124400223): in_progress; [Mobile quality](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51124400308): in_progress. Baselines históricas `c4ac70f` Central e `6a43ebf` Mobile preservadas; seus 12/12 workflows e 3/3 emuladores não são evidência dos novos SHAs. NO_GO; sem merge, deploy, alteração de gates, migration produtiva ou mudança de main.


## 2026-12-22 BRT — F06 GPS persistente (Central #266)
[Relatório e evidências](runs/2026-12-23_0124_UTC_F06_GPS_SEQUENCE.md). Central `85c52e8` preservado (rollback MySQL real 37/37 já comprovado). Mobile `fa7f37e` integra sequência/deviceId duráveis com UUID/replay original; `42a3804` e `baaab29` corrigem/reforçam exclusivamente testes. [Qualidade 51217388682](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217388682) PASS 3812/3812, 48/48 arquivos, Chromium real com 64 reservas concorrentes e persistência pós-reinício. [Android 51217050322](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217050322) APK PASS, matriz pendente; [Android 51217388650](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217388650) pendente. Restam conclusão da matriz, integração HTTPS real do hook novo e homologação física/externa. Não repetir provas aprovadas. #266 aberta; NO_GO; sem merge/deploy.


## 2026-12-22 BRT — F06 prova HTTPS e recuperação #266
[Relatório](runs/2026-12-23_0134_UTC_F06_GPS_HTTPS.md). [CI direcionada 51219419250](https://github.com/jeffaxe81/dispatch/actions/runs/51219419250) PASS 1/1, Central fixada `85c52e8`, Mobile fixado `baaab29`, harness `e3cd341` (somente teste/CI). PWA real, HTTPS confiável sem bypass, MySQL 8.4: ACK perdido após commit, botão de retry preserva UUID/payload/seq sem duplicação, reload com novo consentimento preserva deviceId e avança sequência. Android 51217050322 4/4 jobs PASS (APIs 34/35/36); Android 51217388650 tentativa 1 bloqueada por Maven HTTP 429 apesar de 3812/3812 web, tentativa 2 iniciada. Qualidade Central agregada cancelada; prova exata independente aprovada. Restam tentativa 2 Android, retenção/rate limit, contrato legado, identidade física, gates institucionais e físicos. NO_GO, #266 aberta, sem merge/deploy.


## Fechamento 22/12/2026 BRT — matriz Android e HTTPS F06
[51217388650](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217388650) tentativa 2 FINAL SUCCESS, **APK + APIs 34/35/36 4/4**. Jobs 158205804708, 158207257871, 158207257718, 158207257879; verificados marcadores de E2E Central 85c52e8, MySQL 8.4, GPS ms e lifecycle. Qualidade [51217388682](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51217388682) 3812/3812. [GPS HTTPS 51219419250](https://github.com/jeffaxe81/dispatch/actions/runs/51219419250) 1/1 PASS com replay manual pós-ACK perdido. Rerun resolveu Maven HTTP 429 sem patch. Encerrar lote F06 de implementação e validação automatizada; **não reexecutar evidências aprovadas sem alteração funcional relacionada**. Próximos itens comprovadamente pendentes: #253 troca de tenant/equipe/revogação durante consulta; #265 consumo de cursor no Mobile sob flag, e gates externos/identidade física/retenção/rate limit/legado. Não confundir conclusão do lote com aceite V1.0. Produção NO_GO; sem merge/deploy.
