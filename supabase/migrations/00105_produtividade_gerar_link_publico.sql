-- ============================================================
-- Migration: Permissão de gestão do link público da Produtividade
-- ============================================================
-- Reutiliza o mecanismo existente (permissions + cargo_panel_permissions),
-- seguindo o padrão de ficha_elevatoria.gerar_link_publico e
-- cronograma.gerar_link_publico.
-- A lógica de geração/leitura do token em field_config não é alterada.
-- ============================================================

INSERT INTO permissions (key, label, panel_key, is_generic)
VALUES (
  'produtividade.gerar_link_publico',
  'Link Público da Produtividade',
  'produtividade',
  false
)
ON CONFLICT (key) DO NOTHING;

-- Administrador e Supervisor (perfis de gestão) podem excluir/criar o link.
INSERT INTO cargo_panel_permissions (cargo_id, permission_id)
SELECT c.id, p.id
FROM cargos c
CROSS JOIN permissions p
WHERE c.nome IN ('Administrador', 'Supervisor')
  AND p.key = 'produtividade.gerar_link_publico'
  AND NOT EXISTS (
    SELECT 1 FROM cargo_panel_permissions cpp
    WHERE cpp.cargo_id = c.id AND cpp.permission_id = p.id
  );
