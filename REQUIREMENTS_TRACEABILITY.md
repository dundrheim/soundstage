# Rastreabilidade · SS-FUNC-001 rev. 0.5

**RF10** segue o [delta de requisitos e aceite da 0.6](RULESPEC-0.6.md). As condições abaixo documentam a 0.5. Modos, monitores, painéis permanentes e automações deixam de ser critérios desta etapa.

**Todos os casos estão Pending.** Os vínculos R abaixo reproduzem os de [§8 da especificação](RULESPEC.md), inclusive quando o caso observa só parte do requisito. As verificações adicionais no fim completam o alcance. [Tarefas](IMPLEMENTATION_PLAN.md) e [testes](TEST_PLAN.md) são futuros. I3 repete todas as linhas.

> **15/12/2026 — E0 parcial:** existem correções técnicas, testes Node e evidências de runtime em [docs/evidence/E0.md](docs/evidence/E0.md) (RF02–RF09), incluindo E2E multicliente da fundação SFX e do Soundboard SFX e D-SFX-01 a D-SFX-04 confirmadas. No RF06 Ambience, a responsável pelo produto validou manualmente reprodução e audibilidade de **uma camada** e uma verificação mínima independente confirmou ativar/loop/volume/parar pela UI; o E2E multicliente permanece pendente de QA (timeout na 3ª etapa, causa não determinada). No RF07 Music, Feature Complete implementado e verificação mínima no Foundry real (playlist, reprodução, pausa/retomada, próxima, shuffle/repeat, fila, seek e descarte); regressão E2E, sincronização multicliente e audibilidade física ficam para QA. No **RF09 Studio Mode**, implementado por decisão de produto antes do RF08 ([registro](docs/decisions/2026-12-15-rf09-priority.md)): **122 testes unitários aprovados**, E2E single-client real `tests/e2e/soundstage.rf09.mjs` **8/8** (alternância Studio/Live sem interromper áudio, pastas, upload múltiplo, pasta recursiva, Drag & Drop, URL, playlist nativa independente, editores reutilizados, prévia GM isolada, referências/bloqueio de exclusão) e regressão mínima do Live `soundstage.e2e.mjs` **17/17**; QA multicliente, audibilidade física e acabamento fino ficam para QA. **Nenhum AC foi fechado** (validação ampla, failover multi-GM e Q-05/Q-07/Q-08/Q-10/Q-11 permanecem fora do alcance) e os status desta matriz não mudam.

|AC|R vinculados|Responsável lógico|Tarefas|Suítes|Resultado a observar e dependência|
|---|---|---|---|---|---|
|AC-01|R-01 R-02 R-03 R-04|Console, Engine|F1 B1 U1 U4 I1|T7 T8|Acesso fixo e modos distintos. Fechar e minimizar não param áudio. Mini-player disponível. Q-10|
|AC-02|R-05 R-06|Library, Import|F4 B1 B3 B4 U2|T1 T7 T8|Árvore, lote, URL e falha por item. Buscar, filtrar e favoritar nos três canais do mundo certo. Q-08|
|AC-03|R-07|Native, Import|F4 B4 U2 I1|T1 T8|Editar cópia sem alterar original nem duplicar arquivo.|
|AC-04|R-08|Library|B3 B4 U2|T1 T7 T8|Bloqueio lista botão, camada e faixa. Remover vínculo deixa arquivo intacto. Q-08|
|AC-05|R-09|Engine, Studio|F2 A1 U2|T2 T3 T8|Prévia audível só pelo GM durante áudio coletivo inalterado. Q-02 para parada.|
|AC-06|R-10 R-11 R-12|SFX, Live|F2 A2 A4 U3|T3 T7 T8|Dois cliques iguais e outro distinto se sobrepõem, têm estado visível e terminam sem cortar outros canais. Q-11|
|AC-07|R-13 R-14 R-15|Ambience, Live|F2 A2 A4 U3|T3 T7 T8|Três loops independentes, ajustar apenas um e mudar mix com transição suave.|
|AC-08|R-14 R-19 R-20|Director, Ambience|A2 D1 D2 U3|T3 T5 T8|B substitui A, preserva loop comum e disponibiliza board sem dispará-lo. Q-04|
|AC-09|R-16|Music|A3 A4 U2 U3|T4 T7 T8|Salvar ordem arrastada, buscar, enfileirar, embaralhar e repetir com sequência verificável. Q-05|
|AC-10|R-17 R-21|Director, Music|F2 A3 D3|T4 T5 T6 T8|Interromper em 83 s uma vez e retomar no mesmo contexto, restaurando ambiente configurado. Q-03 Q-11|
|AC-11|R-18 R-21|Director, Automation|D1 D2 D3 U3|T5 T6 T7|Música manual permanece, demais canais podem mudar. Liberação avalia contexto atual. Q-01 Q-05 para variações.|
|AC-12|R-22 R-27|Automation, Coordinator|F3 F5 B2 D2 I2|T5 T6 T8|Dois observadores de evento universal geram um disparo lógico, sem adaptador. Q-09|
|AC-13|R-23|Director, Engine|A4 D1 D3 I1|T3 T5 T6 T8|Stop All interrompe todas as vozes coletivas e barra eventos até liberação. Q-02|
|AC-14|R-24 R-25|Mixer GM, Player Mixer|A1 A4 U3|T3 T6 T7 T8|GM afeta todos, ajuste de A não afeta B. Mute preserva posição em avanço e preferências.|
|AC-15|R-26|Permission Manager|F3 B2 B4 A4 U2 I2|T2 T6 T8|Mesmo comando direto por dois usuários tem efeito só com concessão e capacidade válidas. Q-07|
|AC-16|R-02 R-23|Native, Director|F5 D1 I1|T5 T6 T8|Entrar em Native em combate silencia Soundstage e impede reativação. Dados intactos. Q-06 na volta.|
|AC-17|R-28 R-29 R-30|Console, Live|F1 U1 U3 U4|T7 T8|Três abas, grade, painéis e mixer adaptáveis. Tema isolado, monitores, seletor e urgência acessíveis. Q-10|
|AC-18|R-03 R-31|Studio, Director|B1 D1 U2 U3|T1 T2 T7|Preset intacto após ajustes e desbloqueio. Apenas salvamento autorizado altera revisão.|
|AC-19|R-27 R-32|Coordinator, Engine, Console|F3 B2 A4 U4 I2|T3 T6 T7 T8|Entrar ou reconectar converge sem SFX antigos. Falha de fonte identificada sem falso sucesso. Q-11 Q-12|
|AC-20|R-01 R-22|Inicialização, Automation|F0 B1 D2 I3|T0 T5 T8|Mundo v14 sem outros módulos funciona com eventos do núcleo e sem adaptadores. Q-09|

## Cobertura além do texto mínimo dos AC

- R-02 e R-04 · T7/T8 em U1/I1 distinguem trocar aba, fechar, minimizar e mudar de motor. Comparar documentos nativos e sons de terceiros.
- R-06, R-08 e R-26 · T1/T2 em B2–B4 cobrem colisão de nomes, envio sem registro, revogação e remoção simultânea com criação de uso.
- R-10, R-12, R-15, R-16 e R-28 · T7 em U3/U4 opera ambos os monitores sem trocar aba, valida personalização completa e independência entre colunas e tamanho.
- R-14, R-17–23 e R-27 · T3–T6 em A2/D1–D3/I2 combinam ganho sem reinício, repetição de turno, liberação em outra cena, troca de autoridade e eventos atrasados.
- R-24–25 e R-29–32 · T3/T7 em A1/U4 verifica quatro canais de cada mixer, estado após recarga, bloqueio, falha, pausa e legibilidade sem cor.
