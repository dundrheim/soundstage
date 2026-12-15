# ADR 02 · Origem e coordenação de comandos

**Proposto, bloqueado para adoção até F3 · R-22–27 · Q-07/Q-11**

Dois clientes podem observar o mesmo combate. Um pacote com nome de GM não prova quem o enviou. É necessário verificar tanto pedidos de operação como publicações que acionam áudio nos ouvintes.

Propor um coordenador por mundo e sessão, inicialmente o GM elegível indicado por activeGM. Usar a fila e as revisões da [arquitetura](../../ARCHITECTURE.md). Avaliar o socket de módulo para baixa latência apenas se o host comprovar a identidade real nas duas direções. Um socket sem essa propriedade pode no máximo sugerir releitura limitada de estado confiável.

**Alternativa sob prova.** Examinar atualização de campo do próprio User reservado ao módulo para pedidos, com autor do fluxo updateUser e titular coincidentes, e gravação protegida pelo host para publicar decisões do GM. Validar autorização no servidor, autoria observada, visibilidade entre usuários, sequência de dois cliques, custo de gravações, limpeza e não repetição de impulsos ao entrar. Se necessário, comparar lotes numerados. Não persistir histórico de SFX como transporte ordinário. Rejeitar o caminho se perder ordens ou exigir privilégios extras.

Permitir que cada cliente execute hooks simplifica a rede, mas multiplica efeitos. Delegar tudo a outro módulo quebra independência. Se nenhuma via nativa provar origem, exclusividade e latência aceitáveis, registrar bloqueio de R-26/R-27 e devolver a decisão ao Studio. Restringir o ensaio a ações locais não satisfaz a V1.

Em perda de coordenação, a prioridade é impedir novas ações indevidas. A regra de continuidade do som já em curso depende de Q-11. A decisão não garante proteção contra GM malicioso com poderes administrativos nem controla o áudio que alguém toca privadamente no próprio navegador.

**Nota E0 (15/12/2026, estático):** `verifySender` foi reduzido a filtro de participante conhecido; a autoria pelo socket continua **não comprovada** e F3 não foi executado (bloqueio de login no mundo de desenvolvimento). Ver [docs/evidence/E0.md](../evidence/E0.md).

**Nota RF04 (15/12/2026, runtime 14.371):** em contraste com a suposição anterior, o servidor do Foundry **anexa o id do usuário autenticado da sessão do socket como segundo argumento** aos eventos de canal de módulo (`handleCustomSocket` → `this.to("world").emit(event, data, this.user.id)`). O módulo passou a usar esse `senderId` atestado como autor, rejeitando `authorId` divergente e impulses sem permissão; antes, `payload.userId` era forjável. Isso habilita a validação de autoria de R-26/R-27 no transporte, mas **não aprova** a proposta do ADR nem fecha Q-07/Q-11: a matriz/default de permissões, tolerâncias, perda de GM, múltiplos GMs e política de recuperação continuam em decisão humana. O canal continua difundido ao mundo inteiro (sem filtragem por destinatário). Evidências em [docs/evidence/E0.md](../evidence/E0.md) (Runtime Feedback 05).
