# Visibilidade dos canais · 17/12/2026

Foundry 14.371, echoes-test, GM, Chromium, console 900 × 600, Dice So Nice ativo. Branch soundstage-qol, base 863aca6 com alterações locais. O servidor ainda informava 0.1.0 e carregou os arquivos locais atualizados.

## Rastreamento

1. O mesmo MP3 real de 384.768 bytes foi enviado como SS-Rastreio-mxs0ft4o.mp3. O endereço salvo respondeu HTTP 200 com o mesmo tamanho.
2. O arraste por File e DataTransfer registrou o arquivo em SFX e reutilizou a referência para Ambience e Music. Os três retornaram registered.
3. O catálogo recebeu um único asset para esse nome.
4. Foram criados botão, camada e entrada de playlist.
5. As três categorias estavam associadas ao mesmo asset.
6. O botão pertencia ao soundboard atual, a camada à lista global sem exigir mix e a faixa à ordem da playlist Ação, anteriormente vazia.
7. As revisões 113, 114 e 115 foram observadas em game.settings e no WorldStore.
8. Os IDs das três referências estavam no estado local.
9. O contexto preparado continha os IDs em sfxButtons, ambientLayers e musicEntries.
10. Os filtros e a seleção deixaram os três itens passar.
11. Os controles correspondentes existiam no DOM.
12. O contêiner .ss-content recebia opacity 0 e transform scaleY(0) da folha modules/dice-so-nice/css/slimselect.css, confirmada pelo protocolo de depuração do Chromium. Os três controles tinham altura zero e falhavam no teste de ponteiro. Retirar a classe apenas no navegador restituiu 22 px ao controle Music.

## Correção e contraprova

Renomeada a classe para .soundstage-channel-items nos três parciais e na folha do módulo. Após recarregar, os mesmos IDs ficaram clicáveis com alturas de 84, 24 e 22 px. Os cliques iniciaram Sound.playing e o tempo avançou. A saída física não foi ouvida.

Repetição com o mesmo conteúdo sob o nome SS-Validacao-mxs0ft4o.mp3 por Input.dispatchDragEvent do Chromium com arquivo local. Revisões 116–118, três registros bem-sucedidos e controles visíveis na aba após o drop, sem recarga ou criação manual de coleção. A playlist já existia. As duas amostras foram mantidas no mundo de desenvolvimento.

| Canal | Após o primeiro drop, antes da correção | Mesmo item após recarga e clique | Novo drop após a correção |
|---|---|---|---|
| sfx | ![drop sfx](drop-sfx.png) | ![after sfx](after-sfx.png) | ![immediate sfx](immediate-sfx.png) |
| ambience | ![drop ambience](drop-ambience.png) | ![after ambience](after-ambience.png) | ![immediate ambience](immediate-ambience.png) |
| music | ![drop music](drop-music.png) | ![after music](after-music.png) | ![immediate music](immediate-music.png) |
