# Contexto do projeto · 15/12/2026

**Soundstage** é um utilitário de direção sonora para Foundry VTT v14, sem sistema obrigatório. Pam responde pelas decisões de produto conforme o registro D0–D5. O nome de trabalho soundstage ainda exige conferência como ID de manifesto (R-01), embora não haja conflito em `Data/modules`.

|Dimensão|Estado desta entrega|
|---|---|
|Origem|Novo Git local em main, sem histórico prévio no diretório criado. Remoto privado dundrheim/soundstage configurado em origin. Commits locais sem push.|
|Último recebido|[SS-HO-20261214-001](docs/history/SS-HO-20261214-001/DESIGN_HANDOFF.md) e [SS-FUNC-001 rev. 0.5](RULESPEC.md), preservados no commit 0dbc75c.|
|Aplicação documental|Retornos 002 ([histórico](docs/history/SS-HO-20261214-002/DESIGN_HANDOFF.md)) e 003 ([atual](DESIGN_HANDOFF.md)) preparados sem transmissão externa. Nenhuma regra alterada.|
|Último aplicado ao software|Checkpoint RF06 (`soundstage-premium`): canal Ambience implementado sobre a base herdada e as correções técnicas de E0. Ainda não há aceite de requisito.|
|Evidência técnica|Foundry **14.371 Stable** em `localhost:30000`, sistema Echoes 3.1.2, mundo `echoes-test`; inspeção estática do core, **100 testes Node** (`tests/*.test.mjs`, aprovados na execução anterior à suspensão), E2E Playwright real single-client (`tests/e2e/soundstage.e2e.mjs`, 17/17), E2E multicliente (`tests/e2e/soundstage.multiplayer.mjs`, 17/17), E2E SFX Soundboard (`tests/e2e/soundstage.rf05.mjs`, 13/13) e captura visual (`tests/e2e/soundstage.visual.mjs`, `ok=true`, 7 screenshots); evidências em [docs/evidence/E0.md](docs/evidence/E0.md) (RF02–RF07). Fundação SFX multicliente, Soundboard SFX e decisões D-SFX-01 a D-SFX-04 confirmados. RF06 Ambience: reprodução e audibilidade de **uma camada** validadas manualmente pela responsável pelo produto; verificação mínima independente no Foundry real confirmou ativar/loop/volume/parar via UI. E2E multicliente `tests/e2e/soundstage.rf06.mjs` falhou na 3ª etapa (timeout em `waitLayers`, causa não determinada) e permanece pendente de QA, preservado. Music e demais comportamentos de Ambience permanecem não validados; Q-07/Q-11 abertas.|
|Execução|E0 parcial (estático/testes + fluxo mínimo SFX + funcionamento básico de Ambience verificado). Implementação preliminar; validação técnica Pending para o restante. AC-01 a AC-20 não fechados. Sem release.|

## Onde retomar

Ler as [evidências E0](docs/evidence/E0.md) (inclui Runtime Feedback 01–07) e o [retorno 003](DESIGN_HANDOFF.md). O fluxo mínimo SFX, a implementação visual da Director Console, a fundação SFX multicliente (GM + jogador, 17/17) e o Soundboard SFX completo (RF05, 13/13) foram validados por E2E e captura visual no mundo dev, com D-SFX-01 a D-SFX-04 confirmadas. O RF06 Ambience teve reprodução e audibilidade de uma camada validadas manualmente pela responsável pelo produto, mas o E2E multicliente `tests/e2e/soundstage.rf06.mjs` falhou na 3ª etapa (timeout em `waitLayers`, causa não determinada); a investigação foi suspensa e o teste permanece preservado para o QA final. Aguardam-se Q-07/Q-11, o QA do RF06 e os recortes seguintes (failover multi-GM, Music e demais comportamentos de Ambience/Music).

A divergência sobre offset e pausa continua hipótese de runtime na [análise técnica](TECHNICAL_FEASIBILITY.md); `Sound` não oferece seek em v14, então o seek implementado usa stop + offset e precisa de medição real.
