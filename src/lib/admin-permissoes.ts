export type PermissaoCatalogoRow = {
  id: number;
  key: string;
  label: string;
  panel_key: string;
  is_generic: boolean;
};

export type EntradaCatalogoPermissao = Pick<
  PermissaoCatalogoRow,
  "key" | "label" | "panel_key" | "is_generic"
>;

export type AcaoSincronizacaoCatalogo = "nenhuma" | "atualizar_label" | "inserir";

/** Verifica se o catálogo de permissões precisa ser sincronizado no banco. */
export function acaoSincronizarPermissao(
  permissoes: readonly PermissaoCatalogoRow[],
  entrada: EntradaCatalogoPermissao,
): AcaoSincronizacaoCatalogo {
  const atual = permissoes.find((p) => p.key === entrada.key);
  if (!atual) return "inserir";
  if (
    atual.label !== entrada.label ||
    atual.panel_key !== entrada.panel_key ||
    atual.is_generic !== entrada.is_generic
  ) {
    return "atualizar_label";
  }
  return "nenhuma";
}

/** Garante que a permissão apareça no catálogo carregado, preservando as demais linhas. */
export function mesclarPermissaoNoCatalogo(
  permissoes: readonly PermissaoCatalogoRow[],
  entrada: EntradaCatalogoPermissao,
  idProvisorio = -100,
): PermissaoCatalogoRow[] {
  const atual = permissoes.find((p) => p.key === entrada.key);
  if (atual) {
    return permissoes.map((p) => (p.key === entrada.key ? { ...p, ...entrada } : p));
  }
  return [...permissoes, { ...entrada, id: idProvisorio }];
}
