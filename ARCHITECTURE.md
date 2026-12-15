# Arquitetura proposta · Soundstage

**Para revisão.** A [RuleSpec](RULESPEC.md) define o comportamento. Esta proposta distribui responsabilidades dentro de um único módulo v14. As divisões são limites lógicos entre funções, dados e efeitos locais. Não exigem serviços externos, frameworks, módulo auxiliar ou uma classe por linha.

## Quem controla o quê

O GM prepara o catálogo de um mundo. Na sessão, um coordenador autorizado decide o estado coletivo desejado. Cada cliente traduz esse estado em instâncias locais, registra o que realmente conseguiu tocar e compõe o ganho pessoal. A janela consulta essas duas visões. Uma janela fechada não encerra o áudio.

~~~text
Studio / Live / mini-player → intenção → permissão → coordenador ← fatos confirmados
                                         ↓                 ↕
                                catálogo do mundo     estado da sessão
                                                         ↓
                                       publicação com origem verificável
                                                         ↓
                   visão local ← observação ← motor local ← reconciliação
                                                  ↑
                                      mixer pessoal e prévia GM
~~~

|Componente|Responsabilidade, entrada e saída|Limite e dependências|
|---|---|---|
|Audio Library|Indexa recursos, pastas, tags, favoritos e usos. Resolve IDs e propõe mudanças de catálogo.|Lê e grava pelo repositório autorizado. Não apaga binários.|
|Import Manager|Transforma seleção, árvore, URL ou leitura nativa em resultados por item. Registra recursos válidos.|Depende de política, provedor de arquivos e Library. Sem áudio coletivo.|
|SFX Soundboard|Resolve botão preparado em disparo com identidade única. Projeta execuções ativas.|Usa Library e política. Compartilhar asset não implica compartilhar instância.|
|Ambient Layer Mixer|Compara camadas atuais e alvo. Produz manter, ajustar, entrar ou sair com fade.|Depende da identidade definida em Q-04. Não escolhe música.|
|Music & Playlist Manager|Separa ordem salva, ocorrências da fila, transporte e checkpoint. Calcula próxima ocorrência uma vez.|Usa catálogo e relógio. Q-05 rege precedência, Q-11 rege tolerância.|
|Soundscape Director|Resolve alvo combinado de board, mix e música conforme contexto, seleção e travas.|Orquestra os três domínios acima. Não chama navegador ou hooks.|
|Automation Engine|Converte observações do core ou adaptador em mudanças de contexto e eventos deduplicáveis.|Consulta Director e política. Não dispara Sound diretamente.|
|Permission Manager|Avalia autor comprovado, ação, alvo, capacidades nativas e política vigente.|Decide também fora da UI. O cliente não concede capacidades a si próprio.|
|Native Audio Integration|Lê playlists e controla a fronteira Native/Soundstage com o coordenador.|Expõe somente leitura de dados nativos e cancelamento próprio.|
|Audio Engine|Materializa vozes, agenda ganho, pausa e parada, informa progresso e falhas.|Recebe planos locais e relógio. Não grava presets nem transmite eventos.|
|Player Mixer|Compõe quatro ganhos locais com os coletivos e atualiza apenas aquele cliente.|Acesso às preferências locais e ao motor. Sem publicação de ajuste pessoal.|
|Studio Mode|Prepara acervo, edita rascunhos, valida conflitos e solicita prévia exclusiva do GM.|Consome consultas e comandos. Sem escrita direta.|
|Live Mode · Director Console|Opera canais, monitores, transporte, seletor, mute e emergência. Permite edição explícita.|Compartilha projeção com mini-player e Studio. O bloqueio visual não substitui política.|

## Contratos internos

Convenções propostas para as fronteiras futuras. Todos os dados de rede, disco, adaptador e UI entram como não confiáveis. Validar versão, tamanho, enumerações, números finitos, referências, chaves permitidas e mundo antes de produzir efeitos. Recusar formato desconhecido. Não desserializar funções.

|Operação|Entrada mínima|Saída e invariantes|
|---|---|---|
|consultar|mundo, usuário local, filtros, revisão conhecida|projeção filtrada de catálogo, sessão, disponibilidade local e capacidades. Sem handles de áudio.|
|importar|origem, itens, destino, identidade do solicitante verificada no host|lista de resultados e referências confirmadas. Repetir só os itens pendentes.|
|salvar|tipo, ID, alterações permitidas, revisão base|nova revisão ou conflito com visão atual. Revalidar referências e permissão no momento da gravação.|
|decidir|identidade obtida fora do corpo da mensagem, ação, alvo, versão de política|permitido ou recusa com motivo. Falta de identidade ou capacidade recusa mutação.|
|observar|tipo de evento, documento, transição confirmada, chave de origem|fato normalizado ou ausência de mudança. Adaptadores não escolhem política.|
|reduzir|sessão anterior, catálogo validado, intenção ou fato, instante do coordenador|nova sessão, lista de efeitos e confirmação, ou recusa sem efeitos. Sem I/O.|
|aplicar|retrato contínuo ou disparo aceito, geração, relógio e mix local|diferenças por voz e observações locais. Reaplicar retrato não reinicia voz preservada.|
|informar|instância, geração, estado, posição se conhecida, erro categorizado|atualização local. Telemetria remota, se necessária, não altera transporte nem inclui URLs privadas.|

**Comandos coletivos propostos** — disparar botão, ajustar camada, aplicar mix ou Soundscape, controlar transporte, alterar mixer GM, mutar, parar tudo, liberar automação, liberar música e alternar motor. Edição de catálogo, configuração de política e importação têm caminhos próprios. Prévia GM e mixer local não entram no fluxo coletivo.

## Sessão e mensagens

1. Em init registrar configurações e extensões. Após ready e disponibilidade de game, carregar catálogo validado, conectar observadores uma vez, identificar coordenador e pedir retrato. Sem retrato confiável, mostrar sincronização pendente e impedir início coletivo especulativo.
2. O transporte propõe envelopes com versão, mundo, sessão, mandato do coordenador, ID de comando, tipo, revisão base quando aplicável e corpo restrito. O host deve comprovar autor e origem de publicações. Não confiar em userId informado pelo emissor. Caminho candidato e prova alternativa no [ADR 02](docs/adr/02-coordenacao.md).
3. Um único coordenador elegível serializa comandos. Revalidar política e alvo ao consumir, devolver o resultado anterior para o mesmo ID já tratado no mandato. Duas intenções legítimas têm IDs distintos. Para edição concorrente exigir revisão igual. Para disparos independentes validar geração do board e alvo sem rejeitar cliques só porque outro som começou.
4. Publicar retrato completo do estado contínuo após mudança confirmada, com revisão crescente e referência ao catálogo. Publicar impulsos SFX com ID, geração de parada, instante e validade a medir. Um cliente aplica inclusive o retorno local pelo mesmo filtro. Registrar IDs aceitos até expirar a janela de entrega. Nunca reconstruir efeitos antigos a partir de um retrato.
5. Rejeitar mandato inválido, retrato antigo e impulso vencido. Impulso de geração futura aguarda retrato correspondente até o limite de validade. Ao detectar lacuna, falta de catálogo ou reconexão, pedir retrato atual e impedir novos inícios dependentes. Uma resposta de parada autenticada invalida imediatamente a geração anterior mesmo sem catálogo. Reconfirmar periodicamente a revisão para detectar perda da última publicação. Q-11 deve fixar janela, frequência e comportamento durante isolamento.
6. Na troca de GM, suspender novas decisões até comprovar coordenador único e recuperar estado e travas. Renovar mandato, rejeitar mensagens antigas e exigir nova sincronização. Sem prova de continuidade, sinalizar perda e impedir retomada automática. A política definitiva para perda e múltiplos GMs é Q-07/Q-11. Não prometer entrega exatamente uma vez sob partição.

**Relógio.** O coordenador associa posição em segundos a um instante de servidor em ms. Para faixa tocando, estimar posição na apresentação somando à posição base o tempo decorrido não negativo dividido por mil. Em pausa, conservar a base. Recalcular após carregamento, verificar se o intervalo é alcançável e comparar com relógio da mídia. Fora da duração ou sem seek, sinalizar e reconciliar com o coordenador. Somente este avança a fila ao validar fim da ocorrência atual. Fim local atrasado não avança outra faixa. Validar em F2/F3 quando o próprio GM não consegue tocar.

## Precedência e transições

Dimensões separadas em [DATA_MODEL.md](DATA_MODEL.md). Aplicar as regras de cima para baixo, depois de autorizar. Registrar o contexto confirmado mesmo quando estiver bloqueado, sem enfileirar automações antigas.

|Condição ou intenção|Efeito obrigatório|Caso ainda aberto|
|---|---|---|
|Entrar em Native|Invalidar inícios, encerrar todas as vozes coletivas próprias e impedir automações. Nenhuma mutação de playlist nativa.|Volta com playlist nativa ativa, Q-06.|
|Stop All|Aumentar geração, parar SFX, loops e música, cancelar agendamentos, marcar suspensão. Eventos subsequentes não religam nada.|Comando manual, prévia e retenção de override, Q-02.|
|Liberar suspensão|Recalcular situação vigente sob demais travas. Não repetir eventos passageiros.|Contexto ausente, Q-12.|
|Escolha manual de música|Bloquear só a automação musical. Mudança automática ainda troca ambiente e board.|Seleção manual de Soundscape durante override e outros comandos, Q-01/Q-05.|
|Liberar música|Resolver cena e combate atuais, sem reproduzir fila de decisões suprimidas.|Combates concorrentes, Q-03.|
|Aplicar Soundscape|Substituir configuração, calcular diferenças por canal, manter camada compartilhada e nunca disparar board por associação.|Identidade, efeitos já em curso e canais ausentes, Q-04/Q-12.|
|Início de combate configurado|Capturar uma vez a posição da música que será interrompida e o ambiente aplicável. Trocar apenas canais previstos, sob travas.|Combate relevante e precedência, Q-03/Q-09.|
|Fim compatível|Restaurar ambiente e retomar a ocorrência interrompida na posição salva se válida, sem violar override. Consumir checkpoint uma vez.|Cena alterada, mix editado e falha de seek, Q-03/Q-11.|
|Mute, janela ou aba|Mute altera ganho efetivo. Estado visual não altera transporte.|Controles mínimos, Q-10.|

**Exemplo de corrida.** Uma mudança para B agenda vento enquanto chuva continua. Stop All chega durante a carga. O cliente invalida a geração antes de aguardar a parada. Quando vento termina de carregar, sua geração está obsoleta e a voz é descartada. Liberar em C calcula C. Um retorno tardio da transição de B não pode remover uma nova voz de C.

## Recursos, falhas e extensão

- Registro local por instância com geração de parada e versão de transição por voz. Estados solicitada → aguardando gesto ou carregando → tocando ↔ pausada → encerrando → encerrada. Falha ou cancelamento em qualquer espera converge para descarte. Checar validade depois de cada espera, inclusive início e fade. Se já começou, parar só a instância obsoleta.
- Fim natural, erro, parada e saída da sessão convergem para limpeza idempotente de timers, listeners, nós próprios e referências. Preservar cache e contextos do host. Uma rampa antiga não encerra camada reaproveitada. Fechar UI remove apenas seus observadores.
- Diferenciar recusa, conflito de edição, versão incompatível, indisponibilidade de origem, bloqueio do navegador, perda de autoridade e atraso. Exibir causa compreensível e opção segura de repetir consulta ou carga. Nunca repetir comando coletivo com novo ID automaticamente. Falha de um cliente não dispara nova música para todos.
- Adaptador opcional declara sistema, versões, eventos suportados e rotina de desligamento. Produz os mesmos fatos que o core com chave comum. Isolar exceção e desligar só o adaptador incompatível. Nenhum sistema é carregado pelo núcleo como requisito.
- Caminhos futuros e testes por tarefa estão no [plano](IMPLEMENTATION_PLAN.md). [Viabilidade](TECHNICAL_FEASIBILITY.md), [interface](UI_ARCHITECTURE.md) e [ADRs](docs/adr/01-audio.md) delimitam as decisões que exigem prova.
