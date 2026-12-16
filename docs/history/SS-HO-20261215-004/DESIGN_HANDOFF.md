# DESIGN_HANDOFF.md — Soundstage: Simplification & QoL

## 1. Identificação

- Projeto: Soundstage — Soundboard, Ambience & Music
- Diretório: `/home/crw/Projects/Soundstage/soundstage`
- Plataforma: Foundry VTT v14
- DevStack: `/home/crw/DevStack`
- FoundryDEV: `/home/crw/foundry-dev`
- Branch de origem: `soundstage-premium`
- Nova branch autorizada: `soundstage-qol`
- Última base Git reportada: `8632487`
- RuleSpec: SS-FUNC-001
- Revisão base conhecida: 0.5
- Revisão candidata: 0.6 — Simplification & QoL
- Responsável pelo produto: Pam
- Data das decisões: 15/12/2026

## 2. Objetivo

O Soundstage passou por uma avaliação manual de usabilidade que identificou excesso de complexidade, desperdício de espaço na interface, fluxos burocráticos e problemas funcionais.

A direção do produto foi revista.

**Less Bloat, More QoL.**

O Soundstage deve ser uma mesa de som para RPG, não um sistema de gerenciamento de arquivos ou uma estação de produção musical.

Deve ser simples de preparar, rápido de operar e confiável durante uma sessão.

Esta tarefa é uma reformulação incremental do produto existente, não uma autorização para reescrever o módulo do zero.

## 3. Metodologia

Utilize a DevStack como autoridade metodológica.

- Leia os AGENTS.md aplicáveis.
- Siga dev-workflow e foundrydev-learning.
- Consulte PROJECT_CONTEXT.md, RULES_INDEX.md, RuleSpec vigente, decisões e evidências pertinentes.
- Classifique a tarefa conforme a DevStack e respeite os gates obrigatórios.
- Utilize Ponytail-first: prefira soluções simples, diretas e suficientes.
- Consulte a documentação técnica e o runtime do Foundry quando necessário.
- Não repita onboarding ou pesquisas já documentadas sem necessidade.
- Não invente APIs, comportamentos ou limitações do Foundry.

O Git do Soundstage permanece como fonte oficial do código e da documentação do projeto.

## 4. Comunicação durante a execução

Comunique-se em português brasileiro.

Antes e depois de cada etapa significativa, apresente um relato breve:

- O que será feito.
- O que foi encontrado.
- O que foi alterado.
- Qual será a próxima etapa.

Diferencie fatos observados, hipóteses e conclusões.

Durante operações prolongadas, forneça atualizações periódicas.

Não narre chamadas triviais de ferramentas, não exponha raciocínio interno e não solicite aprovação para cada operação rotineira.

Respeite os gates obrigatórios e informe imediatamente bloqueios relevantes.

## 5. Estratégia Git

A responsável pelo produto autorizou excepcionalmente a criação da branch `soundstage-qol`.

Antes de executar:

1. Confira a branch atual, HEAD e worktree.
2. Verifique se existem commits posteriores à base reportada.
3. Identifique alterações não commitadas.
4. Confirme a origem correta da nova branch.
5. Informe divergências relevantes antes de prosseguir.

Crie `soundstage-qol` a partir do estado confirmado de `soundstage-premium`.

Preserve integralmente a branch de origem.

Não descarte alterações existentes.

Todos os trabalhos desta reformulação devem ocorrer na nova branch.

Não crie outras branches. Não faça push, merge, rebase ou force-push.

## 6. Decisões de produto aprovadas

As seguintes decisões foram explicitamente autorizadas pela responsável pelo produto:

### Simplificação da interface

- Consolidar o Soundstage em uma interface única.
- Retirar Studio Mode do escopo atual.
- Remover Edit Mode.
- Remover Channel Monitors.
- Remover Library permanente.
- Remover Inspector permanente.
- Adiar Soundscape Director.
- Adiar as automações dependentes de Soundscapes.

### Gerenciamento de áudio

- Utilizar a infraestrutura de arquivos do Foundry.
- Evitar duplicação desnecessária do gerenciamento de arquivos.
- Manter coleções próprias do Soundstage referenciando os arquivos existentes.
- Permitir acesso direto às playlists nativas.
- Substituir a Library permanente por um Audio Browser flutuante, aberto sob demanda.

### Interação

- Utilizar menus contextuais.
- Permitir edição diretamente na interface principal.
- Permitir drag & drop de áudio diretamente nos canais.
- Clique direito sobre SFX deve permitir renomear, trocar ícone e excluir.
- Preservar os arquivos físicos quando um botão ou referência for excluído.

### Funcionalidades preservadas

- SFX.
- Ambience.
- Music.
- Master Mixer.
- Mixer pessoal.
- Multiplayer.
- Permissões.
- Coleções próprias.
- Personalização de SFX.
- Mixes de Ambience.
- Playlists de Music.
- Prévia privada do GM.
- Stop All.

A retirada do Edit Mode não autoriza jogadores sem permissão a editar conteúdo.

## 7. Princípios de UX

Utilize os seguintes princípios como orientação de implementação, sem transformá-los em autorização para novas funcionalidades:

- O áudio é o protagonista.
- Controles frequentes devem ser imediatamente acessíveis.
- Ferramentas auxiliares não devem ocupar espaço permanentemente.
- Evite modos de operação desnecessários.
- Evite controles duplicados.
- Prefira edição contextual.
- Prefira manipulação direta.
- Preserve a fluidez dos controles.
- Utilize feedback claro e acionável.
- Não reconstrua funcionalidades que o Foundry já resolve adequadamente.
- A complexidade interna não deve ser transferida ao usuário.

## 8. Roadmap proposto

O roadmap anterior fica suspenso.

A nova sequência proposta é:

1. Simplification & Stability.
2. Audio Browser.
3. Quality of Life.
4. Interface & Player Experience.
5. QA & Release.

Confira os identificadores existentes antes de atribuir IDs às novas etapas.

Não reutilize IDs históricos nem altere retroativamente evidências de etapas anteriores.

**O escopo desta sessão é exclusivamente a primeira etapa.**

## 9. Etapa A — Revisão técnica e documental

Analise a implementação existente e identifique:

- Dependências entre Studio e interface principal.
- Dependências do Edit Mode.
- Componentes compartilhados.
- Dependências da Library e do Inspector.
- Dependências dos Channel Monitors.
- Dependências de Soundscapes e automações.
- Persistência e integridade das coleções.
- Permissões e sincronização multiplayer.
- Código que pode ser reutilizado.
- Código que pode ser removido com segurança.

Prepare a RuleSpec 0.6 incorporando as decisões explicitamente aprovadas neste handoff.

Preserve a revisão 0.5 e suas evidências.

Mantenha propostas adicionais separadas.

Não declare aprovação integral de requisitos novos ou não revisados.

Identifique conflitos entre este handoff e a documentação oficial. Bloqueie apenas a parte afetada por divergências que não possam ser resolvidas pelas decisões explícitas.

Registre a mudança de direção nos documentos pertinentes.

## 10. Etapa B — Diagnóstico e correção funcional

### Bug observado pela responsável pelo produto

Uma música importada apresentou duração `0:00` e não reproduziu áudio.

Este é um comportamento observado manualmente. A causa ainda não foi estabelecida.

Investigue:

- Fluxo de importação.
- Locator original e persistido.
- Resolução do caminho do arquivo.
- Disponibilidade do recurso.
- Formato e decodificação.
- Carregamento assíncrono.
- Obtenção dos metadados.
- Integração com MusicManager.
- Diferenças entre áudio nativo e importado.

Reproduza o problema antes de modificar código.

Diferencie falhas do produto, ambiente, fixture e arquivo de origem.

Não invente duração, não mascare erros e não aplique correções especulativas.

Se a reprodução depender do arquivo original, solicite somente a informação indispensável.

Se não conseguir confirmar a causa, registre a investigação como inconclusiva.

Valide a correção pelo mesmo fluxo de importação e reprodução utilizado pelo usuário.

Faça um commit separado para a correção funcional.

## 11. Etapa C — Debloat

Implemente a simplificação estrutural autorizada.

### Interface principal

- Uma única janela.
- Três abas: SFX, Ambience e Music.
- Área de trabalho dedicada ao canal ativo.
- Mixer e controles essenciais.
- Sem Channel Monitors.
- Sem alternância Studio/Live.
- Sem Edit Mode.
- Sem Library permanente.
- Sem Inspector permanente.
- Sem Soundscape Director.

### Edição

Desvincule a autorização de edição da existência de um modo visual de edição.

Implemente o menu contextual mínimo aprovado para SFX:

- Renomear.
- Trocar ícone.
- Excluir botão.

Reutilize os editores existentes quando isso evitar duplicação.

Utilize diálogos compactos sob demanda, quando necessários.

Não implemente ainda um sistema genérico e extensivo de menus contextuais.

### Compatibilidade durante a transição

A remoção de componentes permanentes não deve tornar operações essenciais inacessíveis.

Preserve temporariamente caminhos compactos para importação, edição e organização até que o Audio Browser e os demais recursos de QoL sejam implementados.

Não introduza uma nova interface complexa como solução provisória.

### Soundscapes

Retire seus controles da interface atual.

Suspenda sua execução automática, caso já exista alguma implementação ativa.

Preserve dados existentes e não elimine indiscriminadamente código compartilhado.

Soundscapes estão adiados, não autorizados para exclusão irreversível de dados.

### Limpeza técnica

Remova código comprovadamente redundante.

Evite manter componentes mortos apenas por conveniência.

Não elimine abstrações necessárias ao funcionamento dos motores de áudio, persistência, permissões ou multiplayer.

Não faça refatorações sem relação direta com a simplificação.

## 12. Integridade e segurança

Preserve:

- Dados dos mundos.
- Coleções e referências existentes.
- Configurações relevantes.
- Arquivos físicos.
- Permissões.
- Sincronização multiplayer.
- Comportamento de reprodução.

Não exclua arquivos físicos ao remover referências.

Não introduza migrações destrutivas.

Caso uma migração seja necessária, demonstre sua necessidade, compatibilidade e estratégia de recuperação antes de aplicá-la.

Não utilize mundos de campanha para testes.

## 13. Validação incremental

Nesta etapa, não buscamos uma certificação completa de release.

Execute os testes unitários pertinentes e verificações direcionadas no Foundry real.

Valide minimamente:

- Importação e reprodução musical.
- Duração correta após carregamento.
- Reprodução de SFX.
- Reprodução simultânea de camadas de Ambience.
- Reprodução de Music.
- Alternância entre abas sem interrupção.
- Fluidez dos controles de volume.
- Stop All.
- Menu contextual de SFX.
- Preservação das coleções.
- Acesso às operações essenciais.
- Permissões de edição.
- Sincronização multiplayer básica, caso as alterações afetem seus caminhos.
- Ausência de novos erros relevantes no runtime.

Preserve as suítes existentes.

Atualize testes que contradigam decisões de produto explicitamente aprovadas, documentando o motivo.

Não altere testes apenas para fazê-los passar.

Não execute regressões exaustivas, grandes baterias de screenshots ou auditorias gerais, salvo exigência obrigatória da DevStack.

Capture uma screenshot representativa da interface simplificada.

Diferencie evidências de runtime, testes automatizados e audibilidade real.

Não declare validação completa quando a cobertura for parcial.

## 14. Fora do escopo

Não implemente nesta sessão:

- Audio Browser completo.
- Sistema extensivo de menus contextuais.
- Novas automações.
- Soundscapes.
- Novas integrações externas.
- Reformulação completa dos motores de áudio.
- Redesign visual final.
- Novas dependências sem necessidade demonstrada.
- Funcionalidades não autorizadas.
- Preparação para publicação.

Não modifique DevStack, FoundryDEV ou Casefile sem autorização específica.

## 15. Entrega

Realize commits locais pequenos, separados por responsabilidade.

Entregue um DESIGN_HANDOFF.md de retorno vinculado a este handoff, contendo:

- Branch e base Git efetivamente utilizadas.
- Commits resultantes.
- Estado final do worktree.
- Decisões incorporadas.
- Revisão documental resultante.
- Diagnóstico do bug musical.
- Mudanças implementadas.
- Componentes removidos.
- Componentes preservados.
- Caminhos temporários de edição e importação.
- Evidências por critério de validação.
- Screenshot representativa.
- Riscos e pendências.
- Recomendações para a próxima etapa.

Separe claramente:

- Design aprovado.
- Implementação realizada.
- Validação demonstrada.
- Propostas pendentes.

Encerre a sessão após concluir esta etapa.

Não avance autonomamente para o Audio Browser.

## Diretriz final

Não meça o sucesso pela quantidade de código produzido, funcionalidades implementadas ou testes executados.

Meça pela redução demonstrável de complexidade, preservação do comportamento útil e melhoria da experiência de uso.

**Less Bloat, More QoL.**