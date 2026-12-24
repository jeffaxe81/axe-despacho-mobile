# F10 — Mobile #32 · contraste da borda de campos operacionais

- Data: 2026-12-24 10:17 UTC (07:17 BRT).
- Repositório/branch: jeffaxe81/axe-despacho-mobile / integration/master-30-frentes.
- Baseline remota: `ba0ad6ded0a718f4fc1846bd5f3a0d1db87eb62d`; correção publicada e verificada: `eb879ae0db6916ed244b92fdb50a3fc6799b2877`.
- Escopo: #32, melhoria estritamente visual de identificação dos campos habilitados, sem alterar semântica de login, autorização, transmissão GPS, persistência, callbacks ou gates.

## Causa e correção
`.organization select,.login-form input,.note-label textarea` e `.assignment-filters input,.assignment-filters select` usavam `border:1px solid #c5d8df` sobre o branco. A relação de contraste relativa calculada sobre #fff era 1,4724:1, abaixo do critério de 3:1 adotado pelo teste de componentes. Cor trocada para #648590 (3,9626:1), já adotada na borda da assinatura; tamanho/layout/foco inalterados.

Arquivos: src/styles.css, src/lib/mobileAccessibilityContract.test.ts, scripts/quality/mobile-accessibility-browser.nodecheck.mjs. O regressor de paleta cobre cinco seletores e as superfícies interna e externa. O regressor de Chromium verifica estilos computados dos campos habilitados na PWA real e exige presença de login/filtros/organização; não permite mutações reais.

## Verificação
- Node v24: adaptador local de `describe/it/expect` com node:assert, TypeScript stripTypeScriptTypes, executando a seção real de contraste. RED: 4 PASS, 1 FAIL esperado (1,4724); GREEN: 5 PASS, 0 FAIL. Não atribuir esse resultado ao Vitest integral.
- `node --check scripts/quality/mobile-accessibility-browser.nodecheck.mjs`: PASS.
- Tentativa de Chromium local: launcher /usr/bin/chromium retorna 127 (binário /usr/lib/chromium/chromium ausente); não houve PWA real local. Validação do build, Vitest e Chromium integral na [CI 51563812018](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018) IN_PROGRESS. [Android 51563811987](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987) IN_PROGRESS; não declarar homologação do novo APK antes da CI.
- Verificação remota: head e arquivos do commit confirmado via GitHub.

## Reconciliação das pendências existentes
- Central #265: [51515338480/job 159206206286](https://github.com/jeffaxe81/dispatch/actions/runs/51515338480/job/159206206286) SUCCESS, logs reais AXD_265_FROZEN_201_INSERT_101_PASS, AXD_265_CURSOR_SCOPE_TAMPER_PASS, AXD_265_FRESH_302_PASS, AXD_265_REVOKE_BETWEEN_PAGES_PASS e AXD_265_HTTPS_PAIR_PASS. Par Central `149f32731f31d0a11a262a845de634d87d4a9051`, Mobile `310dc71d6b10325cc684e16c2dc600c3748dfecc`, HTTPS com CA confiável, MySQL 8.4; não repetir essa prova sem mudança funcional.
- Mobile #4/#5: main `e1cc373` pós-merge 4/4 workflows SUCCESS, inclusive [Android 51456415289](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51456415289); login/GPS operacionais bloqueados por domínio/issuer, dispositivo físico e aceite.
- Central PR #314: duas CIs de bundles opcionais falharam em Require scoped upstream read credential, validação estática aprovada; dependem de secrets read-only configurados pelo mantenedor. Não contornar e não ampliar o escopo.
- Não repetir correções comprovadas das #253/#265/#266. #32 continua aberta para TalkBack/VoiceOver, zoom/fonte física e aceite humano.
- Próximo: consultar as duas CIs do novo SHA, verificar logs do gate Chromium; corrigir apenas eventual falha nova comprovada. Main e produção preservadas, nenhuma habilitação operacional, **NO_GO**.


- Atualização verificada 24/12/2026 BRT — `eb879ae`: [Qualidade 51563812018/job 159365290859](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018/job/159365290859) **SUCCESS**, 3840/3840 Vitest, 17 testes de acessibilidade, build e Chromium real (320/360/390/430px, campos medidos 3,9626:1, marcador AXD_MOBILE_A11Y_CONTRAST_REFLOW_KEYBOARD_PASS). [APK 51563811987/job 159365291311](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987/job/159365291311) SUCCESS; emuladores API 34/35/36 ainda em execução/fila na coleta; não declarar matriz final. Issue [#32 evidência](https://github.com/jeffaxe81/axe-despacho-mobile/issues/32#issuecomment-8029505922). Não repetir a qualidade aprovada; consultar apenas matriz pendente. NO_GO.
