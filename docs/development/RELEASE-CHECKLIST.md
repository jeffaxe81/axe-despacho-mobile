# Gate V1.0
- [ ] MySQL 8.4 real homologado
- [ ] Android API 34/35/36 homologados
- [ ] GPS e integração ponta a ponta aprovados
- [ ] Sessões, RBAC, isolamento e concorrência aprovados
- [ ] Regressão e segurança aprovadas
- [ ] Zero falhas críticas ou bloqueantes conhecidas
- [ ] Builds reproduzíveis e instalação validada
- [ ] Backup/restore e rollback validados
- [ ] Documentação e evidências versionadas
- [ ] SHAs e artefatos confirmados
Checklist inicial não representa reprovação; exige evidência atual. Gate técnico não autoriza deploy produtivo.


## Evidência de laboratório em 2026-12-20
- Android APK/API34/35/36 e interrupções GPS aprovados no Mobile `4bb59db32c5cd1746b4412184dd2f2d8e4ff1756` + Central anterior, conforme [relatório](runs/2026-12-20_161533_UTC_F04_CENTRAL_CANDIDATE_PAIR.md).
- Novo candidato com Central `e908a3bc66cdb3c6503d60670ed554c9350e499d`: matriz Android e R004 PWA PENDING até comprovação do par por SHA.
- Ambiente institucional, dispositivo/GPS real e demais gates externos continuam PENDING. Produção NO-GO.


## 2026-12-21 · F07/F08/F09/F05/F20 — consultas RBAC e homologação do par
[Relatório](runs/2026-12-21_132000_UTC_F08_FORMS_READ_SCOPES.md). Central `dc92724dcfb252c33fd28bbbe20977c73ef08c43`: correção de list/get/forIncident com autorização transacional, grant do destino, categoria persistida e revalidação; probe local 5 PASS (3 falhas reproduzidas antes), MySQL 8.4.13 [50810061550](https://github.com/jeffaxe81/dispatch/actions/runs/50810061550) PASS 12/12, [R004 50810061321](https://github.com/jeffaxe81/dispatch/actions/runs/50810061321) PASS 36/36 com Mobile fonte 9bc548c, [Qualidade Central 50810061281](https://github.com/jeffaxe81/dispatch/actions/runs/50810061281) PASS 4904/4904 e Docker. Mobile `f7623803da1ad26f14d5376d23b851ee2166453e` muda somente pin do workflow Android para Central funcional; [Qualidade 50810422750](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50810422750) PASS 3793/3793; [Android 50810422684](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50810422684) APK PASS, matriz API34/35/36 ainda PENDING na coleta. Gates externos Central 0/3, Mobile 0/4; produção NO_GO. Conferir matriz para fechar laboratório; não repetir aprovados nem apresentar fase externa como homologada.


### 2026-12-21 13:34 UTC — homologação Android concluída
[Workflow 50810422684](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50810422684) SUCCESS: APK e três emuladores, API 34/35/36 (3/3). Logs reais ANDROID_CENTRAL_E2E_PASS confirmam Central `dc92724dcfb252c33fd28bbbe20977c73ef08c43`, Mobile workflow `f7623803da1ad26f14d5376d23b851ee2166453e`, MySQL 8.4, native auth + cookie GPS lab. Todos os três também confirmaram ANDROID_MYSQL_8_4_CONFIRMED, ANDROID_GPS_MILLISECOND_ORDER_PASS, ANDROID_GPS_BATTERY_TRANSITION_PASS, interrupção force_stop e permission_loss, ANDROID_GPS_LIFECYCLE_PASS, gate obrigatório de evidência E2E. Homologação automatizada do candidato no laboratório aprovada; gates institucionais e revisão/aceite externos continuam pendentes. Produção NO_GO. Não repetir testes aprovados sem mudança funcional pertinente.

## 2026-12-29 UTC — Lote 1: liberação técnica de laboratório
[Deliberação](runs/2026-12-29_204355_UTC_LOTE1_LIBERACAO_TECNICA_LAB.md): Central 1ed595f qualidade 5231/5231 e auth MySQL PASS; Mobile b54be0e qualidade 3885/3885, Android [52594047774](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52594047774) tentativa 2 SUCCESS (APK + API34/35/36). Reteste exclusivo API34 162794321583 confirmou GPS permission_loss/force_stop e isolamento F284; primeira falha intermitente preservada, causa não comprovada. F284 R004 44/44 no par registrado, PWA lab apenas. GO laboratório no candidato testado; #266/#297 abertas, #273 adiada; scanner bruto FAILURE/aceite anterior, D1–D7, rotação D4, físico/institucional/operacional pendentes. GLOBAL NO_GO produtivo. Nenhum merge/deploy.
