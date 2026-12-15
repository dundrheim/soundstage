# Contexto do projeto · 15/12/2026

**Soundstage** é um utilitário de direção sonora para Foundry VTT v14, sem sistema obrigatório. Pam responde pelas decisões de produto conforme o registro D0–D5. O nome de trabalho soundstage ainda exige conferência como ID de manifesto (R-01), embora não haja conflito em `Data/modules`.

|Dimensão|Estado desta entrega|
|---|---|
|Origem|Novo Git local em main, sem histórico prévio no diretório criado. Remoto privado dundrheim/soundstage configurado em origin. Commits locais sem push.|
|Último recebido|[SS-HO-20261214-001](docs/history/SS-HO-20261214-001/DESIGN_HANDOFF.md) e [SS-FUNC-001 rev. 0.5](RULESPEC.md), preservados no commit 0dbc75c.|
|Aplicação documental|Retornos 002 ([histórico](docs/history/SS-HO-20261214-002/DESIGN_HANDOFF.md)) e 003 ([atual](DESIGN_HANDOFF.md)) preparados sem transmissão externa. Nenhuma regra alterada.|
|Último aplicado ao software|Checkpoint `ab9e3f6` da implementação herdada (preliminar não validada) + correções técnicas de E0. Ainda não há aceite de requisito.|
|Evidência técnica|Foundry **14.371 Stable** em `localhost:30000`, sistema Echoes 3.1.2, mundo `echoes-test`; inspeção estática do core, **82 testes Node** (`tests/*.test.mjs`), E2E Playwright real single-client (`tests/e2e/soundstage.e2e.mjs`, 17/17), E2E multicliente (`tests/e2e/soundstage.multiplayer.mjs`, 17/17), E2E SFX Soundboard (`tests/e2e/soundstage.rf05.mjs`, 13/13) e captura visual (`tests/e2e/soundstage.visual.mjs`, `ok=true`, 7 screenshots); evidências em [docs/evidence/E0.md](docs/evidence/E0.md) (RF02–RF06). Fundação SFX multicliente e Soundboard SFX (personalização, favoritos, filtros/grupos, DnD, prévia GM exclusiva, gestão lógica sem apagar arquivos, parada coletiva por botão e sincronização de catálogo ao player) validados em estado de motor/UI/sessão; audibilidade física, failover com dois GMs controlados e canais Ambience/Music permanecem não validados. Q-07/Q-11 abertas.|
|Execução|E0 parcial (estático/testes + fluxo mínimo SFX em runtime). Implementação preliminar; validação técnica Pending para o restante. AC-01 a AC-20 não fechados. Sem release.|

## Onde retomar

Ler as [evidências E0](docs/evidence/E0.md) (inclui Runtime Feedback 01–06) e o [retorno 003](DESIGN_HANDOFF.md). O fluxo mínimo SFX, a implementação visual da Director Console, a fundação SFX multicliente (GM + jogador, 17/17) e o Soundboard SFX completo (RF05, 13/13: personalização, favoritos/filtros/grupos, Drag & Drop, prévia GM exclusiva, gestão lógica sem apagar arquivos, persistência e sincronização de catálogo ao player) foram validados por E2E e captura visual no mundo dev; aguarda decisão sobre Q-07/Q-11 e recortes seguintes (failover multi-GM, audibilidade física, canais Ambience/Music ainda placeholders). Executar `node tests/e2e/soundstage.rf05.mjs`, `node tests/e2e/soundstage.e2e.mjs`, `node tests/e2e/soundstage.multiplayer.mjs` e `node tests/e2e/soundstage.visual.mjs` ([tests/runtime.md](tests/runtime.md)).

A divergência sobre offset e pausa continua hipótese de runtime na [análise técnica](TECHNICAL_FEASIBILITY.md); `Sound` não oferece seek em v14, então o seek implementado usa stop + offset e precisa de medição real.
