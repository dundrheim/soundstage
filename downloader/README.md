# Soundstage Downloader · especificação técnica A

Base ba788e1, SS-FUNC-001 R-05–08 e R-26, Q-08. Arquitetura e limites aprovados. A prova em v14 e o aceite manual continuam pendentes.

## Contrato

O GM usa o menu de importação da aba ativa, confirma direitos e informa uma URL individual e a chave local. Um POST JSON em /import na interface de loopback recebe url, world e user e exige Bearer. O operador vincula a chave a um GM específico e a um mundo ao iniciar o serviço. Uma janela Chromium separada, iniciada pelo serviço, entra como outro usuário sem privilégios e observa a conexão, o mundo, a presença e o papel GAMEMASTER do titular. Verificar antes de processar e antes da publicação. Recusar se houver divergência. O operador e os módulos instalados no Foundry precisam ser confiáveis. A chave é prova de posse, não comprova qual aba enviou o pedido.

Validar origem e Host. Extrair apenas o ID de vídeo, reconstruir a URL, restringir conexões HTTPS do yt-dlp via proxy local com resolução IPv4 e bloqueio de destinos especiais. Não enviar cookies. Executar sem shell, com prazo e tamanho limitados. Obter metadados, baixar apenas áudio, converter para MP3 quando necessário, conferir duração e decodificação. Publicar sem sobrescrever em Data/soundstage-downloads. Responder com path, title, videoId, source, format, size e duration. Nunca entregar credenciais ao catálogo.

Cinco tarefas simultâneas, 2 h de áudio, 300 MB por entrada e saída, 40 minutos por operação, 10 GB publicados e 1 GiB de margem livre além de temporários e saídas reservados. Rejeitar excesso sem fila. O catálogo recebe somente o caminho relativo verificado e metadados. Registrar e vincular em ImportManager.batch, sem tocar. Preservar arquivo se o registro falhar. A recuperação usa a importação local existente.

## Aceite e reversão

Testar autenticação, revogação, entradas inválidas, cota, falha de conversão, registro e limpeza. Conferir em echoes-test cada canal, duração, recarga, segundo cliente e indisponibilidade do serviço. Parar o processo revoga a chave e mantém as mídias. Etapas B e C, Opus e aceite de produto ficam pendentes.

## Instalação local em Linux

Usar a mesma conta sem privilégios que executa o Foundry. Dependências externas ao módulo incluem Node 22.23.5 ou compatível, npm, yt-dlp atualizado, FFmpeg com libmp3lame, ffprobe e prlimit (util-linux). Os executáveis de mídia devem estar em /usr/local/bin ou /usr/bin. O instalador confere os comandos e instala Playwright e Chromium no perfil do usuário. Se já houver Playwright e Chromium, definir SOUNDSTAGE_PLAYWRIGHT com o caminho absoluto do pacote e pular a instalação. O Chromium precisa de suporte a sandbox e sessão gráfica.

Na raiz do módulo, executar uma vez se necessário.

```sh
./downloader/start.sh install
```

Abrir o mundo de desenvolvimento echoes-test em http://localhost:30000. Como GM, conferir o ID com game.user.id no console do navegador. Usar o ID de 16 caracteres, sem fornecer senha do Foundry ao serviço. No terminal, ajustar o caminho de Data se necessário.

```sh
read -r -p 'ID do GM: ' GM_ID
./downloader/start.sh "$HOME/.local/share/FoundryVTT/Data" echoes-test "$GM_ID"
```

1. Entrar na janela Chromium do serviço como jogador observador distinto do GM. Usar uma conta de teste sem privilégios. Manter essa janela aberta. A sessão aparece como um segundo cliente do mundo e pode receber áudio.
2. Na janela original do GM, ativar **Ativar Soundstage Downloader local (YouTube)** nas configurações do módulo e reabrir a console. O recurso começa desativado.
3. Abrir o menu de importação de SFX, Ambience ou Music e selecionar **Import from YouTube**. Informar a URL individual HTTPS de áudio autorizado e colar a chave do arquivo indicado no terminal. Confirmar os direitos e clicar em **Download & Import**. O destino é o atual ou o padrão do canal. Não publicar a chave em chat, macro, captura ou configuração compartilhada.
4. Conferir o item antes de acionar Play manualmente. Se o arquivo foi publicado sem vínculo, conferir a coleção e usar o seletor de arquivos local em soundstage-downloads. Não repetir automaticamente o download.
5. Encerrar com Ctrl+C. A chave deixa de valer. As mídias permanecem na pasta de Data. A chave e os temporários ficam em .soundstage-work ao lado de Data, fora da área servida. Em encerramento abrupto, verificar resíduos manualmente. Usar Data em sistema de arquivos local com suporte a hard links.

SS_ORIGIN aceita a origem HTTP local exata, por exemplo http://127.0.0.1:30000. A porta do Downloader é 31244. Para reduzir os máximos, definir SS_JOBS, SS_SECONDS, SS_BYTES, SS_TIMEOUT (milissegundos) e SS_QUOTA (bytes) antes de iniciar. A reserva mínima permanece em 1 GiB. Dez tentativas autenticadas por minuto. Sem fila nesta etapa.

## Handoff · 24/12/2026

Branch soundstage-qol. Serviço opcional em downloader/, menu em templates/partials/, configuração em src/settings.mjs e registro em src/ui/console.mjs e src/world/import.mjs. Nenhum commit. Não distribuir como versão validada.

- node --test tests/*.test.mjs fora do sandbox do agente passou em 143 testes. tests/downloader.test.mjs cobre 6 casos com loopback real, concorrência simulada, autorização simulada, limites, URLs, conversão de silêncio e publicação isolada. tests/import.test.mjs passou em 27 casos com Foundry simulado, incluindo os três canais. Chromium real abriu com sandbox, recusou página vazia e reconheceu GM simulado.
- Node 22.23.5, FFmpeg 6.1.1 e yt-dlp 2024.04.09 detectados. Não houve extração real do YouTube. A versão local do yt-dlp pode ser incompatível. O proxy restringe os túneis HTTPS da ferramenta e não constitui isolamento de rede do sistema operacional. Validação de redirecionamentos reais pendente. O serviço pressupõe uma máquina e módulos locais confiáveis. A chave é digitada na interface e não é persistida pelo módulo.
- Foundry 14.371 em execução na porta 30000 apresentou um título diferente do mundo autorizado. Não houve login, alteração de campanha ou teste de reprodução. Quando echoes-test estiver ativo, testar com um vídeo próprio autorizado, sem música protegida. Verificar rejeição com observador desconectado e GM rebaixado, cinco tarefas e sexta recusada, duração contra ffprobe, título e item nos três canais sem autoplay, recarga, reprodução em outro cliente e regressão com o serviço parado. Inspecionar espaço e temporários após falhas.
- A interface definitiva, escolha de nova coleção, progresso, cancelamento, deduplicação por vídeo, playlists, lotes e painel detalhado de versões ficam fora desta entrega. Não iniciar B ou C sem a prova funcional e o aceite manual de A.
