# F04 — Android API 34: relançamento sob revogação de localização

- Branch exclusiva: `integration/master-30-frentes`.
- Mobile base: `a8dfa77be6bf94b992bd2d0a98988bee32f3e951`; correção: `eb858a155aeb52c3d381fcb4018b671c4d725829`.
- Central `8263f79633582c6bc5de3f337fe5950fa31bfa13`: [qualidade 50642511224](https://github.com/jeffaxe81/dispatch/actions/runs/50642511224) PASS 4848/4848, 435 suítes; [R004 50642511439](https://github.com/jeffaxe81/dispatch/actions/runs/50642511439) PASS 34/34 MySQL 8.4.13; [sessões 50642511270](https://github.com/jeffaxe81/dispatch/actions/runs/50642511270) PASS. Não repetir ALRT sem regressão.
- Android histórico: [50631640979](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50631640979); APK/API35/API36 PASS; [retry API34 156263756549](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50631640979/job/156263756549) FAIL. Force stop PASS; permission_loss atingiu GPS_RELAUNCH_UNSTABLE. A causa nativa específica ainda não foi comprovada.
- Falhas verificadas no harness: saída de am start -W descartada; pidof ausente/falho/ambíguo interpretado como instabilidade sem distinção; teste do force-stop confundia erro ADB com ausência de processo; teste sintético GPS não estava ligado ao workflow Android.
- Implementação: validação do status da Activity, process table com resposta válida, identidade exata do processo principal e três amostras consecutivas, distinção de erro de observação e morte/troca de PID; exit-info numérico sanitizado para candidato se disponível; confirmação do force-stop com duas listas válidas; script de regressão incluído no CI. Nenhum retry oculta morte confirmada, nenhuma autorização alterada.
- Verificações locais: `bash -n` nos três scripts PASS; `bash scripts/android/gps-process.check.sh` PASS (GPS_PROCESS_CHECKS_PASS); YAML e inclusão do step PASS.
- API34/API35/API36 no novo SHA, qualidade e build: PENDING; serão reavaliados pelo workflow do candidato alterado. O teste sintético não substitui o emulador real. Gate V1.0 NO-GO.
- Preservados main, produção e restrição de autenticação nativa ao laboratório.
