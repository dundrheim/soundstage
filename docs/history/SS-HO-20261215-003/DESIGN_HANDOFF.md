# DESIGN_HANDOFF — Soundstage · retorno SS-HO-20261215-003

| Identificação | Valor |
|---|---|
| ID da troca | SS-HO-20261215-003 |
| Direção | desenvolvimento → Game Design Studio |
| Data | 15/12/2026 — America/Sao_Paulo |
| Troca relacionada | Retorno [SS-HO-20261214-002](docs/history/SS-HO-20261214-002/DESIGN_HANDOFF.md), ligado à ida [SS-HO-20261214-001](docs/history/SS-HO-20261214-001/DESIGN_HANDOFF.md) |
| Base | `soundstage-premium`, checkpoint `ab9e3f6` + correções `892c0c6` (código/testes) e este commit documental |
| Regras | [SS-FUNC-001 rev. 0.5](RULESPEC.md) inalterada, Design em **Review**; R/P/Q preservados |
| Estado | E0 executado apenas em parte (estático + testes Node); runtime autenticado bloqueado |

## Retorno

Relatado apenas o que mudou desde a ida 002. Não há aprovação criativa nova nem mudança de requisito.

### Implementado (preliminar, não validado em runtime)

- **Checkpoint preservado:** `ab9e3f6` registra a implementação herdada como preliminar não validada (27 `.mjs`, `module.json`, `lang`, `templates`, `styles`, auditoria), sem credenciais/dados privados.
- **Correções técnicas para E0:** manifesto v14 (`id`, `compatibility`), settings em DataField, hooks `init`/`ready`/`getSceneControlButtons` registrados em código, Console UI em `HandlebarsApplicationMixin(ApplicationV2)` com `PARTS`/`actions`, `AudioEngine` sobre `game.audio.create`/`Sound` v14, `PlayerMixer` compondo ganhos GM×locais, `PermissionManager` lendo o setting `permissionPolicy` com GM autorizado por padrão (proposta P/Q-07), `SessionCoordinator` usando autor/`commandId`/`setMixerState`, `ImportManager` com assinatura real de upload, `SoundscapeDirector`/`MusicManager` sem overrides que bloqueiem play manual.
- **Testes:** `tests/*.test.mjs` com fakes (`node --test`), 43 testes passando; roteiro manual em [tests/runtime.md](tests/runtime.md).
- **Evidências:** [docs/evidence/E0.md](docs/evidence/E0.md).

### Verificado

- Estático no core 14.371: API de `Sound`/`AudioHelper`, `getSceneControlButtons` (Record), `ClientSettings.register` (DataField), `FilePicker.upload`, `ApplicationV2` actions.
- Runtime observado: build **14.371 Build 371** em `localhost:30000`; mundo ativo `echoes-test`; sistema Echoes 3.1.2; tentativa de login `TestBotGM` sem senha **negada**.
- Testes Node: 43/43. Validação de sintaxe/JSON: OK. `git diff --check`: limpo.

### Não testado

- Nenhum AC-01–AC-20 executado. F1–F5 sem observação de runtime: janela/pop-out, áudio audível, marker 83 s, latência, multicliente, escrita world real, upload real, eventos de cena/combate.

### Bloqueado

- **F0–F5 em runtime:** acesso autenticado ao mundo de desenvolvimento (senha GM/jogador não disponível ao agente; mesmo bloqueio já registrado em `foundry-dev/TASK_PROGRESS.md`). O módulo não foi carregado dentro do mundo; `game.ready` não observado.
- **R-26/R-27:** permanecem bloqueados para adoção até prova de autoria no transporte (F3) e decisão Q-07/Q-11.

### Descobertas (estáticas, não gravadas no FoundryDEV)

- `getSceneControlButtons` recebe `Record` (core 148408), não array; o padrão herdado quebraria a barra.
- `Sound` não tem `seek`/`set currentTime`/`destroy`; `volume` é ignorado antes do `gainNode`; `currentTime` só existe tocando; evento natural é `end`. Seek exige stop+offset (impacta R-17/Q-11).
- `AudioHelper#create` é de instância (`game.audio.create`), sem global `AudioHelper`.
- `ClientSettings.register` exige DataField/DataModel/função; `minimumCoreVersion`/`compatibleCoreVersion` migram para `compatibility.*`.
- Propostas de nota para `~/foundry-dev` listadas em `docs/evidence/E0.md` (escrita não autorizada nesta sessão).

### Registros

- [CHANGELOG.md](CHANGELOG.md), [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md), [README.md](README.md), [RULES_INDEX.md](RULES_INDEX.md) atualizados. `RULES_INDEX`/matriz permanecem **Design Review, Implementação Pending, Validação Pending**.
- Nenhum RulesLog/BalanceLog/Playtest aplicável (módulo utilitário).

### Proposto

- Manter E0 como gate: obter acesso GM de desenvolvimento e rodar `tests/runtime.md`, preenchendo status em `docs/evidence/E0.md`.
- Confirmar ID de manifesto `soundstage` (R-01).
- A política GM-por-padrão é proposta de engenharia até Q-07.

### Requer decisão criativa (somente o que afeta o próximo passo)

- **Q-07** — matriz de permissões e padrão seguro (bloqueia F3/T2 e a validação de R-26).
- **Q-11** — tolerâncias de sincronia/seek/polifonia (sem elas F2/F3 só registram distribuição observada).
- **Q-08** — origens, formatos e limites de arquivo (bloqueia F4/T8).
- **Q-09** — catálogo mínimo de eventos universais (bloqueia F5/D2).
- **Q-12** — comportamento para configuração ausente (bloqueia aplicação de Soundscape sem vínculo).
- Demais Q (01–06, Q-10) permanecem abertas sem bloquear a prova técnica imediata.

### Próximo passo

Autorizar/fornecer login GM de desenvolvimento (ou mundo descartável dedicado) para executar F1–F5 e só então reavaliar os ACs. Sem isso, o estado real é: fundação corrigida e testada isoladamente; **nada validado no Foundry**.
