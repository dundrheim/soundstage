# Soundstage · retorno SS-HO-20261214-002

**Arquitetura e planejamento → Game Design Studio · 14/12/2026 · America/Sao_Paulo**
Em resposta à [ida SS-HO-20261214-001](../SS-HO-20261214-001/DESIGN_HANDOFF.md). Base [SS-FUNC-001, revisão 0.5](../../../RULESPEC.md) recebida sem dependências de design externas. Revisão inalterada em Review. Pam confirmou as decisões D0–D5 no alcance registrado. Não há aprovação integral demonstrada. Retorno preparado para revisão, sem envio externo.

## Resultado para decisão

A proposta cobre os 32 requisitos e planeja a validação dos 20 critérios na primeira V1. **Recomenda-se revisar o desenho e autorizar separadamente apenas as provas E0 como próximo passo.** O ponto mais importante para a viabilidade é demonstrar, na build alvo, que uma ordem coletiva tem autor verificável e um único coordenador. Nenhuma implementação foi iniciada.

## Fatos conferidos e limites

|Recorte|Estado e evidência|
|---|---|
|Documentos de origem|Cópias conferidas byte a byte com os dois Markdown recebidos. [Índice](../../../RULES_INDEX.md) e [contexto](../../../PROJECT_CONTEXT.md) distinguem recebimento de aplicação ao software.|
|APIs|Consulta à documentação pública v14 e inspeção seletiva da referência local 14.371. [Análise com fontes](../../../TECHNICAL_FEASIBILITY.md) separa fatos, hipóteses e provas. Build alvo pendente.|
|Planejamento|[Matriz](../../../REQUIREMENTS_TRACEABILITY.md) relaciona R, componente, tarefa, AC e suíte. Conferência estática dos vínculos de §8, caminhos relativos e tabelas. [Revisão independente](../../../implementation_readiness_report.md) identificou bloqueios de autoridade e sequência de gravação. O plano foi ajustado sem nova rodada independente.|
|Implementado|Nenhuma funcionalidade. Nenhum manifesto, pacote instalável, código do módulo ou ensaio executável entregue.|
|AC-01 a AC-20|Todos Pending, não executados. Sem build ensaiada, métricas, simulação funcional, validação multicliente ou reprodução observada. [Roteiros](../../../TEST_PLAN.md) especificam evidência futura.|

## Arquitetura e hipóteses

- [Motor local e vozes independentes](../../adr/01-audio.md) permitem propor continuidade ao fechar a janela, sobreposição de efeitos e prévia isolada. Medir descarte, degradação e interação com volumes nativos.
- [Coordenador único](../../adr/02-coordenacao.md) decide intenções e distribui estado contínuo separado de impulsos. A documentação do socket não estabelece a garantia de autoria exigida. Comparar via documental protegida, incluindo latência e conflitos. Sem prova satisfatória, R-26/R-27 continuam bloqueados para adoção.
- [Catálogo por mundo](../../adr/03-persistencia.md) separa recurso, uso, ocorrência, ajuste ativo e preferência local. A hipótese de agregado único simplifica validação de referências, com risco de custo de gravação e visibilidade. [Modelo de dados](../../../DATA_MODEL.md).
- [Contexto confirmado](../../adr/04-contexto.md) permite distinguir suspensão geral, override musical e mute. A [Director Console](../../../UI_ARCHITECTURE.md) compartilha projeções e comandos com Studio e mini-player. Distribuição interna e preferências seguem como propostas.

## Conflitos e exemplos mínimos

Não foi identificada contradição direta que obrigue a reescrever um R confirmado. Há fronteiras sem resposta única e duas ressalvas de API.

1. R-18 preserva música manual contra automações e R-20 substitui a paisagem. Se o GM escolher B manualmente enquanto toca sua faixa, manter ou substituir essa faixa produz experiências diferentes. Q-01.
2. R-23 suspende automações e R-09 isola prévia. Após Stop All, disparar voluntariamente um SFX ou encerrar a prévia são casos distintos do bloqueio automático. Q-02.
3. R-14 exige preservar camada comum. Duas camadas com o mesmo arquivo, mas ajustes de loop diferentes, podem ser recursos sonoros distintos. Q-04.
4. R-17 pressupõe retorno temporal no contexto válido. Uma URL aceita em R-06 pode não permitir seek. Além disso, a descrição pública de pausa e a referência local divergem sobre offset explícito em instância pausada. F2 deve medir esse caso. Q-08/Q-11.
5. O hook combatStart antecede a gravação no iniciador. Não constitui confirmação distribuída. F5 deve observar transições já efetivadas e excluir a simples visualização de cena. Q-03/Q-09.

## Decisões solicitadas ao Studio

Todas permanecem abertas. Engenharia mede capacidades e oferece alternativas. Pam decide a semântica e os limites aceitáveis. Bloquear apenas a ramificação dependente.

|Questão|Escolha que muda comportamento|Quando resolver|
|---|---|---|
|Q-07|Quais ações, alvos e padrões por usuário, GM e assistente, inclusive edição, importação e volume pessoal? Como tratar autoridade indisponível?|F3/B2|
|Q-11|Quais limites para latência, dispersão, seek e polifonia? Como proceder sem GM, em reconexão, falha de origem e autoplay bloqueado?|Após medições F2/F3, antes do contrato coletivo|
|Q-08|Quais origens, formatos, limites, políticas de falha parcial e condições de propriedade e exclusão física admitir?|F4/B4|
|Q-04|Usar identidade de camada ou equivalência de configuração? O que fazer com loops alterados e SFX em curso na troca?|A2/D1|
|Q-05|Como ordenar fila, shuffle e repeat, preservar fila e distinguir comandos que ativam override?|A3|
|Q-01|Seleção manual de paisagem preserva música, libera override ou pede escolha?|D1|
|Q-02|Quais comandos manuais permanecem disponíveis após parada? O que acontece com prévia e override na liberação?|A4/D1|
|Q-03|Qual combate prevalece, quando invalidar checkpoint e qual versão do ambiente restaurar após troca de cena?|D3|
|Q-09|Qual cena e quais eventos confirmados têm efeito global? Qual catálogo mínimo, integração nativa e cobertura de adaptadores?|F5/D2|
|Q-12|Na falta de vínculo, canal configurado ou arquivo, manter, parar ou aplicar outro comportamento explícito por caso?|D1/I2|
|Q-10|Onde fica o acesso fixo, quais controles do mini-player, dimensões, paleta, preferências, política de bloqueio e idiomas?|F1/U1–U4|
|Q-06|Como tratar playlist nativa já tocando ao voltar ao Soundstage e qual é a fronteira do áudio posicional?|I1|

## Sequência e registros

[Plano](../../../IMPLEMENTATION_PLAN.md) e [roadmap](../../../ROADMAP.md) organizam E0, provas de viabilidade, E1, fundação, E2, áudio e mixers, E3, direção e automação, E4, console, e E5, integração e regressão. São marcos internos. O [registro de riscos](../../../RISK_REGISTER.md) associa mitigação a evidência. Ver [arquitetura completa](../../../ARCHITECTURE.md), [princípios](../../../DESIGN_PRINCIPLES.md) e [histórico](../../../CHANGELOG.md).

Git local na branch main, sem base anterior no diretório criado. [GitHub privado dundrheim/soundstage](https://github.com/dundrheim/soundstage) configurado como origin, conferido vazio. Não houve push.

|Commit local|Conteúdo|
|---|---|
|0dbc75c|Preservação da especificação, handoff histórico e regras de exclusão do Git|
|d4d5f85|Arquitetura, viabilidade, modelo, UI, ADRs e riscos|
|01bc66d|Plano, roteiro, testes, matriz e revisão independente|
|Commit de inclusão deste retorno|Contexto, orientações, princípios, índice, histórico e SS-HO-20261214-002. Obter o identificador com `git log -1 --diff-filter=A --format=%h -- DESIGN_HANDOFF.md`.|

Encerrar no planejamento. Nenhuma proposta pendente foi promovida a requisito. A próxima etapa depende de autorização explícita.
