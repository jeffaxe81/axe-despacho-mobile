# Matriz inicial de rastreabilidade
| Requisito | Evidência histórica | Implementação | Homologação |
|---|---|---|---|
| AXD-REQ-000001 | drizzle/0030_gps_millisecond_precision.sql; schema e journal inspecionados | Observada | PENDING |
| AXD-REQ-000002 | https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50501197238 | Não reavaliada | PENDING |
| AXD-REQ-000003 | https://github.com/jeffaxe81/axe-despacho-mobile/commit/214ea312fa0130f6fd8ccdd7db6a41c9689288e0 | Correção watcher publicada | PENDING integração |
| Qualidade Mobile | https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50501197212 | Não aplicável | PASS histórico |
| AXD-REQ-000004 | Proteções transacionais observadas em server/dbLegacy.ts | Parcialmente inspecionada | PENDING |
| AXD-REQ-000005 | Sem evidência consolidada atual | Não reavaliada | PENDING |
| AXD-REQ-000006 | Gate final | Não reavaliada | PENDING |
Não confundir inspeção estática com execução. Reconciliar IDs e evidências com registros existentes. Nenhum teste novo executado neste lote.

## Evidências F04/F06 — 2026-12-19
Mobile 8c69cd24f8d36cc157a4ade754ddd9686fadf9cf · [Qualidade](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50521711350) PASS (3734 testes) · [Android](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50521711345) PASS no laboratório, APIs 34/35/36, MySQL 8.4 e GPS com precisão de 1 ms. [Relatório](runs/2026-12-19_180303_UTC_F04_GPS.md).

| Requisito | Escopo | Falha → correção → teste | Resultado |
|---|---|---|---|
| AXD-REQ-000001 | Ordenação MySQL 8.4 (.320/.321/.322) | Jobs das três APIs | PASS laboratório |
| AXD-REQ-000002 | Identidade do processo | AXD-BUG-000001 → AXD-FIX-000001 → AXD-TEST-000001 | PASS |
| AXD-REQ-000002 | Economia de energia | AXD-BUG-000002 → AXD-FIX-000002 → AXD-TEST-000002 | PASS emuladores |
| AXD-REQ-000003 | GPS sintético e confirmação | AXD-TEST-000002 | PASS laboratório |

## 2026-12-19 · atendimento em campo
[F05/F09 · ciclo de ocorrências](runs/2026-12-19_183722_UTC_F05_OCORRENCIAS.md). PASS no escopo testado: Mobile 086a2c69a7e0 (3739 testes), Central 54f22c67b340 + f2d27ff13fb7 (4840 testes e 21 no MySQL 8.4.13). Android 50524645069 PASS (APIs 34/35/36) com a Central anterior. PENDING: fluxo integrado na interface real com a nova Central e liberação institucional. Produção NO-GO.

| ID | Requisito | Falha e correção | Evidência | Estado |
|---|---|---|---|---|
| AXD-TEST-000003 | AXD-REQ-000003 | AXD-BUG-000003 / AXD-FIX-000003 por repositório | 50524645143, 50524893994 | PASS unitário |
| AXD-TEST-000004 | AXD-REQ-000004 | Concorrência de conclusão e preservação do início | 50524893986 | PASS HTTP/MySQL |

## 2026-12-19 · PWA integrada
[AXD-TEST-000005](runs/2026-12-19_190716_UTC_F05_PWA.md) PASS em Chrome com Mobile a8afc339c3c7, Central f4cafc2e4838 e MySQL 8.4.13. Verificado o ciclo desde o aceite até a conclusão, inclusive descarte de rascunho após alteração externa. Despacho preparado pelo backend. Android nativo permanece em laboratório. Produção NO-GO.

| ID | Requisito | Evidência | Resultado |
|---|---|---|---|
| AXD-TEST-000005 | AXD-REQ-000003 | [R004](https://github.com/jeffaxe81/dispatch/actions/runs/50527711249/job/155906984284) | PASS PWA/HTTP/MySQL |

## 2026-12-19 · Formulário obrigatório
[AXD-TEST-000006](runs/2026-12-19_1919_UTC_F06_FORM.md) · PASS [PWA e MySQL 8.4.13](https://github.com/jeffaxe81/dispatch/actions/runs/50528961641/job/155910890621), 21/21. HTTP 412 sem mudança de estado, revisão, evento ou auditoria de transição. Após regularização sintética e atualização, uma conclusão e uma nova auditoria.
AXD-REQ-000003 · Central 86fa3694e3105139ebc699f1bcb52e0479d0a1d2 · Mobile a8870b77a8fbe94ea79a89fa26682e9b84ead0ef

AXD-TEST-000007 · Mobile 6c3906a8b7735363ee5b1057cf05413a03ca9c81 · [GPS Android 34/35/36](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50529760293) PASS em emuladores com Central f47c3a9780d1. Produção NO-GO.

## 2026-12-19 · AXD-20261219-2203-P10
| Requisito | Intervenção | Commit | Evidência / resultado |
|---|---|---|---|
| AXD-REQ-000003 | Histórico GPS: expiração e limite também na rejeição | Mobile `65c33393cab56d12db325b62d479f001b3163820` / `c92e486b351c03c7a134796ea264004355194e03` | [Relatório de execução](runs/2026-12-19_2203_UTC_PARALLEL10.md); 10 PASS Node local |
| AXD-REQ-000003 / 000004 | Perda do ACK de pausa após gravação, sem reenvio | Central `1d0eb45c7961d34fcb2e589bdef892aecd48b34b` | Sintaxe PASS; R004 real PENDING |

## 2026-12-19 · AXD-20261219-2214-P10
| Requisito | Intervenção | Commit / evidência | Estado |
|---|---|---|---|
| AXD-REQ-000003 | Perda de ACK sem replay | [50545452898](https://github.com/jeffaxe81/dispatch/actions/runs/50545452898) e [50546857369](https://github.com/jeffaxe81/dispatch/actions/runs/50546857369) | PASS Chrome/MySQL 8.4.13 |
| AXD-REQ-000004 | Negativa de sessão durante cancelamento | `f69858cbebee94578be93263a54dbbbd92095dc1`, [50546778583](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50546778583) | PASS 10/10 local + 3760/3760 Vitest |
| AXD-REQ-000004 | Status/jornada concorrente | `b966fb723c960045da321f416edfe28ed9e5027b`, `3c7ceb7f77a4e20ebd351d26b91a09ef883f6a23` · [50546857369](https://github.com/jeffaxe81/dispatch/actions/runs/50546857369) | PASS 22/22 MySQL real |
| AXD-REQ-000002 | Reinício adbd, UID real exigido | `4bc827337d94812bbcba6e1002b84b3df0e2e264`, `56f1f57a42a3a46b26c73fa0bbb9f6c675fc06fa` | PASS 8/8 simulados; emulador PENDING |
| AXD-REQ-000005 | Gate exige marcadores de evidência | [Relatório P10](runs/2026-12-19_2214_UTC_PARALLEL10_SECURITY.md), `ef91d85e43b3c0a91437c99a55bd555564bd93a6` | PASS 10/10 local e [50546732663](https://github.com/jeffaxe81/dispatch/actions/runs/50546732663) |

## 2026-12-19 · AXD-20261219-2227-ADB36
| Requisito | Correção | Evidência | Estado |
|---|---|---|---|
| AXD-REQ-000002/000003 | ADB socket closed e confirmação de UID exato/estável antes da instrumentação | `8f3db77230f24cde9983143a903cf4cfdce59d21`, `7b540596fab3b6e1fef9da89794e4126dbe35e83`, `a8fa8066da42034704128e39e1a83af3175bbe17`; [Relatório ADB API36](runs/2026-12-19_2227_UTC_ANDROID_ADBD_API36.md) | 12 cenários + ação inválida PASS local; [50547843476](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476) em andamento |

## 2026-12-19 · AXD-20261219-2227-ADB36 — homologação concluída
| Requisito | Correção verificada | Evidência | Estado |
|---|---|---|---|
| AXD-REQ-000002/000003 | UID ADB exato/estável; recuperação socket closed | [Evidência final ADB API36](runs/2026-12-19_2227_UTC_ANDROID_ADBD_API36.md), [50547843476](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476), [API36 job](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476/job/155970744601); Mobile `a8fa8066da42034704128e39e1a83af3175bbe17` / Central `f47c3a9780d1858d9b712bd9e6d769548e494233` | PASS APK e emuladores 34/35/36, MySQL 8.4.13, GPS e gate |

## 2026-12-19 · AXD-20261219-2250-P10 — pendências V1.0
| Requisito | Falha/correção | Commit e evidência | Estado |
|---|---|---|---|
| AXD-REQ-000005 | Manifesto inválido com apresentação indevida e owner placeholder | Mobile `0796cf666a2768e07278f8f170679496c20df503`, `1369dabc4e9132016fda3a5dc2a98acb5450d630`; [50549786772](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50549786772); [Relatório P10](runs/2026-12-19_2250_UTC_P10_REMAINING_V1.md) | PASS 10/10 paralelos e CI 15/15; gate externo 0/4 |
| AXD-REQ-000004 | Viatura órfã/auditoria indevida após falha de vínculo; concorrência tenant/equipe | Central `8467bfcec5f4e0f39cb6edbf544691e7b2892d48`, `898c515ac07bb00966f1859f1ed482c55b919c9f`, `4f81613570e88d708c26f40426f7e1bb5dbb7040` | PASS 10/10 locais; MySQL real [50549997354](https://github.com/jeffaxe81/dispatch/actions/runs/50549997354) PENDING |
| AXD-REQ-000004 | Ação/retenção de resumo com snapshot expirado, epoch antigo, rede/visibilidade | Mobile `ec390c3ebc5c9428f0070604c5100300f0c87e2f`, `6dd183905c88df73b8d34e1ab201a013ee2fadb1`, `116c6d69fbb34f11be44777c773a64eb07ccb64c`; [50549999791](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50549999791) | PASS 12/12, 6/6 local, 3772 Vitest CI |
| AXD-REQ-000003/000004 | Integração do candidato funcional recém-publicado | Central pin `664cd79307ef67d1a335d20e6038ed65f0c94d57`; [50550078033](https://github.com/jeffaxe81/dispatch/actions/runs/50550078033) | MySQL/Chrome PENDING |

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

## 22/12/2026 BRT — F05 #253 concluída tecnicamente (HTTPS real isolado)
[Central #253](https://github.com/jeffaxe81/dispatch/issues/253): fluxo login/me/tenant.selection/access.me/list, seleção múltipla, isolamento por empresa/equipe, 401/403, revogação durante consulta, novo escopo e expiração/UI fail-closed comprovados em Chrome real, TLS validado e MySQL 8.4.13. [CI inicial 51225938518](https://github.com/jeffaxe81/dispatch/actions/runs/51225938518) e [CI do Mobile atualizado 51226386631](https://github.com/jeffaxe81/dispatch/actions/runs/51226386631) SUCCESS; 1/1 teste em cada, quatro grupos de cenários PASS. Pins Central `9ba908150d83794335fbf3f1cf33c27daad74b59`, Mobile `d8685c742f3d9af335985683321bca32450e939d`, harness `ade2edcd6ff956c85508dc8056b244be8767cd37`; baseline Central Qualidade 51224623360 5048/5048. A CI geral do harness final 51226386746 estava em execução na coleta; não confundir com o teste específico aprovado. Nenhum runtime alterado neste lote, nenhum merge/deploy. #253 tecnicamente concluída, **não repetir sem regressão comprovada**. Relatório completo: [F05 #253](https://github.com/jeffaxe81/dispatch/blob/integration/master-30-frentes/docs/development/runs/2026-12-22_BRT_F05_ISSUE_253_HTTPS.md). Próxima pendência distinta #265, sem iniciar neste lote. NO_GO.

Avanço concorrente posterior ao teste: Mobile `28d40d63f73e64d2ac824f492deea3c89ceb0ccd` implementa cursor #265 com flag `VITE_DISPATCH_INCIDENT_SNAPSHOT_ENABLED=1`; revisão do diff confirma rota e caminho padrão (flag ausente) preservados. Não afirmar que a variante opt-in foi homologada pelo teste #253; ela pertence à #265 e seu próprio aceite. Este registro documental preserva esse avanço sem repetir a #253.


## 23/12/2026 — Mobile #4: transporte HTTPS nativo em laboratório (CI pendente)
[Relatório](runs/2026-12-23_F07_NATIVE_TLS_LAB.md) — Mobile #4: novo transporte HTTPS do APK de instrumentação pela CA descartável do CI, SAN IP, ausência de fallback, negativos de certificado/identidade e evidência exigida na matriz. Sintaxe, relay real local e harness Java 21 com métodos exatos PASS. Android/Conscrypt, MySQL 8.4 e CI no novo SHA PENDING. Pin Central 85c52e8 mantido para atribuir o delta somente ao transporte. Dependências de nuvem (domínio/issuer, App Links, assinatura, ambiente externo, aceite físico/institucional) adiadas explicitamente; NO_GO, main inalterada. Próximo: confirmar CI; só então avançar pin Central e integrar o caminho autorizado, sem repetir provas anteriores.


## 2026-12-23 UTC — F07 Mobile #4: TLS Android 3/3 concluído, par atualizado para Central main
[Registro](runs/2026-12-23_F07_NATIVE_TLS_PAIR_REFRESH.md). Mobile `a1d4e1e138e4989a6e78b9d8824b70e6b44fa03d`, [Qualidade 51325078593](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51325078593) SUCCESS e [Android 51325078592](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51325078592) **4/4 SUCCESS** (APK + API34/35/36). Logs e gate de evidência confirmam HTTPS nativo com CA confiável/negações, MySQL 8.4, PKCE/revogação e GPS sintético cookie. Central anterior 85c52e8 preservada como prova histórica. Novo pin `c7920f594037e6207a55afa5c160e180cfa820f9` (Central main CI aprovada, novas proteções GPS), somente alteração de fixture CI; nova matriz PENDING. Não repetir o par anterior; não ativar login/GPS operacional. Cloudflare externo e homologação institucional/física na etapa de nuvem; NO_GO.


## 2026-12-23 14:26 UTC — falhas conhecidas #32 e #5
[Relatório](runs/2026-12-23_142633_UTC_KNOWN_ISSUES.md). Mobile [fa8dc00](https://github.com/jeffaxe81/axe-despacho-mobile/commit/fa8dc00695fd30e7e8f7cb9e96c01817f3ffd2df): contraste e foco, duas regressões locais RED→GREEN e [qualidade 51355225240](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51355225240) SUCCESS 3831/3831, 8/8 acessibilidade. Mobile [a3f66e0](https://github.com/jeffaxe81/axe-despacho-mobile/commit/a3f66e06078d576fd47b322be8a4f9fb50873ec0): falha API34 antes de perda de permissão repetida em 51328063194; prepara cada cenário com force-stop e espera confirmada, ausência de serviço e permissões verificadas, diagnósticos sanitizados. Bash/simulações PASS, [Android 51355701805](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51355701805) e [qualidade 51355701836](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51355701836) PENDING; não declarar Android corrigido sem CI real. #4 TLS laboratório aprovado no par anterior, #253/#265 tecnicamente validadas e mescladas, #266 cota/rollback/replay já aprovados. Permanecem homologação física/institucional, retenção/capacidade, multi-instância e aceite. Não repetir prova já aprovada. NO_GO; main/produção preservadas.

## 2026-12-23 UTC — Mobile #4, fechamento do laboratório e consolidação
[Android 51355701805](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51355701805) **SUCCESS 4/4**, Mobile a3f66e0 / Central c7920f5: APIs 34/35/36 com ANDROID_CENTRAL_E2E_PASS, MySQL 8.4 e ANDROID_CENTRAL_E2E_EVIDENCE_VERIFIED, CA/hostname negativos e HTTPS até relay local. [Qualidade 51356047143](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51356047143) SUCCESS no sucessor exclusivamente documental 775c149, superando falha transitória no startup Chromium. Central main posterior 288f6ad difere do pin apenas por workflows/matriz UI; não repetir a prova do runtime. [PR #56](https://github.com/jeffaxe81/axe-despacho-mobile/pull/56) candidato 3c3fea0, seis blobs de CI/instrumentação idênticos à origem e relatório, sem alterar cofre, política nativa ou API (SHAs idênticos, NATIVE_AUTH_PENDING e OPERATIONAL_LOGIN_ENABLED=false); CI candidata pendente. Mantenedor confirmou domínio/túnel HTTPS de homologação ainda indisponível: encerrar fase de laboratório, manter issue #4 aberta para fluxo operacional/issuer, App Links, assinatura, homologação física e aceite independente. NO_GO; sem deploy.


## 2026-12-23 BRT — F10 Mobile #32: categoria e situação no nome acessível
[Relatório](runs/2026-12-23_BRT_MOBILE_32_INCIDENT_ACCESSIBLE_NAME.md). `a1f0f3a64f454d057e7f241e93fb6afb1dd470f9`: botão da ocorrência expõe categoria e status traduzido, em vez de omitir categoria e anunciar enum interno; mantém código, prioridade, aria-pressed e os bloqueios operacionais. `96b68a8e06745613f5e03a588dbdab9beb40c34e`: regressão nova RED→GREEN em adaptador node:assert (não Vitest integral); Chromium local sem binário. [Qualidade 51463626673](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51463626673) IN_PROGRESS; [Android 51463626701](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51463626701) PENDING na coleta; confirmar CI deste SHA, não repetir regressões de foco do PR #55 já aprovadas. #32 aberta: TalkBack/aparelho físico, teclado/zoom e aceite independente pendentes; NO_GO. Main preservada.


## 2026-12-23 BRT — F10 Mobile #32: situação legível no resumo offline
[Relatório](runs/2026-12-23_BRT_MOBILE_32_OFFLINE_STATUS.md). Correção `b2b5edde05b2d5c2b73c37642c99827fff9a80af` e regressão `27c7e58ef39e437334d525d055208158556e0e9f`: resumo offline usa o mapa de rótulos da lista online; validação prévia, TTL, escopo e bloqueios preservados. Node 24: RED→GREEN da nova asserção, 8/8 estados com rótulos legíveis. [Qualidade 51464235051](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464235051) IN_PROGRESS e [Android 51464235056](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464235056) PENDING na coleta; confirmar este candidato. Qualidade anterior 51463626673 SUCCESS. #32 aberta para TalkBack/aparelho físico, teclado/zoom e aceite humano; NO_GO. Sem merge/deploy.


## 2026-12-23 BRT — F10 Mobile #32: reflow do resumo operacional
[Relatório](runs/2026-12-23_BRT_MOBILE_32_OVERVIEW_REFLOW.md). `55787c5` remove truncamento `nowrap/ellipsis` de `.overview-item small`, habilitando quebra de linha em telas estreitas e zoom; `756775c` adiciona regressão estrutural. RED→GREEN local em Node 24. [Qualidade 51464845660](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845660) IN_PROGRESS; [Android 51464845635](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845635) PENDING. TalkBack físico, teclado/zoom real e aceite humano seguem pendentes; NO_GO. Main preservada.


CI update: [Mobile quality 51464845660/job 159039066350](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845660/job/159039066350) **SUCCESS** for `756775c` (reflow correction). Android 51464845635 remains PENDING. This confirms automated quality only; TalkBack/device/acceptance gates remain open.


## Atualização Android — Mobile #32
[Workflow Android 51464845635](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845635) **SUCCESS**: APK debug e emuladores API 34/35/36 concluídos com jobs 159040750328, 159042297606, 159042297572 e 159042297605. Homologação automatizada de laboratório confirmada para o candidato `756775c`; não equivale a TalkBack físico, VoiceOver, aceite humano ou produção.


## 2026-12-23 BRT — F10 #32/#266: controles de recuperação GPS
[Registro](runs/2026-12-24_0139_UTC_F10_ISSUE32_GPS_RECOVERY_CONTROLS.md), correção `95c27570640e5c73efe42a7922101190f2605aeb`, regressão `13164e738cb2a01af2e40b02cb6bb0609f62d017`. Área mínima de toque de 44px herdada das classes primary/secondary, anúncio separado e grupo acessível; guarda de autorização e callbacks preservados. Nova asserção estrutural Node RED→GREEN; Chromium local sem binário. [Qualidade 51484342257](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51484342257) e [Android 51484342322](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51484342322) pendentes na coleta. Não repetir anteriores; conferir CI e homologação física. NO_GO.


## 23/12/2026 BRT — F10 #32: contraste da assinatura demonstrativa
[Relatório](runs/2026-12-24_ISSUE32_SIGNATURE_CONTRAST.md). Falhas reproduzidas numericamente: texto 4,397:1 e borda 2,415:1; corrigidos em `e63629770afcb826a4fa650492e096271b86afd7` para 5,450:1 e 3,963:1. Regressores `310dc71d6b10325cc684e16c2dc600c3748dfecc`: Node adaptado 2 FAIL/2 PASS antes, 4 PASS depois; sem alterar lógica operacional. [Qualidade 51485123793](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123793) e [Android 51485123716](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123716) aguardando resultado na coleta. Android do candidato anterior 51484342322 CANCELLED; qualidade 51484342257 SUCCESS. Aguardar a nova matriz sem criar outro candidato desnecessariamente. NO_GO, TalkBack/aceite físico pendentes.

- 24/12/2026 BRT — confirmação definitiva do candidato `310dc71d6b10325cc684e16c2dc600c3748dfecc`: [Mobile quality 51485123793](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123793) SUCCESS (3839/3839 registrados previamente); [Android 51485123716](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123716) SUCCESS, APK job 159109622406 e emuladores API 34/35/36 jobs 159110903118/159110903005/159110903025 com ANDROID_EMULATOR_SMOKE_PASS. [Central #265 CI atual 51515338480](https://github.com/jeffaxe81/dispatch/actions/runs/51515338480) inicia homologação HTTPS/MySQL com este pin. Smoke de laboratório não comprova hardware/TalkBack/aceite de campo; sem merge/deploy, NO_GO.


## 24/12/2026 BRT — F10 #32: contraste dos limites dos campos
[Registro](runs/2026-12-24_101723_UTC_F10_ISSUE32_FORM_BOUNDARIES.md). Correção [eb879ae](https://github.com/jeffaxe81/axe-despacho-mobile/commit/eb879ae0db6916ed244b92fdb50a3fc6799b2877): bordas de login, empresa, filtros e registro de ocorrência de #c5d8df (1,4724:1 no branco) para #648590 (3,9626:1). Regressores de paleta e Chromium real adicionados; adaptador Node da suíte de contraste: 4 PASS/1 FAIL esperado antes, 5 PASS/0 FAIL depois. Chromium local indisponível (launcher sem executável); CI [Qualidade 51563812018](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018) e [Android 51563811987](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987) IN_PROGRESS na coleta. Nenhuma alteração de autorização/GPS. [#265 HTTPS/MySQL 51515338480](https://github.com/jeffaxe81/dispatch/actions/runs/51515338480/job/159206206286) confirmado SUCCESS, par Central 149f327/Mobile 310dc71, snapshot 201+101 e revogação entre páginas; não repetir. TalkBack, aparelho físico, aceite humano, domínio/issuer operacionais permanecem bloqueios. Main preservada, NO_GO.


- Atualização verificada 24/12/2026 BRT — `eb879ae`: [Qualidade 51563812018/job 159365290859](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018/job/159365290859) **SUCCESS**, 3840/3840 Vitest, 17 testes de acessibilidade, build e Chromium real (320/360/390/430px, campos medidos 3,9626:1, marcador AXD_MOBILE_A11Y_CONTRAST_REFLOW_KEYBOARD_PASS). [APK 51563811987/job 159365291311](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987/job/159365291311) SUCCESS; emuladores API 34/35/36 ainda em execução/fila na coleta; não declarar matriz final. Issue [#32 evidência](https://github.com/jeffaxe81/axe-despacho-mobile/issues/32#issuecomment-8029505922). Não repetir a qualidade aprovada; consultar apenas matriz pendente. NO_GO.

## 2026-12-29 — Lote 1 F284 transporte Mobile laboratório
[Registro](runs/2026-12-29_LOTE1_F284_MOBILE_TRANSPORT_LAB.md): Central R004 52491511505 SUCCESS; candidato DTO/API restrito a loopback e opt-in no Mobile, sem caller UI ou nativo. 5/5 testes puros PASS; CIs do novo SHA PENDING. Integração persistente e Android F284 pendentes. GLOBAL NO_GO.

## 2026-12-29 — F284 vínculo de sessão no transporte Mobile
[Registro](runs/2026-12-29_LOTE1_F284_MOBILE_AUTHENTICATED_EPOCH.md): candidato lab revalida epoch original e escopo antes de POST; 6/6 testes puros PASS. Nova CI PENDING; fila persistente, UI e Android F284 ainda pendentes. GLOBAL NO_GO.

## 2026-12-29 — F284 fila persistente vinculada ao epoch
[Registro](runs/2026-12-29_LOTE1_F284_MOBILE_PERSISTENT_QUEUE.md): fila e adaptador de storage/lock/API lab; 9/9 testes puros PASS, CI Mobile nova PENDING. UI/Android real e homologações externas pendentes. GLOBAL NO_GO.

## 2026-12-29 — F284 interface opt-in em laboratório
[Registro](runs/2026-12-29_LOTE1_F284_MOBILE_QUEUE_UI_LAB.md): fila integrada à tela de atendimento somente em loopback, sem envio automático; 9/9 testes puros e 7 verificações estruturais PASS. CI e testes E2E do delta pendentes. Android operacional e homologação externa não liberados. GLOBAL NO_GO.

## 2026-12-29 — F284 regressão Chromium dedicada
[Registro](runs/2026-12-29_LOTE1_F284_CHROMIUM_RECOVERY.md): CI anterior Mobile quality e Android PASS; novo ensaio da PWA compilada com fixture sintética, perda de ACK, recarga e replay manual. TypeScript, 32 testes direcionados e build lab PASS localmente; Chromium em CI PENDING. #297 mantém scanners FAILURE classificado e pendência de rotação externa. GLOBAL NO_GO.

## 2026-12-29 UTC — Lote 1: F284 e par Android
[Registro](runs/2026-12-29_190127_UTC_LOTE1_ANDROID_CURRENT_PAIR.md): qualidade 52555451298 PASS 3885/3885; Android 52555451307 PASS APK + APIs 34/35/36 com Central c7920f5. Pin atualizado para Central 1ed595f (fixture sintético adaptado à posse GPS; sem runtime alterado). YAML e diff único PASS, CI do novo SHA PENDING. F284 PWA/MySQL PASS no par registrado; não equivale ao ensaio F284 específico em APK nem à homologação física. GLOBAL NO_GO.

## 2026-12-29 UTC — Lote 1: diagnóstico API 34 e isolamento F284 no APK
[Registro](runs/2026-12-29_191342_UTC_LOTE1_ANDROID_F284_ISOLATION.md): Central qualidade e autenticação MySQL SUCCESS; Mobile qualidade SUCCESS; APK e APIs 35/36 SUCCESS; API 34 falhou no ciclo de vida GPS após MySQL e ordenação ms PASS. Delta de instrumentação/CI apenas: diagnóstico por estágio e teste negativo de isolamento F284 no APK. Bash/YAML/contrato PASS; probe simulado 7/7 PASS; CI e execução Android reais PENDING. #297 scanners FAILURE classificado e rotação externa pendente. F284 permanece PWA lab; GLOBAL NO_GO.

## 2026-12-29 UTC — Lote 1: liberação técnica de laboratório
[Deliberação](runs/2026-12-29_204355_UTC_LOTE1_LIBERACAO_TECNICA_LAB.md): Central 1ed595f qualidade 5231/5231 e auth MySQL PASS; Mobile b54be0e qualidade 3885/3885, Android [52594047774](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52594047774) tentativa 2 SUCCESS (APK + API34/35/36). Reteste exclusivo API34 162794321583 confirmou GPS permission_loss/force_stop e isolamento F284; primeira falha intermitente preservada, causa não comprovada. F284 R004 44/44 no par registrado, PWA lab apenas. GO laboratório no candidato testado; #266/#297 abertas, #273 adiada; scanner bruto FAILURE/aceite anterior, D1–D7, rotação D4, físico/institucional/operacional pendentes. GLOBAL NO_GO produtivo. Nenhum merge/deploy.

## 2026-12-29 UTC — Lote 1: preflight de incorporação
[Registro](runs/2026-12-29_210915_UTC_LOTE1_RECONCILIACAO_PREFLIGHT_RESULT.md): migrações Central conflitantes reconciliadas em branch isolada `release/lote1-migration-preflight`, SHA 59b9534; [CI 52614013719](https://github.com/jeffaxe81/dispatch/actions/runs/52614013719) SUCCESS 2/2 (MySQL 8.4 instalação e upgrade/reaplicação), Node 3/3 PASS. Bases main intactas; análise textual identificou 10/14 conflitos Central e 7/11 Mobile antes do tratamento do journal. Pendentes reconciliação funcional e homologação do candidato combinado. GO laboratório anterior preservado; GLOBAL NO_GO produtivo.

## 2026-12-30 UTC — Lote 1: Mobile segurança e diagnóstico GPS
[Registro](runs/2026-12-30_104542_UTC_LOTE1_MOBILE_SCANNER_GPS_DIAG.md): PR Central #328 mergeada com autorização em main ce9ca9d7 (apenas timeout GPS). Mobile scanner 52728581424 Semgrep 178/4 segurança; quatro locais tratados sem supressão, teste bateria 9/9, manifesto, wrap e diagnóstico PASS local. API34 52728581446 falha reincidente permission_loss, diagnóstico melhorado sem relaxar gate, causa não comprovada. CIs do candidato PENDING. GLOBAL NO_GO para entrega integral.


- 2026-12-30 — Lote 1: verificação pós-correção de segurança Mobile — ver [evidência](runs/2026-12-30_LOTE1_MOBILE_SECURITY_ZERO.md). Scanner bruto ainda FAILURE; GLOBAL NO_GO.


## 2026-12-30 — Lote 1: tratamento residual e PR
[Registro](runs/2026-12-30_LOTE1_RESIDUAL_TRIAGE_PR.md): pin do par Central d7489c4 em e6de6d4; YAML PASS; nova matriz Android pendente. Scanner bruto FAILURE, sem supressão. PR draft, gates externos e reconciliação main pendentes. GLOBAL NO_GO.
