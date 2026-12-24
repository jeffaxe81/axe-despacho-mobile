# F10 — Mobile #32: contraste da assinatura demonstrativa

Data: 2026-12-23 BRT / 2026-12-24 UTC. Repo Mobile, branch `integration/master-30-frentes`, SHA inicial `a9dac5af88074177c0097800f805fb2559faa873`.

## Falhas verificadas e correção
- Texto de orientação (.hint) sobre o painel fictício #f9fcfd: relação de luminância 4,397:1, inferior a 4,5:1. Cor #63798a -> #526b79, relação 5,450:1.
- Borda funcional do canvas #81aeba sobre branco: 2,415:1, inferior a 3:1. Cor final #648590, 3,963:1 sobre branco e 3,844:1 sobre o fundo do painel.
- `e63629770afcb826a4fa650492e096271b86afd7`: duas alterações CSS; sem alterar componentes, eventos, assinatura, persistência, autorização, API ou GPS.
- `310dc71d6b10325cc684e16c2dc600c3748dfecc`: dois casos acrescentados ao teste de contraste existente; avaliam as declarações finais de styles.css e os fundos efetivos do painel/canvas.

## Evidências
Node 24, adaptador node:assert executando as funções e casos reais da suíte de contraste: baseline 2 PASS / 2 FAIL (4,397 e 2,415), corrigido 4 PASS / 0 FAIL. Não equivale ao Vitest integral, renderização, TalkBack ou avaliação humana.
- [Mobile quality 51485123793](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123793): IN_PROGRESS na coleta.
- [Android 51485123716](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123716): PENDING.
- Candidato anterior 13164e7: qualidade 51484342257 SUCCESS; Android 51484342322 CANCELLED, não classificá-lo como falha funcional. A nova matriz inclui os deltas anteriores mais as duas correções.
Não disparar novo candidato sem necessidade para evitar cancelar a matriz. #32 segue aberta para homologação física TalkBack/VoiceOver, zoom e aceite humano. Produção NO_GO; sem merge/deploy.

## Atualização da qualidade
[Job 159106963387](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51485123793/job/159106963387) SUCCESS no SHA `310dc71d6b10325cc684e16c2dc600c3748dfecc`: 3.839/3.839 testes, 49/49 arquivos, 16/16 acessibilidade; TypeScript, web bundle, GPS Chromium e gate Chromium #32 SUCCESS. Os dois novos casos de paleta são numéricos/estruturais; o gate Chromium existente não representa avaliação específica da assinatura em aparelho. Android 51485123716 PENDING na coleta; não abrir novo candidato enquanto aguarda. Main confirmada e1cc373. NO_GO.
