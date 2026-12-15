# Soundstage — Soundboard, Ambience & Music

Projeto de módulo independente para Foundry VTT v14. O GM prepara uma biblioteca por mundo e dirige efeitos, ambientes em camadas e música em uma console flutuante. A primeira versão pública pretendida inclui Soundscapes, automações, alternância com a gestão nativa e mixers individuais.

**E0 parcial · 15/12/2026.** Há manifesto v14, código modular preliminar, 66 testes Node, E2E Playwright real single-client (17/17), E2E multicliente GM+jogador (17/17), captura visual e evidências em [docs/evidence/E0.md](docs/evidence/E0.md). O fluxo mínimo SFX (importar → adicionar ao Soundboard → tocar/sobrepor → parar; volume, mute, Stop All, persistência) e a fundação multicliente SFX (propagação de volume/mute/Stop All, permissões com autor atestado pelo servidor, duplicatas e reconexão) foram validados em runtime no mundo de desenvolvimento. Audibilidade física, failover com dois GMs e os canais Ambience/Music ainda não estão validados; Q-07/Q-11 seguem abertas e não há release nem pacote publicável. Próxima etapa: decidir Q-07/Q-11 e continuar o recorte de E0/E1.

## Guia de leitura

|Para|Documentos|
|---|---|
|Conhecer escopo e decisões|[Contexto](PROJECT_CONTEXT.md) · [Princípios](DESIGN_PRINCIPLES.md) · [Índice](RULES_INDEX.md) · [RuleSpec original](RULESPEC.md) · [Idas e retornos](docs/history/)|
|Conferir E0|[Evidências E0](docs/evidence/E0.md) · [Roteiro de runtime](tests/runtime.md) · [Histórico](CHANGELOG.md)|
|Avaliar a solução|[Viabilidade e fontes](TECHNICAL_FEASIBILITY.md) · [Arquitetura](ARCHITECTURE.md) · [Modelo de dados](DATA_MODEL.md) · [Interface](UI_ARCHITECTURE.md)|
|Examinar alternativas|[ADR 01 · Áudio](docs/adr/01-audio.md) · [ADR 02 · Coordenação](docs/adr/02-coordenacao.md) · [ADR 03 · Persistência](docs/adr/03-persistencia.md) · [ADR 04 · Contexto](docs/adr/04-contexto.md)|
|Planejar o trabalho|[Roadmap](ROADMAP.md) · [Plano por tarefa](IMPLEMENTATION_PLAN.md) · [Riscos](RISK_REGISTER.md) · [Revisão independente](implementation_readiness_report.md)|
|Conferir a cobertura|[Matriz de requisitos](REQUIREMENTS_TRACEABILITY.md) · [Plano de testes](TEST_PLAN.md)|
|Retomar o projeto|[Orientações para agentes](AGENTS.md) · [Histórico documental](CHANGELOG.md)|

O Git é a fonte de referência dos documentos. O estado de aprovação de cada decisão permanece separado do seu versionamento.
