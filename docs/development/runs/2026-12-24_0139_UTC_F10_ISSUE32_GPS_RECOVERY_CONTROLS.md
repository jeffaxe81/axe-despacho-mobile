# F10 — Mobile #32 / Central #266 — controles de recuperação de GPS
Data UTC: 2026-12-24 01:39; repo: jeffaxe81/axe-despacho-mobile; branch: integration/master-30-frentes.

## Baseline e falha
- SHA inicial `5c7ffeacdb1a1394ae3fa63f303b71c988059d57`. Qualidade 51473524464 e Android 51473524253 SUCCESS na consulta; não repetir esses candidatos.
- Em `src/App.tsx`, os dois botões do envio GPS pendente não aplicavam as classes primary/secondary, que definem min-height:44px em styles.css. O container role=status também incluía os controles interativos.
- A inspeção e regressão estrutural reproduziram a ausência. O binário Chromium local está indisponível (wrapper aponta para binário ausente), portanto não medimos dimensões renderizadas nem executamos TalkBack.

## Correção
- `95c27570640e5c73efe42a7922101190f2605aeb`: aplica primary/secondary e button-grid aos dois comandos; anuncia texto com role=status separado, nomeia grupo de recuperação.
- Preserva exatamente disabled={!canSendGPS||!location.watchReady}, callbacks retryPending/discardPending, janela de 30s e lógica de sessão/GPS/replay. Nenhuma mudança de API, permissões, armazenamento ou gate.
- `13164e738cb2a01af2e40b02cb6bb0609f62d017`: regressão estrutural cobre o grupo, anúncio, classes 44px, callbacks e guarda de autorização.

## Evidências
- Node v24.24.0: execução isolada da nova asserção (adaptador node:assert) RED no App anterior (exit 1), GREEN no corrigido (exit 0). Não equivale a Vitest ou E2E. Diff revisado; conteúdo corrigido confirmado no SHA remoto.
- [Qualidade 51484342257](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51484342257) QUEUED na coleta.
- [Android 51484342322](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51484342322) PENDING na coleta.
- Pendente: CI do candidato exato, verificação prática com TalkBack e fonte ampliada, aceite humano. Não atribuir a ele o PASS anterior. #32/#266 permanecem abertas; NO_GO. Sem merge/deploy; branch main preservada.

## Atualização de CI
[Job 159104390564](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51484342257/job/159104390564) SUCCESS no SHA de regressão: 49/49 arquivos, 3837/3837 testes, 14/14 acessibilidade, TypeScript, GPS sequence Chromium, readiness, web bundle e gate Chromium #32 (foco, revogação, contraste/reflow/teclado) aprovados. O teste novo é estrutural; o gate Chromium existente não mede especificamente a recuperação GPS. Android 51484342322 permanece PENDING. Main confirmada e1cc373, sem merge/deploy. NO_GO.
