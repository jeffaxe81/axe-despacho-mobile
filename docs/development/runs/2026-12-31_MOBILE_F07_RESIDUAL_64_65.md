# 2026-12-31 — Mobile F07: tratamento residual (#64, #65)

## Escopo, identidade e evidência anterior
- PR #63, base main 6c8d5e0a4291432562894172803f896f0e401774; candidato anterior 6f76afbf2d2b78b64f9d6d78a21ff4f0692a5f10.
- [Semgrep anterior](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52939528572): bruto FAIL, 149 locations (137 portability, 12 correctness), zero categoria security e zero erros; Gitleaks e Checkov PASS.
- [Issue #64](https://github.com/jeffaxe81/axe-despacho-mobile/issues/64): aplicação de catálogo pt-BR tipado, nove superfícies, 181 referências de textos estáticos e nomes acessíveis. Sem dependência nova, mantendo português como único idioma suportado e fallback explícito; não equivale à tradução integral para outros idiomas. Commit 8a6041c8f4af4c3ee4fd33841fbda8def9237ce2.
- [Issue #65](https://github.com/jeffaxe81/axe-despacho-mobile/issues/65): seis expressões literais reportadas duas vezes, sem erro funcional demonstrado. Refatorado MainActivity para fonte Java real byte a byte idêntica e três fixtures GPS/duas chamadas de revogação para JavaScript analisável estaticamente, sem alterar o CDP, os asserts ou a lógica de testes. Commit 1280eaefd5117b6562d0d06bd213332062cf3905.
- [Issue #66](https://github.com/jeffaxe81/axe-despacho-mobile/issues/66): candidato modular #62 em separado, a reconciliar após #63 sem merge integral de branches antigas.

## Evidências locais (árvore de código 3a2ff3463ef32f88fffdb1c8b0d74605184c50d1)
- Candidato anterior identificado pela árvore Git b456da526c9a1da2b07b9ae5b7c89f023fe1e9e5. As árvores intermediárias remotas foram comparadas com as locais.
- Após substituir as referências ao catálogo pelos mesmos literais e compilar TypeScript/JSX, a AST emitida foi equivalente à anterior nos nove arquivos. Teste adicional SSR verifica nomes reais da ajuda, catálogo e avisos fail-closed.
- `npm run check`, `npm test` (54 arquivos, 3866/3866), `npm run build`, `git diff --check`: PASS; lockfiles inalterados. Dependências locais de instalação já existente com lockfile idêntico.
- Contratos dos scanners 8/8, isolamento do serviço GPS 8/8, readiness 15/15, auditoria de fases 8/8: PASS.
- Sintaxe Node dos scripts alterados e comparação do MainActivity gerado com o literal anterior: PASS. Chromium local indisponível (binário ausente); CI real obrigatória.
- Resultados anteriores 52939528588, 52939573292, 52939573654, 52939573326 e 52939573319 PASS, mas pertencem ao candidato anterior. Não transferir PASS ao novo SHA.

## Gates
CI oficial e resultado bruto dos três scanners pendentes no novo SHA. Sem alteração de regra, exclusão, proteção, manifests, permissões, contratos de API ou deploy. Não fechar issues prematuramente; no caso de novos findings, triagem e issue específica. A validação física/TalkBack e operacional/institucional continuam pendentes. Status GLOBAL NO_GO.
