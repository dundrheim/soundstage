# Soundstage — Soundboard, Ambience & Music

Módulo em desenvolvimento para Foundry VTT v14. O GM controla SFX, Ambience e Music em uma janela. O mixer e Stop All permanecem visíveis durante a preparação e a reprodução.

- **Adicionar** envia arquivos, pastas ou URL ao canal aberto. A Biblioteca reúne o acervo, busca, prévia privada e referências. Na Biblioteca, escolha **Importar em** para definir o destino. A aba atual vem selecionada. Use **Foundry** para aproveitar um arquivo do servidor sem novo upload. O filtro de busca é independente. Use **Ver canal** para abrir o destino após importar ou continue adicionando arquivos na Biblioteca.
- **Music** · Solte uma pasta na aba ou painel para criar uma playlist com as subpastas. Em caso de nome repetido, complete a lista sem duplicar ou crie outra. Arquivos avulsos vão à lista em edição ou a Músicas avulsas se nenhuma estiver selecionada.
- **Preparação** · Selecione, crie e organize playlists sem parar a música. Use Play na faixa para iniciar outra lista. Clique no título da música atual para retornar. Abra a fila no rodapé. Use + para criar uma playlist e as reticências para renomear, excluir ou importar uma playlist nativa. Clique com o botão direito na faixa para acessar ações e arraste para reordenar.
- **Seleção** · Marque faixas, use Ctrl/Cmd ou Shift e escolha copiar, mover, duplicar ou remover. Escape limpa a seleção. O seletor geral abrange os resultados visíveis.
- **SFX** · Arraste arquivos para a grade ou um grupo. Solte uma pasta na área de importação para criar um grupo. Clique para tocar, use o botão direito para editar e a engrenagem para configurar a grade. Excluir um grupo mantém os efeitos em Sem grupo.
- **Ambience** · Solte arquivos para criar camadas inativas. Uma pasta pode virar um novo mix. Play, volume, ordem e composição são temporários até salvar. Use **+** para criar um mix com o estado atual ou **Salvar** para atualizar explicitamente. Parar ambiente mantém SFX e Music.
- **Falhas** · Confira os resultados na Biblioteca. A repetição direta fica disponível para arquivos recuperáveis de um destino conhecido. Se a gravação falhar após o envio, verifique a pasta física antes de tentar novamente.
- Remover um botão ou faixa preserva o arquivo. Apenas GM edita o catálogo. As automações estão adiadas. Use o menu de reticências ou clique direito na camada para removê-la.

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
