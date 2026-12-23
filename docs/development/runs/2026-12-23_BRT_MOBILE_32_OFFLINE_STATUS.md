# Mobile #32 — situação legível no resumo offline (23/12/2026 BRT)

Branch exclusiva `integration/master-30-frentes`; base `17546fe46fc456870ac45ece9e9620b7691392ea`. Main consultada `e1cc3738fbe33140b11e629238a812491c754f5f`, não alterada. [Issue #32](https://github.com/jeffaxe81/axe-despacho-mobile/issues/32).

## Falha e correção
O resumo opcional de ocorrências previamente autorizadas, em `src/App.tsx`, exibia o enum interno (`em_atendimento`, por exemplo). Esta representação é lida também por tecnologia assistiva. O armazenamento já valida os oito estados canônicos em `src/lib/agentOffline.ts`; a apresentação agora usa o mesmo `statusLabels` da lista online. Nenhuma mudança na validação, dados persistidos, TTL, escopos, permissões, GPS ou operação offline.

- [Correção](https://github.com/jeffaxe81/axe-despacho-mobile/commit/b2b5edde05b2d5c2b73c37642c99827fff9a80af) — uma linha de apresentação.
- [Regressão estrutural](https://github.com/jeffaxe81/axe-despacho-mobile/commit/27c7e58ef39e437334d525d055208158556e0e9f) — impede retorno do enum cru no resumo.
- Node 24: asserção equivalente à nova regressão RED no original e GREEN no candidato; oito estados canônicos com rótulos legíveis 8/8 PASS; comparação de código confirma mudança restrita à expressão visual. Não é execução Vitest integral nem teste de TalkBack. Chromium local sem binário funcional.
- Comparação remota: dois commits, dois arquivos, 6 adições/1 remoção. Candidato confirmado no HEAD antes deste registro.
- [Qualidade 51464235051](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464235051) IN_PROGRESS; [Android 51464235056](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464235056) PENDING na consulta do candidato. Qualidade anterior 51463626673 SUCCESS; Android anterior 51463626701 pendente. Não repetir provas já aprovadas.

## Gate
Issue #32 permanece aberta: TalkBack em aparelho físico, teclado/zoom, fonte/contraste/retomada e aceite humano independente não comprovados. NO_GO produção; sem merge/deploy.

## Atualização de qualidade

[Qualidade 51464235051](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51464235051) job checks **SUCCESS**, candidato `27c7e58ef39e437334d525d055208158556e0e9f`. Android 51464235056 ainda sem jobs retornados na consulta; não aprovado. Não equivale a teste físico ou aceite humano.
