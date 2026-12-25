# Soundstage Downloader · Etapa A · hipótese para revisão

Autor · dundrheim · 24/12/2026

Base ba788e1 em soundstage-qol. Retorno 005, RF10 e SS-FUNC-001 0.5, R-05–08 e R-26. A candidata 0.6 preserva as referências locais. Este pedido amplia as fontes de importação. Q-08 continua aberta para armazenamento e limites.

## Experiência proposta

Um GM autorizado escolhe Import from YouTube, cola uma URL de vídeo individual com download autorizado e confirma o destino na aba ativa. Capturar o destino antes de iniciar. Criar a coleção se faltar. Exibir o item com título original e sem iniciar reprodução. Se o serviço estiver desligado, manter a importação local disponível. Fila, lotes, interface definitiva e deduplicação ficam para depois do aceite manual.

## Fluxo e limites

Serviço Node opcional na máquina do Foundry, restrito inicialmente à interface local. Instalação separada do módulo. Exigir credencial individual revogável fora dos dados compartilhados e prova independente de autorização atual de GM no mundo. Recusar pedidos quando essa prova faltar. O GM confirmou navegador, Foundry e serviço na mesma máquina. Falta confirmar a fonte confiável de autorização.

Aceitar apenas ID extraído de URL válida e reconstruir a URL canônica. Restringir também a saída de rede do processo e redirecionamentos, inclusive destinos internos. Executar yt-dlp sem configuração externa, cookies ou shell, até cinco downloads individuais simultâneos, com limites de tempo, bytes e duração. Processar somente conteúdo permitido. Usar FFmpeg em arquivo local isolado e validar áudio e duração antes de publicar sem sobrescrita em pasta dedicada de Data. Limpar temporários próprios. Testar MP3 primeiro e priorizar Opus somente após prova real.

Em src/world/import.mjs, adaptar registerPath para preservar metadados e usar addAssetToSoundboard, createAmbientLayer ou addPlaylistEntry. Verificar persistência e índices antes de confirmar sucesso. Em falha de registro, informar o caminho já publicado e preservar o arquivo. Desativar o serviço deve preservar referências locais.

## Prova exigida

T1/T2 com entradas inválidas, revogação, redirecionamento interno, limites, colisões e arquivo inválido. T7/T8 em echoes-test com áudio próprio de teste, conferindo os três canais, duração, reprodução manual, recarga, segundo cliente e regressão com serviço parado. Verificar reutilização na Etapa B. Sem aceite baseado apenas no download.

Inspeção local encontrou Node 22.23.5, yt-dlp 2024.04.09 e FFmpeg 6.1.1. Compatibilidade operacional pendente. A documentação indica 14.371. A conexão local na porta 30000 falhou. Sem execução no mundo ou aprovação arquitetural. A revisão abaixo cobre apenas o conceito.

## Síntese da revisão independente · propostas para decisão

**Bloqueio de autorização.** A verificação de `game.user?.isGM` em `src/world/import.mjs` (linhas 18, 32 e 241) ocorre no cliente. Antes de implementar o serviço, demonstrar uma fonte confiável para a identidade, o mundo e o papel atual, inclusive após revogação. Consultá-la na admissão e antes de publicar. Sem essa prova, manter apenas a importação local.

### Riscos prioritários

- **Espaço e disponibilidade (Q-08).** Definir teto acumulado incluindo arquivos sem registro, reservar espaço para entrada e conversão e preservar margem livre. Na Etapa A, recusar o sexto pedido enquanto as cinco vagas estiverem ocupadas, limitar tentativas por credencial e encerrar a árvore de processos ao atingir o prazo total.
- **Destino.** Na confirmação, mostrar canal, nome da coleção e eventual criação. Guardar identificadores estáveis. Se a coleção escolhida desaparecer, pedir nova escolha. A mudança de aba durante a operação não altera o destino.
- **Integridade.** Validar o caminho relativo na pasta dedicada antes do registro. Hoje `registerPath` aceita URLs externas, reutiliza o caminho e inicializa duração e metadados vazios (linhas 240–255). Preservar os dados existentes e tratar o título recebido como texto. Agrupar criação, registro e vínculo em `batch` depois da publicação.
- **Recuperação.** O catálogo é salvo antes da reconstrução dos índices (linhas 35–38). Distinguir arquivo salvo, vínculo persistido e índice atualizado. Se só o arquivo existir, mostrar o caminho relativo e orientar a importação local. Se o vínculo já existir, atualizar a biblioteca antes de tentar registrar novamente. Correlacionar etapas por ID opaco e resultado sem gravar URLs, segredos ou saída bruta.
- **Compatibilidade.** Manter opcionais os metadados novos. Ensaiar referências antigas e novas ao editar, recarregar e voltar à versão anterior. Interromper entre publicação, persistência e indexação e conferir recuperação com serviço parado. Verificar títulos longos nos três canais, pois camada e faixa usam limites distintos (linhas 948 e 1193).

### Alternativas e sequência proposta

A meta é localizar e registrar o áudio mesmo se a conexão cair logo após a publicação. Uma opção é gerar o ID antes do envio, validar seu formato e incluí-lo no nome do arquivo sem permitir sobrescrita. O título original pode ficar em metadados do MP3 se um ensaio comprovar a leitura pela importação local. Isso custa validação por formato, mas evita manter um catálogo paralelo. Não depender de fila persistente ou de nova transferência para recuperar um arquivo salvo.

Primeiro resolver autorização e Q-08. Depois da aprovação humana, provar o registro de um arquivo local com metadados e falhas simuladas antes do ensaio integrado. Distinguir serviço parado, ocupado, credencial revogada e falta de prova de GM. A Etapa B depende do aceite manual da A.

Revisão conceitual concluída nas sete perspectivas independentes de design, código, escopo, compreensão, prontidão, estrutura e soluções inventivas. Inspeção estática, sem ensaios de execução.

## Encaminhamento para aprovação

Proponho provar primeiro a autorização no echoes-test. O código de referência 14.371 em foundry.mjs, linha 23846, inclui ASSISTANT em isGM. Exigir GAMEMASTER autorizado, credencial individual e confirmação independente vinculada ao mundo e à operação. A documentação pública descreve User como documento do cliente (https://foundryvtt.com/api/v14/classes/foundry.documents.User.html). Ainda não foi identificado um verificador externo compatível. Não usar interfaces privadas, nem aceitar loopback ou alegações do cliente como prova. Sem verificador demonstrado, bloquear o download e apresentar a limitação.

Limites de Q-08 revistos a pedido da responsável pelo produto, configuráveis pelo administrador local. Até 5 downloads simultâneos, uma URL de vídeo por solicitação, duração de até 2 horas, 300 MB por arquivo de entrada e por arquivo de saída e 10 GB acumulados de mídia publicada, incluindo arquivos sem registro. Usar MB e GB decimais. Proponho 40 minutos por solicitação, do início até a publicação, mantendo a proporção de 10 minutos para 30 minutos de conteúdo. A fila fica para a Etapa B.

Reservar espaço antes de admitir cada pedido, contabilizando as outras operações em andamento. Cinco entradas e cinco saídas no limite somam 3 GB. Somar eventuais temporários adicionais e preservar 1 GiB livre. Reservar também a saída de cada operação na cota de 10 GB. Liberar reservas no encerramento e contabilizar o tamanho real publicado. Não apagar mídia para liberar espaço.

Verificação adicional do responsável pela síntese final em ba788e1. O comando node --test tests/*.test.mjs passou nas 12 entradas reportadas. É uma linha de base do código existente. O Foundry continuou inacessível na porta 30000.
