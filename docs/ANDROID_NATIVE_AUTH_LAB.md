# AXE Despacho — PKCE e Android Keystore (laboratório, sem login)

**Status:** preparação técnica do APK debug, sem autorização operacional. Repositório móvel `jeffaxe81/axe-despacho-mobile`, backend `jeffaxe81/dispatch` (contratos PKCE e tabelas homologadas somente no MySQL efêmero do CI).

## Quatro frentes de revisão técnica

| Frente | Implementado neste ciclo | Ainda necessário |
| --- | --- | --- |
| Android | `AxeNativeAuthLabPlugin.java` cria um `code_verifier` nativo aleatório e desafio PKCE S256, mantendo o verificador **apenas na memória Java**; tela `AndroidAuthLab.tsx` exibe estado e permite limpar o laboratório | App Link HTTPS oficial, navegador do sistema, callback seguro, autenticação em dispositivo físico |
| Segurança | `AxeNativeSessionVault.java` prepara criptografia AES-256-GCM com chave do **Android Keystore** e bytes cifrados em armazenamento privado, sem API JS de leitura/gravação. `AxeNativeAuthPolicy.java` mantém o login operacional explicitamente em `false` | Integração do cofre com um fluxo nativo de troca de tokens auditado, rotação/expiração, binding criptográfico e revogação |
| Integração | Nenhuma rota tRPC, cookie, política CORS ou regra de sessão foi relaxada; `api.ts` continua retornando `NATIVE_AUTH_PENDING` antes de uma chamada autenticada no Android | Endpoint OAuth/Authorization Code PKCE aprovado na central, issuer/redirect URI e consentimento |
| QA | Testes `nativeAuthLab.security.test.ts` validam a fronteira JS/nativo e as proteções de configuração; `android:verify` exige classes registradas, proíbe login habilitado e impede App Link fictício; CI gera APK debug | Instrumentação Android 14–16 real, pentest, fluxo de reautenticação e integração com central de homologação |

## Protocolo de teste local

1. Instalar o APK **debug** e abrir `Autenticação Android · laboratório`.
2. Tocar em **Gerar desafio PKCE de teste**. A biblioteca Android usa `SecureRandom` para gerar um verificador de 256 bits, codificado em Base64url; o desafio é SHA-256 Base64url e um `state` separado é gerado.
3. O verificador nunca é retornado ao JavaScript do WebView, nem escrito em `localStorage`, logs ou banco. O desafio expira em cinco minutos e é eliminado no encerramento do plugin/aplicativo, ou ao tocar em **Limpar laboratório**.
4. O cofre Android Keystore está **preparado, mas não armazena sessão operacional**. Não há método de plugin que receba senha ou token da WebView e escreva no cofre; ele só poderá ser utilizado futuramente pelo fluxo nativo auditado.
5. Não há abertura de navegador, registro de App Link nem troca de código por token. O backend não disponibiliza neste ciclo novos endpoints de autenticação.
6. A tela continua mostrando login nativo bloqueado e não altera a sessão web ou o modo GPS de laboratório.

## Critérios de segurança para habilitar futuramente

- A central deve disponibilizar Authorization Code + PKCE S256 no navegador de sistema, com origem, emissor e cliente registrados, redirecionamento por App Link HTTPS verificado via `assetlinks.json` no domínio oficial e assinatura de pacote autorizada.
- O Android deve validar estado, emissor e redirect URI antes de trocar o código. O verificador e o token devem permanecer **exclusivamente no canal nativo**, nunca exportados para JS. Um callback deve ser consumido uma vez, sujeito a prazo e revalidação.
- O backend deve vincular sessão, usuário, equipe, organização e dispositivo, conferindo revogação e permissões atuais nas mutações. Os serviços `mobile_auth_*` ainda estão desligados das rotas operacionais.
- A autenticação não autoriza GPS por si só. Rastreio com tela bloqueada exige consentimento, retenção LGPD e homologação separada da issue #5.
- O APK publicado não pode trazer `OPERATIONAL_LOGIN_ENABLED=true`, URL do servidor em código legado, CORS liberado ou cookies cross-site como atalho.

## Testes

```sh
npm run check
npm test
npm run build
npm run android:debug
```

O workflow Android gera somente pacote de depuração. Os testes estáticos de segurança e o build Gradle verificam contratos e compilação; **não comprovam segurança criptográfica em aparelho físico nem disponibilidade da central**. Não instalar em operação de campo.

### Revisão da fronteira de confiança

O contrato canônico de issuer é `https://hostname` sem barra final, porta explícita,
credenciais ou IP literal. O callback deve usar exatamente o App Link cadastrado, sem normalização
de caminho ou parâmetros duplicados. A implementação Java e os validadores da Central
rejeitam variações de representação; o laboratório continua sem endpoint ou sessão.
O desafio em memória é apagado também ao pausar a Activity. O cofre preparado usa IV GCM
gerado pelo AndroidKeyStore e somente confirma limpeza se preferências e chave forem removidas.
Não há autorização operacional ou validação de armazenamento de credencial em dispositivo físico.

### Próxima fronteira nativa: tentativa PKCE de uso único
`AxeNativePkceAttempt` prepara um verificador e state aleatórios independentes, desafio
S256, prazo monotônico de cinco minutos e entrega única do par código/verificador
a uma futura troca nativa síncrona. Callback inválido, cancelamento, falha ou disputa
de threads queimam a tentativa; os bytes do verificador são zerados no encerramento
ou após a entrega. O contrato não contém rede, Activity, registro de App Link, token
ou API JavaScript. O cancelamento não desfaz uma troca que já começou.
O harness Java testa a entrega única inclusive sob concorrência de 32 threads.
Não é login de produção: faltam domínio oficial, endpoint e integração no dispositivo.

Para a PWA operacional, uma transmissão GPS não confirmada interrompe o watcher,
bloqueia o envio e exige revalidação das atribuições e consentimento explícito
para nova captura. Não há fila ou repetição automática de posições; comandos de
despacho e atualização manual também encerram o compartilhamento ativo.

### Prova de posse do dispositivo e rotação (pré-produção)
A identidade é o SHA-256 Base64url do SPKI EC P-256 canônico. A chave privada
é gerada pelo provedor AndroidKeyStore e não exportável; a Central deve aprovar
explicitamente o fingerprint antes do fluxo. O par código/verificador consumido
pelo handoff PKCE pode alimentar `signPkceExchange` no canal nativo, que assina
o hash do código, desafio S256, fingerprint e escopo do agente. A rotação tem
domínio distinto e assina o hash do handle; a Central retira o anterior e cria
o sucessor em transação, sem prolongar a validade absoluta. O logout de um
handle antigo revoga a família, não outras sessões do mesmo dispositivo.
Não há endpoint, integração WebView ou attestation de hardware; o login segue
bloqueado até aprovação de App Link e autenticação de navegador/DB RBAC.

O APK debug executa uma prova local com uma chave Keystore temporária quando
iniciado; confirma assinatura íntegra, rejeita alteração de equipe, verifica a
não exportabilidade e remove a chave de teste. A matriz API 34/35/36 deve
encontrar seu marcador de sucesso, sem gravar valores criptográficos.

GPS PWA: toda transmissão recebe um UUID v4 criptográfico, sem fila persistente
ou repetição automática. A Central guarda o ID por organização/usuário/equipe, compara o
payload original (inclusive milissegundos) e rejeita reutilização divergente.
Clientes legados sem ID mantêm a deduplicação por tupla.

## Administrative device enrollment and request nonce
The package-private Keystore code now exposes only the public SPKI to trusted
native enrollment code and signs the exact enrollment/session-probe wire
contract. The debug-only bound-session coordinator connects the one-shot
PKCE handoff, proof, and encrypted vault; a fresh server challenge is required
for every diagnostic probe and retry. It has no registered transport, callback
Activity or WebView method. Do not enable operational native login.
The emulator debug proof now also checks nonce substitution and the actual
AES-GCM vault round trip, provider-generated IV, tamper rejection and cleanup
using a disposable key and preferences; it never touches a real session.

### Validade e isolamento de rotação

O adaptador de laboratório rejeita respostas com validade expirada ou superior
a 15 minutos (sessão) e 60 segundos (nonce), usando o relógio local. Um relógio
incompatível falha fechado. A rotação confirma simultaneamente o handle e a
geração volátil do cofre, inclusive ao apagar um resultado incerto; uma resposta
atrasada não pode restaurar ou apagar outra geração. Os testes de emulador
cobrem a rejeição de validade e a preservação do cofre sintético.

Essas validações são executadas no adaptador nativo com wire injetado de teste;
não há transporte real registrado, endpoint de produção nem GPS nativo operacional.

## Android-to-Central laboratory instrumented integration

Only integration/master-30-frentes generates the additional **test APK** from
`native/android/testing/AxeCentralLoopbackTest.java`. It is not installed into
the application source set or distributed as the debug app. The emulator matrix
checks out Central commit `41a983912bd974b95e728572f3792a8aa7196880` and migrates a disposable MySQL 8.4 service
per job. ADB reverse exposes only the host loopback port; an ephemeral capability
is masked, and the test HTTP wire uses only literal loopback, a fixed allowlist
of paths, bounded responses, no redirects and no WebView bridge. The Central
fixture holds signed browser cookies in the runner, not Android.

The test invokes the real native PKCE callback guard, Android Keystore P-256
enrollment proof, native exchange and AES-GCM vault, nonce replay rejection,
rotation, team withdrawal, concurrent device revocation and DB evidence.
The synthetic GPS fixture deliberately loses the committed response and retries
the exact UUID and timestamp from a test-only cached capture. It exercises the
actual existing cookie-authenticated tRPC path, not a new native bearer GPS
API or the product's GPS capture queue. No public App Link or production native
login is enabled. The separate browser fixture simulates authorization rather
than launching a production identity provider. No operational readiness is
implied. Evidence is emitted only after the instrumented test passes.

### Emulator clock preflight

The real instrumented exchange exposed a clock mismatch: Central responds HTTP
200 with an exact 15-minute absolute expiry, while an emulator behind its host
sees a validity beyond the native maximum and correctly refuses it. The CI
runner now measures the emulator clock; only a disposable Google APIs userdebug
emulator may be synchronized with a small conservative forward lead. ADB is
returned to the normal shell UID before instrumentation. The app's 15-minute
session and 60-second nonce maximums remain unchanged; the test fails if the
clock cannot be aligned. No device clock adjustment is installed in the app.

### Macrolote: revalidação administrativa e recuperação GPS

A matriz agora fixa o commit Central `81131e0c49e5aa7bfbc428492ed23546ae426565`, com regressões transacionais de cadastro, aprovação, revogação administrativa e logout concorrente em MySQL. O GPS sintético do APK de teste continua separado do cliente web: a UI web pode recuperar manualmente uma única gravação ambígua, em RAM, por até 30 segundos, após nova validação e consentimento. Nenhum dado é persistido; não há fila nativa operacional. Consulte GPS_E_PERSISTENCIA.md.
