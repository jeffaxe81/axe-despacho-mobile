# Lote 1 Mobile — correção de cobertura Android candidata (NO_GO)

30/12/2026 UTC. PR #60 / branch `release/lote1-mobile-candidate`, base do ajuste `350038fa3c8b3bd0a7c82af18dcc40fbbbfb730e`; main Mobile `e1cc3738fbe33140b11e629238a812491c754f5f`; Central pin preservado `7936c7647e59109e770f1ccefeec3319862d8bbe`.

## Evidência e causa

- [Android PR 52835940557](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52835940557): APK e APIs 34/35 SUCCESS na coleta; API 36 em execução. A etapa de instrumentação, checkout Central, MySQL 8.4 e verificação obrigatória Central E2E constava **skipped** nos jobs 163558554336/163558554379. Portanto smoke não comprova o par integrado nem isolamento nativo F284.
- Causa estrutural reproduzida: os gatilhos e sete condições do workflow, duas condições shell e guardas do harness/relay admitiam apenas `refs/heads/integration/master-30-frentes`; a candidata de release publicada é outra ref exata. A execução PR em `refs/pull/60/merge` deve permanecer sem acesso ao laboratório integrado.

## Correção (exclusivamente CI/testes)

- Incluir somente `refs/heads/release/lote1-mobile-candidate` no push autorizado e em todas as condições de instrumentação, MySQL, Central E2E e recibo. Manter ref de integração original e smoke de main/PR; nenhuma condição wildcard, pull_request_target, token novo ou permissões adicionais. O script do emulator-runner usa teste POSIX portátil.
- Guardas do harness e relay com allowlist exata dos dois refs, CI e GITHUB_ACTIONS obrigatórios; preservar pin de checkout, MySQL descartável loopback, TLS e todos os testes de evidência. Não habilitar login nativo, não alterar código operacional nem gate produtivo.
- Regressores RED 2/2 falhas sobre o candidato anterior; GREEN: 19/19 testes direcionados. Verificação executável rejeita main, refs/pull, ref semelhante e outro ref antes do pin/banco/ADB/TLS; as duas refs autorizadas chegam somente à rejeição do SHA inválido / certificado inexistente, sem iniciar um serviço.
- TypeScript PASS; suíte integral 53 arquivos / 3861 testes PASS; Bash/Node sintaxe, UID ADB, GPS process, YAML/matriz/permissões e diff check PASS. CI oficial do novo SHA pendente, sem simular Android/MySQL.

## Resultado anterior a preservar (não atribuir ao novo SHA)

- Quality `52835940588` SUCCESS 3859/3859 com Chromium GPS, acessibilidade e F284 loopback. 2000 `52835940630`, 10M `52835940665` SUCCESS sintéticos.
- [5B 52835940571](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52835940571): 61/61 jobs SUCCESS; job agregador 163559578138 registrou 5.000.000.000 avaliações de política sintética e 50 recibos de shards, zero erros, commit de merge de teste da PR `f9ed8bd61814c963446bdba332597f0ac2c40db6`; não são casos únicos garantidos, homologação física ou GO de produção.
- [F07 52835884693](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52835884693): Gitleaks e Checkov SUCCESS; Semgrep raw FAILURE 148 (12 correctness, 136 portability, zero security, zero erros). Revisão documentada na PR #60. Nenhuma supressão, não ampliar escopo i18n para forçar verde.

**GLOBAL NO_GO produtivo.** Não mesclar, não fazer deploy, não encerrar issues sem aceite. Próximo gate: confirmar Android via evento push no SHA novo, com três recibos Central E2E reais de laboratório e marcador F284 native isolation. Homologação física/institucional/operacional externa permanece pendente.
