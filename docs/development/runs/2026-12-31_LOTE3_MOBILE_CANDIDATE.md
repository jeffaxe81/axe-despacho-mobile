# Lote 3 Mobile — Issue #59 (interface modular de campo) e Issue #32 (PRs #57/#58) — 31/12/2026

## Baselines e escopo

- Base `main` preservada (sem merge, sem alteração): `6c8d5e0a4291432562894172803f896f0e401774`.
- Branch isolada desta entrega: `release/lote3-candidate`.
- Governança cumprida: avanço linear sem reescrita de histórico, sem supressão de regras F07, sem merge na `main`, sem deploy e mantendo **STATUS GLOBAL: NO_GO**.

## Alterações incluídas

1. **Issue `#59` — Interface modular, ergonomia e acessibilidade de campo** (portado da `integration/master-30-frentes`, preservando F284 e F07 da `main`):
   - `src/App.tsx`, `src/styles.css`, `src/components/TouchSignaturePad.tsx`: navegação modular por telas (`Despachos`, `Histórico`, `Ajuda`, `Perfil e ferramentas`), foco de cabeçalho por tela, status acessível de GPS e acessibilidade do canvas de assinatura.
   - `src/lib/apiCatalog.test.ts`, `src/lib/mobileAccessibilityContract.test.ts`, `scripts/quality/mobile-accessibility-browser.nodecheck.mjs`, `scripts/quality/f284-queue-browser.nodecheck.mjs`: atualização dos contratos e harnesses Chromium.
   - `docs/issue-59-arm64-release-checklist.md`, `docs/issue-59-field-operation.md`, `docs/issue-59-quality-evidence.md`.
2. **Issue `#32` — Acessibilidade da ajuda (PRs `#57` e `#58`)**:
   - `src/components/HelpCenter.tsx`, `src/styles.css`: retorno de foco por teclado (`event.detail === 0`) para a primeira etapa antes de desabilitar o botão de reinício da trilha; rótulos DOM reais mutuamente exclusivos (`Abrir ajuda` / `Fechar ajuda`) sem hack `::after` / `font-size: 0`.
   - Contratos unitários e inspeção da árvore de acessibilidade Chromium em `src/lib/mobileAccessibilityContract.test.ts` e `scripts/quality/mobile-accessibility-browser.nodecheck.mjs`.
3. **F07 — Cobertura exata da branch candidata**:
   - `.github/workflows/v1-security-scanners.yml` e `scripts/security/v1-scanners-test.py`: adição do ref exato `release/lote3-candidate` aos gatilhos `push`, mantendo integralmente os refs anteriores, regras, imagens pinadas e resultados brutos.

## Validação local na VM remota

- `npm run check` (`tsc --noEmit`): **PASS**
- `npm test` (Vitest): **53/53 arquivos / 3.891/3.891 testes PASS**
- `npm run build` (`tsc --noEmit && vite build`): **PASS**
- `npm run test:readiness`: **15/15 PASS** (0% real, `NO_GO`)
- `python3 -B scripts/security/v1-scanners-test.py`: **8/8 PASS**
- `node --check scripts/quality/mobile-accessibility-browser.nodecheck.mjs` e `f284-queue-browser.nodecheck.mjs`: **PASS**

## Próximo gate

- Publicar `release/lote3-candidate` e abrir PR **draft** para execução completa da CI remota (`Mobile quality`, `2000`, `10M`, `Android APK debug` e `F07`) no SHA exato.
- Homologação física (TalkBack/VoiceOver, dispositivo real, GPS/rede), institucional e operacional continuam obrigatórias. **GLOBAL NO_GO PRODUTIVO.**
