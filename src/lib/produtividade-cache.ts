import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { applyBaixadaFilter, baixadaFilterValues, type SelecaoBaixada } from "@/lib/baixada";
import type { FieldAtividade, FieldDia, FieldEquipe } from "@/components/produtividade-dashboard";
import { mesclarIntervalos, type Intervalo } from "@/lib/produtividade-cache-intervalos";

export {
  cobreJanela,
  janelasFaltantes,
  mesclarIntervalos,
  type Intervalo,
} from "@/lib/produtividade-cache-intervalos";

// ─── Constantes ──────────────────────────────────────────────

const PAGINA = 1000;
/** Poucas páginas por vez: paraleliza sem explodir o banco nem o cliente. */
const CONCORRENCIA = 3;

const DIAS_SELECT = "id,data,baixada,criado_em,observacao_geral,vinculo_revisado";
const EQUIPES_SELECT = "id,dia_id,nome_equipe,tecnicos,field_dias!inner(data,baixada)";
const ATIVIDADES_SELECT =
  "id,dia_id,id_recurso,equipe_id,coletor_origem_id_recurso,ordem_manutencao,status,tipo_atividade,texto_breve,planta,area_trabalho,inicio,fim,duracao_min,field_dias!inner(data,baixada)";

// ─── Tipos ───────────────────────────────────────────────────

export type Recurso = { id_recurso: number; nome: string };

export type CacheEntry = {
  todasDatas: string[];
  recursosList: Recurso[];
  dias: FieldDia[];
  equipes: FieldEquipe[];
  atividades: FieldAtividade[];
  /** Intervalos de datas já carregados em dias/equipes/atividades (mesclados). */
  intervalos: Intervalo[];
  todasDatasCarregadas: boolean;
  recursosCarregados: boolean;
};

// ─── Funções puras de cobertura / mesclagem ──────────────────

function entradaVazia(): CacheEntry {
  return {
    todasDatas: [],
    recursosList: [],
    dias: [],
    equipes: [],
    atividades: [],
    intervalos: [],
    todasDatasCarregadas: false,
    recursosCarregados: false,
  };
}

function mesclarPorId<T extends { id: number }>(atuais: T[], novos: T[]): T[] {
  const mapa = new Map<number, T>();
  for (const row of atuais) mapa.set(row.id, row);
  for (const row of novos) mapa.set(row.id, row);
  return [...mapa.values()];
}

// ─── Paginação paralela ──────────────────────────────────────

type Pagina<T> = { rows: T[]; count: number | null };

async function buscarPaginado<T>(pagina: (de: number) => Promise<Pagina<T>>): Promise<T[]> {
  const primeira = await pagina(0);
  if (primeira.count !== null) {
    const totalPaginas = Math.ceil(primeira.count / PAGINA);
    const resto: T[] = [];
    for (let i = 1; i < totalPaginas; i += CONCORRENCIA) {
      const lote = await Promise.all(
        Array.from({ length: Math.min(CONCORRENCIA, totalPaginas - i) }, (_, j) =>
          pagina((i + j) * PAGINA),
        ),
      );
      for (const res of lote) resto.push(...res.rows);
    }
    return [...primeira.rows, ...resto];
  }
  // Sem count, continua em lotes pequenos e para na primeira página incompleta.
  const linhas = [...primeira.rows];
  if (primeira.rows.length < PAGINA) return linhas;
  for (let inicio = 1; ; inicio += CONCORRENCIA) {
    const quantidade = CONCORRENCIA;
    const lote = await Promise.all(
      Array.from({ length: quantidade }, (_, j) => pagina((inicio + j) * PAGINA)),
    );
    let terminou = false;
    for (const res of lote) {
      linhas.push(...res.rows);
      if (res.rows.length < PAGINA) {
        terminou = true;
        break;
      }
    }
    if (terminou) break;
  }
  return linhas;
}

function filtroBaixadaJoin<
  Q extends { eq: (c: string, v: unknown) => Q; in: (c: string, v: unknown[]) => Q },
>(query: Q, baixada: SelecaoBaixada): Q {
  const vals = baixadaFilterValues(baixada);
  return vals.length === 1
    ? query.eq("field_dias.baixada", vals[0])
    : query.in("field_dias.baixada", vals);
}

async function buscarTodasDatas(baixada: SelecaoBaixada): Promise<string[]> {
  const rows = await buscarPaginado<string>(async (de) => {
    let q = supabase
      .from("field_dias")
      .select("id,data", { count: de === 0 ? "exact" : undefined })
      .order("data", { ascending: false })
      .order("id")
      .range(de, de + PAGINA - 1);
    q = applyBaixadaFilter(q, baixada);
    const { data, count, error } = await q;
    if (error) throw new Error(error.message);
    return { rows: (data || []).map((d) => d.data as string), count };
  });
  return [...new Set(rows)].sort().reverse();
}

async function buscarRecursos(): Promise<Recurso[]> {
  const { data, error } = await supabase.from("field_recursos").select("*");
  if (error) {
    console.warn(
      "Falha ao carregar field_recursos (nomes de técnicos virarão IDs):",
      error.message,
    );
    return [];
  }
  return (data || []) as Recurso[];
}

async function buscarDias(baixada: SelecaoBaixada, janela: Intervalo): Promise<FieldDia[]> {
  return buscarPaginado<FieldDia>(async (de) => {
    let q = supabase
      .from("field_dias")
      .select(DIAS_SELECT, { count: de === 0 ? "exact" : undefined })
      .gte("data", janela.inicio)
      .lte("data", janela.fim)
      .order("data", { ascending: false })
      .order("id")
      .range(de, de + PAGINA - 1);
    q = applyBaixadaFilter(q, baixada);
    const { data, count, error } = await q;
    if (error) throw new Error(error.message);
    return { rows: (data || []) as FieldDia[], count };
  });
}

async function buscarEquipes(baixada: SelecaoBaixada, janela: Intervalo): Promise<FieldEquipe[]> {
  return buscarPaginado<FieldEquipe>(async (de) => {
    let q = supabase
      .from("field_equipes")
      .select(EQUIPES_SELECT, { count: de === 0 ? "exact" : undefined })
      .gte("field_dias.data", janela.inicio)
      .lte("field_dias.data", janela.fim)
      .order("id")
      .range(de, de + PAGINA - 1);
    q = filtroBaixadaJoin(q, baixada);
    const { data, count, error } = await q;
    if (error) throw new Error(error.message);
    return {
      rows: (data || []).map(({ field_dias: _dia, ...equipe }) => equipe as unknown as FieldEquipe),
      count,
    };
  });
}

async function buscarAtividades(
  baixada: SelecaoBaixada,
  janela: Intervalo,
): Promise<FieldAtividade[]> {
  return buscarPaginado<FieldAtividade>(async (de) => {
    let q = supabase
      .from("field_atividades")
      .select(ATIVIDADES_SELECT, { count: de === 0 ? "exact" : undefined })
      .gte("field_dias.data", janela.inicio)
      .lte("field_dias.data", janela.fim)
      .order("id")
      .range(de, de + PAGINA - 1);
    q = filtroBaixadaJoin(q, baixada);
    const { data, count, error } = await q;
    if (error) throw new Error(error.message);
    return {
      rows: (data || []).map(
        ({ field_dias: _dia, ...atividade }) => atividade as unknown as FieldAtividade,
      ),
      count,
    };
  });
}

// ─── Cache por baixada ───────────────────────────────────────

const cache = new Map<SelecaoBaixada, CacheEntry>();
const ouvintes = new Set<() => void>();
const emAndamento = new Map<string, Promise<void>>();
let versao = 0;

function notificar() {
  for (const ouvinte of ouvintes) ouvinte();
}

export function obterVersaoCache(): number {
  return versao;
}

export function obterEntradaCache(baixada: SelecaoBaixada): CacheEntry {
  return cache.get(baixada) ?? entradaVazia();
}

/** Invalida todo o cache (Atualizar, importação, edição ou exclusão de dia). */
export function invalidarCacheProdutividade(): void {
  versao += 1;
  cache.clear();
  emAndamento.clear();
  notificar();
}

/** Inscreve componentes montados para receber novos dados sem recarregar a página. */
export function useProdutividadeCache(baixada: SelecaoBaixada): {
  entry: CacheEntry;
  versao: number;
} {
  const [, forcarRender] = useState(0);
  useEffect(() => {
    const callback = () => forcarRender((n) => n + 1);
    ouvintes.add(callback);
    return () => {
      ouvintes.delete(callback);
    };
  }, []);
  return { entry: obterEntradaCache(baixada), versao };
}

/**
 * Carrega uma janela de datas (e, na primeira vez, as listas base) para uma
 * baixada, mesclando com o que já está em cache sem duplicar linhas nem
 * duplicar requisições simultâneas para a mesma janela.
 */
export function carregarJanelaProdutividade(
  baixada: SelecaoBaixada,
  janela: Intervalo,
): Promise<void> {
  const versaoInicial = versao;
  const chave = `${versaoInicial}|${baixada}|${janela.inicio}|${janela.fim}`;
  const existente = emAndamento.get(chave);
  if (existente) return existente;

  const promessa = (async () => {
    const atual = cache.get(baixada) ?? entradaVazia();
    const [recursos, dias, equipes, atividades] = await Promise.all([
      atual.recursosCarregados ? Promise.resolve(null) : buscarRecursos(),
      buscarDias(baixada, janela),
      buscarEquipes(baixada, janela),
      buscarAtividades(baixada, janela),
    ]);
    // Uma invalidação ou troca de baixada no meio da carga descarta o resultado.
    if (versao !== versaoInicial) return;
    const destino = cache.get(baixada) ?? entradaVazia();
    cache.set(baixada, {
      todasDatas: destino.todasDatas,
      recursosList: recursos ?? destino.recursosList,
      todasDatasCarregadas: destino.todasDatasCarregadas,
      recursosCarregados: destino.recursosCarregados || recursos !== null,
      dias: mesclarPorId(destino.dias, dias).sort(
        (a, b) => b.data.localeCompare(a.data) || a.id - b.id,
      ),
      equipes: mesclarPorId(destino.equipes, equipes).sort((a, b) => a.id - b.id),
      atividades: mesclarPorId(destino.atividades, atividades).sort((a, b) => a.id - b.id),
      intervalos: mesclarIntervalos(destino.intervalos, janela),
    });
    notificar();
  })().finally(() => {
    if (emAndamento.get(chave) === promessa) emAndamento.delete(chave);
  });

  emAndamento.set(chave, promessa);
  return promessa;
}

/** Carrega a lista completa de datas sem bloquear a primeira tela do dashboard. */
export function carregarTodasDatasProdutividade(baixada: SelecaoBaixada): Promise<void> {
  const versaoInicial = versao;
  const chave = `${versaoInicial}|${baixada}|datas`;
  const existente = emAndamento.get(chave);
  if (existente) return existente;

  const atual = cache.get(baixada) ?? entradaVazia();
  if (atual.todasDatasCarregadas) return Promise.resolve();

  const promessa = (async () => {
    const todasDatas = await buscarTodasDatas(baixada);
    if (versao !== versaoInicial) return;
    const destino = cache.get(baixada) ?? entradaVazia();
    cache.set(baixada, { ...destino, todasDatas, todasDatasCarregadas: true });
    notificar();
  })().finally(() => {
    if (emAndamento.get(chave) === promessa) emAndamento.delete(chave);
  });

  emAndamento.set(chave, promessa);
  return promessa;
}
