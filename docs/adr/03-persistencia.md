# ADR 03 · Dados por mundo e referências

**Proposto · R-05–08, R-26, R-31 · F4**

Importar uma playlist deve permitir editar a cópia lógica e manter os arquivos. Reescrever presets ao mover faders destruiria a configuração preparada.

Propor um agregado versionado do catálogo por mundo em ClientSettings, com referências estáveis e escrita serializada. Manter política protegida, sessão e preferências em domínios distintos. Nenhum comando operacional salva preset implicitamente. Construir o índice inverso dos dados aceitos em vez de manter dois cadastros mutáveis.

Documentos nativos como catálogo único não representam todos os vínculos e podem expor ações indesejadas. Uma chave por recurso economiza bytes por mudança mas exige consistência entre muitas escritas. Um agregado facilita validação e migração, ao custo de amplificação de escrita.

Medir F4 com acervos crescentes e usuários de permissões diferentes. Se tamanho, exposição ou latência inviabilizarem a opção, suspender adoção e comparar particionamento com ponteiro de revisão validado. Manter a cópia anterior até leitura íntegra. Nunca usar configurações compartilhadas para segredos.

**Nota E0 (15/12/2026, estático):** `ClientSettings.register` exige `DataField` (instância), `DataModel` ou função; os settings foram migrados para `foundry.data.fields.*`. A política vive em setting próprio (`permissionPolicy`), separada do catálogo. Escrita world real, visibilidade e tamanho não medidos — ver [docs/evidence/E0.md](../evidence/E0.md).
