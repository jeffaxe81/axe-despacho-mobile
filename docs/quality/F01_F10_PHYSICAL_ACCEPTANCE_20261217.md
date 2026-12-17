# Lote F01–F10 — roteiro de homologação, 17/12/2026

Status: **PENDENTE DE EXECUÇÃO FÍSICA**. APK debug, sem login ou GPS operacional, sem dados reais. Evidências de CI não equivalem a homologação de campo.

| Frente | Critério de aceite |
| --- | --- |
| F01 | Chave de laboratório gerada e removida em dispositivo; cadastro administrativo isolado; negar chave duplicada e revogada. |
| F02 | Prova de posse e PKCE com uso único; negar replay, outro tenant/equipe, expiração e revogação. Validar atomicidade antes de liberar operação. |
| F03 | Central HTTPS de homologação, domínio e App Links aprovados; sem credenciais na WebView; sem CORS/cookie de contorno. |
| F04 | Revogação durante consulta e troca de código; nenhum acesso posterior, mesmo com sessão antiga. |
| F05 | GPS laboratório com consentimento, notificação, tela bloqueada, perda de permissão, encerramento e ausência de upload. |
| F06 | Ocorrências filtradas consistentes, resposta atrasada rejeitada, troca de equipe sem dados anteriores. |
| F07 | Cache mínimo com escopo e validade, sem mutações automáticas ao reconectar. |
| F08 | Rede intermitente, relógio retrocedendo, desligamento e retorno ao foreground, sem reenvio de ação ambígua. |
| F09 | Registrar CI por SHA, cenários concorrentes no MySQL e regressões Mobile; carga real ainda requer ambiente isolado. |
| F10 | Executar em Android físico 14, 15 e 16 com modelos, versões, UTC, SHA, responsável, resultado por cenário e evidência sanitizada. iOS possui gate separado. |

## Registro por execução

- SHA central e SHA mobile:
- APK e hash do arquivo:
- Modelo, versão e API Android:
- Ambiente, UTC e responsável:
- Cenário, resultado PASS/FAIL/NÃO EXECUTADO:
- Evidência sem coordenadas, tokens, dados pessoais ou credenciais:
- Defeito e reexecução:

Nenhum gate é alterado por este documento. Não instalar em produção ou usar dados/contas de campo.
