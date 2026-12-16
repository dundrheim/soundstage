# Director Console · arquitetura de interação

**RF10** segue o [delta de requisitos e aceite da 0.6](RULESPEC-0.6.md). As condições abaixo documentam a 0.5. Modos, monitores, painéis permanentes e automações deixam de ser critérios desta etapa.

**Contrato confirmado** em [SS-FUNC-001 `3–4](RULESPEC.md). Layout B, três abas, controles globais, monitores, tema próprio escuro e continuidade de áudio são requisitos. A organização interna abaixo é proposta. Não fixa cores, dimensões, idioma, atalhos, gestos secundários ou disposição final de Q-10.

## Hierarquia proposta

|Nível|Conteúdo e ação|Comportamento com pouco espaço|
|---|---|---|
|Acesso Foundry|Botão fixo abre ou traz ao foco a mesma janela. Indicar estado pendente se a sessão ainda não chegou.|Verificar disponibilidade durante troca de ferramenta e de cena. Posição depende de F1/Q-10.|
|Cabeçalho|Studio ou Live, estado de edição, minimizar e fechar. Alternância Native em controle distinto do modo de trabalho.|Preservar identificação de motor e suspensão mesmo com rótulos compactos.|
|Faixa global acima das abas|Seletor de Soundscape, indicador de ajustes temporários, suspensão e override com liberações separadas.|Manter seletor e travas legíveis. Mostrar falha sem deslocar botão de emergência.|
|Painel de acervo|Árvore, busca transversal, filtros, tags e favoritos. Seleção alimenta workspace ou Inspector.|Recolher e reabrir por ação acessível. Preservar busca ao alternar aba.|
|Workspace|Uma aba ativa com controles completos. As outras duas têm monitores operáveis.|Quando painéis recolhem, reter os dois monitores numa faixa compacta.|
|Inspector e editores|Propriedades do item selecionado, usos, prévia GM, erros de campo, salvar e descartar. Editores de mix, playlist, Soundscape, automações e política.|Reposicionar sem ocultar ações coletivas. Preservar rascunho ao redimensionar.|
|Master Mixer|Master, SFX, Ambience e Music do GM, mute e Stop All acessíveis nas três abas.|Faders verticais se couberem. Sliders horizontais compactos quando faltar espaço. Urgência sempre acessível.|
|Mini-player|Ao minimizar, mostrar superfície compacta vinculada à mesma sessão, com retorno à janela. Proposta de faixa, transporte, mute e Stop All em Q-10.|Uma única instância por janela. Ao restaurar, dispensar mini-player sem alterar som.|
|Mixer do jogador|Visão própria com quatro canais locais. Operações delegadas aparecem apenas conforme política.|Indicar claramente alcance pessoal. Não exigir layout do GM.|

### Conteúdo por aba em Live

|Aba|Área principal|Monitor 1|Monitor 2|
|---|---|---|---|
|SFX|Grade com tamanho e colunas ajustáveis de forma independente, grupos, favoritos, imagem, ícone, cor e estado por botão|Ambience com camadas, ativação e ganho|Music com faixa, pausa, retomada e troca|
|Ambience|Mixes, camadas individuais, loops, volumes e fades|SFX com disparo e estado|Music com transporte|
|Music|Playlists, busca interna, reordenação por arrastar, fila, shuffle, repeat e transporte|SFX com disparo e estado|Ambience com camadas e ganho|

## Percursos observáveis

1. **Preparar** — Studio → escolher destino no acervo → soltar arquivos, selecionar lote ou pasta, importar playlist ou informar URL → acompanhar resultado por item → corrigir somente falhas → localizar pela busca → abrir Inspector. Prévia resolve apenas uma voz do GM. Edição de uso não apaga fonte. Exclusão bloqueada mostra onde remover referências.
2. **Dirigir** — selecionar paisagem → conferir estado coletivo e disponibilidade local → disparar efeito com um clique. Dois cliques aceitos exibem instâncias sobrepostas. Na mesma aba, pausar música e ajustar uma camada pelos monitores. Monitor e workspace emitem os mesmos comandos.
3. **Editar em Live** — manter operação disponível com edição estrutural bloqueada. Desbloquear explicitamente se autorizado. Ajustar ambiente marca alteração temporária. Salvar no preset é ação separada com alvo identificado e verificação de revisão. Em conflito manter rascunho e mostrar versão atual. Relock, descarte ao sair e preferência de abertura dependem de Q-10.
4. **Interromper** — mute mantém linha de tempo. Stop All solicita parada coletiva, indica confirmação pendente, depois suspensão. Liberar automações e liberar música são ações diferentes. Em Native mostrar automação indisponível, preservar acesso nativo e evitar anunciar retorno automático.
5. **Minimizar e fechar** — minimizar oferece mini-player. Fechar remove superfícies e assinaturas visuais. Reabrir lê sessão atual, inclusive se uma transição ocorreu com a janela fechada. Nenhum desses gestos cria nova voz.

## Atualização e acessibilidade

- Uma raiz ApplicationV2 e partes de apresentação candidatas. Observar dimensões da janela real, respeitar documento proprietário em janela destacada e restaurar posição dentro da área visível. Medir espaço útil restante após painéis. Recalcular orientação e colunas efetivas sem sobrescrever preferência com restrição transitória. Ensaiar limiar de troca em ida e volta para evitar oscilação.
- Projetar catálogo por revisão e sessão por revisão e mandato. Atualizar somente partes alteradas. Preservar foco, seleção, rolagem e arraste durante eventos remotos. Interpolar tempo visível localmente apenas enquanto a superfície estiver visível. Consolidar movimentos de slider e confirmar valor final. Parada e recusa têm prioridade sobre atualizações cosméticas.
- Distinguir solicitado, aguardando gesto, carregando, tocando localmente, pausado, parado, silenciado e falhou. Exibir separadamente travas, indisponibilidade de GM e erro de fonte com ação de recuperação. Não inferir áudio em todos os clientes a partir do sucesso do GM. Sem medidores fictícios.
- Tema escuro limitado à raiz e às superfícies próprias. Usar rótulo ou ícone com nome acessível além de cor, foco visível e alternativa de teclado para ajustes e ordenação. Testar legibilidade sob temas nativos diferentes. Indicadores de falha não devem apagar o contexto do canal.
- Preferências candidatas de tamanho, posição, aba, largura, recolhimento e grade seguem [modelo de dados](DATA_MODEL.md). Não persistir desbloqueio como permissão. Reavaliar capacidades em toda ação. Validar com AC-01, AC-06–07, AC-14–18 e AC-19.
