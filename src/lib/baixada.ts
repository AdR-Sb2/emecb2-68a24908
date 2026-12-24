export const BAIXADA_VALUES = [1, 2] as const;

export type Baixada = (typeof BAIXADA_VALUES)[number];
/** "todas" = filtro combinado (B1+B2). Nunca persistir isso como valor de registro. */
export type SelecaoBaixada = Baixada | "todas";

export const BAIXADA_STORAGE_KEY = "produtividade.baixada";
export const BAIXADA_PADRAO: Baixada = 2;

export const OPCOES_SUPERINTENDENCIA_USUARIO = [
  { value: "baixada_1", label: "Baixada 1" },
  { value: "baixada_2", label: "Baixada 2" },
  { value: "baixadas", label: "Baixadas" },
] as const;

export type SuperintendenciaUsuario = (typeof OPCOES_SUPERINTENDENCIA_USUARIO)[number]["value"];

export function parseSuperintendenciaUsuario(value: unknown): SuperintendenciaUsuario | null {
  return OPCOES_SUPERINTENDENCIA_USUARIO.find((option) => option.value === value)?.value ?? null;
}

export function superintendenciaParaSelecaoBaixada(value: unknown): SelecaoBaixada | null {
  switch (parseSuperintendenciaUsuario(value)) {
    case "baixada_1":
      return 1;
    case "baixada_2":
      return 2;
    case "baixadas":
      return "todas";
    default:
      return null;
  }
}

/** Rotas onde o seletor de baixada está habilitado (filtro ativo). */
export const ROTAS_BAIXADA_HABILITADA = ["/produtividade", "/backlog"] as const;

export type OpcaoBaixada = { value: SelecaoBaixada; label: string; shortLabel: string };

export const OPCOES_BAIXADA: OpcaoBaixada[] = [
  { value: 1, label: "Baixada 1", shortLabel: "B1" },
  { value: 2, label: "Baixada 2", shortLabel: "B2" },
  { value: "todas", label: "Baixada", shortLabel: "B1+B2" },
];

export function isBaixada(value: unknown): value is Baixada {
  return value === 1 || value === 2;
}

export function isSelecaoBaixada(value: unknown): value is SelecaoBaixada {
  return isBaixada(value) || value === "todas";
}

export function parseSelecaoBaixada(value: unknown): SelecaoBaixada | null {
  if (value === "todas") return "todas";
  if (value === 1 || value === "1") return 1;
  if (value === 2 || value === "2") return 2;
  return null;
}

export function baixadaLabel(value: SelecaoBaixada): string {
  if (value === "todas") return "Baixada";
  return value === 1 ? "Baixada 1" : "Baixada 2";
}

export function baixadaShortLabel(value: Baixada): string {
  return value === 1 ? "B1" : "B2";
}

export function baixadaSelecionadaEhRegistro(selecao: SelecaoBaixada): selecao is Baixada {
  return selecao === 1 || selecao === 2;
}

/** Aplica filtro de baixada em uma query do Supabase (tabelas com coluna `baixada`). */
export function applyBaixadaFilter<
  T extends { eq: (col: string, v: unknown) => T; in: (col: string, v: unknown[]) => T },
>(query: T, selecao: SelecaoBaixada): T {
  if (selecao === "todas") return query.in("baixada", [1, 2]);
  return query.eq("baixada", selecao);
}

/** Para joins via field_dias!inner(data,baixada) no PostgREST, use os filtros explícitos:
 *  .eq("field_dias.baixada", n) ou .in("field_dias.baixada", [1,2]) */
export function baixadaFilterValues(selecao: SelecaoBaixada): Baixada[] {
  return selecao === "todas" ? [1, 2] : [selecao];
}

export function rotaSuportaBaixada(pathname: string): boolean {
  return ROTAS_BAIXADA_HABILITADA.some(
    (rota) => pathname === rota || pathname.startsWith(`${rota}/`),
  );
}
