# Lote 1 — verificação Mobile e portabilidade de fixtures


### 2026-12-30 — Lote 1: verificação pós-correção de segurança Mobile
- Baseline verificado: `ec244ceac7bac3c7d386088727fb404706f20b46`.
- Qualidade oficial [52733726539](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52733726539): SUCCESS, 3.887 testes, 53 suítes.
- Scanner independente [52733726571](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52733726571): Gitleaks e Checkov SUCCESS; Semgrep FAILURE bruto, 178 achados (0 segurança, 16 correção, 162 portabilidade, 0 erros de ferramenta). Os quatro achados de segurança anteriores foram eliminados sem supressões.
- Ajuste estritamente de fixture: substituir quatro usos de replaceAll por substituições globais literais (dois pontos de teste), preservando os casos CRLF e nome completo. Teste local de bateria: 9/9.
- Android [52733726513](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52733726513) ainda sem conclusão no momento deste registro; API 34 permanece gate enquanto não comprovada. Não há nova liberação de produção, encerramento de issues ou merge Mobile. Verificação nova exigida no HEAD resultante. GLOBAL NO_GO para o lote integral.
