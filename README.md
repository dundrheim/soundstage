# Soundstage — Soundboard, Ambience & Music

Módulo em desenvolvimento para Foundry VTT v14. Na [etapa RF10](RULESPEC-0.6.md), o GM controla SFX, Ambience e Music em uma janela. O mixer e Stop All permanecem visíveis durante a preparação e a reprodução.

- **Adicionar áudio** abre temporariamente a coleção. Importe arquivos, uma pasta ou uma URL autorizada. Use a prévia para ouvir localmente. Clique no nome para editar os dados e ver os vínculos.
- **SFX** · Use + SFX para preparar um botão. Clique para disparar. Clique direito abre as opções de nome, ícone e exclusão. O lápis dá acesso às demais propriedades. Grade e grupos reúne filtros e organização.
- **Ambience** · Use + Amb, ative as camadas e ajuste os volumes. Salve explicitamente para atualizar um mix.
- **Music** · Crie ou selecione uma playlist, abra Adicionar áudio, use + Music e volte à aba para tocar. Também é possível importar uma playlist nativa por referência. A duração aparece com a faixa carregada. Play autorizado após Stop All retoma só a música.
- Remover um botão ou faixa preserva o arquivo. Apenas GM edita o catálogo. As automações estão adiadas.

[Retorno RF10](DESIGN_HANDOFF.md) · [Testes dirigidos](tests/runtime.md) · [Histórico até RF09](docs/evidence/E0.md). Validação parcial, sem release.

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
