# Soundstage — Soundboard, Ambience & Music

Projeto de módulo independente para Foundry VTT v14. O GM prepara uma biblioteca por mundo e dirige efeitos, ambientes em camadas e música em uma console flutuante. A primeira versão pública pretendida inclui Soundscapes, automações, alternância com a gestão nativa e mixers individuais.

**E0 parcial · 15/12/2026.** Há manifesto v14, código modular preliminar, 43 testes Node e evidências em [docs/evidence/E0.md](docs/evidence/E0.md). **Nada foi validado em runtime** (login GM no mundo de desenvolvimento bloqueado por credenciais) e não há release nem pacote publicável. A próxima etapa é revisar o [retorno ao Game Design Studio](DESIGN_HANDOFF.md) e executar [tests/runtime.md](tests/runtime.md) em ambiente de desenvolvimento.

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
