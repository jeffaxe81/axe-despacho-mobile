# Lote 1 — Android: isolamento F284 e diagnóstico GPS

- Branch exclusiva: `integration/master-30-frentes`.
- Central HEAD `1ed595fe5656b361858ea78f15ecb5d4e5302015`; main `73a63aaa807c46d6805522ad0672c2fa7ac8a7f0`.
- Mobile HEAD antes deste delta `2b73ae5082ee1ca5aab7e1a585a8e73027c8bd09`; main `e1cc3738fbe33140b11e629238a812491c754f5f`.

## Evidências reconciliadas

| Gate | Evidência | Resultado |
|---|---|---|
| Central qualidade | https://github.com/jeffaxe81/dispatch/actions/runs/52591760573 | SUCCESS |
| Central autenticação nativa MySQL | https://github.com/jeffaxe81/dispatch/actions/runs/52591760517 | SUCCESS |
| Central segurança #297 | https://github.com/jeffaxe81/dispatch/actions/runs/52591760574 | FAILURE; inventário anterior preservado (12 Gitleaks históricos, 3 Checkov, 1566 Semgrep, 11 de segurança; sem novos achados na comparação) |
| Mobile qualidade | https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52591914192 | SUCCESS |
| APK / emuladores | https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52591914067 | APK, API 35/36 SUCCESS; API 34 FAILURE |
| F284 PWA/MySQL R004 | https://github.com/jeffaxe81/dispatch/actions/runs/52556054798 | 44/44 PASS no par Central a6671455 / Mobile 3c2f2ba; não é aceite Android operacional |

API 34 job 162737060081: smoke de inicialização, MySQL 8.4 confirmado e ordenação GPS em milissegundos PASS; falha posterior `ANDROID_GPS_LIFECYCLE_FAILED`, sem classe/linha diagnóstica disponível. Não inferir falha do runtime nem aprovar o gate por média ou pelo sucesso dos demais emuladores.

## Delta somente em homologação

- Acrescenta estágios diagnósticos fixos à instrumentação de ciclo de vida GPS, sem alterar o serviço, as asserções existentes, os timeouts do fluxo ou os pré-requisitos.
- Adiciona uma instrumentação negativa independente no APK debug, após o ciclo GPS e sua limpeza: espera a prévia renderizada da WebView nativa e verifica ausência de formulário operacional, menu operacional, painel F284 e chave persistente da fila. Apenas leitura de decisão booleana; sem login, dados reais, ativação de fila ou tráfego adicional.
- Workflow requer marcador de sucesso e campo `f284_native_isolation` no JSON final; qualquer falha impede evidência PASS. Mantém os gates anteriores.
- Central e runtime Mobile não alterados. Não habilitar gateway IA #273 nem transporte/credenciais operacionais Android.

## Validação do candidato

- `bash -n scripts/android/central-e2e.sh`: PASS.
- Parse YAML e integração de evidência: PASS.
- Probe JavaScript extraído do literal Java, em Node com DOM/storage simulados: 7/7 PASS (prévia, ausências, plataforma errada, exposição operacional, fila presente e storage indisponível).
- Compilação Java/Android e APK real do delta: PENDING, disponíveis apenas no CI oficial. Não substituir por mocks.
- Próximo passo: verificar CI e, se API 34 falhar novamente, tratar somente o estágio efetivamente comprovado. Não repetir aprovações sem novo input.

## Gates que continuam abertos

Matriz atual do candidato; homologações física, institucional, operacional independente; domínio HTTPS/App Links e aceite externo, inclusive evidência independente de rotação #297. F284 permanece exclusivamente PWA/loopback de laboratório, não operação nativa. Não fechar issues, não executar merge/deploy, **GLOBAL NO_GO**.
