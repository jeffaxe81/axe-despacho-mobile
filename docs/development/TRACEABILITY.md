# Matriz inicial de rastreabilidade
| Requisito | Evidência histórica | Implementação | Homologação |
|---|---|---|---|
| AXD-REQ-000001 | drizzle/0030_gps_millisecond_precision.sql; schema e journal inspecionados | Observada | PENDING |
| AXD-REQ-000002 | https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50501197238 | Não reavaliada | PENDING |
| AXD-REQ-000003 | https://github.com/jeffaxe81/axe-despacho-mobile/commit/214ea312fa0130f6fd8ccdd7db6a41c9689288e0 | Correção watcher publicada | PENDING integração |
| Qualidade Mobile | https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50501197212 | Não aplicável | PASS histórico |
| AXD-REQ-000004 | Proteções transacionais observadas em server/dbLegacy.ts | Parcialmente inspecionada | PENDING |
| AXD-REQ-000005 | Sem evidência consolidada atual | Não reavaliada | PENDING |
| AXD-REQ-000006 | Gate final | Não reavaliada | PENDING |
Não confundir inspeção estática com execução. Reconciliar IDs e evidências com registros existentes. Nenhum teste novo executado neste lote.

## Evidências F04/F06 — 2026-12-19
Mobile 8c69cd24f8d36cc157a4ade754ddd9686fadf9cf · [Qualidade](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50521711350) PASS (3734 testes) · [Android](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/50521711345) PASS no laboratório, APIs 34/35/36, MySQL 8.4 e GPS com precisão de 1 ms. [Relatório](runs/2026-12-19_180303_UTC_F04_GPS.md).

| Requisito | Escopo | Falha → correção → teste | Resultado |
|---|---|---|---|
| AXD-REQ-000001 | Ordenação MySQL 8.4 (.320/.321/.322) | Jobs das três APIs | PASS laboratório |
| AXD-REQ-000002 | Identidade do processo | AXD-BUG-000001 → AXD-FIX-000001 → AXD-TEST-000001 | PASS |
| AXD-REQ-000002 | Economia de energia | AXD-BUG-000002 → AXD-FIX-000002 → AXD-TEST-000002 | PASS emuladores |
| AXD-REQ-000003 | GPS sintético e confirmação | AXD-TEST-000002 | PASS laboratório |
