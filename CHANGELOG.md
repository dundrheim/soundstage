# Histórico documental

## 14/12/2026 · Planejamento inicial

- Recebidos e preservados SS-HO-20261214-001 e SS-FUNC-001 revisão 0.5.
- Propostos arquitetura, modelo lógico, interface, quatro ADRs e análise de viabilidade v14.
- Planejados E0–E5 e testes para os 20 critérios. Ajustados pré-requisitos de escrita, protocolo de autoridade e testes de concorrência após revisão independente.
- Preparados orientações, índice e retorno SS-HO-20261214-002 para revisão do Studio.

## 14/12/2026 · Implementação modular (branch: soundstage-nemotron)

- Criada estrutura modular completa em `src/` seguindo arquitetura proposta:
  - `world/` — Store, Library, ImportManager (catálogo por mundo, indexação, importação)
  - `session/` — Policy, Transport, Coordinator (permissões, sincronização, coordenação única)
  - `audio/` — Engine, Mixer, SFX, Ambience, Music (motor de áudio, mixers, gerenciadores por canal)
  - `director/` — Director, Automation (Soundscape Director, motor de automações)
  - `foundry/` — Native, Events (integração nativa, observadores de eventos)
  - `ui/` — Console, Studio, Live, Mini, PlayerMixer (ApplicationV2 components)
- Adicionado `module.json` com manifesto v14, ES modules, styles, languages, socket
- Adicionado `styles/soundstage.css` com tema escuro profissional (variáveis CSS, layout responsivo)
- Adicionado `templates/console.hbs` template Handlebars para Director Console
- Adicionado `lang/pt-BR.json` localização português
- Adicionado `src/types.mjs` definições JSDoc para documentação de tipos
- Adicionado `src/settings.mjs` registro de ClientSettings (world, user, client scopes)
- Branch `soundstage-nemotron` criada para desenvolvimento

Sem release. Implementação base pronta para provas E0.

## 14/12/2026 · Correções críticas e implementações funcionais (branch: soundstage-premium)

### ConsoleUI (src/ui/console.mjs, templates/console.hbs)
- Implementado `_prepareContext()` com contexto completo: mixerChannels, monitors, soundscapes, gmMixerState
- Implementado `_onRender()` com `_bindEventListeners()` para todos os botões e controles
- Adicionados helpers Handlebars: `eq`, `multiply`, `round`, `concat`
- Abas funcionais: SFX, Ambience, Music com painéis correspondentes
- Controles de mixer mestre: faders por canal (master, sfx, ambience, music) com mute individual
- Controles de transporte música: play, pause, stop, next, previous, seek, shuffle, repeat
- Botões de emergência: STOP ALL, mute global
- Seletor de soundscape, indicadores de status (suspended, musicOverride, native mode)
- Persistência de layout (posição, dimensões, aba ativa) em userLayout setting

### AmbienceManager (src/audio/ambience.mjs)
- Implementado fade real via `AudioHelper.fade()` / `sound.fade()` em `setLayerGain()`
- Crossfade em transições de mix (`applyMix()`): fadeOut layers removidos, fadeIn layers novos, fade layers compartilhados
- Stop com fade opcional

### MusicManager (src/audio/music.mjs)
- Validação de `occurrenceId` no evento `ended` para evitar triggers duplicados de vozes antigas
- Método `syncState()` para sincronização cross-client (playlist, entryIndex, position, shuffle, repeat, override)
- Método `broadcastPosition()` para envio de posição via SessionTransport
- Checkpoint/restore para interrupção por combate

### SessionCoordinator (src/session/coordinator.mjs)
- Implementado `_applyCommand()` completo para todos os tipos: soundscape, mixer, music, ambience, stopAll
- Deep merge de session state (não shallow replace)
- Persistência de sessionState em ClientSettings (world scope)

### NativeIntegration & SceneControl (src/foundry/native.mjs, src/main.mjs, module.json)
- Registrado hook `getSceneControlButtons` no module.json
- Implementado `Soundstage.registerSceneControls()` com botão na Scene Controls (GM only)
- Layer "soundstage" com ferramenta "Open Console"

### Settings (src/settings.mjs)
- Registro completo: catalog, permissionPolicy (world), userLayout, userFavorites (user), personalMix, consoleState (client), audioMasterGain, enableNativeFallback (world)

### Localização (lang/pt-BR.json)
- Strings para todas as settings e console

Sem release. Implementação funcional para provas E0–E2.

## 15/12/2026 · Retomada oficial e correções para E0 (branch: soundstage-premium)

- Preservada a implementação herdada no checkpoint `ab9e3f6` como **preliminar não validada**.
- `module.json`: manifesto no formato v14 (`id`, `authors`, `compatibility`); removidas chaves legadas/inexistentes (`init`, `ready`, `hooks`, `dependencies`, `scripts`, `packManifest`).
- `src/settings.mjs`: tipos de ClientSettings em `foundry.data.fields.*`.
- `src/main.mjs`: hooks `init`/`ready`/`getSceneControlButtons` registrados em código; tool `soundstageOpen` adicionado a `controls.tokens.tools` (Record, não array).
- `src/ui/console.mjs` + `templates/console.hbs`: `HandlebarsApplicationMixin(ApplicationV2)`, `PARTS.root`, `actions`, inputs manuais; removidos imports inválidos, helpers/expressões Handlebars inválidos e métodos duplicados.
- `src/audio/engine.mjs`: `game.audio.create({singleton:false})`, `load`→`play({volume,offset,fade})`, seek por stop+offset, evento `end`, ganho composto por resolver.
- `src/audio/mixer.mjs`: composição real GM×local por canal, mute sem parar transporte, prévia fora do mix.
- `src/audio/sfx.mjs`, `ambience.mjs`, `music.mjs`: canais, evento `end`, geração, override manual não bloqueando play, posição lida antes da pausa, seek via engine.
- `src/session/policy.mjs`: política no setting `permissionPolicy`; GM autorizado por padrão (proposta P/Q-07); `verifySender` apenas filtro de participante (autoria não comprovada).
- `src/session/coordinator.mjs`: `commandId`/`authorId`, permissão sobre o autor, `setMixerState`, guards de estado, awaits.
- `src/world/import.mjs`: `FilePicker.implementation.upload("data", path, file)`; `src/world/store.mjs`: validação de `worldId`, remoção de import inválido.
- `tests/`: 43 testes Node (`node --test tests/*.test.mjs`), todos passando; roteiro `tests/runtime.md`.
- `docs/evidence/E0.md`: evidências F0–F5; runtime autenticado bloqueado por credenciais. Nenhum AC validado em runtime.
- Retorno `SS-HO-20261215-003`; `SS-HO-20261214-002` movido para `docs/history/SS-HO-20261214-002/`.

Sem release.

## 15/12/2026 · Runtime Feedback 01 — renderização do console e fluxo mínimo de SFX (branch: soundstage-premium)

- Registrada em `docs/evidence/E0.md` a evidência `SS-RT-01` (relato/captura da usuária): módulo ativado e janela aberta no Foundry 14.371; não comprova áudio.
- Corrigido `lang/pt-BR.json`: chaves planas com pontos não resolviam via `getProperty` (título `SOUNDSTAGE.ConsoleTitle`, rótulos de abas e nomes de settings); JSON reescrito com objetos aninhados.
- `styles/soundstage.css`: regras mínimas para `.ss-tab-bar`, `.ss-tab-btn`, `.ss-tab-panels`, `.ss-tab-panel`, `.ss-title`, `.ss-header-right`, `.ss-btn*`, `.ss-footer`, lista da biblioteca e itens SFX (sem redesign).
- `src/ui/console.mjs` + `templates/console.hbs`: biblioteca com busca e lista de assets; importação por `input file` (GM); botão "+ SFX"; grade SFX com disparar/parar e estado "Tocando"; ações `sfxTrigger`/`sfxStop`/`sfxAdd`.
- `src/world/import.mjs`: `addAssetToSoundboard` cria/reutiliza soundboard `default` e botão para o asset, persiste e reindexa.
- `src/audio/sfx.mjs`: `onChange` para refresh da UI; impulso com `senderId` (remetente ignora o próprio eco); `src/main.mjs` assina impulsos e atualiza o console.
- Testes: `i18n.test.mjs`, `template.test.mjs` (Handlebars do Foundry), `sfx.test.mjs`, casos novos em `console.test.mjs`/`import.test.mjs` — **53 testes, 53 pass**.
- `tests/runtime.md`: roteiro do fluxo mínimo RF01 para reteste.

Sem release.

## 15/12/2026 · RF02 — E2E Playwright e refinamento visual da Director Console (branch: soundstage-premium)

- Evidência RF02 em `docs/evidence/E0.md` com screenshots antes/rodada1/depois (1440×900 e 720×520) e resultado E2E 14/14.
- i18n: `lang/en.json` + manifesto declara `en` e `pt-BR`; fallback no `ready()` preenche chaves ausentes do idioma ativo (servidor mantinha manifesto antigo em memória).
- Template: `.soundstage-console` como filho único do root (o mixin descarta o elemento root); removidos botões duplicados de minimizar/fechar; `title` nas abas; hints em Ambience/Music.
- CSS: reset de padding/tipografia do `window-content`; abas flexíveis com ellipsis; biblioteca 220px; monitores 200px; mixer compacto com sliders horizontais e thumbs coloridos; Stop All compacto; tiles SFX quadrados (`height: auto` contra o `button { height }` global do Foundry); sem `slider-vertical`.
- Runtime: hook `updateSetting` corrigido (documento `Setting`); `ImportManager` cria diretório com `FilePicker.createDirectory` antes do upload; `SessionCoordinator` notifica assinantes locais no broadcast (mute/volume/Stop All refletem localmente).
- Testes: 56 unitários Node; E2E reutilizável `tests/e2e/soundstage.e2e.mjs` (Playwright real, 14 etapas) com screenshots.
- Documentação: `tests/runtime.md` (execução E2E), `README.md`, `PROJECT_CONTEXT.md`.

Sem release.

## 15/12/2026 · RF03 — implementação visual da Director Console (branch: soundstage-premium)

- `styles/soundstage.css` reescrito como Design System próprio (`--ss-*`) isolado do tema do Foundry (`:where()` reset, container queries `ss`), com composição brandbar/Director/workspace/monitores/Master Mixer/status fiel ao HTML de referência; faders verticais acima de 1050px, sliders horizontais compactos abaixo; biblioteca abrível/recolhível (faixa compacta em ≤780px); monitores recolhíveis; estados vazios compactos.
- `templates/console.hbs` reestruturado: abas em 3 colunas com acento por canal, workhead, tiles com glifo/estado/contagem, biblioteca no rodapé do workspace, monitores com estado informativo, mixer com 4 canais e mute em ícone, tools (Monitors/Mute/Edit/Stop All) e linha de status. Sem controles fictícios de Studio/Ambience/Music.
- `src/ui/console.mjs`: preferências visuais persistidas em `userLayout` (biblioteca recolhível — padrão recolhida e autoaberta quando vazia; monitores recolhíveis; colunas 2–5 e tamanho de tile no Editar GM), monitores dinâmicos por aba (SFX ativos, Ambience, Music), formato de vozes ativas, atualização imediata de valor/preenchimento do fader; actions novas `libraryToggle`, `monitorsToggle`, `globalMute`.
- `lang/en.json` + `lang/pt-BR.json`: chaves simétricas novas para subtítulo, modos, cabeçalhos, grade, monitores, biblioteca, status e vozes ativas.
- Evidências RF03 em `docs/evidence/E0.md` com screenshots `docs/evidence/screenshots/rf03-*.png` (vazio, conteúdo, tocando, biblioteca aberta, monitores recolhidos, 720×520, expandido 1100×700) e registro das diferenças frente aos mockups.
- Testes: `node --test tests/*.test.mjs` → **56/56**; E2E `tests/e2e/soundstage.e2e.mjs` → **14/14, exit 0, 0 erros** (helper `ensureLibraryOpen` para a biblioteca recolhida); novo `tests/e2e/soundstage.visual.mjs` → `ok=true` com métricas de abas, Stop All, tile visível e overflow; verificação interativa via Playwright MCP (build 371).

Sem release.

## 15/12/2026 · RF04 — fluidez dos sliders de volume (branch: soundstage-premium)

- Causa identificada: cada evento `input` dos ranges do Master Mixer chamava `setMixerState` → broadcast de portrait → `ConsoleUI.render()` completo, substituindo o DOM e derrubando foco/arraste; também gerava um comando/broadcast e re-render por frame, embora nenhum setting fosse gravado.
- `src/ui/console.mjs`: throttle de 40 ms com envio imediato (leading) e flush final em `change`; atualização imediata de valor/percentual/`--ss-fill` no DOM; foco garantido no controle durante o arraste; overlay local por canal para não saltar com portrait em voo; `render()` adiado enquanto há arraste ativo e reaplicado depois; `_onPortraitUpdate` atualiza apenas o mixer via `_syncMixerDom` (valores, percentuais, mute/ícone, mute global) e só re-renderiza quando a assinatura estrutural muda; falha de comando reverte overlay/DOM para o estado da sessão.
- `tests/console.test.mjs`: teste de portrait apenas de mixer sem re-render e de render adiado durante arraste (57 testes Node no total).
- `tests/e2e/soundstage.e2e.mjs`: 3 novas etapas — arraste horizontal do fader Master em 900×600, burst de 31 inputs com throttling (2 comandos/broadcasts para 31 inputs) e arraste vertical do fader SFX em 1100×700 — validando foco, nó DOM preservado, continuidade, percentual/preenchimento em tempo real, 0 re-renders, 0 escritas de settings, sincronização final em `sessionState`, `PlayerMixer` e último broadcast (17/17 etapas, `exit=0`, 0 erros).
- Evidência RF04 registrada em `docs/evidence/E0.md`; `tests/runtime.md` e `PROJECT_CONTEXT.md` atualizados. Sem alteração visual (CSS/template preservados) e sem mudança no motor de áudio.

Sem release.

## 15/12/2026 · RF04 — Multiplayer Foundation (branch: soundstage-premium)

- Transporte: em 14.371 o servidor anexa o id autenticado do socket como segundo argumento de eventos `module.*` (`handleCustomSocket`). `SessionTransport` passou a repassar esse `senderId` atestado e o coordenador usa apenas ele como autor; antes `payload.userId` era forjável. Respostas só são aceitas do coordenador esperado; `commandId` é preservado para deduplicação em retentativa.
- Coordenador: validação de autoria forjada (`Author mismatch`), fila serializada de comandos e deduplicação concorrente, broadcast único por comando (sem broadcasts aninhados durante `_applyCommand`), eleição do coordenador em `userConnected`/`updateUser` com `mandateRevision`, portrait só do coordenador atestado, sincronização de retrato em `ready`/troca de mandato/evento `connect`, sanitização de mixer, `stopEpoch` em Stop All e validação de permissão/dedup de impulses.
- SFX/motor: gatilho sem permissão rejeitado (sem fallback local), prévia só do GM, impulse resolve asset pelo catálogo local e valida `stopEpoch`/permissão do remetente; invalidação de geração centralizada na transição de `stopEpoch` (`main.mjs`), garantindo parada de vozes coletivas nos clientes remotos.
- Console: render serializado com re-render quando a assinatura estrutural muda durante um render em voo; corrigiu corrida em Stop All em que o botão **Release Suspension** não aparecia.
- E2E multicliente reutilizável `tests/e2e/soundstage.multiplayer.mjs` (GM + jogador em contextos Playwright independentes): **17/17, exit 0**, cobrindo reprodução simultânea/sobreposta, volume, mute, Stop All, permissões/falsificação, duplicatas/rajada, reload/reconexão e fluidez dos sliders. Unitários **66/66**; E2E single-client **17/17**; visual **ok=true (7 shots)**.
- Evidência RF04 em `docs/evidence/E0.md` (Runtime Feedback 05), nota no ADR 02, `tests/runtime.md` e `PROJECT_CONTEXT.md`. Audibilidade não comprovada; Q-07/Q-11 permanecem abertas.

Sem release.

## 15/12/2026 · RF05 — SFX Soundboard Complete (branch: soundstage-premium)

- **Editor de botões/Inspector:** personalização de nome, ícone (lista `fa-*`), imagem (caminho/URL), cor `#rrggbb`, grupo e tags; `ImportManager.updateButton`/`updateAsset` com validação e persistência no catálogo; `sfxFavorites` (setting user) e favoritos de asset em `userFavorites`.
- **Organização:** grupos no soundboard (criação/atribuição/filtro), busca de botões, filtro de favoritos, busca/tag/filtro na biblioteca e exibição de tags.
- **Reordenação:** Drag & Drop HTML5 com marcador de destino + mover antes/depois por teclado no Inspector; `reorderButtons` valida o conjunto exato de IDs.
- **Live Mode:** edição estrutural somente com GM + Edit desbloqueado; modo bloqueado sem Inspector/draggable/ações; estado de desbloqueio não é persistido.
- **Prévia GM exclusiva (R-09):** `previewAsset`/`previewButton` privadas, uma voz de prévia por vez, sem impulse/estado coletivo; players negados; prévia não marca tile como tocando.
- **Gestão sem apagar arquivos:** `removeButton` lógico preserva asset; `removeAsset` bloqueia com referências (`Asset in use`) e só remove a entrada lógica; nenhum arquivo físico é excluído.
- **Multicliente SFX:** parada por botão agora é coletiva (`sfxStop` com `stopEpoch`/permissão/remetente atestado); edições de catálogo propagam ao player via `updateSetting` (corrigido caso em que `changes.value` chegou como string no 14.371, preferindo o objeto do documento `Setting`/`game.settings.get`).
- **Feedback de sobreposição:** tile exibe `Playing · N×` e `data-instances`.
- **Testes:** unitários **82/82**; novo E2E multicliente GM+jogador `tests/e2e/soundstage.rf05.mjs` **13/13, exit 0**; regressões `soundstage.e2e.mjs` **17/17**, `soundstage.multiplayer.mjs` **17/17**, `soundstage.visual.mjs` **ok=true (7 shots)**. Screenshots RF05 em `docs/evidence/screenshots/` (`rf05-operation-900x600.png`, `rf05-edit-inspector-900x600.png`, `rf05-edit-720x520.png`); screenshots rf02/rf03 preservados.
- **Evidência/documentação:** `docs/evidence/E0.md` (Runtime Feedback 06), `tests/runtime.md`, `PROJECT_CONTEXT.md`, `README.md`, `REQUIREMENTS_TRACEABILITY.md`. Audibilidade física não comprovada; Q-07/Q-11 permanecem abertas.

Sem release.

## 15/12/2026 · RF06 — Ambience (checkpoint parcial; branch: soundstage-premium)

- Implementação do canal Ambience: camadas com loop contínuo, ganho por camada, fade in/out, preservação de camadas compartilhadas na troca de mix, reconciliação do estado de sessão por cliente, prévia exclusiva do GM, Stop All e tratamento de cargas pendentes em `src/audio/ambience.mjs`, `src/audio/engine.mjs`, `src/director/director.mjs`, `src/session/coordinator.mjs` e `src/main.mjs`.
- Gestão estrutural no catálogo: CRUD lógico de camadas e Ambient Mixes, bloqueio de exclusão referenciada e salvamento explícito do mix em `src/world/import.mjs`.
- UI da aba Ambience: seletor de mix, transição, lista de camadas, ganho, preview, monitores, ações de Edit Mode e textos em `en`/`pt-BR` (`src/ui/console.mjs`, `templates/console.hbs`, `styles/soundstage.css`, `lang/`).
- Testes: **100 testes unitários aprovados** (`node --test tests/*.test.mjs`, execução anterior à suspensão), incluindo `tests/ambience.test.mjs`.
- Validação manual da responsável pelo produto: reprodução e **audibilidade de uma camada de Ambience** confirmadas no Foundry real.
- Pendência de QA: E2E multicliente `tests/e2e/soundstage.rf06.mjs` aprovou as duas primeiras etapas e falhou na terceira (`waitForFunction: Timeout 12000ms exceeded` em `waitLayers`), com causa ainda não determinada; investigação suspensa, sem alteração do motor de áudio e com o teste preservado para o QA final.
- Pendências SFX autorizadas anteriormente (D-SFX-01 a D-SFX-04) confirmadas e preservadas.
- Evidências em `docs/evidence/E0.md` (Runtime Feedback 07) e screenshot `docs/evidence/screenshots/rf06-ambience-900x600.png`.

Sem release.

## 15/12/2026 · RF06 — encerramento incremental (branch: soundstage-premium)

- Investigação prolongada do E2E suspensa; prioridade passa a ser Feature Complete da V1.
- Verificação mínima independente no Foundry 14.371 com GM: ativação pela UI, loop contínuo (mesma voz após 2,6 s para WAV de 2 s), volume 0,35 sem reinício e parada confirmados; catálogo restaurado ao final.
- Segunda e última tentativa diagnóstica do fluxo de mix não indicou defeito funcional; o botão de link exige Edit Mode desbloqueado (gate esperado da UI).
- E2E RF06 permanece preservado como pendência de QA com causa não determinada; RF06 não é declarada integralmente validada.
- Testes unitários preservados; D-SFX-01 a D-SFX-04 confirmadas e preservadas.

Sem release.

## 15/12/2026 · RF07 — Music Complete (branch: soundstage-premium)

- **Catálogo/edição lógica:** CRUD de playlists e faixas, reordenação exata, mover antes/depois e importação nativa exposta na interface; arquivos e assets preservados.
- **Motor/coordenação:** fila temporária prioritária, `playEntry`, shuffle preservando a faixa atual, repeat `none/one/all`, seek, checkpoint, snapshot de transporte, reconciliação idempotente por sessão, override manual apenas musical, propagação de avanços naturais e descarte no Stop All. Paradas explícitas desanexam a ocorrência antes de parar a voz.
- **UI:** aba Music completa (playlists, transporte, seek, busca, faixas, fila, Drag & Drop/teclado no Edit Mode), botão `+ Music` na biblioteca, importação nativa e monitor compacto de música nas outras abas; i18n `en`/`pt-BR` e CSS isolado.
- **Semântica de fila proposta (Q-05 aberta):** fila temporária antes da sequência e consumida uma vez; shuffle afeta somente a playlist; repeat `one` repete a ocorrência; repeat `all` reinicia a playlist após a fila.
- **Testes:** `node --test tests/*.test.mjs` → **110/110** com casos direcionados de fila, repeat/shuffle, transporte, regressão de `end` em parada explícita, CRUD de playlists, Console e template.
- **Verificação mínima real:** Foundry 14.371, GM, playlist de duas faixas; play, pausa/retomada, próxima, shuffle/repeat, fila, seek e exclusão com parada confirmados; catálogo restaurado. Sem regressão E2E completa, sem matriz de screenshots e sem audibilidade física; ACs e Q-05/Q-11 seguem pendentes de QA/decisão.

Sem release.

## 15/12/2026 · RF09 — Studio Mode + biblioteca (branch: soundstage-premium)

- **Prioridade:** decisão da responsável pelo produto (Pam) de implementar RF09 Studio Mode antes de RF08 Soundscapes & Automation, preservando os identificadores das entregas (`docs/decisions/2026-12-15-rf09-priority.md`). RuleSpec `SS-FUNC-001 rev. 0.5` inalterada (R/P/Q preservados).
- **Studio Mode:** modo de trabalho `Studio/Live` na mesma janela e instância (`ConsoleUI`), alternando template (`templates/studio.hbs` ↔ `templates/console.hbs`) por `_configureRenderParts`; mesmo catálogo, estado de sessão e managers de áudio. Alternar modo não envia comandos nem cria/para/pausa vozes (verificado em E2E real). Composição: árvore de pastas à esquerda, biblioteca + editores reutilizados de SFX/Ambience/Music no centro e Inspector à direita. Em Studio, o GM edita estruturalmente sem o desbloqueio do Live; o Live preserva o gate explícito de edição.
- **Reutilização de editores:** `templates/console.hbs` foi parcializado em `templates/partials/` (`brandbar`, `director`, `sfx-panel`, `sfx-inspector`, `ambience-panel`, `music-panel`), compartilhados entre Live e Studio; nenhuma segunda implementação dos editores foi criada. Sem controles fictícios de Soundscapes/automações (RF08 permanece futura).
- **Biblioteca (R-05 a R-09):** `Library.getAssets` com filtro por pasta/categoria e árvore de pastas cycle-safe; `ImportManager` com CRUD/movimentação lógica de pastas (`createFolder`/`renameFolder`/`moveFolder` com bloqueio de ciclos), `moveAsset`, edição de pasta/categorias em `updateAsset`; importação recursiva (`relativePath`/`webkitRelativePath`) espelhando subpastas lógicas e físicas; upload múltiplo com upload por item; deduplicação por locator (sem duplicar arquivo físico) para arquivos, URL e playlist nativa; importação de URL direta autorizada com falha por item; importação independente de playlist nativa preservando o documento nativo; feedback individual de sucesso/falha; busca global entre canais; tags/filtros/favoritos; prévia exclusiva do GM; referências exibidas no Inspector e exclusão bloqueada enquanto houver vínculo (remoção lógica nunca apaga arquivo).
- **UI/Design System:** CSS isolado (`--ss-*`) acrescentado para `.soundstage-studio` (3 colunas, árvore, biblioteca/DnD, resultados de importação, Inspector); i18n simétrico `en`/`pt-BR`; screenshot `docs/evidence/screenshots/rf09-studio-1280x800.png`.
- **Testes:** `node --test tests/*.test.mjs` → **122/122** (novos `tests/studio.test.mjs`, casos de pastas/categorias/importação recursiva/deduplicação em `library`/`import` e template `studio.hbs`). E2E real `tests/e2e/soundstage.rf09.mjs` → **8/8, exit 0, 0 erros** (alternância Studio/Live sem interromper voz coletiva, pastas criar/aninhar/renomear/mover, upload múltiplo, pasta recursiva `webkitdirectory`, Drag & Drop de arquivo, URL, playlist nativa independente, edição de asset, prévia GM isolada, +SFX/+Amb/mix/playlist pela biblioteca, referências/bloqueio de exclusão, remoção de botão preservando asset, screenshot). Regressão mínima do Live (`tests/e2e/soundstage.e2e.mjs`) → **17/17, exit 0, 0 erros**. Catálogo e layout do mundo dev restaurados; playlist nativa temporária removida.
- **Pendências de QA:** regressão E2E ampla/multicliente, audibilidade física, responsividade/acabamento fino do painel de pastas em larguras estreitas (Q-10), empilhamento de caminhos `webkitdirectory` com múltiplos níveis, política de arquivos físicos órfãos (Q-08). RF08 (Soundscapes & automações) e mini-player não avançados.

Sem release.

## 16/12/2026 · RF10 · Simplification & Stability

- Console única com controles de canal, coleção temporária e edição contextual de SFX. Retirados Studio/Live, desbloqueio visual, monitores e execução automática de Soundscapes. Dados v1 preservados.
- Music reconhece a duração após a carga. Play manual autorizado funciona depois de Stop All sem liberar automações. Importações diretas verificam GM.
- [Decisões da 0.6 candidata](RULESPEC-0.6.md) e [evidência incremental](DESIGN_HANDOFF.md). RF08 continua adiado.

## 0.2.0 · 17/12/2026 · Reboot em desenvolvimento

- Biblioteca com destino por canal, referência pelo seletor do Foundry e importação em lote com vínculos. A playlist única aparece ao reabrir.
- Filtros consideram os vínculos existentes. Menu contextual de camadas, verificação da carga e reprodução, bloqueio de gravação sobre catálogo incompatível e validação de respostas do coordenador.
- Schema v1 preservado. Validação no Foundry pendente. Consulte o [levantamento](docs/audit/REBOOT.md) para o estado anterior.

- Corrigida a colisão entre a classe dos painéis de SFX, Ambience e Music e o SlimSelect do Dice So Nice. O teste visual agora rejeita botões com área zero ou invisíveis.

- Music ganhou player fixo, busca, fila sob demanda, menus contextuais, importação por clique ou arraste e seleção de playlist por usuário. O mixer horizontal inclui divisórias discretas.
- Music atualiza a lista após criar com Enter e ao concluir a inicialização. Excluir salva a seleção restante e limpa a busca. Criação e exclusão só alteram o catálogo local após a gravação.
- SFX usa seções recolhíveis, grade configurável e menus contextuais. Arrastar move efeitos e grupos. A duplicação compartilha o arquivo, com volume independente por botão.
- Ambience recebeu volumes individuais, menus de camada e mix, importação por pasta, fade e ações coletivas independentes. Composição e ordem ficam na sessão até salvar explicitamente.
- O botão + de Ambience abre o diálogo nativo do Foundry e cria um mix vazio. Salvar como novo mix preserva as camadas da sessão.
