import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { BAIXADA_PADRAO, baixadaFilterValues, type Baixada, type SelecaoBaixada } from "./baixada";

// ─── Tipos ────────────────────────────────────────────────────

export type ProdutividadeConfig = {
  /** Meta mensal de OS por baixada e mês. Chave `chaveMetaMes(baixada, "AAAA-MM")` → quantidade esperada. */
  metasMensais: Record<string, number>;
  /** Meta individual (mensal) por colaborador. Chave = id_recurso (ID único, sem baixada). */
  metasIndividuais: Record<string, number>;
  /** Máximo de corretivas esperado no mês, por baixada (0 = não configurado). */
  maxCorretivasMes: Record<Baixada, number>;
  /** Intervalo (segundos) global da rotação das comparações dos KPIs. */
  intervaloKpisSeg: number;
};

export const CONFIG_PADRAO: ProdutividadeConfig = {
  metasMensais: {},
  metasIndividuais: {},
  maxCorretivasMes: { 1: 0, 2: 0 },
  intervaloKpisSeg: 10,
};

export const OPCOES_INTERVALO_KPI = [5, 10, 15, 20, 30, 60] as const;

export const CONFIG_QUERY_KEY = ["produtividade-config"] as const;

/** Chave de `metasMensais` para uma baixada + mês ("AAAA-MM"). */
export function chaveMetaMes(baixada: Baixada, mes: string): string {
  return `${baixada}:${mes}`;
}

export function metaMensal(config: ProdutividadeConfig, baixada: Baixada, mes: string): number {
  return Number(config.metasMensais[chaveMetaMes(baixada, mes)]) || 0;
}

// ─── Classificação de tipo de serviço ─────────────────────────

export const TIPO_SERVICO_MAP: Record<string, string> = {
  "MANUTENÇÃO PREVENTIVA POR FREQUÊNCIA": "Preventiva",
  "MANUTENÇÃO PREVENTIVA POR CONDIÇÃO": "Preventiva",
  "MANUTENÇÃO CORRETIVA EMERGENCIAL": "Corretiva Emergencial",
  "MANUTENÇÃO CORRETIVA PROGRAMADA": "Corretiva Programada",
  "ENGENHARIA DE MANUTENÇÃO": "Engenharia de Manutenção",
  "MANUTENÇÃO PREDITIVA": "Preditiva",
  SERVIÇOS: "Serviços",
};

/** Rótulo "mostrado" no dashboard (Preventiva une Frequência + Condição). */
export const TIPO_SERVICO_ROTULO: Record<string, string> = {
  "Preventiva por Frequência": "Preventiva",
  "Preventiva por Condição": "Preventiva",
  Preventiva: "Preventiva",
  "Corretiva Emergencial": "Corretiva",
  "Corretiva Programada": "Corretiva",
  "Engenharia de Manutenção": "Engenharia de Manutenção",
  Preditiva: "Preditiva",
  Serviços: "Serviços",
  Outro: "Outros",
};

export const TIPO_SERVICO_KEYS = Object.keys(TIPO_SERVICO_MAP);

export function normalizarTipo(tipo: string | null | undefined): string {
  return (tipo || "").toUpperCase().trim();
}

/** Corretiva = Corretiva Emergencial + Corretiva Programada. */
export function ehCorretiva(tipoNorm: string): boolean {
  return (
    tipoNorm === "MANUTENÇÃO CORRETIVA EMERGENCIAL" ||
    tipoNorm === "MANUTENÇÃO CORRETIVA PROGRAMADA"
  );
}

/** Preventiva = Frequência + Condição. */
export function ehPreventiva(tipoNorm: string): boolean {
  return (
    tipoNorm === "MANUTENÇÃO PREVENTIVA POR FREQUÊNCIA" ||
    tipoNorm === "MANUTENÇÃO PREVENTIVA POR CONDIÇÃO"
  );
}

/** Melhoria = Engenharia de Manutenção. */
export function ehMelhoria(tipoNorm: string): boolean {
  return tipoNorm === "ENGENHARIA DE MANUTENÇÃO";
}

export function rotuloTipo(tipoNorm: string): string {
  if (!tipoNorm) return "Outros";
  if (ehPreventiva(tipoNorm)) return "Preventiva";
  if (ehCorretiva(tipoNorm)) return "Corretiva";
  if (ehMelhoria(tipoNorm)) return "Engenharia de Manutenção";
  return TIPO_SERVICO_MAP[tipoNorm] || "Outros";
}

// ─── Datas / período ──────────────────────────────────────────

export function diasNoMes(ano: number, mes: number): number {
  return new Date(ano, mes, 0).getDate();
}

export function chaveMes(dataISO: string): string {
  return dataISO.slice(0, 7);
}

export function adicionarDias(dataISO: string, dias: number): string {
  const [a, m, d] = dataISO.split("-").map(Number);
  const dt = new Date(a, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate(),
  ).padStart(2, "0")}`;
}

/** Desloca uma data ISO em meses calendário (clamp no dia do mês). */
export function adicionarMeses(dataISO: string, meses: number): string {
  const [a, m, d] = dataISO.split("-").map(Number);
  const alvo = new Date(a, m - 1 + meses, 1);
  const ultimo = diasNoMes(alvo.getFullYear(), alvo.getMonth() + 1);
  alvo.setDate(Math.min(d, ultimo));
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, "0")}-${String(
    alvo.getDate(),
  ).padStart(2, "0")}`;
}

function agruparPorMes(datas: string[]): Map<string, number> {
  const porMes = new Map<string, number>();
  for (const d of datas) {
    if (!d) continue;
    const mes = chaveMes(d);
    porMes.set(mes, (porMes.get(mes) || 0) + 1);
  }
  return porMes;
}

// ─── Metas proporcionais ao período ───────────────────────────

/**
 * Meta total proporcional ao período: para cada mês presente no período e
 * cada baixada selecionada, considera (dias do período naquele mês / dias do
 * mês) × meta mensal. Em "todas" soma Baixada 1 + Baixada 2.
 */
export function metaProporcional(
  config: ProdutividadeConfig,
  datas: string[],
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): number {
  let total = 0;
  for (const baixada of baixadaFilterValues(selecao)) {
    for (const [mes, qtdDias] of agruparPorMes(datas)) {
      const meta = metaMensal(config, baixada, mes);
      if (!Number.isFinite(meta) || meta <= 0) continue;
      const [a, m] = mes.split("-").map(Number);
      total += meta * (qtdDias / diasNoMes(a, m));
    }
  }
  return total;
}

function contarDiasValidos(datas: string[]): number {
  return datas.filter((d) => !!d).length;
}

/**
 * Meta individual proporcional ao período (por ID).
 * A meta individual é mensal: vale (dias do período no mês / dias do mês) × meta.
 * Quando o período cruza meses, soma a fração de cada mês.
 */
export function metaIndividualPeriodo(
  config: ProdutividadeConfig,
  idRecurso: number | string,
  datas: string[],
): number {
  const meta = Number(config.metasIndividuais[String(idRecurso)]);
  if (!Number.isFinite(meta) || meta <= 0) return 0;
  let total = 0;
  for (const [mes, qtdDias] of agruparPorMes(datas)) {
    const [a, m] = mes.split("-").map(Number);
    total += meta * (qtdDias / diasNoMes(a, m));
  }
  return total;
}

/** Meta diária proporcional (meta do período / dias do período). */
export function metaDiariaProporcional(
  config: ProdutividadeConfig,
  datas: string[],
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): number {
  const dias = contarDiasValidos(datas);
  if (dias === 0) return 0;
  return metaProporcional(config, datas, selecao) / dias;
}

/** Meta diária de um dia específico (soma das metas mensais / dias do mês). */
export function metaDiariaDoDia(
  config: ProdutividadeConfig,
  dataISO: string,
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): number {
  const mes = chaveMes(dataISO);
  const [a, m] = mes.split("-").map(Number);
  let soma = 0;
  for (const baixada of baixadaFilterValues(selecao)) {
    const meta = metaMensal(config, baixada, mes);
    if (Number.isFinite(meta) && meta > 0) soma += meta;
  }
  return soma / diasNoMes(a, m);
}

/** Limite de corretivas proporcional ao período (soma das baixadas em "todas"). */
export function limiteCorretivasPeriodo(
  config: ProdutividadeConfig,
  datas: string[],
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): number {
  let total = 0;
  for (const baixada of baixadaFilterValues(selecao)) {
    const limite = Number(config.maxCorretivasMes[baixada]);
    if (!Number.isFinite(limite) || limite <= 0) continue;
    for (const [mes, qtdDias] of agruparPorMes(datas)) {
      const [a, m] = mes.split("-").map(Number);
      total += limite * (qtdDias / diasNoMes(a, m));
    }
  }
  return total;
}

/** Limite diário de corretivas (média no período). */
export function limiteCorretivasDiario(
  config: ProdutividadeConfig,
  datas: string[],
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): number {
  const dias = contarDiasValidos(datas);
  if (dias === 0) return 0;
  return limiteCorretivasPeriodo(config, datas, selecao) / dias;
}

export function temMetaConfigurada(
  config: ProdutividadeConfig,
  datas: string[],
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): boolean {
  return metaProporcional(config, datas, selecao) > 0;
}

export type FaltaBaixada = { baixada: Baixada; meses: string[] };

/** Baixadas sem meta mensal em algum mês do período (usado no aviso de "Baixada"). */
export function faltasMetaMensal(
  config: ProdutividadeConfig,
  datas: string[],
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): FaltaBaixada[] {
  const meses = [...agruparPorMes(datas).keys()];
  const faltas: FaltaBaixada[] = [];
  for (const baixada of baixadaFilterValues(selecao)) {
    const mesesFaltando = meses.filter((mes) => metaMensal(config, baixada, mes) <= 0);
    if (mesesFaltando.length > 0) faltas.push({ baixada, meses: mesesFaltando });
  }
  return faltas;
}

/** Baixadas sem limite de corretivas configurado (usado no aviso de "Baixada"). */
export function faltasLimiteCorretivas(
  config: ProdutividadeConfig,
  selecao: SelecaoBaixada = BAIXADA_PADRAO,
): Baixada[] {
  return baixadaFilterValues(selecao).filter(
    (baixada) => !(Number(config.maxCorretivasMes[baixada]) > 0),
  );
}

// ─── Carga / persistência ─────────────────────────────────────

function numeroSeguro(valor: unknown, padrao: number): number {
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? n : padrao;
}

async function carregarConfig(): Promise<ProdutividadeConfig> {
  const config: ProdutividadeConfig = {
    ...CONFIG_PADRAO,
    metasMensais: {},
    metasIndividuais: {},
    maxCorretivasMes: { 1: 0, 2: 0 },
  };

  const [cfgRes, mensaisRes, individuaisRes] = await Promise.all([
    supabase
      .from("field_config")
      .select("max_corretivas_mes_b1, max_corretivas_mes_b2, intervalo_kpis_seg")
      .eq("id", 1)
      .maybeSingle(),
    supabase.from("field_metas_mensais").select("baixada, mes, meta"),
    supabase.from("field_metas_individuais").select("id_recurso, meta"),
  ]);

  if (!cfgRes.error && cfgRes.data) {
    config.maxCorretivasMes[1] = Math.floor(numeroSeguro(cfgRes.data.max_corretivas_mes_b1, 0));
    config.maxCorretivasMes[2] = Math.floor(numeroSeguro(cfgRes.data.max_corretivas_mes_b2, 0));
    config.intervaloKpisSeg = Math.floor(
      numeroSeguro(cfgRes.data.intervalo_kpis_seg, CONFIG_PADRAO.intervaloKpisSeg),
    );
  }

  if (!mensaisRes.error) {
    for (const row of mensaisRes.data || []) {
      const meta = numeroSeguro(row.meta, 0);
      const baixada = Number(row.baixada);
      if (meta > 0 && (baixada === 1 || baixada === 2)) {
        config.metasMensais[chaveMetaMes(baixada, row.mes)] = meta;
      }
    }
  }

  if (!individuaisRes.error) {
    for (const row of individuaisRes.data || []) {
      const meta = numeroSeguro(row.meta, 0);
      if (meta > 0) config.metasIndividuais[String(row.id_recurso)] = meta;
    }
  }

  return config;
}

export function useProdutividadeConfig() {
  return useQuery({
    queryKey: CONFIG_QUERY_KEY,
    queryFn: carregarConfig,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export type ConfigParcial = Partial<
  Pick<
    ProdutividadeConfig,
    "metasMensais" | "metasIndividuais" | "maxCorretivasMes" | "intervaloKpisSeg"
  >
>;

/**
 * Persiste alterações e atualiza o cache compartilhado, para que Dashboard e
 * dialog de Configurações enxerguem o novo valor imediatamente.
 */
export async function salvarConfig(
  client: QueryClient,
  patch: ConfigParcial,
): Promise<ProdutividadeConfig> {
  const atual = client.getQueryData<ProdutividadeConfig>(CONFIG_QUERY_KEY) ?? CONFIG_PADRAO;
  const proxima: ProdutividadeConfig = { ...atual, ...patch };

  const updates: Record<string, unknown> = {};
  if (patch.maxCorretivasMes) {
    if (patch.maxCorretivasMes[1] !== undefined) {
      updates.max_corretivas_mes_b1 = Math.max(0, Math.floor(patch.maxCorretivasMes[1]));
    }
    if (patch.maxCorretivasMes[2] !== undefined) {
      updates.max_corretivas_mes_b2 = Math.max(0, Math.floor(patch.maxCorretivasMes[2]));
    }
  }
  if (patch.intervaloKpisSeg !== undefined) updates.intervalo_kpis_seg = patch.intervaloKpisSeg;

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase.from("field_config").upsert(
      {
        id: 1,
        ...updates,
      },
      { onConflict: "id" },
    );
    if (error) throw new Error(error.message);
  }

  if (patch.metasMensais) {
    const existentes = await supabase.from("field_metas_mensais").select("baixada, mes");
    if (existentes.error) throw new Error(existentes.error.message);
    const parseChave = (chave: string): { baixada: Baixada; mes: string } | null => {
      const [b, mes] = chave.split(":");
      if ((b === "1" || b === "2") && mes) return { baixada: Number(b) as Baixada, mes };
      return null;
    };
    const conhecidos = (existentes.data || []).map((r) =>
      chaveMetaMes(Number(r.baixada) as Baixada, r.mes),
    );

    const remover = conhecidos
      .filter((c) => !(c in patch.metasMensais!) || Number(patch.metasMensais![c]) <= 0)
      .map(parseChave)
      .filter((p): p is { baixada: Baixada; mes: string } => p !== null);
    // Delete por par (baixada, mes): nunca apagar a meta da outra baixada.
    for (const par of remover) {
      const { error } = await supabase
        .from("field_metas_mensais")
        .delete()
        .eq("baixada", par.baixada)
        .eq("mes", par.mes);
      if (error) throw new Error(error.message);
    }

    const gravar = Object.entries(patch.metasMensais)
      .map(([chave, meta]) => {
        const par = parseChave(chave);
        return par ? { baixada: par.baixada, mes: par.mes, meta: Number(meta) } : null;
      })
      .filter((l): l is { baixada: Baixada; mes: string; meta: number } =>
        Boolean(l && Number.isFinite(l.meta) && l.meta > 0),
      );
    if (gravar.length > 0) {
      const { error } = await supabase
        .from("field_metas_mensais")
        .upsert(gravar, { onConflict: "baixada,mes" });
      if (error) throw new Error(error.message);
    }
  }

  if (patch.metasIndividuais) {
    const existentes = await supabase.from("field_metas_individuais").select("id_recurso");
    if (existentes.error) throw new Error(existentes.error.message);
    const conhecidos = new Set((existentes.data || []).map((r) => Number(r.id_recurso)));

    const remover = [...conhecidos].filter(
      (id) =>
        !(String(id) in patch.metasIndividuais!) ||
        Number(patch.metasIndividuais![String(id)]) <= 0,
    );
    if (remover.length > 0) {
      const { error } = await supabase
        .from("field_metas_individuais")
        .delete()
        .in("id_recurso", remover);
      if (error) throw new Error(error.message);
    }
    const gravar = Object.entries(patch.metasIndividuais)
      .map(([id, meta]) => ({ id_recurso: Number(id), meta: Number(meta) }))
      .filter((l) => Number.isFinite(l.id_recurso) && l.meta > 0);
    if (gravar.length > 0) {
      const { error } = await supabase
        .from("field_metas_individuais")
        .upsert(gravar, { onConflict: "id_recurso" });
      if (error) throw new Error(error.message);
    }
  }

  client.setQueryData<ProdutividadeConfig>(CONFIG_QUERY_KEY, proxima);
  return proxima;
}

export function useSalvarConfig() {
  const client = useQueryClient();
  return useCallback((patch: ConfigParcial) => salvarConfig(client, patch), [client]);
}
