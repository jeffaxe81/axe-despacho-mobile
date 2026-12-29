# Lote 1 — F284: regressão de tipagem Web Locks

Branch exclusiva `integration/master-30-frentes`. Base Mobile `ac22fc4ae4e549d804ee83601e83f85e126635c8`, correção `5096002fb72dc8cd1a973eed9ed3896709e2967b`.

- Fila persistente e adaptador lab já entregues no commit base; não foram reimplementados.
- FAIL reproduzido pela CI [Mobile quality 52499664652](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52499664652/job/162418044563): TS2322 na linha 24 de durableMobileQueueLab.ts, retorno Promise aninhado incompatível com Lock. [Android 52499664726](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52499664726) falhou na compilação, emuladores não executados.
- Correção localizada: wrapper async de Web Locks aguarda o retorno e mantém Promise<T>, modo exclusivo e callback original, sem alterar o contrato de segurança, TTL ou sessão. Diff remoto conferido. Typecheck local não executado (sem compilador/dependências); validação integral PENDING na coleta.
- Reteste [Mobile quality 52500095851](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52500095851) e [Android 52500095819](https://github.com/jeffaxe81/axe-despacho-mobile/actions/runs/52500095819): IN_PROGRESS na coleta. Verificar também os workflows do commit documental se disparados.
- Central R004 52494606996 SUCCESS, qualidade 52494606956 SUCCESS. Gate segurança 52494606968 FAILURE (Checkov, Semgrep e Gitleaks); não desabilitar scanners nem declarar aceite.
- Próximo: confirmar CI de compilação e regressão, conectar fila à UI e verificar recuperação/ACK em laboratório real. Android funcional F284 ainda PENDING; homologação física/institucional não comprovada. #273 sem gateway IA; GLOBAL NO_GO. Sem merge, deploy ou ampliação do lote.
