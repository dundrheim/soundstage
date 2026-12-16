# SS-FUNC-001 · 0.6 candidata · Simplification & QoL

**Design em Review.** Pam aprovou as decisões delimitadas no [handoff de 15/12/2026](docs/history/SS-HO-20261215-004/DESIGN_HANDOFF.md), §§5–12. A entrada sem ID recebeu o identificador local SS-HO-20261215-004. Esta revisão incremental herda a [0.5](RULESPEC.md) e as [decisões D-SFX-01–04](docs/decisions/2026-12-15-sfx-decisions.md), salvo as mudanças abaixo. Não há aprovação integral de 0.6. Os estados técnicos ficam no [índice](RULES_INDEX.md).

## Decisões para RF10 · Simplification & Stability

|Referência da 0.5|Contrato para esta etapa e observação de aceite|
|---|---|
|R-03/04/12/15/16/28–30, AC-01/17|Uma janela com SFX, Ambience e Music. O canal ativo ocupa a área de trabalho. Trocar aba preserva as vozes. Saem Studio/Live, Edit Mode, monitores, seletor global e painéis permanentes de Library e Inspector. Mixer, mute e Stop All ficam ao alcance em qualquer aba. A alternância de motor Native (R-02) é independente.|
|R-05–09/26, AC-02–05/15|Manter coleções por mundo e referências aos arquivos do Foundry. Importar, localizar, organizar, editar e ouvir prévia privada sob demanda. Acessar playlists nativas sem alterar a original nem copiar mídia. Excluir vínculo preserva arquivo. Excluir recurso em uso continua bloqueado.|
|R-10–11/26/31, AC-06/15/18|Clique toca SFX. Clique direito autorizado oferece renomear, trocar ícone e excluir botão. Preservar imagens, grupos e favoritos. A autorização independe de modo visual e deve valer também na chamada direta. Ajustar reprodução não salva preset.|
|R-13–18/23–27/32, AC-07/09/13–15/19|Manter camadas simultâneas, mixes, playlists, reprodução manual, sessão compartilhada e mix pessoal. Duração desconhecida deve ser distinguível de zero. Após a carga, usar a duração real disponível. Falhas precisam ser identificáveis. Stop All interrompe o coletivo.|
|R-14/17–23/31–32, AC-08/10–13/16/18|Adiar Director, vínculos automáticos de cena, combate e demais automações dependentes. Nenhuma retomada automática por contexto. Preservar dados existentes. Suspensos os trechos de aceite que exigem esses recursos, inclusive indicadores automáticos.|

## Fronteiras e propostas

A prioridade de [RF09](docs/decisions/2026-12-15-rf09-priority.md) e a exigência de Soundscapes na V1 ficam superadas neste recorte. [E0](docs/evidence/E0.md) continua evidência da interface anterior. Mini-player e UX final não entram em RF10. Preservar o que já funciona sem promover propostas da 0.5 ou fechar ACs inteiros.

A direção aprovada inclui Audio Browser flutuante e arrastar áudio aos canais. RF10 mantém caminhos compactos de transição. Ficam para as próximas etapas o navegador completo, a interação geral entre fontes e canais e os demais menus. A sequência do [roadmap](ROADMAP.md) é proposta.

Q-01–12 seguem abertas no alcance residual. Q-10 perde o relock. Q-02 foi resolvida para Music por Pam nesta sessão (15/12/2026), após reprodução em echoes-test. Play autorizado retoma apenas música após Stop All, mantendo suspensas as automações. Native continua bloqueando a reprodução do módulo. O tratamento da prévia segue aberto. Q-05/07/08/11/12 seguem pertinentes a fila, autoridade, fontes, sincronização e falhas. O adiamento de automações não decide políticas de combate, cena ou override.
