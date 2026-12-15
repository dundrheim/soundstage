# Contexto do projeto · 15/12/2026

**Soundstage** é um utilitário de direção sonora para Foundry VTT v14, sem sistema obrigatório. Pam responde pelas decisões de produto conforme o registro D0–D5. O nome de trabalho soundstage ainda exige conferência como ID de manifesto (R-01), embora não haja conflito em `Data/modules`.

|Dimensão|Estado desta entrega|
|---|---|
|Origem|Novo Git local em main, sem histórico prévio no diretório criado. Remoto privado dundrheim/soundstage configurado em origin. Commits locais sem push.|
|Último recebido|[SS-HO-20261214-001](docs/history/SS-HO-20261214-001/DESIGN_HANDOFF.md) e [SS-FUNC-001 rev. 0.5](RULESPEC.md), preservados no commit 0dbc75c.|
|Aplicação documental|Retornos 002 ([histórico](docs/history/SS-HO-20261214-002/DESIGN_HANDOFF.md)) e 003 ([atual](DESIGN_HANDOFF.md)) preparados sem transmissão externa. Nenhuma regra alterada.|
|Último aplicado ao software|Checkpoint `ab9e3f6` da implementação herdada (preliminar não validada) + correções técnicas de E0. Ainda não há aceite de requisito.|
|Evidência técnica|Foundry **14.371 Stable** em `localhost:30000`, sistema Echoes 3.1.2, mundo `echoes-test`; inspeção estática do core, 66 testes Node (`tests/*.test.mjs`), E2E Playwright real single-client (`tests/e2e/soundstage.e2e.mjs`, 17/17), E2E multicliente reutilizável (`tests/e2e/soundstage.multiplayer.mjs`, 17/17, GM+Player em contextos independentes) e captura visual (`tests/e2e/soundstage.visual.mjs`, `ok=true`, 7 screenshots); evidências em [docs/evidence/E0.md](docs/evidence/E0.md) (RF02–RF05). Fundação SFX multicliente validada em estado de motor/UI/sessão (transporte com `senderId` atestado pelo servidor, permissões, Stop All, duplicatas, reconexão); audibilidade física, failover com dois GMs controlados e canais Ambience/Music permanecem não validados. Q-07/Q-11 abertas.|
|Execução|E0 parcial (estático/testes + fluxo mínimo SFX em runtime). Implementação preliminar; validação técnica Pending para o restante. AC-01 a AC-20 não fechados. Sem release.|

## Onde retomar

Ler as [evidências E0](docs/evidence/E0.md) (inclui Runtime Feedback 01–05) e o [retorno 003](DESIGN_HANDOFF.md). O fluxo mínimo SFX (biblioteca → importar → + SFX → tocar/sobrepor → parar; volume, mute, Stop All, persistência, abrir/fechar, redimensionar), a implementação visual da Director Console (Design System `--ss-*`, biblioteca/monitores recolhíveis, Master Mixer responsivo, estados vazios, i18n) e a fundação SFX multicliente (GM + jogador em contextos independentes, 17/17) foram validados por E2E e captura visual no mundo dev; aguarda decisão sobre Q-07/Q-11 e recortes seguintes (failover multi-GM, audibilidade física, canais Ambience/Music ainda placeholders). Executar `node tests/e2e/soundstage.e2e.mjs`, `node tests/e2e/soundstage.multiplayer.mjs` e `node tests/e2e/soundstage.visual.mjs` ([tests/runtime.md](tests/runtime.md)).

A divergência sobre offset e pausa continua hipótese de runtime na [análise técnica](TECHNICAL_FEASIBILITY.md); `Sound` não oferece seek em v14, então o seek implementado usa stop + offset e precisa de medição real.
