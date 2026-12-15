# SS-FUNC-001 — Soundstage: especificação funcional e de interface

> Soundstage — Soundboard, Ambience & Music

| Identificação | Valor |
|---|---|
| Projeto | Soundstage (ID de trabalho `soundstage`; ID de manifesto a conferir) |
| Categoria | Módulo utilitário de áudio e QoL para Foundry VTT |
| Revisão documental | 0.5 — 14/12/2026 (America/Sao_Paulo) |
| Base anterior | Draft 0.4 na conversa; decisões acumuladas desde a proposta inicial |
| Plataforma | Foundry VTT v14 exclusivamente; build exato a verificar |
| Dependências obrigatórias | Nenhum módulo ou sistema específico |
| Origem oficial / Git | Não fornecida nem verificada |
| Dependências de design | Nenhuma RuleSpec externa requerida |

## 1. Decisão e estados

| Design | Implementação | Validação técnica |
|---|---|---|
| Review (documento consolidado); requisitos explicitamente decididos confirmados | Pending / sem implementação demonstrada | Pending |

Responsável pelas decisões: Pam. A fonte é a conversa de design de Soundstage de 14/12/2026. O pedido final autoriza preparar os arquivos RuleSpec e handoff de implementação. Isso não aprova automaticamente escolhas técnicas, exemplos ou propostas anteriormente não selecionadas; tampouco demonstra escrita no Git ou execução de código. Não há revisão oficial vigente demonstrada. Esta revisão consolida o recorte confirmado, sem substituir eventual documento oficial desconhecido.

Convenção neste documento: **R** = requisito confirmado ou consequência direta indispensável de requisito confirmado; **P** = proposta de design/engenharia sem aprovação; **Q** = questão aberta. Critérios de aceitação ligados a R são traduções observáveis dos requisitos, não resultados de teste nem aprovação de novas escolhas. IDs são locais e candidatos a adoção no repositório.

### Rastreabilidade das decisões

| Fonte na conversa (14/12/2026) | Recorte confirmado |
|---|---|
| D0 — proposta inicial e resposta “substituto completo, a ideia é ter tudo que precisa para uma experiência auditiva em um module só” | Três abas; centralização de áudio; substituição funcional da experiência de gestão de áudio; QoL extremo |
| D1 — “Minhas respostas ao formulário de design do Soundstage” (1–20) | Nome, plataforma, independência, janela flutuante, coexistência por alternância, modos, biblioteca por mundo, importações, funções SFX/Ambience/Music, Soundscapes na V1, automações, fontes diretas autorizadas, permissões, mute e mixer GM, estética profissional, lançamento robusto e prioridades |
| D2 — “Soundstage — Minhas decisões de comportamento” (1–10) | Sobreposição SFX; substituição da paisagem; prioridade manual; retomada temporal; permissões por usuário; referências sem cópia; seletor global; Stop All e prévia privada; interrupção ao mudar para modo nativo; eventos universais e adaptadores opcionais |
| D3 — “Soundstage — Design III — Minhas decisões” (1–8) | Override só musical; Stop All suspende automações; preservar camadas compartilhadas; combate configurável; mixer pessoal em quatro canais; exclusão bloqueada; reconciliação ao liberar; playlists importadas independentes |
| D4 — “Soundstage — Escolho o layout B — Director Console” | Layout B, área principal e monitores compactos dos demais canais |
| D5 — “Soundstage — Decisões finais de interface” (1–8 e observações) | Tema próprio escuro, botão fixo, painéis ajustáveis, grade ajustável em dois eixos, mixer responsivo, desbloqueio de edição, alterações temporárias salváveis, fechar/minimizar sem parar e mini-player ao minimizar; pedido de RuleSpec e handoff |

## 2. Intenção e princípios

O GM deve conseguir preparar e dirigir toda a trilha sonora habitual da mesa pelo Soundstage, sem depender da aba nativa de playlists nas operações contempladas. A experiência combina efeitos pontuais, ambientes multicamadas e música. O módulo é standalone, com possibilidade de utilizar recursos públicos do Foundry internamente e alternar para a experiência nativa. Não exige substituir o motor de áudio do Foundry nem eliminar recursos nativos do mundo.

Prioridades explícitas (D1): facilidade de upload e organização; velocidade de operação durante a sessão; experiência visual. A estética é a de uma mesa profissional, escura. Soundscapes fazem parte da primeira versão; o desenvolvimento pode ser dividido em entregas internas, sem reduzir o escopo confirmado da V1.

Fronteiras: a substituição funcional não implica reconstruir áudio espacial do mapa ou chat de voz, que não foram selecionados. A reprodução de YouTube/Spotify não é requisito; a decisão posterior D1 restringe a V1 a arquivos e URLs diretas autorizadas, com investigação de outras fontes externas.

## 3. Contrato funcional

### 3.1 Plataforma, acesso e modos (D0–D5)

- **R-01** Funcionar no Foundry v14, independentemente do sistema de RPG, sem dependências obrigatórias. Ter janela flutuante e botão fixo na interface do Foundry para acesso rápido.
- **R-02** Oferecer alternância entre Soundstage e interface nativa. Entrar no modo nativo interrompe a reprodução do Soundstage e impede suas automações de reativá-la enquanto esse modo estiver ativo. Preservar os dados nativos; importar não é migrar destrutivamente.
- **R-03** Studio Mode (preparação/edição) e Live Mode (operação) separados, sobre o mesmo acervo e estado sonoro. Live Mode possui desbloqueio explícito de edição. Operação comum continua disponível quando edição estrutural está bloqueada. Mudar de modo de interface não é mudar de motor de áudio.
- **R-04** Fechar e minimizar a janela não interrompe a reprodução. Minimizar oferece mini-player; janela e áudio têm ciclos de vida separados.

### 3.2 Library e importação (D1–D3)

- **R-05** Biblioteca lógica exclusiva de cada mundo, com pastas/subpastas, tags/filtros, favoritos e busca global entre SFX, Ambience e Music. Um recurso pode ser referenciado por vários elementos sem exigir cópias físicas. Biblioteca exclusiva não exige copiar arquivos nativos que já estejam disponíveis em outro caminho do servidor.
- **R-06** Aceitar drag & drop de arquivos, upload em lote, importação recursiva de pastas, importação de playlists nativas e URLs diretas de áudio autorizadas. Não contornar permissões, DRM ou restrições da fonte. Falha de um arquivo deve ser identificável, sem falso sucesso.
- **R-07** Importar playlists nativas como playlists independentes do Soundstage, reutilizando referências aos arquivos existentes. Alterar a playlist importada não altera o documento nativo; não manter sincronização bidirecional de playlists. Preservar os originais.
- **R-08** Bloquear exclusão de um arquivo/recurso enquanto houver referências. Informar quais referências impedem a exclusão, de modo a permitir removê-las conscientemente. Remover um botão ou faixa não implica apagar o arquivo físico. Para arquivo importado/externo sem propriedade demonstrada, não presumir autorização de exclusão física.
- **R-09** Oferecer prévia de áudio exclusiva do GM, sem iniciar reprodução coletiva nem alterar o estado dos outros clientes. A prévia não deve interromper a reprodução coletiva.

### 3.3 SFX — Soundboard (D0–D2, D5)

- **R-10** Grade personalizável de botões com ícones, imagens e cores, tamanho dos botões e número de colunas ajustáveis. Um clique dispara um efeito preparado, sem abrir um diálogo de confirmação para cada disparo. Suportar grupos/organização e favoritos conforme R-05.
- **R-11** SFX são efeitos pontuais, independentes de Music e Ambience. Permitir sobreposição, inclusive disparos sucessivos do mesmo botão; uma instância não deve cancelar outra só por compartilhar o recurso. O final natural encerra a instância.
- **R-12** Exibir estado de reprodução e permitir operar SFX a partir do monitor compacto de outro canal, respeitando as permissões.

### 3.4 Ambience — camadas e mixes (D1–D3)

- **R-13** Reproduzir múltiplas camadas ambientais em loop simultaneamente; ativar/desativar e ajustar o volume individual de cada camada independentemente da música e dos efeitos. Suportar fade in/out.
- **R-14** Salvar e reutilizar mixes ambientais; transição suave entre mixes. Na troca de Soundscape, preservar camadas compartilhadas sem reiniciar sua reprodução. Substituir as demais de acordo com a configuração de destino; camadas removidas saem, novas entram. O ajuste de ganho de uma camada preservada não deve reiniciá-la.
- **R-15** Monitor compacto permite acompanhar e controlar os ambientes ativos durante a operação dos outros canais.

### 3.5 Music — playlists (D1–D3)

- **R-16** Múltiplas playlists organizadas, busca interna, reordenação por drag & drop, shuffle, repeat e fila de reprodução. Controles de iniciar, pausar, retomar e trocar faixa; estado atual acessível nas outras abas.
- **R-17** Música independente de SFX e Ambience. Quando a música é interrompida por uma automação de combate, retomar do ponto salvo ao encerrar o combate quando o contexto ainda for aplicável. Não substituir o ponto salvo a cada evento repetido.
- **R-18** Escolha manual de música bloqueia somente automações musicais até liberação explícita; mudanças automáticas nos outros canais permanecem possíveis. Ao liberar, aplicar a configuração da situação atual, e não obrigatoriamente a do evento originalmente bloqueado.

### 3.6 Soundscapes e automações (D1–D3)

- **R-19** Soundscapes essenciais desde a V1. Seletor global acima das três abas. Um Soundscape representa uma configuração sonora que integra os canais, podendo ser aplicado manualmente e vinculado a uma cena para ativação automática.
- **R-20** A ativação de outro Soundscape substitui a paisagem anterior, não acumula configurações indefinidamente. Preservação de camadas compartilhadas (R-14) e override musical (R-18, para automações) são exceções explícitas à substituição. Associar um soundboard disponibiliza efeitos, não é por si um evento de disparo de todos os SFX.
- **R-21** Configurar comportamento de combate por Soundscape: iniciar música automática ao iniciar combate quando configurado, podendo personalizar também o ambiente/configuração sonora. Ao final, restaurar a ambientação e retomar a música interrompida (R-17), respeitando o override. Não presumir que todo combate precise trocar todos os canais.
- **R-22** Automações de efeitos vinculadas a ações/eventos universais do Foundry, com adaptadores opcionais para eventos específicos de sistemas. O módulo básico funciona sem adaptadores. Não prometer detecção universal de ataques de sistemas arbitrários.
- **R-23** Stop All encerra todas as reproduções coletivas do Soundstage, incluindo SFX em curso, e suspende todas as suas automações até liberação manual. Nenhum evento de cena, combate ou ação deve religar a reprodução por si durante a suspensão. Ao liberar, aplicar configuração automática correspondente à situação atual. Não controlar áudio de terceiros como efeito colateral.

### 3.7 Mixer, permissões e estado de reprodução (D1–D3)

- **R-24** Mixer geral do GM: Master, SFX, Ambience e Music; mute temporário silencia sem encerrar/reiniciar a reprodução. Stop All é operação distinta de mute.
- **R-25** Mixer pessoal do jogador com Master, SFX, Ambience e Music; alteração local afeta somente aquele cliente, sem editar volumes do mundo nem os de outros jogadores. A organização da interface pessoal não é imposta pela console do GM.
- **R-26** Permissões granulares configuráveis pelo GM por usuário. Operações coletivas, edição e importação respeitam as permissões efetivas e as capacidades concedidas pelo Foundry; esconder botão não é autorização suficiente. Matriz exata em P/Q. Não ampliar permissões por simples edição de interface.
- **R-27** Comandos coletivos de reprodução devem produzir estado coerente para os participantes autorizados, sem disparos duplicados por múltiplos clientes processarem o mesmo evento. Sincronização é requisito funcional da direção sonora; arquitetura, tolerância e recuperação permanecem técnicas a validar.

## 4. Especificação da interface

### 4.1 Director Console (D4–D5)

- **R-28** Live Mode usa layout B: workspace principal selecionável entre SFX, Ambience e Music, com monitores compactos dos outros canais acessíveis. Seletor global de Soundscapes acima das abas; mixer geral, mute e Stop All acessíveis em qualquer aba. Controles principais de música acessíveis sem sair do soundboard.
- **R-29** Painéis laterais recolhíveis e redimensionáveis pelo GM. Layout deve se adaptar à largura da janela sem depender de um único tamanho fixo. Master Mixer alterna automaticamente entre faders verticais e sliders horizontais compactos conforme espaço disponível. Breakpoints e dimensões em aberto.
- **R-30** Tema próprio escuro, independente do tema do Foundry, com estética de mesa de som profissional. Estados distinguíveis por texto/ícones, não apenas cor. Paleta exata não confirmada. O tema do módulo não deve modificar globalmente o tema do Foundry.
- **R-31** Mudanças em Soundscapes ativos são temporárias por padrão e não reescrevem o preset salvo; oferecer ação explícita para salvar no preset, sujeita a permissões. O bloqueio/desbloqueio de edição não transforma alterações temporárias em permanentes por si.
- **R-32** Interface deve indicar reprodução, pausa/parada, bloqueio de automação, override de música e falhas relevantes, permitindo entender o estado sem inspecionar o console de desenvolvimento. Mini-player permanece disponível ao minimizar; conjunto exato de controles em P/Q.

### 4.2 Wireframe textual (P — distribuição interna proposta)

```text
┌───────────────────────────────────────────────────────────┐
│ SOUNDSTAGE                 STUDIO / LIVE            _  ×  │
│ Soundscape [ seletor ]      Estado auto / manual / parado │
├───────────────────────────────────┬───────────────────────┤
│ SFX | AMBIENCE | MUSIC            │ MONITOR CANAL 2       │
│ busca / filtros / favoritos       │ controles essenciais  │
│                                   ├───────────────────────┤
│ WORKSPACE DA ABA ATIVA             │ MONITOR CANAL 3       │
│                                   │ controles essenciais  │
├───────────────────────────────────┴───────────────────────┤
│ SFX | AMBIENCE | MUSIC | MASTER       MUTE     STOP ALL    │
└───────────────────────────────────────────────────────────┘
```

| Aba ativa | Workspace | Monitores propostos |
|---|---|---|
| SFX | Grade, favoritos, busca/filtros | Camadas ativas; transporte musical |
| Ambience | Mixes, camadas, volumes e fades | SFX favoritos; transporte musical |
| Music | Playlists, faixas e fila | SFX favoritos; camadas ativas |

Studio Mode proposto: árvore de pastas, lista de recursos e Inspector de propriedades; editores de SFX, ambientes, playlists, Soundscapes, automações e configurações de usuários. Não constitui uma quarta aba sonora; são ferramentas de preparação. Prévia privada disponível no contexto de edição.

### 4.3 Propostas visuais não aprovadas (P)

Paleta de referência dos estudos: fundo `#15181D`, superfície `#282D33`, SFX `#F59E0B`, Ambience `#2DD4BF`, Music `#818CF8`, emergência `#EF4444`. Não fixar como especificação final sem revisão. Faders e indicadores devem representar estados reais, não simular medição de intensidade sem dados. Propostas adicionais: persistir tamanho/posição/aba/painéis por usuário; clique direito para edição rápida; estrela de favorito; indicação de duração; mini-player com faixa, play/pause, mute e Stop All. Nenhuma delas autoriza impor atalhos, animações ou valores visuais exatos.

## 5. Estados, precedência e fronteiras

O modelo anterior de quatro estados mutuamente exclusivos não representa adequadamente o override por canal. Proposta técnica P: manter dimensões independentes, sem impor nomes de classes:

| Dimensão | Valores conceituais |
|---|---|
| Modo de áudio | Soundstage / Native |
| Automação geral | Liberada / suspensa por Stop All |
| Controle musical | Automático / override manual |
| Contexto narrativo | Cena ativa, Soundscape selecionado, combate relevante |
| Reprodução | Instâncias SFX, camadas ativas, faixa/fila/posição |
| Mixagem | Ganhos coletivos, ganhos locais, mute |
| Interface | Studio/Live, edição bloqueada/desbloqueada, aberta/minimizada/fechada |

Regras de precedência confirmadas: modo nativo não permite automação Soundstage; Stop All impede automações; override impede automação musical, não as demais. O contexto de combate configurado determina a configuração aplicável sem violar bloqueios. A liberação deve avaliar a situação atual. Mute não altera os estados de transporte. Fechar janela não equivale a Stop All.

### Exemplos de mesa (critérios, não testes realizados)

1. Chuva + música de exploração em A. Troca automática para B com mesma chuva e nova música: a chuva segue, novos ambientes entram e antigos saem; a música segue B se não houver override.
2. GM escolhe uma música manualmente. Começa combate ou muda cena: a música manual permanece; os outros canais podem assumir configurações automáticas. Liberar aplica o contexto atual.
3. Música de exploração interrompida em 01:23 por combate. Fim do mesmo combate no mesmo contexto, sem override: retomar em torno de 01:23, sujeito a tolerância técnica de seek a definir. Se a fonte não permite seek, não afirmar que a retomada temporal foi cumprida.
4. Stop All durante combate: silêncio do Soundstage; mudança de cena/fim do combate não reinicia som automaticamente. Liberação aplica configuração atual.
5. Ouvinte A reduz seu Master. Ouvinte B e GM não sofrem essa alteração. GM muda Master coletivo: o ajuste chega aos ouvintes sem apagar preferências pessoais.

## 6. Modelo de dados e engenharia — P (não vinculante)

Entidades candidatas: AudioAsset (ID, caminho/URL, metadados), Folder, SFXButton, Soundboard, AmbientLayer, AmbientMix, Playlist/PlaylistEntry, Soundscape, Automation, PermissionPolicy. Referências por ID estável; separar recurso físico, configuração reutilizável e instância de reprodução. Distinguir item de biblioteca de cada ocorrência na playlist/fila. Distinguir caminho importado de arquivo gerenciado pelo módulo. Configurações compartilhadas por mundo; preferências pessoais por usuário/cliente. A tecnologia de persistência, migração, sincronização e autoridade de comandos será definida e validada pelo desenvolvimento.

Propostas de comportamento ainda não confirmadas:

- Configurações Narrative/Combat no editor, com Inherit/Replace/Silence por canal; para SFX, Silence deve distinguir ocultar painel de bloquear efeitos (Q).
- Fila temporária independente da playlist salva; uma faixa musical principal por vez; política de prioridade e modos de repeat a definir.
- Quick Import com destino Library/SFX/Ambience/Music, preservação de pastas, criação opcional em lote de botões/camadas/playlists. Limpeza automática de nomes não selecionada; não incluí-la como requisito.
- Mixer de ganho normalizado: `g = g_item × g_canal_GM × g_master_GM × g_canal_local × g_master_local`. Exemplo deduzido: `1 × 0,6 × 0,8 × 0,5 × 1 = 0,24` de ganho; não equivale a 24% da loudness percebida. Curva de fader, headroom, clipping e interação com volumes nativos requerem engenharia. Não é fórmula aprovada nem teste de áudio.
- Autoridade única por comando/evento, IDs de evento, revisão/epoch do estado, reconciliação para clientes tardios; validar segurança real do transporte antes de afirmar que permissões são resistentes a clientes modificados.

## 7. Pendências e conflitos delimitados

| ID | Questão | Recomendação não aprovada / recorte afetado |
|---|---|---|
| Q-01 | Override musical × seleção manual de Soundscape | Troca automática preserva override (confirmado). Seleção deliberada pelo GM pode oferecer escolha de manter/liberar; definir se ela própria substitui música. Afeta somente seleção explícita durante override. |
| Q-02 | Stop All × novo comando manual / prévia | Permitir novo disparo deliberado sem liberar automações é candidato; decidir se Stop All também interrompe a prévia local e se deve restaurar bloqueio musical anterior na liberação. Eventos automáticos continuam bloqueados. |
| Q-03 | Troca de cena durante combate / múltiplos combates | Proposta: invalidar checkpoint de cena anterior e resolver contexto da cena ativa; determinar combate relevante, prioridade em combates simultâneos e retomada de mix ajustado. |
| Q-04 | Identidade de camada compartilhada e SFX em curso | Proposta: identificar por ID de camada, não por nome; definir tratamento de dois loops do mesmo asset, alteração de configuração e de efeitos pontuais já em curso numa troca de Soundscape. |
| Q-05 | Playlist e fila | Definir prioridade da fila sobre sequência/shuffle/repeat, repeat faixa vs playlist, preservação da fila ao trocar Soundscape e comandos que ativam override (pause/skip/seek, edição de fila). |
| Q-06 | Modo nativo → Soundstage | Confirmado somente que Soundstage para ao entrar no nativo. Definir tratamento de playlists nativas já tocando ao voltar, sem destruir dados; escopo de áudio nativo posicional não confirmado. |
| Q-07 | Permissões e autoridade | Definir matriz granular, padrão seguro, grupos de GM, edição/importação delegada, quais SFX podem ser autorizados, política de volume pessoal e verificação de segurança possível no Foundry. |
| Q-08 | Arquivos e armazenamento | Definir fontes de armazenamento, formatos, limites, erros parciais, referência externa vs arquivo gerenciado; checar referências nativas e outras conhecidas antes de apagar arquivo físico. Links podem expirar ou não permitir seek. |
| Q-09 | Automação e cenas | Distinguir cena ativa global de visualização individual, eventos de combate válidos, conflitos com automações/áudio nativos; definir catálogo mínimo de eventos universais e contrato de adaptadores. |
| Q-10 | UX fina | Posição do botão fixo, breakpoints, mini-player, matriz de interação, paleta, preferências por usuário, política de relock, idioma/localização (não decidido; o formulário tratou tema). |
| Q-11 | Reprodução distribuída | Fixar tolerância de sincronização/seek, latência SFX, recuperação de reconexão, autoplay bloqueado, perda de GM, múltiplos GMs, fontes que falham e limites de polifonia sem cancelar efeitos indevidamente. |
| Q-12 | Configuração ausente | Definir o resultado para cena sem Soundscape, Soundscape sem música/combate e arquivo indisponível. Não escolher silenciosamente entre parar, manter e fallback. |

Bloquear apenas a parte que depende de escolha de produto. O restante pode avançar no escopo autorizado. Não transformar recomendação de Q em requisito nem descartar decisão confirmada por conveniência técnica.

## 8. Critérios de aceitação da V1

Todos pendentes. Testar com GM e pelo menos dois clientes jogadores quando aplicável, em mundo de teste v14 com sistema genérico e sem módulos obrigatórios. Usar arquivos autorizados, inclusive um áudio com marcação temporal, loops reconhecíveis e efeitos curtos. Não atribuir métricas numéricas sem acordo/medição.

| Caso | Requisitos | Dadas estas condições / ação | Resultado observável |
|---|---|---|---|
| AC-01 | R-01–04 | Abrir módulo em v14; alternar Studio/Live, fechar e minimizar durante áudio | Acesso fixo; modos distintos; áudio continua; mini-player ao minimizar |
| AC-02 | R-05–06 | Importar arquivos e árvore de subpastas; adicionar URL direta autorizada | Recursos disponíveis no mundo correto; organização, filtros, favoritos e busca nas três categorias funcionam; falha identificável |
| AC-03 | R-07 | Importar playlist nativa; editar nova playlist | Independência de dados; referências apontam aos originais; nenhum novo arquivo físico criado pela importação |
| AC-04 | R-08 | Tentar excluir asset usado por botão, camada ou faixa | Exclusão bloqueada e referências identificáveis; remover item de uso não apaga o arquivo |
| AC-05 | R-09 | GM testa som durante reprodução coletiva | Só GM recebe prévia; jogadores e trilha coletiva não são alterados |
| AC-06 | R-10–12 | Clicar duas vezes no mesmo SFX antes de terminar e em outro botão | Instâncias sobrepostas; Music/Ambience continuam; estados visíveis |
| AC-07 | R-13–15 | Ativar três loops; ajustar um; trocar de mix | Loops independentes; ganho individual; transição suave |
| AC-08 | R-14,19–20 | A e B compartilham camada; trocar Soundscape sem override | Configuração B substitui A; camada comum não reinicia; SFX associados não disparam apenas por associação |
| AC-09 | R-16 | Criar playlists, buscar, reordenar, enfileirar, shuffle e repeat | Operações funcionam; ordem salva e ordem de reprodução verificáveis conforme semântica definida em Q-05 |
| AC-10 | R-17,21 | Música seekable em 01:23; iniciar/finalizar combate sem mudar contexto | Configuração de combate aplicada; retorno à posição salva dentro de tolerância a definir |
| AC-11 | R-18,21 | Escolher música manualmente; disparar cena/combate; liberar | Música preservada até liberação; demais canais seguem automação; liberação usa contexto atual |
| AC-12 | R-22,27 | Evento universal configurado observado por dois clientes | Apenas um disparo coletivo lógico; sem depender de adaptador |
| AC-13 | R-23 | Stop All durante loops, música e SFX; disparar eventos automáticos | Todo áudio coletivo Soundstage para; nenhum evento o reinicia até liberação |
| AC-14 | R-24–25 | Alterar mixer global e local; mute/unmute com faixa em curso | Efeito global/local correto; mute não reinicia transporte; preferências locais preservadas |
| AC-15 | R-26 | Jogador autorizado e jogador sem permissão tentam mesma ação | Somente autorizado consegue executar ação coletiva conforme política validada; testar caminho fora da UI |
| AC-16 | R-02,23 | Alternar ao modo nativo durante áudio/combate | Soundstage interrompe áudio e não reage a eventos automáticos enquanto nativo; documentos nativos intactos |
| AC-17 | R-28–30 | Alternar abas e redimensionar/recolher painéis e grade | Outros canais acessíveis; mixer adapta forma; seletor global e Stop All acessíveis; tema próprio |
| AC-18 | R-03,31 | Ajustar Soundscape ativo; comparar salvo; desbloquear edição e salvar explicitamente | Ajustes operacionais não persistem até ação explícita autorizada |
| AC-19 | R-27,32 | Cliente entra/reconecta ou fonte não carrega | Estado coerente ou falha indicada, sem alegar reprodução inexistente; tolerância e recuperação conforme Q-11 |
| AC-20 | R-01,22 | Mundo v14 sem adaptadores e sem outros módulos | Núcleo funciona sem dependências; ausência de eventos de sistema específicos não quebra operação |

## 9. Escopo não confirmado / investigação posterior

Não são requisitos V1: reprodução de YouTube/Spotify ou importadores dessas plataformas, áudio espacial, scheduler procedural, variações aleatórias de SFX, hotkeys, crossfade musical, preload configurável, histórico de faixas, detecção de duplicatas, edição em massa, export/import entre mundos, biblioteca compartilhada, v13, limitador como recurso de usuário ou gatilhos por regiões. Opções não selecionadas não significam rejeição definitiva; não inserir automaticamente. Investigar outras fontes online autorizadas separadamente. Medidas técnicas indispensáveis para áudio seguro/estável podem ser propostas como engenharia, sem adicionar silenciosamente funcionalidades de produto.

## 10. Evidências e referências

| Tipo | Fonte | Resultado e limite |
|---|---|---|
| Design | D0–D5 da conversa | Requisitos confirmados com rastreabilidade; consolidação documental ainda em Review |
| Estudos de interface | Protótipos conceituais Drafts 0.1–0.4 | Demonstraram navegação e estados fictícios; não são código de Foundry nem teste de áudio |
| Documentação técnica | Foundry VTT API v14 (links abaixo, consulta em 14/12/2026) | APIs públicas candidatas documentadas; nenhuma execução no runtime |
| Validação técnica | Nenhum ambiente de teste/repositório apresentado | Pending |

Referências oficiais para desenvolvimento (não constituem escolha de arquitetura):
- https://foundryvtt.com/api/v14/ — visão geral das APIs e limites público/privado.
- https://foundryvtt.com/api/v14/classes/foundry.applications.api.ApplicationV2.html — janela candidata.
- https://foundryvtt.com/api/v14/classes/foundry.audio.AudioHelper.html — áudio candidato.
- https://foundryvtt.com/api/v14/modules/hookEvents.html — eventos públicos.
- https://foundryvtt.com/api/v14/functions/hookEvents.combatStart.html — evento no cliente iniciador antes da atualização; não assumir broadcast global.

Método: PROTOCOL.md e REFERENCES.md do Game Design Studio, modelos RULESPEC e DESIGN_HANDOFF adaptados ao fluxo técnico de módulo utilitário. Balanceamento e playtest de regras de RPG não se aplicam. Testes de uso em mesa podem complementar a validação técnica, sem serem confundidos com ela.
