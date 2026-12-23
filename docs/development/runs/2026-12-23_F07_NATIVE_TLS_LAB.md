# Mobile #4 — transporte HTTPS da instrumentação nativa em laboratório

Data: 23/12/2026 (UTC). Branch exclusiva: `integration/master-30-frentes`. Baseline Mobile `4252bc75c9bb883e17ad94453230331ffb3632e0`. Baseline Central imutável `85c52e86035e6e7dcd797417fd3bb19d598fdb94`: mantida deliberadamente para isolar a alteração do transporte antes de avançar o pin. Main Mobile anteriormente observada em `b0f3263b4869963aefe665050b8498ec07182e9d`, Central em `c7920f594037e6207a55afa5c160e180cfa820f9`.

## Lacuna comprovada e tratamento
A instrumentação Android `AxeCentralLoopbackTest.java` usava socket TCP com HTTP simples, apesar de autenticação PKCE, cofre, nonce e revogação já comprovados em laboratório. Este lote substitui **somente a ligação emulada de Android ao runner** por TLS real em ADB reverse (porta 18766), com CA efêmera por job, SAN IP 127.0.0.1, TLS 1.2/1.3, validação PKIX e identidade HTTPS. Um relay temporário, exclusivo do CI, termina TLS e encaminha os bytes à Central de teste já isolada em 127.0.0.1:18765. Não faz rede externa, retry ou mudança de destino. A Central mantém a sua barreira de capability e a comunicação interna exclusivamente local; nenhuma chave privada chega ao dispositivo ou ao Git.
- `native/android/testing/AxeCentralLoopbackTest.java`: apenas APK de instrumentação; trust store limitado à CA de laboratório; testes negativos explícitos com trust padrão e host divergente antes de enviar a capability. O fluxo PKCE/cofre/rotação/revogação existente passa pelo novo transporte, se a CI for aprovada.
- `scripts/android/central-e2e.sh` e `scripts/android/tls-loopback-relay.mjs`: certificados temporários, preflight positivo/negativo, limpeza, encaminhamento e isolamento.
- `.github/workflows/android-debug.yml`: exige três novos marcadores TLS no JSON; mantém todos os checks anteriores. Nenhum teste foi desabilitado.

## Evidência local
- PASS: `bash -n`, `node --check`, parse YAML.
- PASS: relay TLS real com servidor HTTP sintético local, CA confiável; CA não confiável e host errado recusados; ACK interrompido permaneceu falha.
- PASS: métodos exatos `labTrust`, `connectTls`, `requireRejectedTls` extraídos para harness Java 21 local (source launch); handshake positivo e os dois negativos.
- PENDING: Android/Conscrypt real nos emuladores 34/35/36, CI, E2E MySQL no novo SHA. Teste local não equivale ao Android.
- PENDING: revalidar par com Central main atual depois de aprovar transporte, evitando repetir trilhas já aprovadas.

## Escopo e gates
Conforme decisão do usuário de antecipar apenas o que independe da nuvem: domínio/issuer institucional, navegador de sistema com App Links realmente verificados, assinatura e distribuição, ambiente HTTPS externo, homologação física, consentimento GPS e aceite institucional são bloqueios registrados para etapa de implantação. Nenhuma rota de produção, configuração CORS, token JS, App Link fictício no produto, rastreamento real ou `OPERATIONAL_LOGIN_ENABLED` foi ativado. **NO_GO**. Sem merge ou deploy. GPS nativo de campo continua dependente da autorização operacional; não confundir GPS sintético via cookie na fixture com envio nativo de campo.
