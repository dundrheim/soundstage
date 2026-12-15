# ADR 04 · Contexto confirmado e controles independentes

**Proposto · R-02, R-17–23, R-31 · F3/F5**

Um único estado “manual” impediria distinguir música manual de suspensão total. Repetir eventos atrasados após liberação poderia aplicar a cena errada.

Projetar dimensões independentes para motor, suspensão, controle musical, contexto, ganhos e interface. O coordenador relê documentos já atualizados e calcula diferenças contra o destino atual. Um encontro compatível gera um único checkpoint quando realmente interrompe a trilha.

Reagir diretamente a combatStart é mais curto, mas atua antes da confirmação e só no iniciador. Guardar todo evento para repetição facilita auditoria, porém pode tocar efeitos antigos e aumenta retenção de dados.

A solução exige testar combinações e manter identidade de transições. Se a build não distinguir dois eventos válidos, limitar o teste à mudança de estado observável e devolver o catálogo de eventos para Q-09. Nenhuma prioridade nova entre casos Q fica aprovada.
