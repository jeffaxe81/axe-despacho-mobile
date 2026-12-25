# Operação de campo — issue #59

Estado: NO_GO. Referência de código: c454569e62a603d38bb1eb12c4a8a3f60b3da023. Mobile Quality 51692788499 aprovado; Android 51692788496 ainda sem jobs disponíveis na consulta.

## Roteiro de laboratório

1. Na versão web HTTPS, autentique-se e selecione a organização autorizada. O APK nativo permanece uma prévia de laboratório, sem login operacional liberado.
2. No início, consulte o cartão da ocorrência ativa. Use Ocorrências para consultar a lista autorizada, Histórico para registros finalizados carregados e Ajuda para orientações. Perfil e ferramentas oferece Início, Geolocalização e Configurações.
3. Abra uma ocorrência. Aceite o despacho ou use Mais ações para recusar, mediante confirmação. Para iniciar, pausar, retomar ou concluir, registre anotação de pelo menos três caracteres úteis; a conclusão exige permissão e confirmação.
4. Em Geolocalização, habilite o compartilhamento somente quando autorizado e houver uma única ocorrência ativa. Desativado e bloqueado não representam qualidade do sinal. Excelente: até 10 m; boa: até 30 m; instável: acima de 30 m; sem sinal recente: ausência de medida ou idade superior a 30 s. São limiares de interface, sujeitos a aceite de campo.
5. Se houver envio GPS sem confirmação, revalide a central e reative o compartilhamento antes de confirmar nova tentativa. Descarte se não for mais pertinente. Não repita comandos de resultado desconhecido sem consultar a central.
6. Sem rede, não execute transições. O resumo opcional é somente leitura e expira em 15 minutos. Ao retornar, revalide a sessão e as atribuições.

## Aceite pendente

- Android API 34/35/36: instalação, ciclo de vida e evidência E2E Central/MySQL.
- Dispositivo físico ARM64: TalkBack, fontes ampliadas, navegação, foco, alvos de toque, contraste e recuperação de conectividade.
- Capturas reais de cada tela, sem dados pessoais; anexar somente após execução.
- APK release assinado por responsável autorizado, sem chaves no Git; verificar assinatura e instalação física. APK debug não é release.
- Login nativo operacional depende de configuração oficial OIDC; não substituir por credenciais de laboratório.

Não declarar GO, fechar a issue ou publicar produção sem evidências e aceite operacional.
