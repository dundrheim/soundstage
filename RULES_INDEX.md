# Índice das especificações

|ID e revisão|Fonte e escopo|Design|Implementação|Validação|
|---|---|---|---|---|
|SS-FUNC-001 · 0.5 · 14/12/2026|[RuleSpec](RULESPEC.md) · utilitário v14, D0–D5, sem dependência de outra especificação|Review. R-01 a R-32 confirmados no alcance documentado. P propostas. Q-01 a Q-12 abertas.|Pending|Pending|

## Candidata separada

SS-FUNC-001 · [0.6](RULESPEC-0.6.md) · 15/12/2026 · Review com decisões delimitadas por Pam · Implementação In Progress · Validação Partial para RF10 · [Retorno 005](DESIGN_HANDOFF.md). [Ida 004](docs/history/SS-HO-20261215-004/DESIGN_HANDOFF.md).

## Histórico

Nenhuma versão integral Approved demonstrada. A versão 0.4 foi citada na origem e não veio como documento separado. A revisão documental não identifica uma versão de software.

- [Ida SS-HO-20261214-001](docs/history/SS-HO-20261214-001/DESIGN_HANDOFF.md) preservada. Seu link relativo para a RuleSpec aponta para o original da raiz. Manter esse original imutável e cadastrar novas revisões separadamente.
- [Retorno histórico SS-HO-20261214-002](docs/history/SS-HO-20261214-002/DESIGN_HANDOFF.md) registra análise e questões, sem mudança de regra.
- [Retorno histórico SS-HO-20261215-003](docs/history/SS-HO-20261215-003/DESIGN_HANDOFF.md) registra E0 parcial (estático/testes), bloqueio de runtime e questões que afetam o próximo passo; nenhuma regra alterada.
- [Matriz de aceite](REQUIREMENTS_TRACEABILITY.md) e [princípios](DESIGN_PRINCIPLES.md) são leituras auxiliares. Evidências: [E0](docs/evidence/E0.md). RF07 Music Complete registrado como Feature Complete com 110 testes unitários e verificação mínima real; sem fechar ACs ou validar E2E/audibilidade ampla.
- [Decisão de prioridade RF09 antes de RF08 (15/12/2026)](docs/decisions/2026-12-15-rf09-priority.md): Studio Mode + biblioteca implementados como Feature Complete com **122 testes unitários**, E2E real `soundstage.rf09.mjs` **8/8** e regressão mínima do Live **17/17**; identificadores RF08 (Soundscapes & Automation) e RF09 (Studio Mode) preservados; RuleSpec inalterada e Q-05/Q-07/Q-08/Q-10/Q-11 abertas.
- [Decisões de produto do recorte SFX (15/12/2026)](docs/decisions/2026-12-15-sfx-decisions.md): interrupção coletiva por botão, imagem por upload/caminho/URL, criação/renomeação/exclusão de grupos e botões sem grupo ao excluir. Nenhuma alteração de R/P/Q na RuleSpec. D-SFX-01 a D-SFX-04 confirmadas e preservadas no checkpoint RF06.
