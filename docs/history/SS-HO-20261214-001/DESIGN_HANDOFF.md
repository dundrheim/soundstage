# DESIGN_HANDOFF — Soundstage

| Identificação | Valor |
|---|---|
| ID da troca | SS-HO-20261214-001 |
| Direção | Game Design Studio → desenvolvimento (Codex/Neon ou responsável pelo repositório) |
| Data | 14/12/2026 — America/Sao_Paulo |
| Projeto | Soundstage — Soundboard, Ambience & Music |
| Plataforma | Foundry VTT v14 exclusivamente |
| Base | Conversa de design D0–D5, Draft 0.4 → consolidação documental 0.5 |
| Base Git / commit / manifesto | Não fornecidos; conferir antes de aplicar |
| Troca anterior / último aplicado | Não demonstrados |
| Anexo essencial | [RULESPEC.md](./RULESPEC.md), SS-FUNC-001, rev. 0.5 |
| Estado | Ida preparada; não enviada a um repositório nem executada |

## 1. Pedido e autorização

Pam solicitou, na rodada final de interface: “Podemos seguir para criar os arquivos rulespec e handoff de implementação” e “Consolide o design da interface e avance para a especificação funcional do Soundstage.” As decisões originais e seu escopo constam em RULESPEC.md §1 (D0–D5).

A intenção do handoff é encaminhar à implementação o escopo funcional explicitamente escolhido pela usuária. A autorização demonstrada nesta conversa cobre a preparação e o encaminhamento documental para desenvolvimento; não demonstra acesso Git, execução, alteração de repositório, publicação ou commit. No ambiente destinatário, verificar a autorização técnica efetivamente concedida para editar/implementar. Não pedir nova aprovação criativa para escolhas explícitas já rastreadas; não extrapolar o escopo delas.

| Recorte | Design | Implementação | Validação técnica |
|---|---|---|---|
| R-01–R-32 (decisões confirmadas e requisitos derivados diretamente) | Confirmados no alcance de D0–D5; redação consolidada em Review | Pending / não demonstrada | Pending |
| P (propostas técnicas e de interface) | Draft, sem aprovação autônoma | Não autorizadas como novos requisitos | Pending |
| Q-01–Q-12 (lacunas) | Em aberto | Bloquear apenas casos dependentes da decisão | Pending |

Sem revisionamento anterior oficial demonstrado. Não declarar a revisão 0.5 inteira Approved ou vigente por inferência. Em eventual conflito com o Git, preservar ambas as fontes e conferir decisões originais antes de substituir qualquer texto. A numeração local do documento não é versão do software.

## 2. Intenção e contrato de entrega

Soundstage é um substituto funcional da gestão sonora nativa, com alternância para a interface nativa, janela flutuante, três abas SFX/Ambience/Music, Studio Mode e Live Mode no layout Director Console. A primeira versão deve ter os três pilares completos e Soundscapes com automações de cena, combate e eventos. Biblioteca por mundo, importações sem duplicação de arquivos nativos, mixer coletivo e pessoal, permissões granulares e preparação de baixo atrito.

Prioridades: facilidade de importar/organizar; agilidade durante a sessão; identidade visual profissional. A entrega deve preservar os requisitos R da RuleSpec e validar os critérios AC-01–AC-20. Não converter uma etapa interna em lançamento de V1 incompleta sem decisão da usuária.

Exclusões: v13, dependências obrigatórias de módulos ou sistemas, streaming YouTube/Spotify, biblioteca compartilhada entre mundos e funções não selecionadas em RULESPEC §9. Investigar outras fontes autorizadas é atividade separada, não promessa de integração. Não apagar playlists/arquivos nativos para substituir sua interface. Não interferir com chat de voz ou áudio de terceiros sem especificação.

## 3. Checagens antes de implementar

1. Confirmar repositório, ID de manifesto, branch/base, versão v14 alvo, documentação local, índice/revisões e handoffs aplicados. Se não existir projeto, tratar esta troca como base documental de trabalho e usar a autorização do destinatário para criar a estrutura, sem inventar histórico.
2. Confrontar R/P/Q e decisões D0–D5 com o estado do projeto. Se uma fonte anterior divergir, relatar o menor caso que distingue interpretações e não substituir documentos de modo silencioso.
3. Consultar o fluxo técnico `dev-workflow` e perfil Foundry `foundrydev-learning` quando disponíveis no ambiente de desenvolvimento, conforme PROTOCOL.md; se ausentes, explicitar a lacuna e usar a documentação pública v14. Não presumir que estejam instalados neste Studio.
4. Fazer provas pequenas com APIs públicas: janela independente e acesso fixo; reprodução de instâncias sobrepostas; loops/fades/seek; upload e referências; sincronização/autoridade; transição de interface nativa. Checar permissões e comportamento real da build, não somente a presença de um nome na API.
5. Registrar hipóteses de engenharia, separar decisões de produto e validar requisitos antes de ampliar a implementação.

Referências consultadas em 14/12/2026: [API v14](https://foundryvtt.com/api/v14/), [ApplicationV2](https://foundryvtt.com/api/v14/classes/foundry.applications.api.ApplicationV2.html), [AudioHelper](https://foundryvtt.com/api/v14/classes/foundry.audio.AudioHelper.html), [hooks](https://foundryvtt.com/api/v14/modules/hookEvents.html) e [combatStart](https://foundryvtt.com/api/v14/functions/hookEvents.combatStart.html). A documentação confirma a existência de APIs candidatas e esclarece que combatStart ocorre no cliente iniciador antes da atualização do documento. Logo, não usar esse hook presumindo que todos os clientes recebam o mesmo evento confirmado. Validar observação de estado confirmado e deduplicação. Não há teste de runtime executado nesta ida.

## 4. Sequência de trabalho sugerida (P)

A ordem abaixo é proposta de engenharia, não um roadmap de lançamento aprovado. As fases podem avançar em paralelo quando suas dependências estiverem resolvidas.

| Etapa interna | Escopo | Evidência de saída |
|---|---|---|
| E0 — Viabilidade v14 | Manifesto, ambiente teste, APIs de áudio, UI, arquivo e sincronização; riscos de permissões | Build e sistema testados, spikes reproduzíveis e limitações descritas |
| E1 — Fundação | Persistência por mundo, referências, biblioteca/importação, permissões básicas e estado de reprodução | AC-02–05; importação não destrutiva, integridade referencial |
| E2 — Audio Engine & Mixer | SFX sobrepostos, ambientes simultâneos, transporte musical/fila, mixer GM/local, mute, prévia e Stop All | AC-05–07, 09, 13–15; reprodução local e distribuída observada |
| E3 — Soundscape Director | Presets, transições de camadas, integração de cena/combate, override musical e retomada, eventos universais | AC-08, 10–13; casos de corrida e duplicidade examinados |
| E4 — Interface | Director Console, Studio/Live, edição bloqueável, tema próprio, painéis e grade ajustáveis, mixer responsivo, mini-player | AC-01, 17–18; testes de uso e redimensionamento |
| E5 — Integração e robustez | Alternância nativa, reconexão, fontes indisponíveis, permissões, dependências e revisão do pacote | AC-12–16, 19–20 e regressão de todos os critérios |

Componentes candidatos: Library/Import Manager, Audio Engine, Mixer, Soundscape Director, Automation Engine, Permission Manager, Director Console e integração nativa. Nomes, divisão de módulos JS, armazenamento, transporte e dependências internas não são prescrição. Evitar acoplamento do áudio ao ciclo de vida da janela.

### Restrições técnicas que merecem atenção

- **Estado distribuído:** garantir um único disparo lógico por evento automático, lidar com GM múltiplo, reconexão e eventos fora de ordem. Autoridade e mecanismo de transporte a validar; não afirmar segurança server-side sem evidência. Separar eventos efêmeros SFX de estado durável dos loops/faixa.
- **Controle operacional:** modelo independente para modo nativo, bloqueio geral Stop All, override musical, contexto cena/combate, reprodução e mute. Stop All não deve ser apenas uma pausa visual; bloquear eventos que poderiam reativar som. Fechar/minimizar não é parar áudio.
- **Biblioteca:** preservar caminhos originais das playlists importadas, evitar apagar recursos externos e verificar referências. Diferenciar registro lógico, arquivo gerenciado e ocorrência de reprodução. Limites e proteção de upload devem respeitar Foundry/servidor.
- **Áudio:** verificar compatibilidade de formatos e URLs autorizadas, disponibilidade em cada cliente, autoplay, seek, fades e diferenças de volume. Medir a retomada de faixa em vez de presumir precisão. Não adicionar proxies de terceiros ou download de streaming protegido.
- **Interface:** tema isolado, feedback honesto de reprodução/erro, controles de urgência e edição separada; garantir que redimensionar não esconda ações essenciais. Propostas visuais estão em RULESPEC §4; não são mockups aprovados pixel a pixel.

## 5. Pendências para decisão ou validação

Consultar a tabela Q-01–Q-12 da RuleSpec. As seguintes questões mudam contratos e devem ser resolvidas antes de implementar definitivamente o caso específico:

| Prioridade de resolução sugerida | IDs | Motivo |
|---|---|---|
| Antes do motor de automação completo | Q-01, Q-02, Q-03, Q-09, Q-12 | Precedência, cena/combate, configuração ausente, comandos após Stop All |
| Antes de consolidar player e transições | Q-04, Q-05, Q-11 | Identidade de camada, fila/repeat/shuffle, sincronização, tolerâncias, continuidade e falhas |
| Antes de liberar permissões e manipulação de arquivos | Q-07, Q-08 | Autoridade, granularidade, origem/posse do arquivo, integridade e fontes |
| Antes de certificar integração/UI | Q-06, Q-10 | Entrada no Soundstage com áudio nativo, detalhes responsivos e localização |

Não transformar falta de definição em bloqueio total. Exemplo: testar SFX sobrepostos e importação de referências não depende da decisão sobre múltiplos combates. Para protótipo de um caso Q, declarar hipótese explicitamente e não apresentar comportamento como final.

Matemática: a proposta multiplicativa de ganho está em RULESPEC §6, com exemplo dedutivo reproduzível de 0,24. Nenhuma simulação ou medição de áudio foi executada. Escolher curva de ganho e política de clipping como engenharia validada, sem declarar que ganho linear equivale à percepção humana de volume.

## 6. Aceite e evidências mínimas de retorno

Executar AC-01–AC-20 da RuleSpec. Registrar para cada caso build v14, sistema, versão/commit do módulo, ambiente, condições (GM e jogadores), procedimento reproduzível, resultado observado e limitações. Fazer teste com GM e ao menos dois jogadores nas verificações distribuídas. Usar arquivos autorizados e uma faixa com tempo identificável. Incluir falhas, não só casos felizes. Para QoL, registrar passos e tempo de importação/operação em uma amostra definida; não alegar melhoria quantitativa sem comparar.

Casos críticos a incluir no retorno:
- Dois disparos do mesmo SFX antes do fim, sem cortar a trilha musical.
- Troca de Soundscape mantendo o loop comum; override musical sobrevivendo à troca automática de cena.
- Combate interrompe faixa em posição conhecida e a retoma; troca de cena em combate como Q delimitada.
- Stop All seguido de evento automático; mute com transporte em andamento; minimizar e reabrir janela.
- Importação independente sem duplicação física; exclusão bloqueada por referências; usuário sem autorização tentando comando coletivo por caminho fora da UI.
- Entrada em modo nativo, perda de conexão, falha de URL, bloqueio de autoplay, processamento duplicado de evento. Distinguir falhas reais de casos não testados.

Não usar estado Verified sem evidência de todos os critérios pertinentes; parcial é Partial, falha conhecida é Failed. O módulo é utilitário; não preencher playtest de RPG como se testes de UI fossem sessões reais.

## 7. Retorno esperado ao Studio

Devolver novo DESIGN_HANDOFF.md com ID único, ligado a `SS-HO-20261214-001`, direção desenvolvimento → Studio, base Git e commit resultante se houver, e apenas mudanças desde esta troca. Incluir:

- **Implementado:** requisitos atendidos, arquivos, alterações de comportamento e revisão vinculada.
- **Verificado:** tabela AC por resultado, versão, comandos/roteiro e evidências reproduzíveis.
- **Não testado / Bloqueado:** lacuna, causa e recorte afetado.
- **Descobertas:** comportamento observado versus esperado, inclusive API/runtime e riscos.
- **Registros:** alterações documentais realizadas com autorização e referências ao histórico.
- **Proposto / Requer decisão:** alternativas para Q restantes e novas descobertas, sem promover a decisão criativa a Approved.

Não alterar este handoff para fazer parecer que a ida já foi aplicada. Se reencaminhar conteúdo diferente, gerar novo ID. No repositório, registrar recebimento e aplicação separadamente, preservar qualquer revisão oficial existente e só atualizar PROJECT_CONTEXT.md/índice quando a base estiver conferida e houver autorização.

## 8. Estado real desta entrega

Arquivos preparados no Studio: `RULESPEC.md` e `DESIGN_HANDOFF.md`. Nenhum código criado, nenhum runtime Foundry executado, nenhum Git/Drive/arquivo oficial modificado, nenhum handoff anterior verificado. A revisão 0.5 é uma consolidação documental para implementação, não release. Os requisitos de produto confirmados são rastreáveis; propostas de engenharia e pendências continuam delimitadas. Este documento não constitui execução de implementação ou aprovação de novas regras.
