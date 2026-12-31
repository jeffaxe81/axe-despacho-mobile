# APK ARM64 — preparação de release

NO_GO. Procedimento para execução em ambiente autorizado, não evidência de build ou assinatura.

1. Fixar SHA da branch de integração, confirmar CI e revisar configuração Gradle gerada pelo Capacitor. Usar JDK e SDK definidos pelo projeto. Não alterar applicationId ou identidade de assinatura sem aprovação.
2. Configurar ABI arm64-v8a na variante release e verificar o conteúdo do APK; não confundir APK debug com release. Executar assembleRelease no projeto Android gerado conforme o workflow existente. Confirmar que a variante não contém componentes de laboratório, endpoints de teste ou configuração de depuração antes de distribuir.
3. Em estação autorizada, alinhar o APK não assinado com zipalign -P 16 -f 4 entrada.apk alinhado.apk (Build Tools compatível). Assinar com apksigner sign --ks /caminho/seguro/release.jks --out release-arm64.apk alinhado.apk. Informar senha interativamente; nunca incluir senha, chave ou keystore no Git, logs ou artefatos de CI.
4. Executar apksigner verify --verbose --print-certs release-arm64.apk e zipalign -c -P 16 4 release-arm64.apk. Comparar a impressão digital do certificado com a referência aprovada por canal independente. Registrar SHA-256 do APK e SHA do código.
5. Inspecionar ABI, manifesto, permissões, debuggable e endpoints. Validar instalação e atualização em dispositivo ARM64 autorizado, Android 14/15/16, sem dados reais. Registrar resultados e capturas redigidas.
6. Bloquear distribuição se qualquer etapa falhar, se o login OIDC operacional estiver indisponível ou se faltar aceite físico. Não publicar automaticamente, não modificar main.

Pendências: identidade de assinatura autorizada, configuração OIDC oficial, confirmação da variante release e evidências Android. Nenhuma chave ou APK assinado foi gerado por este documento.
