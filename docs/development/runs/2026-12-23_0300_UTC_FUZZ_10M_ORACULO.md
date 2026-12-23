# Fuzz 10M — oráculo desatualizado

- Falha: workflow "Mobile 10M synthetic pre-homologation" 51225365787 (incident_contract, índice 16).
- Causas (no teste, não no produto): (1) o gerador tratava statusRevision 0 como válido; a Central usa default 1 e o validador rejeita <=0; (2) o caso do ledger GPS não avançava o relógio monotônico exigido desde b031d8a.
- Correção: somente scripts/quality/mobileTenMillion.fuzz.ts. Acrescentadas negativas para revisão 0 e salto apenas do relógio de parede.
- Local: 10/10 grupos PASS (1M cada); typecheck PASS antes do ajuste GPS; Vitest 3829/3829.
- Android 51226851474: falha externa HTTP 429 do Maven. Não é correção de código.
- Aparelho físico, login institucional e iOS seguem PENDING. Produção NO_GO.

## Resultado
SHA b129e47: 10M PASS (51231516283), Mobile quality PASS (51231505814), Android APK debug PASS (51231505884). Não homologa aparelho físico.
