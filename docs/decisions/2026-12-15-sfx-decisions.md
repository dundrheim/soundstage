# Decisões de produto — recorte SFX (15/12/2026)

Registro oficial das decisões aprovadas pela responsável pelo produto (Pam) em 15/12/2026
para fechar as pendências do Soundboard SFX (RF05) antes do canal Ambience.
A RuleSpec `SS-FUNC-001 rev. 0.5` permanece preservada sem alteração (R/P/Q mantidos).

| ID | Decisão aprovada | Implementação |
|---|---|---|
| D-SFX-01 | A interrupção de SFX por botão é **coletiva**: parar um botão encerra suas instâncias em todos os clientes autorizados. | Preservada a implementação existente de `SFXManager.stopButton` + impulse `sfxStop` com autorização e `stopEpoch`. |
| D-SFX-02 | Imagens personalizadas de botão aceitam **upload**, **caminho local** do servidor e **URL** direta. | `ImportManager.uploadButtonImage` (FilePicker) e validação de caminho local/URL http(s) em `updateButton`; campo de texto + botão de upload no Inspector. |
| D-SFX-03 | Grupos permitem **criação, renomeação e exclusão** pela interface. | `ImportManager.createGroup/renameGroup/deleteGroup` e controles no Edit Mode da barra de edição. |
| D-SFX-04 | Excluir um grupo **não exclui** seus botões nem seus arquivos; os botões ficam **sem grupo**. | `deleteGroup` apenas remove o grupo do soundboard e zera `groupId` dos botões; catálogo de assets/arquivos intacto. |

## Garantias preservadas

- Todas as operações estruturais de grupo e imagem permanecem protegidas por GM + Edit Mode
  desbloqueado na interface e por verificação de GM no domínio (`ImportManager`).
- Exclusão de asset continua bloqueada enquanto houver referências (botão, camada ou faixa).
- Remoções lógicas nunca apagam arquivos físicos.
- Esquemas inseguros de imagem (`javascript:`, `data:`, etc.) continuam rejeitados.

## Estado no checkpoint RF06 (15/12/2026)

D-SFX-01 a D-SFX-04 confirmadas como implementadas e preservadas no checkpoint RF06
(branch `soundstage-premium`), sem alteração de escopo. A validação E2E RF06 do canal
Ambience permanece pendente de QA; nenhuma decisão de SFX foi alterada.
