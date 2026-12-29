# Lote 1 — F284: transporte Mobile com vínculo de sessão

Base Mobile 2829b3caba32e0e49f2858d0399e465db8c6f151, Central anterior 9e7bd463274e51fca3d9712e45e59c9e3fd4d649. Branch integration/master-30-frentes. Qualidade Mobile anterior 52492339416 SUCCESS, Android 52492339414 em execução na consulta. R004 Central anterior 43/43.

## Alteração
Candidato de transporte lab consulta incidents.durableQueueScope por sessão autenticada e organização, valida o escopo exato e compara com o vínculo ORIGINAL da pendência (ator/empresa/equipe/epoch). Sem prova ou escopo divergente: recusa antes da mutação. Envia o marcador original junto do UUID e revisão; a Central confere novamente na execução autenticada, protegendo a janela entre leitura e escrita. Não usa marcador como token. Sem retries ou fallback, preservando bloqueio nativo e ausência de caller UI. Catálogo atualizado somente como laboratório.

## Testes
6/6 DTO/gate/escopo em Node 24 mediante adaptação temporária de imports. Novos testes Vitest de transporte verificam consulta antes do POST e bloqueio em novo login, preservação do marcador original e perda de resposta sem repetir. CIs novas PENDING; sem dependências locais. A integração do storage da fila e UI ainda não foi realizada. Não declarar homologação Android F284. GLOBAL NO_GO, sem merge/deploy.
