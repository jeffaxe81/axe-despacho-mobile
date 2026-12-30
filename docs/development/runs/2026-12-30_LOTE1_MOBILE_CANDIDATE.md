# Lote 1 — candidato seletivo Mobile (NO_GO)

Data: 30/12/2026 UTC. Branch candidata: `release/lote1-mobile-candidate`, com base em `main` preservada `e1cc3738fbe33140b11e629238a812491c754f5f`. Integração fonte `bcc30eafa01bcf3293de286daee2e569d410fe56`; intervalo Lote 1 `33414e4b41fd172080fbfcfff4c176faef42ac19..bcc30eafa01bcf3293de286daee2e569d410fe56` (22 commits). Central Lote 1 incorporada em `627a8cc6119d6db2d12a4cf23ca488f9204f9d50`; pin Android `7936c7647e59109e770f1ccefeec3319862d8bbe` com árvore equivalente à main Central.

## Escopo e reconciliação

- 214 blobs main materializados via API GitHub, verificados por hash Git, árvore base exata `b34f9527a20b4d02e53cf70cb691c9df1ce148fd`. Não houve clone/autenticação Git local; a cópia foi usada para testar e validar a árvore, não para simular histórico remoto.
- Commit de código real [c4a64ed](https://github.com/jeffaxe81/axe-despacho-mobile/commit/c4a64ed236166f2810dfdc4391893981de0fa963): 34 arquivos (28 blobs iguais à origem e seis adaptações) / árvore `430e44839fc7839983b6348d45685ecd0aae1582`.
- F284: DTO, transporte opt-in loopback, fila persistente vinculada a sessão/organização/equipe e Web Locks, limite 10, TTL 15 min, UUID original, confirmação explícita, validação de recibo, exclusão da fila no logout via prefixo existente. Nenhum replay automático, escrita GPS offline ou operação nativa. F284 não é disponibilizada em host remoto ou build sem flag.
- `App.tsx` integra o painel F284 na tela de atendimento da main sem portar o redesign #59; mantém o fence de sessão, GPS, autorização e layout existentes. A regressão Chromium é adaptada ao textarea/painel presentes na main. Teste estrutural do catálogo verifica que a ação legada fica ocultada apenas no laboratório (classe da main, não a classe #59).
- F07/scanners pinados e isolamento do manifesto GPS; manutenção dos negativos de revisão e antirreplay e dos asserts de acessibilidade/revogação de sessão sem importar a navegação #59. Gatilho de scanners ampliado apenas para a branch candidata, sem filtros, supressões, allowlist de achados ou alteração do resultado bruto.
- Android: pin no Central Tranche B, teste negativo F284 no APK, instrumentação GPS e diagnóstico, preservando a matriz 34/35/36, evidências e travas nativas.
- Exclusões: #59, global trackers da integração (não sobrescrever main), PRs #57/#58 de acessibilidade, Lote 2, gateway IA #273, manifests de aprovação real e produção. Relatórios históricos na origem permanecem preservados, sem falsa revalidação.

## Evidências locais do commit de código

| Gate | Resultado |
|---|---|
| npm ci --no-audit --no-fund; lockfiles intactos | PASS |
| npm run check | PASS |
| npm test | PASS 3.859/3.859 em 53/53 arquivos. Primeira rodada: 3.858 PASS/1 FAIL por asserção estrutural que exigia classe #59; adaptada ao layout main preservando gate, nova rodada integral PASS. |
| npm run build; Vite laboratório com flag F284 | PASS ambos |
| node --test scripts/android/gps-battery.check.mjs scripts/android/location-manifest-security.check.mjs | PASS 17/17 |
| bash scripts/android/gps-process.check.sh | PASS |
| python3 -B scripts/security/v1-scanners-test.py | PASS 7/7 (unitário do sanitizador, não scanner real) |
| npm run test:readiness; phase-handoff-audit.nodecheck.mjs | PASS 15/15 e 8/8 |
| readiness:mobile | NO_GO, production_approved=false, 0/4 gates reais |
| git diff --cached --check; scripts/public-repo-guard.mjs; Bash/Node syntax | PASS |
| Chromium GPS, acessibilidade e F284 | BLOCKED local: wrapper /usr/bin/chromium sem /usr/lib/chromium/chromium; três scripts interromperam na checagem do executável. Não declarar PASS; CI remota mantém todos os gates. |
| Android APK/emuladores; scanners independentes no candidato | PENDING GitHub Actions; sem substituir por sintéticos ou replicar evidência de SHA diferente. |

Referência de origem, NÃO evidência do novo SHA: qualidade [52810138830](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52810138830), Android [52810138973](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52810138973) APK + API 34/35/36 PASS; scanners [52810138923](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52810138923) Gitleaks/Checkov PASS, Semgrep raw FAILURE 174 (12 correctness, 162 portability, zero security, zero erros). Não alterar política ou transformar FINDINGS em PASS. Nova triagem e revisão de segurança independente exigidas para candidato.

## Governança

Candidata isolada exclusiva do Lote 1, conforme solicitação de incorporação Mobile. PR draft até evidência oficial e revisão. Nenhuma alteração da main ou integração existente, nenhum merge/deploy, nenhum fechamento de #266/#297; #273 permanece roadmap. Homologação institucional, física e operacional independente e risco residual continuam PENDING. **GLOBAL NO_GO PRODUTIVO.**
