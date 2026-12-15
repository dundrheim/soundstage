# Modelo lógico e persistência propostos

A [RuleSpec §6](RULESPEC.md) apresenta entidades candidatas. Este desenho detalha uma hipótese de trabalho. F3 e F4 devem confirmar autoria, escrita, visibilidade e custo. Os campos são contratos de dados, não schemas executáveis.

## Identidade e relações

Usar IDs opacos estáveis dentro do mundo. Validar unicidade por tipo, não reciclar IDs apagados e sempre resolver referências no mundo corrente. Nomes e posições são editáveis. As listas são ordenadas. Tempos de mídia em segundos e durações de fade em ms, todos finitos e não negativos. Ganhos normalizados entre zero e um são hipótese de ensaio. Opcionais só onde indicado.

|Registro|Campos e relações propostos|Invariante|
|---|---|---|
|Catálogo|schemaVersion, worldId, revision, coleções por ID|revisão inteira crescente a cada gravação aceita|
|Folder|id, nome, parentId opcional|um pai, sem ciclos, raiz sem pai|
|AudioAsset|id, nome, folderId opcional, tags, categorias, origem, localizador, propriedade, metadados opcionais de duração e formato|um recurso lógico, muitos usos. Separar upload gerenciado, referência do servidor, referência nativa e URL direta|
|Soundboard e SFXButton|board com lista de IDs de botão e grupos. Botão com id, assetId, rótulo, grupo opcional e apresentação opcional de ícone, imagem e cor|um clique aceito gera uma ocorrência nova. Grupo pertence ao board|
|AmbientLayer|id, assetId, nome, parâmetros de loop|identidade proposta por layerId com fonte e loop compatíveis, sujeita a Q-04|
|AmbientMix|id, nome, lista de vínculos com layerId, ativo, ganho e fades|mesma camada pode participar de vários mixes. Ganho pertence ao vínculo|
|Playlist e PlaylistEntry|playlist com id, nome, ordem de entryId e origem nativa opcional. Entrada com id, assetId e rótulo|duas entradas podem apontar ao mesmo asset. Origem só para proveniência|
|Soundscape|id, nome, configuração por canal com referências opcionais a board, mix e playlist ou entrada, configuração de combate opcional|ausência requer semântica Q-12. Não inferir silêncio nem herança|
|Vínculo de cena|sceneId e soundscapeId|consultar documento existente. Referência externa perdida deve ser indicada|
|Automation|id, habilitada, tipo de fato, seletor de contexto, ação e alvo por ID|somente tipos conhecidos e ações autorizadas, sem macros ou texto executável|
|PermissionPolicy|revision, regras por userId, operação e alvos permitidos|nenhuma concessão excede capacidade nativa. Matriz e padrões finais em Q-07|

## Contrato inicial candidato a validar em F4

Usar o ID de manifesto confirmado como namespace. Propor chaves catalog e policy no mundo, layout no usuário e personalMix no cliente. Para ausência de catálogo, construir em memória schemaVersion 1, worldId corrente, revision 0 e coleções vazias. Ausência de política mantém delegações indisponíveis até configuração autorizada em Q-07. Ausência de preferências usa apresentação provisória de ensaio e ganhos pessoais neutros. B1 apenas lê. B2 condiciona gravação à autoridade confirmada. F4 deve registrar chaves, valores iniciais e limites finais antes da persistência.

Não há versão de produto anterior a migrar. Para T1 usar **somente em memória** uma amostra sintética versão 0 com os campos de v1 exceto tags. Transformar em versão 1 adicionando lista vazia a assets sem tags e preservando IDs, localizadores, ordem, vínculos e revisão de origem. Validar nova cópia e simular falha na confirmação. Essa amostra não autoriza importar dados reais de versão 0. Em produção recusar versões sem transição aprovada.

## Onde cada dado vive

- **Mundo.** Propor registro world para catálogo e outro protegido para política. Um único escritor autorizado para cada mudança. Uma revisão de catálogo é autocontida. Não exigir transação entre política e catálogo. Revalidar autorização na aplicação e, se houver revogação concorrente, suspender a operação incerta e reconciliar com a gravação efetiva. Provar o ordenamento em F3. Acesso de leitura ao mundo não equivale a sigilo. Se o host expuser dados restritos, bloquear a solução até definir armazenamento com controle efetivo.
- **Sessão.** Coordenador em memória mantém sessão, mandato, revisão, geração de parada, versão de catálogo, modo, suspensão, override, cena, combate, soundscapeId, ajustes não salvos, board, camadas, transporte e mixer GM. Um retrato para reconexão contém esses valores e referências suficientes, sem prévia, instâncias sonoras ou lista de disparos antigos. Perda do coordenador sem estado recuperável mantém novas automações bloqueadas até decisão autorizada. Validar proteção de travas na recuperação em F3. Persistência entre sessões é questão de produto.
- **Transporte.** Guardar playlistId e entryId se aplicáveis, occurrenceId único, assetId, ordem efetiva, fila de ocorrências, modos de shuffle/repeat, estado, posição base e instante da âncora. Sorteio proposto uma vez pelo coordenador. Checkpoint inclui cena, combate, Soundscape e ocorrência anteriores, estado de transporte, posição e ambiente interrompido. Não sobrescrever em turno repetido. Política de substituição e descarte em Q-03/Q-05.
- **Usuário e cliente.** Avaliar escopo user para preferências visuais por mundo e favoritos conforme Q-10. Para mixer exclusivamente local, usar escopo client com chave lógica por mundo e usuário, impedir propagação a outro dispositivo e testar duas sessões do mesmo perfil. Se houver compartilhamento entre abas, isolar estado vivo em memória e revisar persistência. Nenhuma preferência contém permissão, trava coletiva ou preset.
- **Volátil local.** Mapa de vozes com id de instância, origem coletiva ou prévia, geração, transição, assetId, handle local, estado observado e erro. Timers, promessas, permissões derivadas, índice de busca e índice inverso são reconstruíveis. Não serializar objetos do host.

## Fluxos de consistência

1. **Carga e migração.** Conferir mundo, versão e estrutura antes de resolver IDs. Versão futura ou inválida entra em leitura restrita com diagnóstico. Para versão anterior, preservar cópia íntegra autorizada, transformar em memória em passos adjacentes, validar relações, gravar uma vez e reler. Comparar conteúdo e revisão. Falha interrompe escritas. Restaurar cópia só com autorização e após excluir mudanças concorrentes. Testar migração repetida sem duplicar dados.
2. **Edição.** Rascunho carrega revisão de origem. Aplicar ajustes ao estado ativo sem tocar no catálogo. Para salvar, validar permissão e revisão na fila do coordenador, verificar referências, persistir e confirmar por releitura. Revisão diferente devolve conflito e conserva o rascunho. Só limpar ajustes abrangidos pelo salvamento confirmado. Em resposta perdida, consultar a revisão antes de tentar novamente.
3. **Importação.** Enumerar fontes permitidas, validar caminho relativo sem fuga da raiz, extensão, tipo e limites definidos pelo provedor. Rejeitar caminhos ambíguos, substituição implícita e URLs com credenciais ou segredos. Restringir esquemas e origens conforme política aprovada. Confirmar acesso antes de registrar. Preservar ocorrência, caminho e ordem da importação nativa sem escrever nela. Erros por item distinguem recusado, envio falhou, enviado sem registro, registrado e disponibilidade local incerta. Reconciliar órfão pelo resultado do envio antes de repetir. Não apagar automaticamente.
4. **Exclusão.** Reconstruir mapa inverso por tipo e ID, incluindo botão, camada, faixa, mix, preset, automação, fila, checkpoint e uso ativo conhecido. Reconsultar sob a mesma revisão na confirmação. Mostrar caminho e motivo de cada bloqueio. Uma faixa removida libera só seu vínculo. Remoção lógica nunca apaga arquivo. Qualquer destruição física depende de Q-08, prova de propriedade, autorização, verificação de usos externos e nativos. Se a cobertura for incerta, impedir destruição.
5. **Dados externos.** Um caminho pode sumir depois da importação. Manter referência diagnosticável sem apagar dependentes ou inventar sucesso. Mascarar URLs em logs e resultados, não copiar tokens, não enviar caminhos desnecessários. Um cliente que toca mídia precisa de acesso real à fonte. Não prometer esconder o endereço desse ouvinte.

O [ADR 03](docs/adr/03-persistencia.md) define quando reconsiderar o agregado. O [plano de testes](TEST_PLAN.md) cobre concorrência, falha intermediária e isolamento entre mundos.
