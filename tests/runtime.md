## Complemento de Ambience e Music · 16/12/2026

Base local `863aca6` com alterações na branch `soundstage-qol`. Ensaio dirigido no Chromium com Playwright, GM no mundo de desenvolvimento `echoes-test`, Foundry 14.371 e Echoes 3.1.2.

- Criar uma playlist e soltar dois WAV em Music e um em Ambience. Usar File e DataTransfer no navegador com WAV sintéticos já cadastrados. Conferido o acréscimo de duas faixas e uma camada, sem duplicar os arquivos. Esse percurso reutilizou os arquivos existentes e não mediu o envio de um arquivo novo pelo sistema operacional.
- Abrir Adicionar áudio e arrastar uma linha da coleção para cada aba. Confirmados mais uma camada e uma faixa. Reordenar a última faixa para o início e filtrar a lista durante a digitação. Ordem, resultado único, busca sem resultado e limpeza conferidos.
- Ajustar uma camada para 42%, enfileirar uma faixa e acionar Play. O motor indicou as duas vozes tocando. A posição mudou para 0:03 ao mover o controle. [Music em 900 × 600](../docs/evidence/screenshots/qol-music-900x600.png). Catálogo restaurado e comparado com o inicial. Sem escuta humana.
- Conferir a janela de 720 × 520 com o texto em português e dados simulados apenas na apresentação. Ambos os painéis tiveram 698 px de largura útil sem excesso horizontal. [Ambience com dados de exemplo](../docs/evidence/screenshots/qol-ambience-720x520.png).

# RF10 · Simplification & Stability · SS-FUNC-001 0.6

Em `echoes-test` com GM e jogador de desenvolvimento, conferir `game.ready`, build, módulo ativo e catálogo inicial. Usar arquivos sintéticos e comparar catálogo e layout com o estado inicial após restaurar. Não apagar arquivos. Os ensaios de upload deixam mídia sintética no diretório de teste.

1. Abrir a janela. Conferir três abas, ausência de monitores/modos/Director e acesso permanente ao mixer e à parada.
2. GM abre Adicionar áudio. Verificar pasta, upload, URL, prévia e edição pelo nome. Criar playlist e adicionar faixa com + Music. Conferir o locator persistido, HTTP, duração de Sound, transporte e relógio. Testar Play após Stop All sem reativar automações. Comparar com playlist nativa temporária. A suíte adaptada de coleção é `node tests/e2e/soundstage.rf09.mjs`.
3. Clicar com o botão direito em SFX, renomear, trocar ícone e salvar. Disparar durante dois loops de Ambience. Comparar IDs de voz antes e depois de trocar abas. Variar o fader, conferir valor remoto e ausência de interrupções. Stop All deve deixar ambos os clientes sem vozes.
4. Negar exclusão direta pelo jogador. Excluir o botão como GM, verificar recurso e arquivo. Recolher erros, captura da janela e resultados. Registrar escuta humana separadamente.

RF10 substitui nas suítes as expectativas de Studio/Live, desbloqueio, monitores e liberação automática pelos controles diretos, autorização GM, abertura sob demanda e continuidade de áudio. Os identificadores RF05/06/09 indicam origem da cobertura. Consultar [retorno atual](../DESIGN_HANDOFF.md) para execuções efetivas.

## Roteiros históricos até RF09

# Roteiro de runtime — E0 (F1–F5)

**Estado:** pendente de execução. Requer login GM em mundo de desenvolvimento autorizado (hoje `echoes-test`, Foundry 14.371).
**Pré-requisitos:** módulo `soundstage` habilitado no mundo (symlink já presente em `Data/modules/soundstage`), perfil de navegador limpo, GM + jogador A + jogador B + segundo GM para alternância.
**Regra:** registrar build, mundo, sistema, módulos ativos, browser, passos, esperado, observado por cliente e console (erros/deprecations). Não usar mundos de campanha.

## Preparação (T0)

1. Confirmar `game.ready === true` no console do browser e registrar `game.release`.
2. Ativar somente `soundstage` (desativar outros módulos para isolar).
3. Abrir `game.modules.get("soundstage")` e verificar: módulo ativo, settings `catalog`, `permissionPolicy`, `userLayout`, `userFavorites`, `personalMix`, `consoleState`, `audioMasterGain`, `enableNativeFallback`.
4. Observar mensagens de console do módulo: `Settings registered`, `Module initialized`, `Ready`, `ConsoleUI initialized`.

## Fluxo mínimo de SFX (RF01 — reteste após Runtime Feedback 01)

1. Abrir a janela: título deve mostrar **Soundstage** (não a chave `SOUNDSTAGE.ConsoleTitle`); abas devem exibir **SFX / Ambience / Music**.
2. Biblioteca (painel esquerdo): clicar em **Importar áudio**, escolher um arquivo curto (ogg/mp3). Esperado: notificação de importação, item na lista.
3. No item importado, clicar em **+ SFX**. Esperado: o botão aparece na grade da aba SFX.
4. Clicar no botão da grade. Esperado: som audível no cliente; estado "Tocando" visível.
5. Clicar no botão **■** do item (ou em STOP ALL). Esperado: som interrompido e estado volta a ocioso.
6. Clicar duas vezes rápido no mesmo botão: esperado sobreposição de duas instâncias; o ■ encerra as instâncias do botão.

Registrar qualquer erro do console do navegador junto ao resultado.

## F1 — Janela e acesso

1. Selecionar ferramenta de tokens; confirmar tool "Abrir Soundstage" (`soundstageOpen`) visível para GM e ausente para jogador.
2. Clicar: espera-se janela `soundstage-console` com abas SFX/Ambience/Music, seletor, mixer, STOP ALL.
3. Minimizar/restaurar; fechar/reabrir. Registrar se áudio em andamento continua (com voz ativa).
4. Verificar `render()` sem erros de template/helpers no console.

## F2 — Áudio

1. Com um asset local (ex.: `sounds/rain.ogg`), disparar SFX duas vezes seguidas e outro distinto: 3 vozes simultâneas, sem cancelamento.
2. Aplicar mix com dois loops e alterar ganho de uma camada sem reiniciar a outra.
3. Música: play/pause/retomar; pausar em ~83 s e comparar `sound.currentTime` antes/depois; testar seek (stop + offset) e fonte sem seek.
4. Verificar `game.audio.locked` antes/depois de gesto; testar autoplay bloqueado.
5. Registrar medidores: memória antes/depois, vozes vivas (`Soundstage.audioEngine.getActiveVoices()`), descarte após fim.

## F3 — Coordenação e permissões

1. GM envia comando coletivo; jogador A autorizado e B sem permissão tentam o mesmo pelo console do módulo (fora da UI: `game.modules.get("soundstage").api` se disponível, ou chamando `Soundstage.sessionCoordinator.submitCommand`).
2. Medir latência entre intenção e início observado em 3 clientes; repetir com duas abas do mesmo GM e troca de GM.
3. Validar transporte: eco, perda, duplicação, revogação no meio do caminho.
4. **Esperado hoje:** `verifySender` aceita somente participantes conhecidos; autoria real **não comprovada** (F3 aberto). Registrar como `UNVERIFIED` até prova.

## F4 — Persistência e importação

1. Importar arquivo via `ImportManager` (`Soundstage.importManager.importFiles([file])`) e conferir `game.settings.get("soundstage","catalog")` no mundo, recarga e reabertura em segundo mundo.
2. Registrar tamanho serializado do catálogo, latência de `game.settings.set`, visibilidade para jogador.
3. Importar playlist nativa; comparar antes/depois documentos nativos e inventário físico.
4. Testar URL direta autorizada (HEAD + reprodução) e falha por item.

## F5 — Contexto e eventos

1. Registrar sequência de hooks por cliente em troca de cena, início/fim/exclusão de combate e visualização de cena sem ativação.
2. Confirmar se `combatStart` ocorre só no iniciador (já esperado) e se eventos confirmados chegam aos demais.

## Teste E2E automatizado (RF02)

Script reutilizável: `tests/e2e/soundstage.e2e.mjs` (Playwright real contra o Foundry de desenvolvimento; não usa mocks de render).

```bash
node tests/e2e/soundstage.e2e.mjs
# opcional: SOUNDSTAGE_URL, SOUNDSTAGE_USER (default TestBotGM), SOUNDSTAGE_PASSWORD (default vazio),
#           SOUNDSTAGE_PLAYWRIGHT (caminho do módulo playwright), SOUNDSTAGE_HEADFUL=1
```

- Gera fixtures WAV sintéticas em `tmpdir` (não versiona mídia) e reutiliza assets `ss-e2e-beep` / `ss-e2e-tone-3s` se já existirem no catálogo do mundo dev.
- Cobre: login dev, abertura pelo botão de cena, título/abas localizados, navegação entre abas, overflow, importação por input file, criação de botão SFX, disparo, sobreposição de duas instâncias, parada por botão, volume, **arraste horizontal do fader Master (foco/nó/render/settings/percentual em tempo real)**, **burst de 31 inputs com throttling e flush final**, **arraste vertical do fader SFX em 1100×700**, mute/unmute (ganho efetivo), Stop All com suspensão/liberação, persistência após reload, fechar/reabrir pelo cabeçalho nativo, redimensionamento 720×520 e screenshots em `docs/evidence/screenshots/`.
- Saída: JSON com `steps`, `errors`, `failure`; código de saída 1 se falhar ou houver erro de console.
- Limite: verifica estado observável do motor/UI, não audibilidade real nem sincronização entre dois clientes.

## Captura visual (RF03)

Script reutilizável de evidências visuais: `tests/e2e/soundstage.visual.mjs` (mesmo ambiente Playwright e mundo dev do E2E).

```bash
node tests/e2e/soundstage.visual.mjs
```

- Normaliza preferências visuais do usuário dev (`userLayout`), esvazia temporariamente o catálogo para capturar o estado vazio e o restaura em `finally`.
- Gera em `docs/evidence/screenshots/`: `rf03-empty-900x600.png`, `rf03-content-900x600.png`, `rf03-content-active-900x600.png`, `rf03-library-open-900x600.png`, `rf03-collapsed-900x600.png`, `rf03-content-720x520.png` e `rf03-content-expanded-1100x700.png`.
- Valida abas dentro da barra sem truncamento, Stop All visível, primeiro tile SFX totalmente visível e ausência de overflow horizontal em 900×600, 720×520 e 1100×700.
- Saída: JSON com `ok`, `shots`, `metrics`, `errors`; `exit=1` se falhar ou houver erro de console.

## Multicliente (RF04)

Script reutilizável: `tests/e2e/soundstage.multiplayer.mjs` (dois contextos Playwright independentes no mundo dev: GM `TestBotGM` + jogador `TestBotPlayer`, senha vazia).

```bash
node tests/e2e/soundstage.multiplayer.mjs
# opcional: SOUNDSTAGE_GM, SOUNDSTAGE_PLAYER, SOUNDSTAGE_PASSWORD, SOUNDSTAGE_URL,
#           SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL=1
```

- Garante um botão SFX de fixture sintética (`ss-rf04-tone-10s`) no catálogo dev; restaura `permissionPolicy`, mixer e suspensão em `finally`.
- Cobre: eleição do coordenador e retrato inicial; volume GM→jogador; fluidez do arraste do fader com propagação do valor final; mute/unmute sem parar voz; SFX simultâneo/sobreposto nos dois clientes com timestamps de broadcast/recebimento; Stop All nos dois clientes + suspensão + rejeição de impulse com `stopEpoch` antigo; negação de gatilho/comando/impulse não autorizados; falsificação de autoria (envelope e payload) rejeitada pelo `senderId` atestado do servidor; concessão granular e revogação; `commandId` duplicado e rajada concorrente; `impulseId` duplicado; reload/reconexão do jogador sem reexecutar SFX antigo; reconexão de socket offline/online; reload do coordenador como nova sessão.
- Saída: JSON com `steps`, `latencySummary`, `errors` (mensagens de desconexão intencional do cenário offline ficam em `expectedOfflineErrors`), `audibility`; `exit=1` em falha ou erro inesperado.
- Limite: mede estado observável do motor/UI e timestamps de página no mesmo host com dois clientes headless competindo por CPU (não é tolerância Q-11). Não comprova audibilidade física; não exercita failover com dois GMs controlados nem Ambience/Music.

## SFX Soundboard completo (RF05)

Script reutilizável: `tests/e2e/soundstage.rf05.mjs` (GM + jogador em contextos Playwright independentes).

```bash
node tests/e2e/soundstage.rf05.mjs
# opcional: SOUNDSTAGE_GM, SOUNDSTAGE_PLAYER, SOUNDSTAGE_PASSWORD, SOUNDSTAGE_URL,
#           SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL=1
```

- Snapshot do catálogo/favoritos/layout em `finally`; usa fixtures sintéticas `ss-rf05-alpha`/`ss-rf05-beta` (10 s) geradas em runtime e restaura o catálogo ao final.
- Cobre: operação bloqueada vs Edit desbloqueado; personalização (nome/ícone/imagem/cor/grupo/tags) com propagação ao catálogo do jogador; prévia GM exclusiva (1 voz local, 0 no player, player negado); favoritos e filtros (botão/asset/tag/busca/grupo); Drag & Drop + reordenação por teclado; parada coletiva por botão; remoção lógica de botão/asset com bloqueio por referência e verificação `HEAD` de que o arquivo físico permanece; persistência após recarga; screenshots `rf05-operation-900x600.png`, `rf05-edit-inspector-900x600.png`, `rf05-edit-720x520.png`.
- Saída: JSON com `steps`, `shots`, `errors`, `persistence`; `exit=1` em falha/erro. Não comprova audibilidade física.

## Studio Mode + biblioteca (RF09)

Script reutilizável: `tests/e2e/soundstage.rf09.mjs` (GM em um contexto Playwright no mundo dev `echoes-test`).

```bash
node tests/e2e/soundstage.rf09.mjs
# opcional: SOUNDSTAGE_GM, SOUNDSTAGE_PASSWORD, SOUNDSTAGE_URL,
#           SOUNDSTAGE_PLAYWRIGHT, SOUNDSTAGE_HEADFUL=1
```

- Snapshots de catálogo e `userLayout` restaurados em `finally`; fixtures WAV e diretório recursivo (`rf09-tree-*/Weather-*/Storm-*`) gerados em `tmpdir`; playlist nativa temporária removida ao final.
- Cobre: alternância para Studio sem submeter comandos nem criar/parar/pausar/reproduzir vozes; árvore de pastas (criar, aninhar, renomear, mover); upload múltiplo para a pasta selecionada; importação recursiva por `webkitdirectory` espelhando subpastas; Drag & Drop de arquivo via `DataTransfer` real; importação por URL direta (mesmo servidor) e falha individual de URL inválida; importação independente de playlist nativa com documento nativo intacto; edição de nome/tags/pasta/canais no Inspector; prévia GM isolada (1 voz `preview`, 0 coletivas); `+ SFX`/`+ Amb`/`+ Music`, criação de mix com vínculo de camada e criação de playlist pela biblioteca; referências exibidas e exclusão bloqueada; remoção de botão pelo Inspector de SFX preservando o asset; alternância Studio→Live→Studio com voz coletiva ativa usando o mesmo objeto de voz e `Sound.playing=true`; gate de edição do Live (`editUnlock`); screenshot `rf09-studio-1280x800.png` sem overflow horizontal.
- Saída: JSON com `steps`, `shots`, `errors`, `failure`, `stepsSummary`; `exit=1` em falha ou erro de página/console.
- Limite: verificação single-client; não comprova sincronização multicliente do Studio nem audibilidade física.

## Registro de resultado

Preencher em `docs/evidence/E0.md` (status `Pending` · `Partial` · `Failed` · `Verified`, com causa). Não carimbar tolerâncias Q-11 sem decisão de produto.
