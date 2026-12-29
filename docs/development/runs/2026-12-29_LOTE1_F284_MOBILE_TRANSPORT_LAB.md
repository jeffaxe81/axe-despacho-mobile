# Lote 1 — F284: transporte Mobile candidato, somente laboratório

Base Mobile 33414e4b41fd172080fbfcfff4c176faef42ac19; Central 9e7bd463274e51fca3d9712e45e59c9e3fd4d649. Branch integration/master-30-frentes. Central R004 52491511505 SUCCESS (verificação remota); scanners 52491511486 FAILURE. Mobile qualidade 51716270489 e APK 51716270463 SUCCESS no SHA anterior.

## Correção da lacuna de contrato
A API Mobile só tinha incidents.transition (legado); agora possui candidato transitionDurableLab para o endpoint F284 já homologado em Central. Exige opt-in explícito VITE_DISPATCH_F284_LAB_ENABLED=1, origem loopback HTTP/HTTPS, confirmação manual, UUID v4 minúsculo e descritor allowlisted (revisão original/equipe esperada/status/nota), sem tokens, coordenadas ou outros dados. Valida envelope applied/replay e ACK exato de ocorrência/status/revisão/equipe. Não repete nem recorre à rota legada em falha; preserva recusa de WebView nativo e o tratamento do formulário obrigatório. Caminho legado e UI intocados.

## Evidência
5/5 testes puros do DTO e gate executados localmente em Node 24 (imports Vitest adaptados temporariamente a node:test). Testes novos Vitest do transporte RPC cobrem bloqueio padrão/remoto/nativo, confirmação, payload, ACK, perda de resposta sem fallback. CI Mobile qualidade e APK PENDING; dependências não instaladas localmente. Não considerar execução com mock como prova HTTP/Android.

## Pendências explícitas
Não é fila persistente integrada ao Mobile/Android, não é login nativo, não gera flag de build de produção. Nenhum caller UI usa o candidato. Próximo: vincular epoch autenticado não credencial ao armazenamento, integrar a fila real com revalidação de sessão/escopo/ownership e rodar homologação HTTP e Android isoladas. Não ampliar gate da Central nem ativar operação produtiva. #266/#297 continuam abertas; #273 sem gateway IA. GLOBAL NO_GO; sem merge/deploy.
