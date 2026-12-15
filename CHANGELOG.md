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
