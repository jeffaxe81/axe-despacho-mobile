# Issue #297 — pré-reconciliação funcional Mobile, Lote 1 (30/12/2026)

## Baselines e método
- Integração: `255ca982bb589b2c7d14cbd65bacaedc1571c689`; main preservada: `e1cc3738fbe33140b11e629238a812491c754f5f`; ancestral: `0353ceda410e2679696fcca4e41a7fe104b1f5fb`.
- Comparação por API Git, três versões de cada arquivo modificado por ambos os lados; git merge-file --diff3 em cópias descartáveis, sem merge de branch. 133 commits exclusivos de integração, 15 de main; 11 arquivos alterados dos dois lados, 4 idênticos, 7 conflitantes (14 blocos).
- Arquivo documental somente em main: [consolidação F07 HTTPS de 23/12](https://github.com/jeffaxe81/axe-despacho-mobile/blob/e1cc3738fbe33140b11e629238a812491c754f5f/docs/development/runs/2026-12-23_F07_NATIVE_AUTH_LAB_MAIN_CONSOLIDATION.md), preservado na origem, sem duplicação.

## Decisões técnicas da pré-reconciliação
| Arquivo / grupo | Avaliação |
| --- | --- |
| AxeCentralLoopbackTest.java, gps-process.sh, gps-process.check.sh, tls-loopback-relay.mjs | 4 blobs funcionalmente idênticos (conteúdo integral igual), sem alteração. |
| android-debug.yml | Preservar pin homologado da integração 1ed595f; main pin c7920f5 é de candidato anterior. Não trocar pin sem nova homologação do par. |
| quality.yml | Preservar acessibilidade real, F284 e gate de manifesto já presentes; main não acrescenta etapa ausente. |
| central-e2e.sh | Manter as três asserções TLS de main já presentes e evidência F284 adicional, sem retirar nenhuma. |
| mobile-accessibility-browser.nodecheck.mjs / App.tsx | Encontrada regressão: saída entre abas solicitava foco incondicional e roubava foco público. Main distinguia controles protegidos/controles persistentes. Reconciliada a semântica no App com a navegação atual, mantendo o fence e toda revogação; regressões Chromium para ajuda/skip e indicador visual no heading. |
| mobileTenMillion.fuzz.ts | Restauradas as coberturas de revisão ausente (compatibilidade), zero, fracionária e acima de MAX_SAFE_INTEGER; captura GPS anterior rejeitada mesmo após liberação monotônica. Preservados os negativos adicionais da integração. |
| styles.css | Restaurado indicador de foco explícito de main no heading de recuperação; manter demais tokens, navegação, reflow e paleta da integração já validados, sem presumir equivalência geral de layout. |

## Verificação local e pendências
- Ensaio isolado da lógica de foco extraída exatamente do App, com objetos DOM de teste: RED 2/4 (ajuda e skip), GREEN 4/4 (ajuda, skip, organização, card). O Chromium local não estava executável; a regressão real usa o workflow Mobile quality no GitHub.
- GPS: 1.000 cenários / 4.000 asserções sintéticas, usando código atual de GpsAttemptLedger, PASS; contrato de revisão: 5.000 casos sintéticos usando validateAssignmentResult (ApiError isolada), PASS. Não equivalem a nova execução dos 10M nem dispositivo físico.
- Sintaxe Node do teste Chromium PASS. CI e matriz Android do SHA publicado ainda devem ser reconciliadas.
- Não é merge funcional das branches, nem aprovação de produção. Os conflitos de ancestralidade continuam existindo até a incorporação formal; a análise é uma proposta de resolução de conteúdo com correções reais apenas na integração. Central e main intactas. GLOBAL NO_GO: preservar gates de segurança, D1–D7, D4, homologação física/institucional/operacional. #266/#297 abertas; gateway #273 não implementado.
