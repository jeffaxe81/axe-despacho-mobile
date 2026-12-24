# Mobile #32 — auditoria independente e roteiro de aceite de campo

Data: 24/12/2026 BRT. Escopo exclusivo da issue #32. Branch isolada de auditoria, baseada em `a4c296ae9de2ae26cafe08d6312e64ad381f8920` (integration/master-30-frentes); CSS conferido pelo blob `916517a5ba3094ab244b06d52e7316bf9b268376`. Nenhuma mudança de produto, configuração, autorização, GPS, gate, main ou deploy.

## Evidência efetivamente recuperada nesta rodada

- Issue #32 continua OPEN. Correções de foco da PR #55 estavam mescladas em main `6131bce`; não foram refeitas.
- Nome acessível de ocorrência, status offline, reflow de resumo, reset por teclado/leitor, semântica da assinatura e contraste já corrigidos na integração (ver comentários da issue). Correção mais recente de bordas: `eb879ae0db6916ed244b92fdb50a3fc6799b2877`.
- [Quality 51563812018 / job 159365290859](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563812018/job/159365290859): resultado SUCCESS e log obtido nesta auditoria: 49/49 arquivos Vitest, 3840/3840 testes; 17 testes de mobileAccessibilityContract. Marcadores AXD_MOBILE_A11Y_FILTER_RESET_FOCUS_PASS, AXD_MOBILE_A11Y_SESSION_REVOCATION_FOCUS_PASS, AXD_MOBILE_A11Y_RESTRICTED_ACCOUNT_REVOCATION_FOCUS_PASS, AXD_MOBILE_A11Y_CONTRAST_REFLOW_KEYBOARD_PASS. Gate examinado no código: fixture fictícia de leitura, foco skip link/reset/revogação, estados protegidos, larguras CSS 320/360/390/430, contraste de controles selecionados e zero mutações.
- [Android 51563811987](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/51563811987): 4/4 jobs SUCCESS (APK 159365291311; API 34 159366398767; API 35 159366398813; API 36 159366398727). Logs dos três emuladores obtidos nesta rodada contêm ANDROID_EMULATOR_SMOKE_PASS e indicam APK de laboratório sem autorização de produção. Etapas instalação/lifecycle e evidência Central E2E constam aprovadas. Não são testes de TalkBack.
- As execuções acima são evidências prévias reconsultadas, não novas execuções. Baseline documental posterior não constitui nova homologação.

## Auditoria numérica complementar (novo cálculo nesta sessão)

Luminância relativa sRGB, linearização por limiar 0,04045; razão (L maior + 0,05)/(L menor + 0,05). Pares sólidos extraídos do CSS ativo da integração, limites 4,5:1 para texto normal e 3:1 para informação visual necessária de componentes. Resultados abaixo não são medição de pixels de uma UI renderizada e não certificam conformidade WCAG global.

| Seletor/superfície | Par | Razão | Resultado numérico |
|---|---|---:|---|
| .login-panel > p / painel | #63798a / #fff | 4,5332 | PASS |
| .help-summary small / painel | #63798a / #fff | 4,5332 | PASS |
| .help-summary-action / painel | #087f77 / #fff | 4,8696 | PASS |
| .gps-quality-mode | #526e7a / #e7f1f4 | 4,7249 | PASS |
| .gps-quality-footnote / assistente | #536c78 / #f7fafb | 5,2912 | PASS |
| .overview-value.attention / resumo | #a95d13 / #fff | 4,9271 | PASS |
| .overview-value.pending / resumo | #8b671b / #fff | 5,1804 | PASS |
| borda selecionada da ocorrência / preenchimento | #0d9889 / #e9f8f4 | 3,2707 | PASS |
| borda selecionada da trilha de ajuda / preenchimento | #0c9386 / #dff5f1 | 3,3377 | PASS |

A faixa hero tem gradientes/transparência; combinação hipotética #93f5df sobre #087d78 dá 3,8831:1, mas não é prova de que o texto aparece sobre essa cor. Medir a superfície efetiva de cada texto na UI antes de alterar o tema. Nenhuma nova falha confirmada nestes pares sólidos; nenhuma alteração funcional foi feita. Reavaliar estados hover/foco, fundos reais, caixas de seleção e placeholders no aparelho.

## Roteiro obrigatório antes do encerramento

Registrar uma linha por cenário, aparelho, versão de SO/WebView/Chrome, versão e hash do APK/commit, configuração de fonte/zoom, executor, resultado PASS/FAIL/BLOCKED, severidade, evidência sem dados pessoais e reteste. Não preencher PASS sem execução.

| ID | Cenário | Critério |
|---|---|---|
| A32-01 | Android 14/15/16, TalkBack ativo no APK de laboratório | Navegar por gestos e controles; nome, função, estado selecionado e restrições corretamente anunciados; iniciar pelo login fictício |
| A32-02 | PWA teclado (Tab, Shift+Tab, Enter, Espaço, Escape quando aplicável) | Ordem lógica, foco visível e não encoberto por cabeçalho/teclado, sem armadilha; ajuda/modal/retorno e filtros funcionais |
| A32-03 | PWA 200% texto e 400% zoom (1280px → equivalente a 320 CSS px) | Nenhuma perda de conteúdo/ação, sem rolagem horizontal desnecessária; não confundir viewport emulado com teste real de zoom |
| A32-04 | Android fonte e tamanho de exibição ampliados, tela 320/360/390/430 CSS px | Verificar login, resumo, cartões, filtros, aviso operacional, ajuda e simulador; sem truncamento nem sobreposição |
| A32-05 | Contraste em UI renderizada | Texto normal >=4,5:1, texto grande >=3:1, informação visual de componente >=3:1 onde aplicável; incluir gradientes, transparências e estados habilitados |
| A32-06 | Rede ruim, autenticação inválida, revogação/restrição, conflito e bloqueio/retomada | Mensagens compreensíveis anunciadas sem repetição excessiva, foco recuperado e todas as travas reais preservadas |
| A32-07 | Aceite de agente de campo e suporte independentes | Tarefas críticas concluídas em dados fictícios; falhas críticas zeradas; feedback e assinaturas de aceite, sem dados reais |
| A32-08 | VoiceOver/iOS | Fase posterior conforme issue; não alegar teste ou conformidade iOS |

Referências: [WCAG 2.2 contraste mínimo](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum), [contraste não textual](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow), [redimensionamento de texto](https://www.w3.org/WAI/WCAG22/Understanding/resize-text).

## Limitação e decisão

Clone Git autenticado não disponível neste executor; Chromium local tem launcher mas binário ausente; adb/emulator não instalados. Acesso ao código e evidências via conector GitHub. Não houve sessão de TalkBack/VoiceOver, execução local da PWA/aparelho, teste real de zoom/fonte nem aceite humano. O gate Chromium automatizado é subconjunto da WCAG 2.2 AA. Manter issue aberta; laboratório aprovado para as provas enumeradas; homologação integral BLOCKED por aceite e testes reais. NO_GO. Não repetir CI já aprovada sem mudança funcional.
