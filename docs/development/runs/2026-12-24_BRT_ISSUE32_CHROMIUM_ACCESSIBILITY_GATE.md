# AXE Dispatch Mobile — Issue #32 — Chromium accessibility gate

- Data: 2026-12-23/24 BRT
- Branch: `integration/master-30-frentes`
- Código corretivo final: `3e47060897d0f4d1bb6ffa7db5a686c3db5f1676`
- Workflow: `Mobile quality` run `51471328906`
- Resultado: SUCCESS

## Correções encontradas pelo teste

1. O botão de limpeza de filtros perdia o foco para o `body`. Foi adicionado retorno de foco para `#assignment-search`.
2. A revogação de sessão não posicionava foco no heading de login. Foi adicionada restauração pós-render para o heading, sem roubar foco da área pública de ajuda.
3. A saída remota pendente não focava o heading de bloqueio. O mesmo fluxo passou a cobrir esse estado.
4. O pill de status operacional mantinha `white-space: nowrap` e provocava overflow horizontal de 1067 px. O CSS passou a permitir reflow e quebra de palavras.

## Gate executado

O job passou em TypeScript, unit tests, persistência GPS no Chromium, readiness, auditoria, build e no teste real de Chromium da issue #32. O teste cobriu foco por teclado, reset de filtros, revogação de sessão, conta restrita, contraste, ausência de clipping e viewports de 320, 360, 390 e 430 px.

Este resultado é evidência automatizada de PWA/Chromium. Não substitui aceite físico com TalkBack, VoiceOver, teclado PWA/zoom em aparelhos reais ou aceite humano; a issue permanece aberta e sem aprovação de produção.
