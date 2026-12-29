# Lote 1 — F284: fila persistente Mobile com vínculo de sessão (laboratório)

Base Mobile de62a695a087a0d04be4f23009ff23ef859eb135, Central 52f95205bacafd0043c3cf4fdeff2361d6f28d18. Branch integration/master-30-frentes. Central R004 52494606996, qualidade 52494606956, cursor PWA 52494607041, auth 52494607062 e demais gates MySQL SUCCESS; scanners 52494606968 FAILURE. Mobile qualidade 52494614359 e Android 52494614264 SUCCESS no SHA anterior.

## Entrega
- Fila persistente com um registro local protegido por Web Locks exclusivo (sem fallback sem lock); armazena UUID v4, descritor restrito, epoch não credencial e escopo original. Requer nova consulta autenticada ao abrir após reinício.
- TTL 15 min (retrocesso de relógio invalida), limite 10, confirmação manual, marca sent-unknown antes do envio, preserva UUID em falha e remove apenas ACK válido. Sem retry/autoenvio/fallback. Rejeita dados extras, adulteração, mudança de login/escopo, logout e instância anterior após remoção.
- Adaptador real usa localStorage, Web Locks, sessão volátil fornecida pelo caller, fence persistente de logout e API laboratorial. Checa novamente a fila imediatamente antes do POST, depois da revalidação remota. A chave fica no namespace já removido por clearFieldSession.
- A Central ainda verifica sessão/escopo/ownership/recibo sob lock. localStorage não é cofre criptográfico; só dados sintéticos/operacionais do laboratório, sem token, credencial ou coordenada. Não ativar em ambiente institucional; não enfileirar conteúdo pessoal.

## Evidências e limitações
9/9 testes locais de fila em Node 24 (importações temporariamente adaptadas Vitest/node:test; storage/lock/transport sintéticos). Testes adicionais do adaptador e transport via Vitest; CI Mobile e Android do SHA novo PENDING, dependências indisponíveis localmente. git diff --check PASS.
Não é prova de processo Android nem de Web Locks em navegador real; a UI ainda não usa o adaptador. Não afirma homologação física. Próximo: componente de UI estritamente lab, validar fila com Central real e emuladores sem desbloquear API nativa. #266/#297 abertas, #273 sem gateway IA. GLOBAL NO_GO, sem merge/deploy.
