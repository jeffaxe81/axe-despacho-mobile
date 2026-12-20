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
