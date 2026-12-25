# Soundstage · Avaliação técnica do reboot

17/12/2026 · Foundry 14.371 · módulo 0.1.0 · soundstage-qol em 863aca6 com 21 arquivos modificados e duas capturas locais. As linhas citadas correspondem à árvore de trabalho examinada. Roadmap suspenso. A reconstrução depende da aprovação do novo design.

## Diagnóstico

O sintoma relatado ocorre antes de Play nos três canais. **Cadastrar uma mídia e disponibilizá-la para tocar são operações independentes.** A Biblioteca consulta apenas o catálogo do mundo. O filtro de categoria não cria vínculos. A importação direta nos canais cria esses vínculos em lote. Essa separação já existia no RF10, sem evidência de um commit específico que tenha introduzido o incidente.

| Ensaio em memória com classes do módulo e Foundry simulado | Biblioteca | Botões | Camadas | Faixas visíveis |
|---|---:|---:|---:|---:|
| Importar três arquivos pela Biblioteca, um por categoria | 3 | 0 | 0 | 0 |
| Soltar os mesmos arquivos nos respectivos canais | 3 | 1 | 1 | 1 |
| Abrir nova instância sem selecionar playlist | 3 | 1 | 1 | 0 |
| Selecionar a playlist | 3 | 1 | 1 | 1 |

O segundo percurso reutilizou os três arquivos. Também foi possível ocultar um botão recém-adicionado por + SFX ao filtrar por grupo e excluir do filtro Ambience um recurso Music já usado como camada. Ver [console](../../src/ui/console.mjs#L573), linhas 573–584, 673–690, 780–816, 830–850, 1575–1696, 1862–1873 e 2299–2305.

**Persistência e arquivos.** A revisão 111 observada nos registros de desenvolvimento de echoes-test continha 11 recursos, todos com caminho e tamanho correspondentes em disco. Quatro sem vínculo operacional. Seis botões, um grupo sem membros, três camadas, um mix sem camadas e uma playlist vazia. As revisões 109 e 110 também tinham zero faixas. O MP3 classificado como Music estava vinculado apenas a Ambience. Os 44 WAVs adicionais em disco têm nomes compatíveis com ensaios que restauram o catálogo e deixam mídia física. A origem individual permanece incerta. Não há fundamento para apagá-los ou cadastrá-los em massa.

**Falhas independentes reproduzidas em simulação.** Uma gravação recusada na importação direta da Biblioteca deixou o segundo recurso em memória. Uma carga resolvida com Sound.failed verdadeiro e Sound.playing falso levou Music a informar sucesso. O core 14.371 registra FAILED sem necessariamente rejeitar a promessa e pode ignorar Play nesse estado (foundry.mjs, linhas 153010 e 153068). O [simulador existente](../../tests/helpers/fake-foundry.mjs#L22) lança exceção na falha de carga. Conferir os estados públicos de [Sound](https://foundryvtt.com/api/v14/classes/foundry.audio.Sound.html).

**Última referência parcial.** O [retorno RF10](../../DESIGN_HANDOFF.md#L31) registra testes até 433a218 com MP3 de 12,024 s, WAV de 6 s, Play após Stop All, duas camadas e SFX. O [ensaio posterior](../../tests/runtime.md) reutilizou WAVs cadastrados. Nenhuma versão integralmente homologada foi identificada. A sequência original, o estado atual via API, acesso HTTP, decodificação e saída física permanecem sem confirmação. O defeito de áudio não explica o desaparecimento anterior ao Play.

## Inventário e dependências

Referências relativas a [src](../../src). REMOVE indica candidato futuro. Nenhuma remoção foi executada.

| Componente | Parecer | Fundamentação |
|---|---|---|
| Motor compartilhado | ADAPT | audio/engine.mjs 63–158 preserva vozes independentes, mas presume sucesso da carga. |
| SFX | ADAPT | audio/sfx.mjs 65–100 e 165–191 preserva sobreposição e prévia, mas ignora retorno negativo de Play. |
| Ambience | ADAPT | audio/ambience.mjs 126–318 reconcilia camadas e loops. Manter mixes opcionais. |
| Music | ADAPT | audio/music.mjs 101–255 preserva transporte. Distinguir lista em edição e reprodução corrente na console 2389–2453. |
| Mixer | REUSE | audio/mixer.mjs 52–105 combina ganhos locais e coletivos sem reiniciar vozes. |
| Upload e arraste | ADAPT | world/import.mjs 86–167 e ui/console.mjs 1496–1696 coletam lotes e pastas, mas divergem no destino. |
| Caminhos | ADAPT | world/import.mjs 124–146 salva o caminho retornado, reutiliza por igualdade textual sem verificar disponibilidade. |
| Playlist nativa | REUSE | world/import.mjs 289–358 conserva ordem e referências sem editar o original. |
| URL externa | UNVERIFIED | world/import.mjs 236–284 verifica HEAD e MIME, insuficientes para demonstrar reprodução por cliente. |
| Catálogo e índices | REUSE | world/library.mjs 25–115 indexa usos e consulta recursos do mundo. |
| Categoria como indicador de uso | REPLACE | ui/console.mjs 582 e 1638 mantém classificação paralela aos vínculos. |
| Persistência | ADAPT | world/store.mjs 42–137 pode apresentar catálogo inválido como vazio. world/import.mjs 17–41 já oferece edição em cópia. |
| Grupos SFX | ADAPT | world/import.mjs 391–430 e 776–843 preserva botões, mas reutilização pode ignorar grupo de destino. |
| Mixes | ADAPT | world/import.mjs 974–1079 separa preset de camada. Explicitar salvamento. |
| Playlists | ADAPT | world/import.mjs 1080–1257 preserva ordem e IDs. Expor destino e seleção. |
| Multiplayer | ADAPT | session/coordinator.mjs 222–302 serializa comandos. session/transport.mjs 170–178 permite resposta sem remetente mesmo quando esperado. |
| Permissões | ADAPT | session/policy.mjs 51–87 restringe ações. Derivar ação e alvo do comando validado no coordenador 265–275, 673–700. |
| Fundação da janela | REUSE | main.mjs 45–87 e templates/console.hbs usam ApplicationV2 e parciais nativos. |
| Console atual | REPLACE | ui/console.mjs concentra apresentação, edição, importação e transporte em 2.588 linhas. |
| Menus contextuais | ADAPT | ui/console.mjs 1042–1055 e 1298–1305 já oferece ações em Music e SFX. |
| Janelas incompletas | REMOVE | ui/mini.mjs e ui/player.mjs 20–22 têm abertura vazia. Preservar mixer funcional. |
| Director intermediário | REMOVE | director/director.mjs 22–75 pode ser absorvido após preservar parada coletiva e transporte manual. |
| Alternância Native | UNVERIFIED | foundry/native.mjs 69–121 carece de validação completa de coexistência. |
| Testes | REUSE | [Suíte Node](../../tests) cobre lógica isolada. Ampliar casos de falha e integração. |

O [manifesto](../../module.json) não exige sistema, framework ou módulo adicional. [main.mjs](../../src/main.mjs#L49) conecta a janela ao catálogo e aos serviços de sessão. O coordenador envia estado por socket e cada cliente aplica o mixer e os motores locais. Node e Playwright servem aos testes.

## Reconstrução proposta após aprovação

1. **Preservar.** Capturar cópia verificável do catálogo v1 e inventário de mídia antes de escrever. Ensaiar restauração em ambiente isolado. Manter IDs, caminhos, ordem, referências, favoritos, política, preferências e dados adiados. Bloquear gravação se a leitura for inválida. Listar divergências sem reclassificar recursos automaticamente.
2. **Unificar importação.** Arraste como fluxo principal, [FilePicker](https://foundryvtt.com/api/v14/classes/foundry.applications.apps.FilePicker.html) como alternativa. Reutilizar caminhos existentes. Pedir destino ao importar pela Biblioteca. Confirmar cadastro e vínculo juntos em cópia com revisão verificada. Distinguir envio sem registro de falha de envio. Reconciliar antes de repetir. Exigir botão, camada ou faixa visível após recarga, sem exigir organização prévia.
3. **Validar áudio.** Exercitar carga recusada e resolvida com falha, autoplay, mídia ausente, pausa, avanço do relógio, escuta e Stop All. Confirmar estado por cliente.
4. **Simplificar a janela.** Três canais compactos, menus contextuais, mixer e parada acessíveis. Grupo organiza botões, mix salva combinação de camadas e playlist ordena faixas. Mostrar filtros e destino. Preservar a reprodução ao trocar de aba.
5. **Validar multiplayer.** Ensaiar GM e jogador, recusa de remetente ausente, concorrência, reconexão e comparação de dados antes e depois. Manter automações suspensas. Reverter pela cópia validada em caso de divergência, sem excluir mídia.

## Validação do levantamento

PASS na execução isolada dos 12 arquivos Node, 130 testes aprovados, e nas verificações git diff --check e git diff --cached --check. Os ensaios adicionais em memória revelaram comportamentos não cobertos. PENDENTE novo ensaio em navegador e mundo de desenvolvimento autorizado. Nenhuma alteração de código, mundo, DevStack ou FoundryDEV.
