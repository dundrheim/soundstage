# Soundstage · plano de implementação para revisão

## Complemento solicitado após RF10 · Ambience e Music

Reutilizar ConsoleUI, ImportManager e a coleção para aceitar arquivos locais e referências nas abas e painéis. Manter Q-02 e as políticas existentes de autoridade, fontes e falhas (Q-07/08/12). Simplificar os dois parciais, estilos e traduções, preservando o mixer e os comandos. Validar destinos, permissões, falhas parciais e reordenação em testes Node e conferir a operação no echoes-test.

## RF10 · [0.6](RULESPEC-0.6.md) · plano incremental

- A · Conferir RF05–09, D-SFX e conflitos com U1–U4/D1–D3. Registrar o delta, preservando a base e as evidências.
- B · F2/F4, B4 e A3. Reproduzir no mundo de teste e comparar locator, carga e transporte antes de corrigir. Conferir MusicManager, ConsoleUI e T4/T8. Q-02/05/08/11/12 limitam as conclusões.
- C · U1–U4 e A4. Manter uma ApplicationV2 e os editores de canal. Remover templates e estados exclusivos dos modos. Desligar observação e reavaliação de contexto preservando comandos manuais do Director. Conferir domínio de importação e edição, sem migrar o catálogo v1. T1–4/6–8 dirigidos com GM e jogador, Q-07/10/11 abertas.

## Planejamento anterior · suspenso

**Escopo** — V1 integral de [SS-FUNC-001 rev. 0.5](RULESPEC.md). E0–E5 são marcos internos futuros. Nenhum passo abaixo autoriza criar arquivos ou executar ensaios agora. O primeiro passo exige aprovação humana da proposta pertinente e autorização explícita para implementação ou prova técnica. Somente mundo descartável autorizado.

**Como executar** — ler [arquitetura](ARCHITECTURE.md), [dados](DATA_MODEL.md), [interface](UI_ARCHITECTURE.md), [viabilidade](TECHNICAL_FEASIBILITY.md), [testes](TEST_PLAN.md) e [matriz](REQUIREMENTS_TRACEABILITY.md). Cada tarefa consome a saída das anteriores indicadas. Marcar a parte dependente de Q como pendente até decisão registrada. Uma prova com hipótese não fecha aceite. Se uma API falhar, registrar evidência no ADR correspondente e revisar o plano antes de assumir nova dependência.

## Plano de implementação

### Convenções para todas as etapas

Caminhos futuros relativos à raiz. Cada linha identifica os arquivos de produção ou evidência que a tarefa cria ou amplia. Os arquivos de teste correspondentes estão no plano de testes. Para cada tarefa, preparar primeiro a condição reproduzível, executar os passos na ordem indicada e comparar com o resultado esperado. Testes de lógica em módulos ES isolados com node --test quando disponível. Para Foundry, usar roteiro manual reproduzível até existir suíte apropriada. Sem instalar dependências automaticamente.

**Limite de escrita futuro.** Criar cada caminho de produção na primeira tarefa em que aparece, modificar nas seguintes, sem exclusões previstas. ADRs, README, CHANGELOG, matriz, modelo e registro de riscos já existem e recebem apenas atualizações. Provas e tarefas paralelas entregam observações ao responsável pela integração de cada marco, que consolida os registros e mudanças nos arquivos compartilhados em ordem de ID. Cada marco atualiza RISK_REGISTER.md quando houver evidência. A tabela distribui os arquivos comuns por fase.

|Marco|Criação|Atualização|
|---|---|---|
|E0|docs/evidence/E0.md em F0|Mesmo arquivo em F1–F5, ADRs conforme tabela e DATA_MODEL.md com contrato de F4|
|E1|tests/library.test.mjs em B1, tests/policy.test.mjs e tests/session.test.mjs em B2, tests/runtime.md e docs/evidence/E5.md em B1|Roteiro de runtime e evidência cumulativa a cada tarefa de E1–E5. Ampliar T1 em B3/B4 e T2 em B4|
|E2|tests/audio.test.mjs em A1 e tests/music.test.mjs em A3|T3 em A2/A4, T6 em A4|
|E3|tests/director.test.mjs em D1|T1 em D1/D3, T5 em D2/D3, T4 e T6 em D3|
|E4|tests/console.md em U1|T7 em U2–U4. Após Q-10 listar os caminhos exatos de localização neste plano antes do respectivo trabalho|
|E5|Nenhum arquivo adicional previsto|T5/T8 em I1, T2/T3/T6/T8 em I2 e registros finais em I3|

Um marco fecha com revisão do diff, evidências vinculadas ao commit, casos do recorte executados e incertezas explícitas. Se um caso depende de UI ou integração posterior, registrar resultado parcial e repetir em E5. Falha em requisito confirmado impede o aceite dele. Em caso de regressão, isolar a alteração, preservar dados e voltar ao último estado íntegro com recuperação autorizada. Nunca reverter o mundo para mascarar perda.

### E0 — Technical Feasibility

**Objetivo** — confirmar a build, os limites de confiança e as primitivas necessárias antes de consolidar contratos. Pré-requisitos gerais acima, arquivos autorizados e GM mais dois jogadores. Começar por F0. Depois, iniciar em paralelo F1, F2, F4, observação de F5 e leitura de F3. A parte de F3 que grava documentos aguarda o ensaio de permissões de F4. Usar ambientes isolados. Cada prova investiga somente as hipóteses indicadas, sem certificar AC.

|ID e arquivos futuros|Ordem e prova de saída|Vínculo|
|---|---|---|
|F0 · docs/evidence/E0.md|Registrar build v14, sistema genérico, browsers, versões, contas de teste e limites do servidor. Conferir ID de pacote disponível, capacidades e ambiente limpo. Preparar amostras T0.|R-01, AC-20|
|F1 · docs/evidence/E0.md|Ensaiar janela e acesso fixo da tabela de viabilidade. Minimizar, restaurar e fechar durante som. Verificar botão sem ferramenta selecionada e sem duplicação. Registrar superfície viável.|R-01, R-04, R-28–30, AC-01/17|
|F2 · docs/evidence/E0.md, docs/adr/01-audio.md|Comparar vozes independentes, loop e fade, ganho, mute, desbloqueio, marcador, pausa com offset, falhas e memória. Documentar medições por fonte e alternativa viável.|R-09–17, R-24–25, AC-05–10/14|
|F3 · docs/evidence/E0.md, docs/adr/02-coordenacao.md|Inspecionar autoria de solicitação e resposta pelo host. Testar duplicação, perda, atraso, revogação, duas abas e troca de GM. Comparar alternativa documental após F4. Registrar no ADR 02 o protocolo candidato de aquisição, renovação, invalidação e recuperação de mandato e travas, incluindo duas abas do mesmo GM. Medir latência e dispersão.|R-22–23, R-26–27, AC-12/13/15/19|
|F4 · docs/evidence/E0.md, docs/adr/03-persistencia.md|Primeiro conferir escopo permitido para documentos descartáveis, retorno ao estado inicial e negações do host. Registrar quais gravações de ensaio são possíveis sob a autorização do ambiente. Medir leitura/escrita de settings por escopo e tamanho. Exercitar origem, caminhos, erros parciais, URL e importação nativa. Confrontar estado físico e permissões.|R-05–08, R-25–26, R-31, AC-02–04/14/15/18|
|F5 · docs/evidence/E0.md, docs/adr/04-contexto.md|Registrar sequência de hooks por cliente em cena, combate e evento comum. Comparar documentos confirmados, desativação própria e interferência nativa. Após Q-09, registrar no ADR 04 catálogo mínimo, chave de ocorrência compartilhada com adaptadores e exemplos que distinguem dois eventos legítimos de duplicatas.|R-02, R-17–23, AC-08/10–13/16/20|

Usar ensaios descartáveis em ambiente de desenvolvimento autorizado, sem incorporar protótipos ao pacote. **Pronto** quando cada prova tiver condições, observações, limitação e parecer de seguir ou bloquear por contrato. Antes de B2 coletivo, exigir protocolo aprovado após F3 com autoria bidirecional, exclusividade demonstrada, retomada de travas e latência aceitável. Registrar com Q-07/Q-11 quem assume, como detectar perda, prazos de mandato, validade de impulso, deduplicação e intervalo de reconciliação. Sem essas definições ou com resultado inconclusivo, recusar mutações coletivas e manter apenas ensaios isolados. F2 registra fontes com retomada temporal possível e devolve limitações a Pam para decisão. F4 condiciona persistência real. Gravações experimentais só nos dados de teste expressamente autorizados.

### E1 — Foundation

**Objetivo** — uma base carregável, íntegra e operável por contratos mesmo sem console final. Exige F0 e parecer favorável nas provas pertinentes. Q-07/Q-08 limitam delegação, origem e destruição. Risco principal de perda ou exposição de dados.

|ID · dependência|Arquivos futuros e sequência de trabalho|Teste e aceite parcial|
|---|---|---|
|B1 · F0/F4|module.json declara somente v14, ID conferido e entrada em módulos ES. src/main.mjs registra em init e inicializa em ready uma única vez. src/world/store.mjs registra escopos, valida mundo, versão e revisão, prepara cópia em memória conforme modelo. Nenhuma escrita compartilhada em B1.|T1, T8 · R-01/05/25/31 · AC-02/14/18/20|
|B2 · B1/F3/F4|src/session/policy.mjs resolve autor, ação, alvo e capacidade. src/session/transport.mjs valida envelopes e origem conforme F3. src/session/coordinator.mjs serializa, rejeita mandato obsoleto, deduplica, confirma e entrega retrato inicial. Só após provar o escritor único, habilitar em src/world/store.mjs a primeira gravação autorizada e releitura, inclusive após início simultâneo de dois clientes. Habilitar canal no module.json somente se adotado.|T2, T6 · R-26–27 · AC-12/15/19|
|B3 · B1|src/world/library.mjs indexa pastas, usos e pesquisa transversal. Validar grafo, implementar favoritos e impedir exclusão referenciada. Encaminhar mutações por B2 antes de habilitar gravação compartilhada.|T1 · R-05/08 · AC-02/04|
|B4 · B2/B3/F4|src/world/import.mjs enumera lote, árvore e URL, verifica acesso, registra resultados e trata órfãos. src/foundry/native.mjs lê Playlist e PlaylistSound, converte entradas em ordem e preserva referências. Comparar originais.|T1, T2, T8 · R-06–08/26 · AC-02–04/15|

**Pronto** ao recarregar acervo isolado, rejeitar versão inválida e escrita indevida, identificar falhas individuais e demonstrar independência nativa. B2 e B3 podem avançar em paralelo após B1. Se a validação de autorização falhar, manter ensaio sem mutação coletiva.

### E2 — Audio Engine & Mixer

**Objetivo** — executar planos locais e distribuídos com descarte previsível. Requer F2, contratos B1–B3 e amostras válidas de B4. Q-04/05/11 condicionam identidade, ordem e limites. Risco de silêncio, cliques interrompidos e vozes órfãs.

|ID · dependência|Arquivos futuros e sequência de trabalho|Teste e aceite parcial|
|---|---|---|
|A1 · F2/B2/B3/B4|src/audio/engine.mjs cria vozes, observa desbloqueio e carga, valida geração, emite estados e limpa recursos. src/audio/mixer.mjs calcula ganhos com mute independente, distingue prévia privada e quatro canais pessoais. Conectar permissão GM de B2.|T3 · R-04/09/24–25 · AC-01/05/14|
|A2 · A1|src/audio/sfx.mjs resolve botão, cria ID por clique, sobrepõe vozes e descarta no fim. src/audio/ambience.mjs compara camadas, mantém compartilhadas, aplica ganhos e cancela fades superados.|T3 · R-10–15 · AC-06–08|
|A3 · A1|src/audio/music.mjs separa ordem salva e efetiva, fila e ocorrências. Tratar início, pausa, retorno, troca e fim obsoleto. Consolidar shuffle/repeat e prioridade só após Q-05. Expor captura e recuperação de posição.|T4 · R-16–17 · AC-09/10|
|A4 · B2/A2/A3|src/session/coordinator.mjs e src/audio/engine.mjs conectam retratos, impulsos e relógio. Aplicar mute sem parar, invalidar geração no Stop All, bloquear reativação e preservar ajustes locais. Integrar serviços em src/main.mjs.|T2–T4, T6 · R-11/13/16/23–27 · AC-06/07/09/13–15/19|

A2 e A3 são independentes entre si. **Pronto** com clique duplo preservado, três loops ajustáveis, transporte demonstrado, prévia restrita e parada durante carga sem ressurgimento. Registrar diferenças de latência e memória. Sem tolerância aprovada, manter parte quantitativa pendente.

### E3 — Soundscape Director & Automation

**Objetivo** — dirigir a sessão a partir de contexto confirmado. Depende de A4, F5 e decisões aplicáveis Q-01–05/09/11/12. Risco de dupla execução ou restauração fora de contexto.

|ID · dependência|Arquivos futuros e sequência de trabalho|Teste e aceite parcial|
|---|---|---|
|D1 · A4|src/director/director.mjs calcula alvo por canal, separa preset e ajustes ativos, aplica precedência, diferenças e liberação por contexto atual. src/world/library.mjs valida vínculos de cena e salvamento por revisão.|T5, T1 · R-14/18–20/23/31 · AC-08/11/13/18|
|D2 · F5/B2|src/foundry/events.mjs observa cenas e combates confirmados. src/director/automation.mjs normaliza transições e eventos, filtra repetição e aceita adaptadores opcionais com desligamento. Conectar em src/main.mjs após D1.|T5, T6 · R-19/21–22/27 · AC-08/10–12/20|
|D3 · D1/D2/A3|src/director/director.mjs e src/audio/music.mjs capturam uma única interrupção válida, aplicam combate configurado, restauram ambiente, retomam posição e ignoram retorno obsoleto. Reconciliar liberação independente de cada trava. Integrar src/world/library.mjs à fila, checkpoint e usos ativos da sessão para rever bloqueios antes de cada remoção. Não liberar exclusão final antes dessa integração.|T4–T6 · R-17–18/21/23 · AC-10–13|

D2 pode ser preparado com fatos simulados enquanto D1 evolui. **Pronto** ao demonstrar os cinco exemplos de mesa da RuleSpec §5, uma única execução lógica e restauração válida nos casos elegíveis. Falha nesses casos impede AC-10. Sem tolerância Q-11 registrar apenas resultado parcial. Interromper somente ramificações sem política aprovada.

### E4 — Director Console

**Objetivo** — expor preparação e operação sem transferir posse do áudio à janela. Requer F1, contratos E1–E3, Q-10 para acabamento e autorização da direção visual pertinente. Riscos de ocultar urgência ou gravar ajustes temporários.

|ID · dependência|Arquivos futuros e sequência de trabalho|Teste e aceite parcial|
|---|---|---|
|U1 · F1/A4|src/ui/console.mjs e templates/console.hbs organizam acesso, seletor, modos, abas, painéis e assinaturas. src/ui/mini.mjs e templates/mini.hbs vinculam minimização e restauração. src/main.mjs registra acesso único.|T7 · R-01/03–04/19/28/32 · AC-01/17/19|
|U2 · U1/B4/D1|src/ui/studio.mjs e templates/studio.hbs ligam acervo, importação, Inspector, editores de todos os canais, presets, automações e permissões. Tratar usos, prévia, conflito e salvamento explícito.|T1/T2/T7 · R-03/05–10/14/16/19/21–22/26/31 · AC-02–05/09/15/18|
|U3 · U1/D3|src/ui/live.mjs e templates/live.hbs projetam grade, monitores e transporte, controles de mix, bloqueio e liberações. src/ui/player.mjs e templates/player.hbs expõem mixer local e ações concedidas. Mesmo caminho de comando para monitor e aba.|T3/T5/T7 · R-03/10–25/28/31–32 · AC-06–14/17–19|
|U4 · U2/U3|styles/soundstage.css e src/ui/console.mjs isolam tema, redimensionamento, orientação, foco, mensagens e restauração de preferências. Registrar estilo no module.json. Definir arquivos de localização apenas quando Q-10 resolver idiomas.|T7 · R-10/28–32 · AC-01/17–19|

U2 e U3 podem compartilhar dados simulados durante construção. **Pronto** com percursos de UI demonstrados no host, exceto a troca de motor concluída em I1. Testar abas estreitas, minimização e falha de mídia indicada. Em Live, operar os canais com a edição estrutural bloqueada e verificar desbloqueio explícito por usuário autorizado.

### E5 — Integration & Polish

**Objetivo** — avaliar a V1 completa, incluindo coexistência e recuperação. Exige marcos anteriores integrados, Q-06 e critérios quantitativos Q-11 definidos para certificação. Riscos de regressão nativa, desconexão e falhas sob carga.

|ID · dependência|Arquivos futuros e sequência de trabalho|Teste e aceite|
|---|---|---|
|I1 · D3/U4/F5|src/foundry/native.mjs, src/director/director.mjs e src/ui/console.mjs integram troca de motor, invalidam pendências, apresentam estado e aplicam política aprovada de retorno. Repetir o percurso completo de alternância da UI e conferir playlists nativas antes e depois.|T5/T7/T8 · R-02/07/23 · AC-03/13/16|
|I2 · A4/D3/U4|src/session/transport.mjs, src/session/coordinator.mjs e src/audio/engine.mjs completam reconexão, recuperação de autoridade, bloqueio de autoplay, reconsulta, observação de falha e descarte sob carga. Ajustar limites só com medições.|T2/T3/T6/T8 · R-09/11/14/17/23–27/32 · AC-05–08/10/13–15/19|
|I3 · I1/I2|Repetir T0–T8 na build candidata limpa. Conferir module.json, revisar README.md e CHANGELOG.md para a versão realmente testada, registrar em docs/evidence/E5.md e atualizar REQUIREMENTS_TRACEABILITY.md com referências. Repetir casos afetados após correção.|R-01 a R-32 · AC-01 a AC-20|

I1 e I2 podem avançar em paralelo. **Pronto para decisão humana de lançamento** somente com V1 integral, critérios demonstrados, limites acordados, riscos residuais apresentados e nenhum bloqueio de requisito confirmado. A publicação exige autorização própria.
