/** Mesma aritmética de datas de src/lib/produtividade-config.ts, sem dependências. */
function adicionarDias(dataISO: string, dias: number): string {
  const [a, m, d] = dataISO.split("-").map(Number);
  const dt = new Date(a, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate(),
  ).padStart(2, "0")}`;
}

export type Intervalo = { inicio: string; fim: string };
export type Cobertura = { intervalos: Intervalo[] };

/** Mescla intervalos sobrepostos ou adjacentes (ISO YYYY-MM-DD). */
export function mesclarIntervalos(intervalos: Intervalo[], novo: Intervalo): Intervalo[] {
  const ordenados = [...intervalos, novo].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const saida: Intervalo[] = [];
  for (const iv of ordenados) {
    const ult = saida.at(-1);
    if (ult && iv.inicio <= adicionarDias(ult.fim, 1)) {
      if (iv.fim > ult.fim) ult.fim = iv.fim;
    } else {
      saida.push({ ...iv });
    }
  }
  return saida;
}

/** Verdadeiro quando todo o intervalo [inicio, fim] já foi carregado. */
export function cobreJanela(entry: Cobertura, inicio: string, fim: string): boolean {
  if (!inicio || !fim || inicio > fim) return true;
  return entry.intervalos.some((iv) => iv.inicio <= inicio && iv.fim >= fim);
}

/** Subtrai os intervalos já carregados de [inicio, fim], devolvendo os buracos. */
export function janelasFaltantes(entry: Cobertura, inicio: string, fim: string): Intervalo[] {
  if (!inicio || !fim || inicio > fim) return [];
  const faltantes: Intervalo[] = [];
  let atual = inicio;
  for (const iv of [...entry.intervalos].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    if (iv.fim < atual) continue;
    if (iv.inicio > fim) break;
    if (iv.inicio > atual) {
      faltantes.push({ inicio: atual, fim: adicionarDias(iv.inicio, -1) });
    }
    if (iv.fim >= atual) atual = adicionarDias(iv.fim, 1);
    if (atual > fim) break;
  }
  if (atual <= fim) faltantes.push({ inicio: atual, fim });
  return faltantes;
}
