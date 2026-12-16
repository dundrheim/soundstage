# Soundstage · retorno SS-HO-20261216-005

Desenvolvimento → Studio · 16/12/2026 · America/Sao_Paulo · retorno local à [ida SS-HO-20261215-004](docs/history/SS-HO-20261215-004/DESIGN_HANDOFF.md), identificada localmente. [Retorno 003 preservado](docs/history/SS-HO-20261215-003/DESIGN_HANDOFF.md).

## Design aprovado e limites

Pam autorizou a primeira etapa de Simplification & QoL em 15/12. A [SS-FUNC-001 candidata 0.6](RULESPEC-0.6.md) documenta os deltas sobre a [0.5](RULESPEC.md), o conflito com a prioridade RF09 e as partes adiadas. Design em Review, implementação da revisão em andamento, validação parcial. A aprovação cobre o recorte indicado na ida e a resposta de Pam à Q-02 nesta sessão. Play autorizado retoma só Music após Stop All. Automações continuam suspensas. Nenhum AC integral foi encerrado.

## Git e implementação

Em `/home/crw/Projects/Soundstage/soundstage`, a origem `soundstage-premium` estava limpa em `8632487b82e04b9fff3e94561defcae5a9a33eb0`, sem commits posteriores. Criada somente `soundstage-qol` nessa base. Entrega local, sem push. O último commit documental é identificável por `git log -1 --format=%h -- DESIGN_HANDOFF.md`. Worktree de entrega limpo após o registro.

|Commit|Responsabilidade|
|---|---|
|`710831f`|Ida, revisão candidata, conflitos, plano RF10 e suspensão do roteiro anterior|
|`c6a5329`|Duração decodificada e sinalização de valor desconhecido|
|`5abdf75`|Play manual após Stop All e regressões da Q-02|
|`d130164`|Validar GM antes de acessar fontes de importação|
|`5ea1767`|Suspender observação de eventos, comandos de Soundscape e reaplicação automática|
|`433a218`|Janela única, coleção temporária, edição contextual e testes Node|
|`2960591`|Adaptação dos roteiros Playwright e captura|
|Este retorno|Contexto, histórico, índice e resultados|

### Dependências e operação

- Studio e Live já compartilhavam ConsoleUI, catálogo, editores e motores. Os dois wrappers vazios, segundo template, seleção de modo, Edit Mode, monitores, seus controles e estilos exclusivos saíram. A área antes reservada aos monitores ocupava 27% da grade a 900 px. A aba ativa agora usa toda a largura. O mute de Master permanece no próprio canal.
- **Adicionar áudio** abre a coleção temporária dentro da janela. Pastas, upload, URL, arraste de arquivos sobre a coleção, busca, favoritos, tags, usos, prévia e organização reaproveitam o domínio existente. Clicar no nome abre as propriedades. Usar + SFX, + Amb ou + Music com playlist selecionada. Music também importa uma playlist nativa independente. O botão de fechar libera o espaço.
- O clique principal dispara SFX. Clique direito oferece renomear, trocar ícone e excluir. As duas primeiras ações focam o campo no editor existente. O lápis dá acesso a imagem, cor, grupos e tags. Imagens prevalecem sobre ícones enquanto configuradas. Grade e grupos reúne os ajustes menos frequentes. Mix e playlist continuam editáveis nas abas pelo GM.
- A edição depende do GM, inclusive nas entradas diretas de arquivo, URL e playlist nativa. Política coletiva, transporte, retratos, sincronização de catálogo, mixer pessoal e preferências existentes foram mantidos. Sem concessão nova ao jogador. A interface pessoal continua com o nível de implementação anterior.
- O coordenador usa SoundscapeDirector para acesso aos managers, parada e música manual. Esse núcleo permanece. Saíram EventObserver, AutomationEngine e os caminhos exclusivos de aplicação e retomada por contexto. A chave de suspensão continua independente da permissão de reprodução manual. A alternância Native é de motor. Catálogo v1, vínculos de cena, Soundscapes, automações salvas e arquivos permanecem sem migração. A referência histórica de código está na origem.

## Diagnóstico musical

Pam identificou o MP3 já presente em `echoes-test`, upload e Play na aba Music. Na base, a seleção do mesmo arquivo reutilizou a referência existente. O caminho de upload esperado, o locator persistido e a fonte de Sound coincidiram. HTTP 200, audio/mpeg, 384 768 bytes. O Foundry carregou e decodificou 12,024 s. Sem suspensão o relógio avançou de 0,352 s para 1,355 s, embora a linha mostrasse 0:00 e o seek estivesse desabilitado.

1. Upload, URL e importação nativa registram duração nula. MusicManager usava somente o catálogo depois do play assíncrono. Agora usa a duração positiva e finita de Sound, com fallback para metadado válido. A faixa em curso usa esse valor e uma duração desconhecida aparece como `--:--`. Não há gravação de metadados em massa.
2. Com Stop All antes do fluxo, Play e o botão da faixa voltavam a parado. A reconciliação tratava a suspensão de automações como veto à música manual. A parada também esvaziava a sequência da playlist. Agora a sequência é reconstruída, a fila temporária é limpa e o transporte manual autorizado pode tocar, mantendo o bloqueio em Native. A condição é reproduzível. Não há evidência de que Stop All precedeu o relato original.

## Validação demonstrada

Foundry 14.371, Echoes 3.1.2, `echoes-test`, Chromium headless com autoplay permitido. Verificações dirigidas em desenvolvimento, sem campanha. Código de RF10 até `433a218`, com ajustes finais de tradução e consulta da coleção cobertos por Node. [Roteiro](tests/runtime.md). A captura mostra as duas camadas sintéticas na janela de 900 × 600.

![Ambience com Chuva e Vento em reprodução, mixer e Stop All](docs/evidence/screenshots/rf10-ambience-900x600.png)

|Critério|Evidência e limite|
|---|---|
|Music, importação e duração · AC-02/03/09/19|Mesmo MP3 e Play na janela simplificada, inclusive após nova parada sem reseleção. Sound e transporte em 12,024 s, UI 0:12, seek habilitado e relógio avançando. Novo WAV enviado via FilePicker, adicionado a playlist e reproduzido após Stop All com 6 s em ambos, suspensão mantida. Playlist nativa temporária importada por referência, nome e quantidade de sons originais preservados.|
|Coleções, prévia e operações essenciais · AC-02–05/18|Suíte RF09 adaptada, 8/8, zero erros capturados. Pastas, lote, árvore, drop, URL válida/inválida, prévia GM sem voz coletiva, edição, mix, playlist, vínculos e bloqueio de remoção. Reabertura da coleção preservou a mesma voz. Executada em cópia temporária com captura em /tmp e log de progresso. Primeira tentativa expirou num seletor de exclusão obsoleto, corrigido antes da repetição. Comparação profunda do catálogo restaurado passou. Os WAVs de ensaio ficam no diretório de desenvolvimento.|
|SFX e permissões · AC-04/06/15|Em dois contextos, GM renomeou para Sino, trocou para fa-bell, tocou e removeu via menu. Jogador viu o botão sincronizado e recebeu recusa em removeButton direto. Node cobre negativa antes da importação e preservação das referências.|
|Ambience, abas e parada · AC-01/07/13/17|Duas vozes com loop ativo mantiveram IDs ao passar por Music e SFX. Uma voz SFX simultânea foi observada. Após Stop All, zero vozes ativas nos dois clientes.|
|Volume e multiplayer · AC-14/15/19|Fader Music arrastado em 12 passos com elemento conectado até soltar e valor coletivo 0,40. Alterações de Ambience até 0,70 chegaram ao jogador. Sincronização básica de catálogo e mixer. Sem medição de latência, FPS ou escuta remota.|
|Automação, dados e testes|Inspeção do registro de hooks e comandos. Sem teste de cena/combate. Node com fakes, 126 testes em 12 arquivos isolados, sintaxe dos módulos, JSON e chaves de idioma. A tentativa experimental sem isolamento na base produziu oito falhas com globais compartilhados. O modo padrão isolado passou antes e depois. Demais E2E adaptados tiveram verificação sintática, sem execução integral.|

## Riscos, propostas e próxima etapa

- Audibilidade física e causa exata da sessão original seguem inconclusivas. As medições comprovam reprodução no runtime. Autoplay restrito, formatos adicionais, sincronização musical longa, failover multi-GM e regressão ampla permanecem pendentes. A pendência histórica da suíte RF06 multicliente continua aberta.
- O editor reutilizado privilegia compatibilidade nesta transição. Para RF11, propor acesso direto às fontes do Foundry e arraste das referências até os canais, sem duplicar arquivos. O navegador completo, demais menus, novas automações, redesign e release não foram iniciados.
- Nenhuma contribuição externa ou alteração em DevStack, FoundryDEV ou Casefile. A etapa termina em RF10.
