# AXE Dispatch Mobile — Issue #32 — filter reset activation

- Branch: `integration/master-30-frentes`
- Commit: `af5ce4edf5a64d98f7f4329b217aa68d79a14ccc`
- Workflow de qualidade: `51472638689`
- Resultado: SUCCESS

A limpeza de filtros agora restaura o foco para o campo de busca somente quando ativada por teclado ou tecnologia assistiva (`event.detail === 0`). Ativação por toque/mouse não força foco nem abre o teclado virtual inesperadamente.

O gate Chromium da issue #32 continuou passando, incluindo foco, reflow, contraste e viewports 320/360/390/430 px. A alteração não cobre a pendência de homologação física TalkBack/VoiceOver ou aceite humano.
