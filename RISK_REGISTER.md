# Registro de riscos · V1

Triagem proposta, sem probabilidades medidas. **Crítico** impede liberar o recorte. **Alto** ameaça um requisito e requer evidência de mitigação. **Moderado** exige inspeção no fluxo afetado. Todos abertos. Engenharia registra resultados, Studio decide semântica e limites de produto, responsável pela entrega revisa o risco residual antes de V1.

|ID e impacto|Sinal ou cenário|Prevenção e reação proposta|Responsável e condição para encerrar|
|---|---|---|---|
|K01 Crítico · R-26|Autor de pedido ou publicação não comprovado, usuário revogado ainda controla sala|Provar identidade nas duas direções e revalidar permissões. Recusar caminho incerto. Não assumir confiança no socket.|Coordenação · F3/B2/T2, Q-07. Demonstrar recusa sem efeito fora da UI.|
|K02 Crítico · R-27|Dois GMs ou abas emitem ordens divergentes|Mandato, revisão e reconciliação. Interromper novas decisões ambíguas. Não repetir SFX históricos.|Coordenação · F3/I2/T6, Q-11. Demonstrar transição de autoridade e convergência.|
|K03 Crítico · R-02/23|Som reaparece ao desbloquear navegador ou terminar fade após Stop All|Invalidar geração antes de esperar. Cancelar vozes próprias e conferir callbacks atrasados.|Áudio · A4/I1/T3/T5, Q-02. Silêncio persistente diante de eventos automáticos.|
|K04 Crítico · R-05–08|Exclusão concorrente, caminho compartilhado, upload sem registro ou alteração nativa|Índice inverso, revisão e inventário. Recusar sobrescrita e destruição com propriedade incerta. Recuperar registro sem novo envio.|Acervo · F4/B4/T1/T8, Q-08. Comparação de originais e falha parcial recuperável.|
|K05 Crítico · R-05/26/31|Crescimento do catálogo, dados visíveis indevidamente ou migração interrompida|Medir tráfego e visibilidade. Validar cópia e isolar versão inconsistente. Rever armazenamento antes de gravar.|Persistência · F4/B1/T1/T2. Reabrir dois mundos sem perda ou vazamento.|
|K06 Alto · R-06/17/32|Fonte expirada, CORS, codec incompatível, espera sem gesto ou seek inexato|Testar carga e marcador por cliente, mascarar localizador e sinalizar indisponibilidade. Não substituir silenciosamente.|Áudio · F2/I2/T4/T8, Q-08/11/12. Classificar fontes e retorno observado.|
|K07 Alto · R-11/13/24|Rajada, clipping, memória crescente ou ganho duplicado|Medir saídas, recursos vivos e efeitos de contextos nativos. Descartar apenas vozes encerradas e negociar limites.|Motor · F2/A1/T3/T8, Q-11. Resultados dentro de limites acordados.|
|K08 Alto · R-14/17–22|Chuva reinicia, checkpoint sobrescrito ou cena apenas vista ativa trilha|Comparar contexto confirmado e identidade de camada. Capturar interrupção uma vez e verificar compatibilidade.|Direção · F5/D3/T5, Q-01/03/04/09. Executar transições e corridas aprovadas.|
|K09 Alto · R-16/18|Fila diverge entre ouvintes ou fim antigo avança faixa nova|Ordem efetiva centralizada e fim condicionado à ocorrência. Impedir avanço duplicado.|Música · A3/D3/T4/T6, Q-05. Sequência reproduzível entre clientes.|
|K10 Alto · R-02/07|Volta do Native sobrepõe áudio imprevisto|Isolar instâncias e não alterar playlists alheias. Submeter regra de retorno ao Studio.|Integração · I1/T8, Q-06. Observar transição com playlist nativa ativa.|
|K11 Alto · R-01/04/28–32|Botão some, Stop All fica oculto ou janela cria vozes ao reabrir|Validar acessos fixos, controles compactos e observadores descartáveis. Ajustar superfície se F1 falhar.|UI · F1/U4/T7, Q-10. Exercitar larguras, temas e reabertura.|
|K12 Moderado · R-22|Sistema não fornece evento previsto ou adaptador duplica fato do núcleo|Catálogo universal testado em ambiente limpo. Identidade comum e isolamento do adaptador.|Automação · D2/T5/T8, Q-09. Mesmo resultado sem adaptador e com falha simulada.|

Reavaliar ao trocar de build, provedor ou contrato de autoridade. Evidência insuficiente mantém risco aberto. [Viabilidade](TECHNICAL_FEASIBILITY.md) registra as fontes e [testes](TEST_PLAN.md) descrevem as medições.
