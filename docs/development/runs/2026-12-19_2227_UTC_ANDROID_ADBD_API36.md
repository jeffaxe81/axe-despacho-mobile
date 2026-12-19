# AXD-20261219-2227-ADB36 · Recuperação de adbd e confirmação de UID
Branch `integration/master-30-frentes`; Mobile inicial `ced0b835d35470a2ffdee22caae288c0cde56141`; main inicial `8dc64da99672bcc59b03d72751bbb0cdfa28c1c7`. AXD-REQ-000002 / AXD-REQ-000003.

## Falha original
[50545606842/job/155964035487](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50545606842/job/155964035487) falhou no ensaio integrado API 36 após smoke PASS, com `adb: unable to connect for unroot: closed`. APIs 34/35 e APK haviam passado. O commit 4bc827337d94812bbcba6e1002b84b3df0e2e264 já implementava recuperação limitada; 56f1f57a42a3a46b26c73fa0bbb9f6c675fc06fa tinha oito testes simulados. [50547286810](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547286810) foi cancelado sem jobs; não homologou o reparo.

## Lacuna comprovada e nova correção
O helper anterior usava `tr -d '\r[:space:]'`: a saída inválida `20 00` era normalizada para 2000 e aceita como shell não privilegiado. Também bastava uma leitura; caminho com relógio já alinhado não confirmava incondicionalmente o UID antes da instrumentação. Foi reproduzida a aceitação incorreta do UID com o teste local novo: oito casos originais PASS e caso whitespace_uid FAIL (teste interrompido na primeira falha).

- [8f3db77230f24cde9983143a903cf4cfdce59d21](https://github.com/jeffaxe81/axe-despacho-mobile/commit/8f3db77230f24cde9983143a903cf4cfdce59d21): leitura exata UID 0/2000 (só CR final tolerado), duas confirmações consecutivas separadas por um segundo, cinco tentativas limitadas e uma última verificação, mapeamento ação/UID fechado, restrição ao emulador descartável mantida. Antes de qualquer instrumentação, confirmação estável UID 2000 mesmo se relógio alinhado; validar novamente offset e nunca flexibilizar TTL. Emite `ANDROID_CENTRAL_ADBD_SHELL_UID_CONFIRMED`, e JSON final inclui `adb_shell_uid`.
- [7b540596fab3b6e1fef9da89794e4126dbe35e83](https://github.com/jeffaxe81/axe-despacho-mobile/commit/7b540596fab3b6e1fef9da89794e4126dbe35e83): ampliar regressão shell simulada para whitespace interno, UID multilinha, primeira leitura transitória, CRLF válido e combinação de comando inválida.
- [a8fa8066da42034704128e39e1a83af3175bbe17](https://github.com/jeffaxe81/axe-despacho-mobile/commit/a8fa8066da42034704128e39e1a83af3175bbe17): executar regressão ADB dentro do job debug antes de compilar; exigir `adb_shell_uid` no gate E2E.

## Testes locais
`bash -n scripts/android/central-e2e.sh` PASS; `bash -n scripts/android/adb-uid-transition.check.sh` PASS; execução da regressão shell contra cópias do código remoto com ADB simulado, doze cenários PASS (already_unrooted, root_closed, unroot_closed, delayed_transport, command_success_no_uid_change, permanent_refusal, malformed_uid, no_device, whitespace_uid, multiline_uid, transient_first_uid, valid_crlf), mais proteção de ação/UID incompatível PASS. Análise YAML de workflow com PyYAML e verificação do step de teste e campo de evidência PASS. Não existe adb/SDK/emulador local; execução real não substituída por simulação.

## Homologação remota
[50547843476](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476) no SHA `a8fa8066da42034704128e39e1a83af3175bbe17` IN_PROGRESS na consulta de 22:27 UTC, incluindo novo step de recuperação; acompanhar especificamente API 36, exigir `ANDROID_CENTRAL_ADBD_SHELL_UID_CONFIRMED` e `ANDROID_CENTRAL_E2E_PASS: API 36`, com GPS/lifecycle e evidência JSON, além dos demais jobs. Sem nova aprovação de produção; nenhum deploy/merge. Main preservada.

## Adendo: APK e teste ADB em runner real
[Job 155970007594](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476/job/155970007594) SUCCESS: `ANDROID_ADBD_UID_TRANSITION_CHECK_PASS` às 22:27:52 UTC, testes whitespace_uid/multiline_uid/transient_first_uid PASS, Vitest 3760 PASS às 22:28:04 e BUILD SUCCESSFUL às 22:29:52. APK construído com sucesso no SHA a8fa8066da42034704128e39e1a83af3175bbe17. APIs 34/35 em andamento, job API 36 155970744601 ainda queued na consulta; não confundir APK/regras de mock com aprovação do emulador real.

## Adendo conclusivo — homologação real do Android (19/12/2026, 22:37 UTC)
Workflow [50547843476](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476), Mobile `a8fa8066da42034704128e39e1a83af3175bbe17`, Central fixada `f47c3a9780d1858d9b712bd9e6d769548e494233`, MySQL 8.4.13 (imagem 8.4.13.1-1.el9). Todos os quatro jobs concluídos com success (consulta direta GitHub).

| Job | Evidência de integração / relógio | Estado |
|---|---|---|
| [155970007594 APK](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476/job/155970007594) | ANDROID_ADBD_UID_TRANSITION_CHECK_PASS; 3760 testes PASS; BUILD SUCCESSFUL 22:29:52 UTC | PASS |
| [155970744551 API34](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476/job/155970744551) | UID confirmado 22:33:01 UTC; offset 0 → 7 s; E2E PASS e gate verificado 22:33:42 UTC | PASS |
| [155970744557 API35](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476/job/155970744557) | UID confirmado 22:33:15 UTC; offset -1 → 6 s; E2E PASS e gate verificado 22:34:07 UTC | PASS |
| [155970744601 API36](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50547843476/job/155970744601) | UID confirmado 22:36:43 UTC; offset -1 → 7 s; E2E PASS 22:37:20 UTC e gate verificado 22:37:22 UTC | PASS |

Os três jobs emitiram `ANDROID_CENTRAL_ADBD_SHELL_UID_CONFIRMED`, `ANDROID_GPS_MILLISECOND_ORDER_PASS`, `ANDROID_GPS_BATTERY_TRANSITION_PASS`, `ANDROID_GPS_INTERRUPTION_PASS force_stop`, `ANDROID_GPS_INTERRUPTION_PASS permission_loss`, `ANDROID_GPS_LIFECYCLE_PASS`, `ANDROID_CENTRAL_E2E_PASS` e `ANDROID_CENTRAL_E2E_EVIDENCE_VERIFIED` com API correspondente. A API 36 efetivamente exigiu alinhamento do relógio e retorno de privilégios, passou o gate de UID e completou integração/GPS. A falha original `adb unroot: closed` (50545606842/job/155964035487) não voltou a interromper o ensaio. Correção de recuperação ADB no laboratório: HOMOLOGADA no escopo dos emuladores API 34/35/36.

Requisitos AXD-REQ-000002/000003: PASS no escopo do ensaio; preservada a distinção entre emulador real e dispositivo físico. Não equivale a homologar uso de autenticação institucional, dispositivos físicos, todas as funções do candidato Central mais recente ou produção. Nenhuma nova falha; zero mudanças funcionais neste acompanhamento, sem repetir ensaios manualmente. Gate V1.0 mantém NO-GO até pendências restantes. Branch exclusiva `integration/master-30-frentes`; sem merge/deploy.
