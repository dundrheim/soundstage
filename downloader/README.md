# Soundstage Downloader · especificação técnica A

Base ba788e1, SS-FUNC-001 R-05–08 e R-26, Q-08. Arquitetura e limites aprovados. A prova em v14 e o aceite manual continuam pendentes.

## Contrato

O GM usa o menu de importação da aba ativa, confirma direitos e informa uma URL individual e a chave local. Um POST JSON em /import na interface de loopback recebe url, world e user e exige Bearer. O operador vincula a chave a um GM específico e a um mundo ao iniciar o serviço. Uma janela Chromium separada, iniciada pelo serviço, entra como outro usuário sem privilégios e observa a conexão, o mundo, a presença e o papel GAMEMASTER do titular. Verificar antes de processar e antes da publicação. Recusar se houver divergência. O operador e os módulos instalados no Foundry precisam ser confiáveis. A chave é prova de posse, não comprova qual aba enviou o pedido.

Validar origem e Host. Extrair apenas o ID de vídeo, reconstruir a URL, restringir conexões HTTPS do yt-dlp via proxy local com resolução IPv4 e bloqueio de destinos especiais. Não enviar cookies. Executar sem shell, com prazo e tamanho limitados. Obter metadados, baixar apenas áudio, converter para MP3 quando necessário, conferir duração e decodificação. Publicar sem sobrescrever em Data/soundstage-downloads. Responder com path, title, videoId, source, format, size e duration. Nunca entregar credenciais ao catálogo.

Cinco tarefas simultâneas, 2 h de áudio, 300 MB por entrada e saída, 40 minutos por operação, 10 GB publicados e 1 GiB de margem livre além de temporários e saídas reservados. Rejeitar excesso sem fila. O catálogo recebe somente o caminho relativo verificado e metadados. Registrar e vincular em ImportManager.batch, sem tocar. Preservar arquivo se o registro falhar. A recuperação usa a importação local existente.

## Aceite e reversão

Testar autenticação, revogação, entradas inválidas, cota, falha de conversão, registro e limpeza. Conferir em echoes-test cada canal, duração, recarga, segundo cliente e indisponibilidade do serviço. Parar o processo revoga a chave e mantém as mídias. Etapas B e C, Opus e aceite de produto ficam pendentes.

## Instalação e uso local em Linux (modo direto GM)

Usar a mesma conta sem privilégios que executa o Foundry. Dependências do sistema: Node 22+, FFmpeg com libmp3lame, ffprobe e prlimit (util-linux). O script abaixo instala/atualiza o `yt-dlp[default]` isolado em `~/.local/share/soundstage-downloader/venv`:

```sh
./downloader/start.sh install
```

Para iniciar o serviço local (porta `127.0.0.1:31244`):

```sh
./downloader/start.sh
```

O serviço:
- Detecta automaticamente `Data` e origens permitidas (`http://localhost:<port>`, `http://127.0.0.1:<port>` e, se configurado em `Config/options.json`, `https://<hostname>` como Tailscale Funnel).
- Responde com `Access-Control-Allow-Private-Network: true` para permitir chamadas do navegador em HTTPS Tailscale ao serviço local em `127.0.0.1:31244`.
- Reutiliza a chave local salva em `.soundstage-work/token` (modo `0600`) entre reinicializações. Use `--rotate-key` para gerar uma nova chave.
- Aceita links HTTPS individuais do YouTube (`/watch?v=...`, `youtu.be/...`, `/shorts/...`, `/live/...`, `/embed/...`, `music.youtube.com/...`), ignorando parâmetros extras (`&pp=`, `&ab_channel=`, `&list=`, `&index=`, `&si=`, `&t=`).
- Salva a chave apenas em `sessionStorage` do navegador (nunca em settings compartilhadas do Foundry) e a limpa automaticamente se o serviço retornar `401`.

Variáveis opcionais: `SS_ORIGIN` (lista separada por vírgulas), `SS_TOKEN`, `SS_YTDLP`, `SS_JOBS`, `SS_SECONDS`, `SS_BYTES`, `SS_TIMEOUT`, `SS_QUOTA`.

### Modo observador opcional (`--observer`)

Para exigir a janela Chromium observadora original:

```sh
./downloader/start.sh install --observer
./downloader/start.sh --observer "$HOME/.local/share/FoundryVTT/Data" echoes-test "$GM_ID"
```

## Handoff · 24/12/2026

Branch soundstage-qol. Serviço opcional em downloader/, menu em templates/partials/, configuração em src/settings.mjs e registro em src/ui/console.mjs e src/world/import.mjs. Nenhum commit. Não distribuir como versão validada.

- node --test tests/*.test.mjs fora do sandbox do agente passou em 143 testes. tests/downloader.test.mjs cobre 6 casos com loopback real, concorrência simulada, autorização simulada, limites, URLs, conversão de silêncio e publicação isolada. tests/import.test.mjs passou em 27 casos com Foundry simulado, incluindo os três canais. Chromium real abriu com sandbox, recusou página vazia e reconheceu GM simulado.
- Node 22.23.5, FFmpeg 6.1.1 e yt-dlp 2024.04.09 detectados. Não houve extração real do YouTube. A versão local do yt-dlp pode ser incompatível. O proxy restringe os túneis HTTPS da ferramenta e não constitui isolamento de rede do sistema operacional. Validação de redirecionamentos reais pendente. O serviço pressupõe uma máquina e módulos locais confiáveis. A chave é digitada na interface e não é persistida pelo módulo.
- Foundry 14.371 em execução na porta 30000 apresentou um título diferente do mundo autorizado. Não houve login, alteração de campanha ou teste de reprodução. Quando echoes-test estiver ativo, testar com um vídeo próprio autorizado, sem música protegida. Verificar rejeição com observador desconectado e GM rebaixado, cinco tarefas e sexta recusada, duração contra ffprobe, título e item nos três canais sem autoplay, recarga, reprodução em outro cliente e regressão com o serviço parado. Inspecionar espaço e temporários após falhas.
- A interface definitiva, escolha de nova coleção, progresso, cancelamento, deduplicação por vídeo, playlists, lotes e painel detalhado de versões ficam fora desta entrega. Não iniciar B ou C sem a prova funcional e o aceite manual de A.
