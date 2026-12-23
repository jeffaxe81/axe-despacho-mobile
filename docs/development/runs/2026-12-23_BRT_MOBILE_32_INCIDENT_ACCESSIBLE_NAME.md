# 2026-12-23 BRT — Mobile #32: nome acessível da ocorrência

Branch exclusiva `integration/master-30-frentes`. Base `e5a430d2af554e3e5f964fc150ce09c8380a7b46`; main consultada `e1cc3738fbe33140b11e629238a812491c754f5f`, preservada. [Issue #32](https://github.com/jeffaxe81/axe-despacho-mobile/issues/32), F10/F15. O PR #55 já foi integrado; suas provas de foco (4/4 workflows pós-merge) são históricas e não serão repetidas manualmente neste lote.

## Falha adicional e correção

Em ambas as referências consultadas, o botão de ocorrência em `src/App.tsx` exibiu categoria e `statusLabels[incident.status]`, mas seu nome explícito (`aria-label`) omitia a categoria e lia o código de estado interno, por exemplo `em_atendimento`. O nome explícito substitui o conteúdo textual visual no cálculo do nome acessível. Corrigido na integração: categoria incluída e estado apresentado pelo mesmo mapa de tradução visível; código, prioridade e `aria-pressed` preservados. Sem incluir descrição/endereço no nome, sem mudar guardas, autorização, GPS, contratos ou operação.

- [Commit funcional a1f0f3a](https://github.com/jeffaxe81/axe-despacho-mobile/commit/a1f0f3a64f454d057e7f241e93fb6afb1dd470f9) — troca de uma linha em `src/App.tsx`.
- [Commit de regressão 96b68a8](https://github.com/jeffaxe81/axe-despacho-mobile/commit/96b68a8e06745613f5e03a588dbdab9beb40c34e) — um novo caso em `src/lib/mobileAccessibilityContract.test.ts`.
- Validação local: corpo exato da nova asserção executado via adaptador node:assert em Node 24: RED no original / GREEN no candidato. Não equivale a Vitest integral. Chromium local indisponível: o wrapper apontava para binário inexistente; nenhum resultado de navegador ou leitor de tela foi afirmado.
- Comparação remota da base ao candidato: 2 commits, 2 arquivos, 6 adições/1 remoção, sem alteração em main. [Qualidade 51463626673](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51463626673) IN_PROGRESS e [Android 51463626701](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51463626701) PENDING na consulta dos workflows do SHA de regressão. Não reexecutar manualmente evidências já aprovadas.

## Pendências e aceitação

Confirmar CI deste candidato. A validação com TalkBack em dispositivo físico, teclado integral e zoom 200%/400%, fonte ampliada, teclado virtual, fluxo de conectividade/retomada e aceite independente permanecem PENDING/BLOCKED por ausência de evidência física/institucional. VoiceOver permanece em fase posterior. Não fechar issue #32, não declarar conformidade WCAG nem habilitar operação de campo. NO_GO produção.

## Atualização de CI

[Mobile quality 51463626673/job 159034985535](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51463626673/job/159034985535) **SUCCESS** no SHA `96b68a8e06745613f5e03a588dbdab9beb40c34e`: TypeScript, unitários, persistência GPS em Chromium, readiness e bundle aprovados. A CI não executou teste de leitor de tela. Android 51463626701 PENDING na última consulta. Sem homologação física nem alteração de gate.
