# ADR 01 · Vida útil e propriedade do áudio

**Proposto · R-04, R-09, R-11, R-14, R-24–25 · F1/F2**

A janela pode desaparecer durante um loop. Um mesmo recurso pode tocar três vezes, inclusive em prévia privada. Vincular essas instâncias a botões ou ao caminho torna ambígua a parada de uma só delas.

Propor um motor por cliente durante a sessão, com registro de vozes próprias e instâncias independentes de Sound. Distinguir efeitos efêmeros de vozes contínuas. A janela assina a projeção enquanto estiver aberta. O mixer opera apenas nos caminhos do módulo.

Uma instância por arquivo reduz alocações, porém conflita com sobreposição. Usar documentos de playlist para cada efeito introduz escrita compartilhada em disparos e risco de alterar originais. Web Audio direto dá controle de roteamento ao custo de assumir desbloqueio, streaming e descarte.

A proposta exige medição de memória e término confiável. Se F2 mostrar interferência dos volumes nativos ou falta de controle de rampa, comparar nós exclusivos no mesmo contrato. Não substituir o motor do Foundry.

**Nota E0 (15/12/2026, estático):** no core 14.371, `Sound` não tem `seek`/`set currentTime`/`destroy`; `volume` é ignorado antes do `gainNode`; `currentTime` só existe tocando; o evento natural é `end`. A implementação preliminar usa `game.audio.create({singleton:false})` e seek por stop + offset. Medição de runtime pendente — ver [docs/evidence/E0.md](../evidence/E0.md).
