# Roteiro interno até a V1

## Proposta de 15/12/2026 · [0.6](RULESPEC-0.6.md)

1. RF10 · Simplification & Stability (única etapa autorizada)
2. RF11 · Audio Browser
3. RF12 · Quality of Life
4. RF13 · Interface & Player Experience
5. RF14 · QA & Release

RF01–09 permanecem históricos ou reservados, incluindo RF08 adiado e RF09 já realizado.

## Roteiro anterior suspenso

**Ponto atual** — documentação para revisão, antes de E0. O [plano](IMPLEMENTATION_PLAN.md) detalha 24 tarefas. Não há calendário estimado ou versão pública intermediária.

|Marco|Resultado necessário|Trabalho paralelizável|Decisão que pode reter parte do marco|
|---|---|---|---|
|E0 · viabilidade|Build e contratos críticos confrontados no host|Após F0, áudio, janela, acervo, leitura de rede e hooks. Escrita documental de F3 após verificação de F4.|Permissões de ensaio, autoria, formato, capacidade e medições|
|E1 · fundação|Catálogo por mundo íntegro, acesso controlado e importação independente|B2 e indexação B3 depois de B1|Q-07/08/11 e parecer de transporte|
|E2 · motor e mixers|Vozes, mixagem, fila, prévia, parada e sessão sincronizada|A2 e A3 após A1|Q-04/05/11|
|E3 · direção|Transições, override, combate, retomada e eventos|Normalização D2 com fatos conhecidos em paralelo ao resolvedor D1|Q-01–05/09/11/12|
|E4 · console|Operação completa, ajustes temporários e editores|U2 e U3 após shell U1 e contratos de domínio|Q-10 e políticas expostas|
|E5 · integração|Alternância, recuperação, desempenho e regressão da V1|I1 e I2 antes de I3|Q-06/11 e demais decisões necessárias aos AC|

## Caminho crítico lógico

Sem durações medidas, a cadeia de dependências que controla a certificação coletiva é F0 → verificação de F4 → conclusão de F3 → B2 → B4 → A1 → A2 e A3 → A4 → D1 e integração de D2 → D3 → U3 → U4 → I1 e I2 → I3. Também são necessários B1 antes de B2, B3 antes de B4, F2 antes de A1, F5 antes de D2, F1 antes de U1, U1 antes de U3 e U2 antes de U4. Atividades paralelas convergem antes da etapa consumidora.

Antecipar a análise de Q-07 e Q-11, pois a escolha de transporte pode invalidar a coordenação. Resolver Q-08 antes de gravar acervos reais. Ensaios independentes continuam úteis se um caminho coletivo ficar bloqueado. Somente evidências do [plano de testes](TEST_PLAN.md) sustentam aceites. Nenhum marco reduz o escopo confirmado de V1.
