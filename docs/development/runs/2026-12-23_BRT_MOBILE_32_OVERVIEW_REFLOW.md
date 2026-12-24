# Mobile #32 — reflow do resumo operacional (23/12/2026 BRT)

Branch exclusiva `integration/master-30-frentes`. Issue [#32](https://github.com/jeffaxe81/axe-despacho-mobile/issues/32). Main preservada; nenhuma alteração de produção.

## Falha comprovada

`src/styles.css` aplicava `overflow:hidden`, `text-overflow:ellipsis` e `white-space:nowrap` em `.overview-item small`. Em telas estreitas, zoom ou fonte ampliada, detalhes operacionais como “aguardando login”, “dentro do escopo atual” e “conflito requer atenção” podiam ser visualmente truncados. Isso contradizia o requisito de reflow da issue #32 e reduzia a informação disponível a usuários de teclado/leitor de tela.

## Correção

- [55787c5](https://github.com/jeffaxe81/axe-despacho-mobile/commit/55787c504bfe424e7388580033b88f586dae9ab0) — remove truncamento, habilita `white-space:normal`, `overflow-wrap:anywhere` e linha legível.
- [756775c](https://github.com/jeffaxe81/axe-despacho-mobile/commit/756775cc8fad216303d542132f4ccaf85bc302f6) — regressão estrutural que exige reflow e rejeita ellipsis/nowrap.
- Nenhuma alteração em autorização, sessão, GPS, armazenamento, TTL, dados ou rotas.

## Validação

- Node 24, adaptador equivalente à nova asserção: RED 1/1 no CSS anterior e GREEN 1/1 no candidato.
- Não é Vitest integral, WCAG, TalkBack ou teste físico.
- [Mobile quality 51464845660](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845660): IN_PROGRESS na consulta.
- [Android APK 51464845635](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845635): PENDING na consulta.

## Pendências

A issue continua aberta para TalkBack em aparelho físico, teclado/zoom/fontes ampliadas em ambiente real, retomada com rede ruim, aceite de agente/suporte e evidência institucional. Não declarar conformidade WCAG nem produção GO. NO_GO.

## Atualização de CI

[Mobile quality 51464845660/job 159039066350](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845660/job/159039066350) **SUCCESS** no candidato `756775c`. Android 51464845635 permanece PENDING na consulta. A qualidade automatizada não substitui TalkBack, teste físico ou aceite humano.

## Homologação Android automatizada

[Android workflow 51464845635](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464845635) **SUCCESS**, com quatro jobs: APK debug `159040750328` e smoke real em Android API 34 `159042297606`, API 35 `159042297572` e API 36 `159042297605`. Todos concluíram as etapas de instalação, ciclo de vida, segurança e evidência E2E da Central. Esta é homologação automatizada de laboratório; não comprova TalkBack em aparelho físico, VoiceOver, aceite humano ou produção.
