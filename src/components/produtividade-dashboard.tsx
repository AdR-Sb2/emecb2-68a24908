import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ChevronRight,
  ClipboardList,
  Clock,
  Flame,
  GitMerge,
  Hammer,
  ListChecks,
  Loader2,
  RefreshCw,
  Target,
  Trophy,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  carregarTodasDatasProdutividade,
  carregarJanelaProdutividade,
  cobreJanela,
  invalidarCacheProdutividade,
  janelasFaltantes,
  obterEntradaCache,
  obterVersaoCache,
  useProdutividadeCache,
} from "@/lib/produtividade-cache";
import {
  equipeChaveFinal,
  equipeIndiceCor,
  equipeRotuloFinal,
  integranteChaveFinal,
  integranteRotuloFinal,
} from "@/lib/equipe-utils";
import { useEquipeAliases } from "@/hooks/use-equipe-aliases";
import { useAuth } from "@/lib/auth";
import { getPermissoesCargo, temPermissao } from "@/lib/permissoes";
import { toast } from "sonner";
import {
  UnificarEquipesDialog,
  type EquipeGerenciavel,
} from "@/components/unificar-equipes-dialog";
import {
  CONFIG_PADRAO,
  adicionarDias,
  adicionarMeses,
  ehCorretiva,
  ehMelhoria,
  ehPreventiva,
  faltasLimiteCorretivas,
  faltasMetaMensal,
  limiteCorretivasPeriodo,
  metaDiariaProporcional,
  metaIndividualPeriodo,
  metaProporcional,
  normalizarTipo,
  temMetaConfigurada,
  useProdutividadeConfig,
  type ProdutividadeConfig,
} from "@/lib/produtividade-config";
import { baixadaShortLabel, type Baixada, type SelecaoBaixada } from "@/lib/baixada";
import { atividadePertenceEquipe } from "@/lib/produtividade-vinculos";
import { isOrdemServicoContabilizada } from "@/lib/produtividade-os";
import { supabase } from "@/lib/supabase";
import type { OsMesAdicionado } from "@/lib/produtividade-mes";

// ─── Tipos ────────────────────────────────────────────────────

export type FieldDia = {
  id: number;
  data: string;
  baixada?: number;
  criado_em: string;
  observacao_geral: string;
  vinculo_revisado?: boolean;
};

export type FieldEquipe = {
  id: number;
  dia_id: number;
  nome_equipe: string;
  tecnicos: number[];
};

export type FieldAtividade = {
  id: number;
  dia_id: number;
  id_recurso: number;
  equipe_id?: number | null;
  coletor_origem_id_recurso?: number | null;
  id_atividade: number;
  ordem_manutencao: number;
  status: string;
  tipo_atividade: string;
  prioridade: string;
  area_trabalho: string;
  texto_breve: string;
  centro_trabalho: string;
  criticidade: string;
  parada: boolean;
  inicio: string | null;
  fim: string | null;
  duracao_min: number | null;
  motivo_paralisacao: string;
  planta: string;
  cidade: string;
};

export type Periodo = {
  type: "day" | "7" | "30" | "mes" | "custom";
  date?: string;
  mes?: string;
  inicio?: string;
  fim?: string;
};

/** O.S. agrupada por OM/ID com status, HH, categoria e vínculos. */
export type OsAgrupada = {
  key: string;
  om: number;
  concluida: boolean;
  suspensa: boolean;
  cancelada: boolean;
  hh: number;
  corretiva: boolean;
  preventiva: boolean;
  melhoria: boolean;
  categoria: string;
  datas: string[];
  diaIds: number[];
  texto: string;
  planta: string;
  area: string;
  equipes: string[];
  tecnicos: number[];
  participantes: number[];
  hhPorTecnico: Record<number, number>;
  atividades: FieldAtividade[];
  /** O.S. com alguma atividade desvinculada de todo técnico. */
  desvinculada: boolean;
};

type Metricas = {
  osExec: number;
  osSusp: number;
  osCanc: number;
  osTotal: number;
  hhExec: number;
  hhCorretiva: number;
  hhMelhoria: number;
  corretivas: number;
};

type ComparacaoDef = { id: string; rotulo: string; curto: string };
type ImportacaoMes = { id: number; mes: string; baixada: Baixada };
type OsMesAdicionadoDashboard = OsMesAdicionado & { id: number; importacao_id: number };

// ─── Constantes ───────────────────────────────────────────────

const ATIVIDADES_ADMINISTRATIVAS = [
  "DDS",
  "ALMOÇO",
  "ALMOCO",
  "RETORNO PARA BASE",
  "MONTAR EQUIPE",
  "SEPARAR MATERIAL / FERRAMENTA",
  "SEPARAR MATERIAL / FERRAMENTAS",
  "FEEDBACK",
  "PROBLEMAS COM VEÍCULO",
  "PROBLEMAS COM VEICULO",
  "REUNIÃO",
  "REUNIÕES",
  "REUNIAO",
  "TREINAMENTO",
  "ABASTECIMENTO",
  "ABASTECIMENTO DE VEÍCULO",
  "ABASTECIMENTO DE COMBUSTÍVEL",
  "ABASTECIMENTO DE VEICULO",
  "REABASTECIMENTO",
];

const EQUIPE_COLORS = [
  { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200", hex: "#3b82f6" },
  { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", hex: "#10b981" },
  { bg: "bg-violet-50", text: "text-violet-700", border: "border-violet-200", hex: "#8b5cf6" },
  { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", hex: "#f59e0b" },
  { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-200", hex: "#f43f5e" },
  { bg: "bg-cyan-50", text: "text-cyan-700", border: "border-cyan-200", hex: "#06b6d4" },
  { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200", hex: "#f97316" },
  { bg: "bg-teal-50", text: "text-teal-700", border: "border-teal-200", hex: "#14b8a6" },
];

const CORES_CATEGORIA: Record<string, string> = {
  Corretiva: "#ef4444",
  Preventiva: "#3b82f6",
  "Engenharia de Manutenção": "#f59e0b",
  Preditiva: "#8b5cf6",
  Serviços: "#22c55e",
  Outros: "#94a3b8",
};

const CATEGORIAS = [
  "Corretiva",
  "Preventiva",
  "Engenharia de Manutenção",
  "Preditiva",
  "Serviços",
  "Outros",
];

const STATUS_OS = [
  { key: "concluida", rotulo: "Concluída" },
  { key: "andamento", rotulo: "Em andamento" },
  { key: "suspensa", rotulo: "Suspensa" },
  { key: "cancelada", rotulo: "Cancelada" },
] as const;

const MESES_BR = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const COMPARACOES: ComparacaoDef[] = [
  { id: "ontem", rotulo: "vs. ontem", curto: "ontem" },
  { id: "mes", rotulo: "vs. mesmo dia mês anterior", curto: "mês anterior" },
  { id: "media7", rotulo: "vs. média 7 dias", curto: "média 7 dias" },
  { id: "media30", rotulo: "vs. média 30 dias", curto: "média 30 dias" },
  { id: "meta", rotulo: "da meta", curto: "meta" },
  { id: "periodo", rotulo: "no período", curto: "no período" },
];

const LOOKBACK_DIAS = 75;

// ─── Helpers básicos ──────────────────────────────────────────

function getEquipeColor(chave: string) {
  return EQUIPE_COLORS[equipeIndiceCor(chave, EQUIPE_COLORS.length)];
}

function normalizeStatus(s: string): string {
  const lower = (s || "").toLowerCase().trim();
  if (lower === "concluído" || lower === "concluido") return "concluido";
  if (lower === "suspenso" || lower === "pendente") return "suspenso";
  if (lower === "cancelado") return "cancelado";
  return lower;
}

function encaixaStatus(os: OsAgrupada, status: string): boolean {
  if (status === "concluida") return os.concluida;
  if (status === "suspensa") return os.suspensa;
  if (status === "cancelada") return os.cancelada;
  if (status === "andamento") return !os.concluida && !os.suspensa && !os.cancelada;
  return true;
}

function isAtividadeAdministrativa(tipo: string | null | undefined): boolean {
  if (!tipo) return false;
  const norm = tipo.toUpperCase().trim();
  if (ATIVIDADES_ADMINISTRATIVAS.includes(norm)) return true;
  // Notas de abastecimento não são ordem de serviço de execução.
  if (norm.startsWith("ABASTECIMENTO")) return true;
  return false;
}

function chaveOs(a: FieldAtividade): string | null {
  if (!isOrdemServicoContabilizada(a.ordem_manutencao, a.tipo_atividade)) return null;
  return `om:${a.ordem_manutencao}`;
}

function formatDataBR(d: string): string {
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

function formatMesBR(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MESES_BR[m - 1] || m}/${y}`;
}

function formatMinutos(mins: number): string {
  if (!mins) return "00:00";
  const total = Math.round(mins);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatNumero(valor: number, casas = 1): string {
  if (!Number.isFinite(valor)) return "—";
  return valor.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  });
}

function rangeDatas(inicio: string, fim: string): string[] {
  const saida: string[] = [];
  if (!inicio || !fim || inicio > fim) return saida;
  let atual = inicio;
  let guarda = 0;
  while (atual <= fim && guarda < 800) {
    saida.push(atual);
    atual = adicionarDias(atual, 1);
    guarda++;
  }
  return saida;
}

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function mensagemErroCache(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function datasDoPeriodo(periodo: Periodo): string[] {
  const hoje = hojeISO();
  if (periodo.type === "day") return periodo.date ? [periodo.date] : [];
  if (periodo.type === "7") return rangeDatas(adicionarDias(hoje, -6), hoje);
  if (periodo.type === "30") return rangeDatas(adicionarDias(hoje, -29), hoje);
  if (periodo.type === "custom") return rangeDatas(periodo.inicio || "", periodo.fim || "");
  const [a, m] = periodo.mes
    ? periodo.mes.split("-").map(Number)
    : [Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7))];
  return rangeDatas(
    `${a}-${String(m).padStart(2, "0")}-01`,
    `${a}-${String(m).padStart(2, "0")}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`,
  );
}

/** Datas de referência da comparação ativa (janela anterior ao período). */
function datasReferencia(id: string, datasPeriodo: string[]): string[] {
  if (datasPeriodo.length === 0) return [];
  const inicio = datasPeriodo[0];
  switch (id) {
    case "ontem":
      return [adicionarDias(inicio, -1)];
    case "mes":
      return datasPeriodo.map((d) => adicionarMeses(d, -1));
    case "media7":
      return Array.from({ length: 7 }, (_, i) => adicionarDias(inicio, i - 7));
    case "media30":
      return Array.from({ length: 30 }, (_, i) => adicionarDias(inicio, i - 30));
    case "periodo":
      return datasPeriodo;
    default:
      return [];
  }
}

function categoriaAtividade(a: FieldAtividade): string {
  return categoriaTipoAtividade(a.tipo_atividade);
}

function categoriaTipoAtividade(tipo: string): string {
  const norm = normalizarTipo(tipo);
  if (ehCorretiva(norm)) return "Corretiva";
  if (ehPreventiva(norm)) return "Preventiva";
  if (ehMelhoria(norm)) return "Engenharia de Manutenção";
  if (norm === "MANUTENÇÃO PREDITIVA") return "Preditiva";
  if (norm === "SERVIÇOS") return "Serviços";
  return "Outros";
}

function transformarOsMes(item: OsMesAdicionadoDashboard): OsAgrupada {
  const categoria = categoriaTipoAtividade(item.tipo_atividade);
  return {
    key: `mes:${item.importacao_id}:${item.ordem_manutencao}`,
    om: item.ordem_manutencao,
    concluida:
      !item.status ||
      [
        "CONCLUIDO",
        "ENCERRADA",
        "ENCERRADA TECNICA",
        "FINALIZADA",
        "EXECUTADA",
        "REALIZADA",
      ].includes(
        item.status
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLocaleUpperCase("pt-BR")
          .trim(),
      ),
    suspensa: false,
    cancelada: false,
    hh: 0,
    corretiva: categoria === "Corretiva",
    preventiva: categoria === "Preventiva",
    melhoria: categoria === "Engenharia de Manutenção",
    categoria,
    datas: [item.data_execucao],
    diaIds: [],
    texto: item.texto_breve,
    planta: item.planta,
    area: "",
    equipes: [],
    tecnicos: [],
    participantes: [],
    hhPorTecnico: {},
    atividades: [],
    desvinculada: false,
  };
}

function corCategoria(categoria: string): string {
  return CORES_CATEGORIA[categoria] || CORES_CATEGORIA.Outros;
}

function corProgresso(pct: number): string {
  if (pct >= 100) return "#22c55e";
  if (pct >= 70) return "#f59e0b";
  return "#ef4444";
}

/** Cor do delta da comparação: verde = melhor, vermelho = pior. */
function corDelta(delta: number | null, invertido = false): string {
  if (delta === null || Math.round(delta) === 0) return "text-slate-400";
  const melhor = invertido ? delta < 0 : delta > 0;
  return melhor ? "text-emerald-600" : "text-red-500";
}

// ─── Agrupamento de O.S. ──────────────────────────────────────

function agruparAtividades(
  atividades: FieldAtividade[],
  diaPorId: Map<number, FieldDia>,
  equipes: FieldEquipe[],
  aliasesEquipes: Parameters<typeof equipeChaveFinal>[1],
  aliasesIntegrantes: Parameters<typeof equipeChaveFinal>[2],
): OsAgrupada[] {
  const mapa = new Map<string, OsAgrupada>();

  const equipesPorDia = new Map<number, Array<{ id: number; chave: string; tecnicos: number[] }>>();
  const integrantesPorRecursoDia = new Map<number, Map<number, Set<number>>>();
  for (const eq of equipes) {
    const lista = equipesPorDia.get(eq.dia_id) || [];
    lista.push({
      id: eq.id,
      chave: equipeChaveFinal(eq.nome_equipe, aliasesEquipes, aliasesIntegrantes),
      tecnicos: eq.tecnicos,
    });
    equipesPorDia.set(eq.dia_id, lista);

    let recursosDia = integrantesPorRecursoDia.get(eq.dia_id);
    if (!recursosDia) {
      recursosDia = new Map<number, Set<number>>();
      integrantesPorRecursoDia.set(eq.dia_id, recursosDia);
    }
    const tecnicosEquipe = new Set(eq.tecnicos);
    for (const recurso of tecnicosEquipe) {
      let integrantes = recursosDia.get(recurso);
      if (!integrantes) {
        integrantes = new Set<number>();
        recursosDia.set(recurso, integrantes);
      }
      for (const tecnico of tecnicosEquipe) integrantes.add(tecnico);
    }
  }

  for (const a of atividades) {
    const key = chaveOs(a);
    if (!key) continue;
    let os = mapa.get(key);
    if (!os) {
      os = {
        key,
        om: a.ordem_manutencao || 0,
        concluida: false,
        suspensa: false,
        cancelada: false,
        hh: 0,
        corretiva: false,
        preventiva: false,
        melhoria: false,
        categoria: "",
        datas: [],
        diaIds: [],
        texto: "",
        planta: "",
        area: "",
        equipes: [],
        tecnicos: [],
        participantes: [],
        hhPorTecnico: {},
        atividades: [],
        desvinculada: false,
      };
      mapa.set(key, os);
    }
    os.atividades.push(a);

    const dia = diaPorId.get(a.dia_id);
    if (dia && !os.datas.includes(dia.data)) {
      os.datas.push(dia.data);
      os.diaIds.push(a.dia_id);
    }
    if (!os.texto && a.texto_breve) os.texto = a.texto_breve;
    if (!os.planta && a.planta) os.planta = a.planta;
    if (!os.area && a.area_trabalho) os.area = a.area_trabalho;

    if (a.id_recurso == null) {
      // O.S. desvinculada de todo técnico: continua contando no período,
      // mas sem atribuição de equipe/técnico.
      if (os.om > 0) os.desvinculada = true;
    } else {
      if (!os.tecnicos.includes(a.id_recurso)) os.tecnicos.push(a.id_recurso);
      const dia = diaPorId.get(a.dia_id);
      const equipeVinculada = dia?.vinculo_revisado
        ? equipesPorDia.get(a.dia_id)?.find((equipe) => equipe.id === a.equipe_id)
        : undefined;
      const integrantes = dia?.vinculo_revisado
        ? equipeVinculada
          ? new Set(equipeVinculada.tecnicos)
          : undefined
        : integrantesPorRecursoDia.get(a.dia_id)?.get(a.id_recurso);
      for (const tecnico of integrantes?.size ? integrantes : [a.id_recurso]) {
        if (!os.participantes.includes(tecnico)) os.participantes.push(tecnico);
      }
    }

    for (const eq of equipesPorDia.get(a.dia_id) || []) {
      if (
        atividadePertenceEquipe(a, dia, { ...eq, dia_id: a.dia_id }) &&
        !os.equipes.includes(eq.chave)
      ) {
        os.equipes.push(eq.chave);
      }
    }
    if (dia?.vinculo_revisado && a.equipe_id == null && os.om > 0) os.desvinculada = true;

    const status = normalizeStatus(a.status);
    if (status === "concluido") os.concluida = true;

    const cat = categoriaAtividade(a);
    if (cat === "Corretiva") os.corretiva = true;
    else if (cat === "Preventiva") os.preventiva = true;
    else if (cat === "Engenharia de Manutenção") os.melhoria = true;
    if (!os.categoria || os.categoria === "Outros") os.categoria = cat;
    else if (cat === "Corretiva") os.categoria = "Corretiva";
    else if (cat === "Preventiva") os.categoria = "Preventiva";
    else if (cat === "Engenharia de Manutenção") os.categoria = "Engenharia de Manutenção";
  }

  const lista = [...mapa.values()];
  for (const os of lista) {
    const statuses = os.atividades.map((a) => normalizeStatus(a.status));
    if (!os.concluida) {
      os.suspensa = statuses.length > 0 && statuses.every((s) => s === "suspenso");
      os.cancelada = statuses.length > 0 && statuses.every((s) => s === "cancelado");
    }
    let hhSemVinculo = 0;
    for (const a of os.atividades) {
      const duracao = Number(a.duracao_min) || 0;
      if (a.id_recurso == null) {
        hhSemVinculo += duracao;
        continue;
      }
      const dia = diaPorId.get(a.dia_id);
      const equipeVinculada = dia?.vinculo_revisado
        ? equipesPorDia.get(a.dia_id)?.find((equipe) => equipe.id === a.equipe_id)
        : undefined;
      const integrantes = dia?.vinculo_revisado
        ? equipeVinculada
          ? new Set(equipeVinculada.tecnicos)
          : undefined
        : integrantesPorRecursoDia.get(a.dia_id)?.get(a.id_recurso);
      const tecnicos = integrantes?.size ? integrantes : new Set([a.id_recurso]);
      for (const tecnico of tecnicos) {
        os.hhPorTecnico[tecnico] = (os.hhPorTecnico[tecnico] || 0) + duracao;
      }
    }
    if (os.concluida) {
      os.hh = Object.values(os.hhPorTecnico).reduce((total, hh) => total + hh, 0) + hhSemVinculo;
    }
    if (!os.categoria) os.categoria = "Outros";
    os.datas.sort();
  }
  // Só O.S. vinculadas a pelo menos uma equipe, ou desvinculadas de um ID
  // (estas continuam contando no total do período).
  return lista.filter((os) => os.equipes.length > 0 || os.desvinculada);
}

function calcularMetricas(osList: OsAgrupada[], tecnicoId?: number): Metricas {
  const m: Metricas = {
    osExec: 0,
    osSusp: 0,
    osCanc: 0,
    osTotal: 0,
    hhExec: 0,
    hhCorretiva: 0,
    hhMelhoria: 0,
    corretivas: 0,
  };
  for (const os of osList) {
    if (os.concluida) m.osExec++;
    else if (os.suspensa) m.osSusp++;
    else if (os.cancelada) m.osCanc++;
    m.osTotal++;
    if (os.concluida) {
      const hh = tecnicoId === undefined ? os.hh : (os.hhPorTecnico[tecnicoId] ?? 0);
      m.hhExec += hh;
      if (os.corretiva) m.hhCorretiva += hh;
      if (os.melhoria) m.hhMelhoria += hh;
    }
    if (os.corretiva) m.corretivas++;
  }
  return m;
}

/** Usa exatamente a apuração do Dashboard para o KPI de O.S. executadas no período. */
export function contarOsExecutadasNoPeriodo(
  dias: FieldDia[],
  atividades: FieldAtividade[],
  equipes: FieldEquipe[],
  aliasesEquipes: Parameters<typeof equipeChaveFinal>[1],
  aliasesIntegrantes: Parameters<typeof equipeChaveFinal>[2],
): number {
  const diaPorId = new Map(dias.map((dia) => [dia.id, dia]));
  const datasPeriodo = new Set(dias.map((dia) => dia.data));
  const atividadesPeriodo = atividades.filter((atividade) => {
    const dia = diaPorId.get(atividade.dia_id);
    return !!dia && datasPeriodo.has(dia.data);
  });
  const osPeriodo = agruparAtividades(
    atividadesPeriodo,
    diaPorId,
    equipes,
    aliasesEquipes,
    aliasesIntegrantes,
  );
  return calcularMetricas(osPeriodo).osExec;
}

// ─── Linhas de ranking ────────────────────────────────────────

export type LinhaEquipe = {
  chave: string;
  nome: string;
  chavesOrigem: string[];
  integrantes: Array<{ chave: string; rotulo: string; total: number }>;
  exec: number;
  susp: number;
  canc: number;
  total: number;
  corretivas: number;
  tecnicos: number[];
  /** % de contribuição da equipe para a meta mensal global do período (null sem meta). */
  contribPct: number | null;
  /** O.S. da meta mensal global usada como base da contribuição. */
  contribTotal: number;
};

export type LinhaTecnico = {
  tecId: number;
  nome: string;
  participadas: number;
  /** Chaves das O.S. que dão origem ao número acima (drill lista exatamente estas). */
  osParticipadas: Set<string>;
  /** O.S. com atividade própria do colaborador no período. */
  proprias: number;
  diasTrabalhados: number;
  /** HH das equipes em que o colaborador participou no período, em minutos. */
  hhMin: number;
  meta: number;
  pct: number | null;
  cor: string;
};

type Alerta = { nivel: "ok" | "atencao" | "critico"; texto: string; detalhe: string };

export type DashboardActions = {
  loading: boolean;
  exportando: boolean;
  atualizar: () => void;
  exportar: () => void;
};

// ─── Dashboard ────────────────────────────────────────────────

export function DashboardComparacao({
  diaInicial,
  periodoInicial,
  onActionsChange,
  baixada = 2,
}: {
  diaInicial?: string;
  periodoInicial?: "mes";
  onActionsChange?: (actions: DashboardActions | null) => void;
  /** Filtro de baixada (1, 2 ou "todas"). Padrão: 2. */
  baixada?: SelecaoBaixada;
}) {
  const { user, profile } = useAuth();
  const aliases = useEquipeAliases();
  const { data: config, isLoading: configLoading } = useProdutividadeConfig();
  const cfg: ProdutividadeConfig = config ?? CONFIG_PADRAO;

  const baixadaSelecionada: SelecaoBaixada = baixada ?? 2;
  const { entry: cacheEntry, versao: versaoCache } = useProdutividadeCache(baixadaSelecionada);
  const { dias, atividades, equipes, recursosList, todasDatas } = cacheEntry;
  const [mesesAdicionados, setMesesAdicionados] = useState<ImportacaoMes[]>([]);
  const [osMesesAdicionados, setOsMesesAdicionados] = useState<OsMesAdicionadoDashboard[]>([]);
  const [carregandoListaMeses, setCarregandoListaMeses] = useState(true);
  const [carregandoMesAdicionado, setCarregandoMesAdicionado] = useState(false);
  const [erroMesAdicionado, setErroMesAdicionado] = useState<string | null>(null);

  const [periodo, setPeriodo] = useState<Periodo>(() =>
    diaInicial ? { type: "day", date: diaInicial } : { type: "mes" },
  );
  const datasPeriodo = useMemo(() => datasDoPeriodo(periodo), [periodo]);
  const inicioPeriodo = datasPeriodo[0] ?? hojeISO();
  const fimPeriodo = datasPeriodo.at(-1) ?? hojeISO();
  const periodoCarregado =
    cacheEntry.recursosCarregados && cobreJanela(cacheEntry, inicioPeriodo, fimPeriodo);
  const inicioHistorico = adicionarDias(inicioPeriodo, -LOOKBACK_DIAS);
  const historicoCoberto = cobreJanela(cacheEntry, inicioHistorico, fimPeriodo);

  useEffect(() => {
    let ativo = true;
    setCarregandoListaMeses(true);
    (async () => {
      let query = supabase.from("field_produtividade_meses").select("id,mes,baixada");
      query = query.order("mes", { ascending: false });
      if (baixadaSelecionada === 1 || baixadaSelecionada === 2) {
        query = query.eq("baixada", baixadaSelecionada);
      }
      const { data, error } = await query;
      if (!ativo) return;
      if (error) {
        setMesesAdicionados([]);
        if (error.code !== "42P01" && error.code !== "PGRST205") {
          setErroMesAdicionado(error.message);
        } else {
          setErroMesAdicionado(null);
        }
        setCarregandoListaMeses(false);
        return;
      }
      setErroMesAdicionado(null);
      setMesesAdicionados((data || []) as ImportacaoMes[]);
      setCarregandoListaMeses(false);
    })().catch((error: unknown) => {
      if (!ativo) return;
      setMesesAdicionados([]);
      setErroMesAdicionado(mensagemErroCache(error));
      setCarregandoListaMeses(false);
    });
    return () => {
      ativo = false;
    };
  }, [baixadaSelecionada, versaoCache]);

  useEffect(() => {
    let ativo = true;
    const inicioMes = inicioHistorico.slice(0, 7);
    const fimMes = fimPeriodo.slice(0, 7);
    const importacoes = mesesAdicionados.filter((item) => {
      const mes = item.mes.slice(0, 7);
      return mes >= inicioMes && mes <= fimMes;
    });
    setOsMesesAdicionados([]);
    setErroMesAdicionado(null);
    if (importacoes.length === 0) {
      setCarregandoMesAdicionado(false);
      return () => {
        ativo = false;
      };
    }
    setCarregandoMesAdicionado(true);
    (async () => {
      try {
        const importacaoIds = importacoes.map((item) => item.id);
        const linhas: OsMesAdicionadoDashboard[] = [];
        for (let inicio = 0; ; inicio += 1000) {
          const { data, error } = await supabase
            .from("field_produtividade_mes_os")
            .select(
              "id,importacao_id,ordem_manutencao,data_execucao,status,tipo_atividade,texto_breve,planta",
            )
            .in("importacao_id", importacaoIds)
            .gte("data_execucao", inicioHistorico)
            .lte("data_execucao", fimPeriodo)
            .order("data_execucao")
            .order("id")
            .range(inicio, inicio + 999);
          if (error) throw new Error(error.message);
          const pagina = (data || []) as unknown as Array<{
            id: number;
            importacao_id: number;
            ordem_manutencao: number;
            data_execucao: string;
            status: string;
            tipo_atividade: string;
            texto_breve: string;
            planta: string;
          }>;
          linhas.push(
            ...pagina.map((item) => ({
              id: Number(item.id),
              importacao_id: Number(item.importacao_id),
              ordem_manutencao: Number(item.ordem_manutencao),
              data_execucao: item.data_execucao,
              status: item.status || "",
              tipo_atividade: item.tipo_atividade,
              texto_breve: item.texto_breve || "",
              planta: item.planta || "",
            })),
          );
          if (pagina.length < 1000) break;
        }
        if (ativo) setOsMesesAdicionados(linhas);
      } catch (error) {
        if (!ativo) return;
        setErroMesAdicionado(error instanceof Error ? error.message : String(error));
      } finally {
        if (ativo) setCarregandoMesAdicionado(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [mesesAdicionados, inicioHistorico, fimPeriodo, baixadaSelecionada, versaoCache]);
  const inicioPrimeiraTelaRef = useRef(performance.now());
  const primeiraTelaMedidaRef = useRef(false);
  const [filtroEquipe, setFiltroEquipe] = useState("");
  const [filtroTecnico, setFiltroTecnico] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroLocal, setFiltroLocal] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [erroPeriodo, setErroPeriodo] = useState<string | null>(null);
  const [tentativaPeriodo, setTentativaPeriodo] = useState(0);
  const [historicoPronto, setHistoricoPronto] = useState(false);
  const [historicoCarregando, setHistoricoCarregando] = useState(false);
  const [historicoErro, setHistoricoErro] = useState<string | null>(null);
  const [tentativaHistorico, setTentativaHistorico] = useState(0);
  const [podeUnificarEquipes, setPodeUnificarEquipes] = useState(false);
  const [unificarAberto, setUnificarAberto] = useState(false);
  const [equipeDetalhe, setEquipeDetalhe] = useState<LinhaEquipe | null>(null);
  const [cmpIdx, setCmpIdx] = useState(0);
  const [rotacaoPausada, setRotacaoPausada] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [drill, setDrill] = useState<{
    titulo: string;
    subtitulo: string;
    filtro: (os: OsAgrupada) => boolean;
  } | null>(null);
  const [osDetalhe, setOsDetalhe] = useState<OsAgrupada | null>(null);

  useEffect(() => {
    let ativo = true;
    if (!user || !profile?.cargo_id) {
      setPodeUnificarEquipes(false);
      return () => {
        ativo = false;
      };
    }
    getPermissoesCargo(profile.cargo_id, user?.id)
      .then((permissoes) => {
        if (ativo) {
          setPodeUnificarEquipes(temPermissao(permissoes, "produtividade", "unificar_equipes"));
        }
      })
      .catch(() => {
        if (ativo) setPodeUnificarEquipes(false);
      });
    return () => {
      ativo = false;
    };
  }, [profile?.cargo_id, user]);

  useEffect(() => {
    if (diaInicial) setPeriodo({ type: "day", date: diaInicial });
  }, [diaInicial]);

  useEffect(() => {
    if (!periodoCarregado || loading || primeiraTelaMedidaRef.current) return;
    primeiraTelaMedidaRef.current = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (import.meta.env.DEV) {
          console.info(
            `[Produtividade] Primeira tela em ${Math.round(
              performance.now() - inicioPrimeiraTelaRef.current,
            )} ms`,
          );
        }
      });
    });
  }, [periodoCarregado, loading]);

  useEffect(() => {
    if (periodoInicial === "mes") setPeriodo({ type: "mes" });
  }, [periodoInicial]);

  // ── Fase 1: só o período exibido (no início, o mês atual) ──
  // Cache por baixada: alternar Dias ↔ Dashboard ou voltar a um período já
  // carregado não baixa nada de novo; Atualizar/importar/editar/excluir invalida.
  useEffect(() => {
    let ativo = true;
    const entrada = obterEntradaCache(baixadaSelecionada);
    const pronto = entrada.recursosCarregados && cobreJanela(entrada, inicioPeriodo, fimPeriodo);

    if (pronto) {
      setErroPeriodo(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErroPeriodo(null);
    setHistoricoPronto(false);
    setHistoricoCarregando(false);
    setHistoricoErro(null);
    carregarJanelaProdutividade(baixadaSelecionada, { inicio: inicioPeriodo, fim: fimPeriodo })
      .then(() => {
        if (ativo && obterVersaoCache() === versaoCache) setLoading(false);
      })
      .catch((err: unknown) => {
        if (!ativo || obterVersaoCache() !== versaoCache) return;
        console.error("Falha ao carregar produtividade:", err);
        setErroPeriodo(mensagemErroCache(err));
        setLoading(false);
      });

    return () => {
      ativo = false;
    };
  }, [inicioPeriodo, fimPeriodo, baixadaSelecionada, refreshKey, versaoCache, tentativaPeriodo]);

  // ── Fase 2: restante do histórico em segundo plano ─────────
  // Não mexe em loading, filtros nem rolagem; só habilita comparações/médias.
  useEffect(() => {
    if (loading || !periodoCarregado) return;
    let ativo = true;
    const faltantes = janelasFaltantes(
      obterEntradaCache(baixadaSelecionada),
      inicioHistorico,
      fimPeriodo,
    );
    const completo = faltantes.length === 0;
    setHistoricoPronto(completo);
    setHistoricoCarregando(!completo);
    setHistoricoErro(null);

    (async () => {
      try {
        await Promise.all([
          carregarTodasDatasProdutividade(baixadaSelecionada),
          (async () => {
            for (const janela of faltantes) {
              await carregarJanelaProdutividade(baixadaSelecionada, janela);
              if (!ativo || obterVersaoCache() !== versaoCache) return;
            }
          })(),
        ]);
        if (!ativo || obterVersaoCache() !== versaoCache) return;
        setHistoricoPronto(true);
        setHistoricoCarregando(false);
      } catch (err) {
        if (!ativo || obterVersaoCache() !== versaoCache) return;
        console.error("Falha ao carregar histórico da produtividade:", err);
        setHistoricoPronto(false);
        setHistoricoCarregando(false);
        setHistoricoErro(mensagemErroCache(err));
        toast.warning("Não foi possível carregar o histórico para comparações. Tente novamente.");
      }
    })();

    return () => {
      ativo = false;
    };
  }, [
    inicioHistorico,
    fimPeriodo,
    baixadaSelecionada,
    loading,
    periodoCarregado,
    versaoCache,
    tentativaHistorico,
  ]);

  const segundosRotacao =
    cfg.intervaloKpisSeg > 0 ? cfg.intervaloKpisSeg : CONFIG_PADRAO.intervaloKpisSeg;

  // Rotação automática da comparação secundária dos KPIs.
  useEffect(() => {
    if (rotacaoPausada || drill || equipeDetalhe || osDetalhe) return;
    const id = window.setInterval(() => {
      setCmpIdx((i) => (i + 1) % COMPARACOES.length);
    }, segundosRotacao * 1000);
    return () => window.clearInterval(id);
  }, [rotacaoPausada, segundosRotacao, drill, equipeDetalhe, osDetalhe]);

  const cmp = COMPARACOES[cmpIdx] || COMPARACOES[0];
  /** Só comparações históricas dependem da fase 2; meta e "no período" não. */
  const cmpPrecisaHistorico = cmp.id !== "meta" && cmp.id !== "periodo";
  const comparacaoPendente = cmpPrecisaHistorico && (!historicoPronto || !historicoCoberto);
  const comparacaoCarregando =
    historicoCarregando || (!historicoErro && (!historicoPronto || !historicoCoberto));

  const mesesDisponiveis = useMemo(() => {
    const vistos = new Set<string>();
    for (const d of todasDatas) vistos.add(d.slice(0, 7));
    for (const item of mesesAdicionados) vistos.add(item.mes.slice(0, 7));
    return [...vistos].sort().reverse();
  }, [todasDatas, mesesAdicionados]);

  const datasPeriodoSet = useMemo(() => new Set(datasPeriodo), [datasPeriodo]);
  const diaPorId = useMemo(() => new Map(dias.map((d) => [d.id, d])), [dias]);

  const osPeriodo = useMemo(() => {
    // Agrupa apenas atividades dos dias do período: O.S. executadas fora dos
    // dias importados não entram na apuração do período.
    const atividadesPeriodo = atividades.filter((a) => {
      const d = diaPorId.get(a.dia_id);
      return !!d && datasPeriodoSet.has(d.data);
    });
    return agruparAtividades(
      atividadesPeriodo,
      diaPorId,
      equipes,
      aliases.equipes,
      aliases.integrantes,
    );
  }, [atividades, diaPorId, datasPeriodoSet, equipes, aliases.equipes, aliases.integrantes]);

  const osMesesPeriodo = useMemo(
    () =>
      osMesesAdicionados
        .filter(
          (item) =>
            datasPeriodoSet.has(item.data_execucao) &&
            isOrdemServicoContabilizada(item.ordem_manutencao, item.tipo_atividade) &&
            !recursosList.some((recurso) => recurso.id_recurso === item.ordem_manutencao),
        )
        .map(transformarOsMes),
    [osMesesAdicionados, datasPeriodoSet],
  );
  const osPeriodoTotal = useMemo(
    () => [...osPeriodo, ...osMesesPeriodo],
    [osPeriodo, osMesesPeriodo],
  );
  const temMesAdicionadoPeriodo = osMesesPeriodo.length > 0;
  const temDadosDiariosPeriodo = osPeriodo.length > 0;

  // Filtros adicionais (equipe, técnico, tipo de OS e local) aplicados sobre
  // as O.S. do período. Todos os cálculos abaixo passam a usar esta lista.
  const osFiltrado = useMemo(() => {
    let lista = osPeriodoTotal;
    if (filtroEquipe)
      lista = lista.filter((os) => os.key.startsWith("mes:") || os.equipes.includes(filtroEquipe));
    if (filtroTecnico) {
      const id = Number(filtroTecnico);
      lista = lista.filter((os) => os.key.startsWith("mes:") || os.hhPorTecnico[id] !== undefined);
    }
    if (filtroTipo) lista = lista.filter((os) => os.categoria === filtroTipo);
    if (filtroLocal) lista = lista.filter((os) => os.planta === filtroLocal);
    if (filtroStatus) lista = lista.filter((os) => encaixaStatus(os, filtroStatus));
    return lista;
  }, [osPeriodoTotal, filtroEquipe, filtroTecnico, filtroTipo, filtroLocal, filtroStatus]);

  const osFiltradoDiario = useMemo(
    () => osFiltrado.filter((os) => !os.key.startsWith("mes:")),
    [osFiltrado],
  );

  const tecnicoFiltradoId = filtroTecnico ? Number(filtroTecnico) : undefined;
  const metricasPeriodo = useMemo(
    () => calcularMetricas(osFiltrado, tecnicoFiltradoId),
    [osFiltrado, tecnicoFiltradoId],
  );
  const metricasDiariasPeriodo = useMemo(
    () => calcularMetricas(osFiltradoDiario, tecnicoFiltradoId),
    [osFiltradoDiario, tecnicoFiltradoId],
  );
  const melhoriasPeriodo = useMemo(
    () => osFiltrado.filter((os) => os.concluida && os.melhoria).length,
    [osFiltrado],
  );
  const demaisTiposPeriodo = useMemo(
    () => osFiltrado.filter((os) => os.concluida && !os.corretiva && !os.melhoria).length,
    [osFiltrado],
  );

  const diasComDadosPeriodo = useMemo(
    () => dias.filter((d) => datasPeriodoSet.has(d.data)).length,
    [dias, datasPeriodoSet],
  );
  const diasPeriodoEfetivos = temMesAdicionadoPeriodo
    ? new Set([
        ...dias.filter((dia) => datasPeriodoSet.has(dia.data)).map((dia) => dia.data),
        ...osMesesAdicionados
          .filter((item) => datasPeriodoSet.has(item.data_execucao))
          .map((item) => item.data_execucao),
      ]).size ||
      datasPeriodo.length ||
      1
    : diasComDadosPeriodo || datasPeriodo.length || 1;

  const recursosMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of recursosList) m.set(Number(r.id_recurso), r.nome);
    return m;
  }, [recursosList]);

  // ── Metas / limites do período ─────────────────────────────
  const metaTotal = useMemo(
    () => metaProporcional(cfg, datasPeriodo, baixadaSelecionada),
    [cfg, datasPeriodo, baixadaSelecionada],
  );
  const metaDiaria = useMemo(
    () => metaDiariaProporcional(cfg, datasPeriodo, baixadaSelecionada),
    [cfg, datasPeriodo, baixadaSelecionada],
  );
  const temMeta = metaTotal > 0;
  const pctMeta = temMeta ? (metricasPeriodo.osExec / metaTotal) * 100 : null;
  const limiteCorretivas = useMemo(
    () => limiteCorretivasPeriodo(cfg, datasPeriodo, baixadaSelecionada),
    [cfg, datasPeriodo, baixadaSelecionada],
  );
  const avisosConfiguracaoBaixada = useMemo(() => {
    if (baixadaSelecionada !== "todas" || configLoading) return [];
    const avisos: string[] = [];
    const semMeta = new Set(
      faltasMetaMensal(cfg, datasPeriodo, baixadaSelecionada).map(({ baixada }) => baixada),
    );
    const semLimite = new Set(faltasLimiteCorretivas(cfg, baixadaSelecionada));
    for (const baixada of [1, 2] as Baixada[]) {
      if (semMeta.has(baixada)) {
        avisos.push(`meta mensal ausente para ${baixadaShortLabel(baixada)}`);
      }
      if (semLimite.has(baixada)) {
        avisos.push(`limite de corretivas ausente para ${baixadaShortLabel(baixada)}`);
      }
    }
    return avisos;
  }, [cfg, datasPeriodo, baixadaSelecionada, configLoading]);

  // ── Janela de referência da comparação ativa ───────────────
  const datasRef = useMemo(() => datasReferencia(cmp.id, datasPeriodo), [cmp.id, datasPeriodo]);
  const osRef = useMemo(() => {
    // Enquanto a fase 2 não termina, não calcula referências parciais.
    if (!historicoPronto) return [];
    const datasRefSet = new Set(datasRef);
    const atividadesRef = atividades.filter((a) => {
      const dia = diaPorId.get(a.dia_id);
      return !!dia && datasRefSet.has(dia.data);
    });
    const osDiariasRef = agruparAtividades(
      atividadesRef,
      diaPorId,
      equipes,
      aliases.equipes,
      aliases.integrantes,
    );
    const osMesesRef = osMesesAdicionados
      .filter(
        (item) =>
          datasRefSet.has(item.data_execucao) &&
          isOrdemServicoContabilizada(item.ordem_manutencao, item.tipo_atividade) &&
          !recursosList.some((recurso) => recurso.id_recurso === item.ordem_manutencao),
      )
      .map(transformarOsMes);
    return [...osDiariasRef, ...osMesesRef];
  }, [
    historicoPronto,
    atividades,
    diaPorId,
    datasRef,
    equipes,
    aliases.equipes,
    aliases.integrantes,
    osMesesAdicionados,
  ]);
  const osRefFiltrado = useMemo(() => {
    let lista = osRef;
    if (filtroEquipe)
      lista = lista.filter((os) => os.key.startsWith("mes:") || os.equipes.includes(filtroEquipe));
    if (filtroTecnico) {
      const id = Number(filtroTecnico);
      lista = lista.filter((os) => os.key.startsWith("mes:") || os.hhPorTecnico[id] !== undefined);
    }
    if (filtroTipo) lista = lista.filter((os) => os.categoria === filtroTipo);
    if (filtroLocal) lista = lista.filter((os) => os.planta === filtroLocal);
    if (filtroStatus) lista = lista.filter((os) => encaixaStatus(os, filtroStatus));
    return lista;
  }, [osRef, filtroEquipe, filtroTecnico, filtroTipo, filtroLocal, filtroStatus]);
  const metricasRef = useMemo(
    () => calcularMetricas(osRefFiltrado, tecnicoFiltradoId),
    [osRefFiltrado, tecnicoFiltradoId],
  );
  const diasComDadosRef = useMemo(() => {
    const alvo = new Set(datasRef);
    return dias.filter((d) => alvo.has(d.data)).length;
  }, [dias, datasRef]);
  const diasRefEfetivos = diasComDadosRef || datasRef.length || 1;

  type Modo = "acumulado" | "diario";
  const valorReferencia = (
    seletor: (m: Metricas) => number,
    modo: Modo,
    metaAcum: number,
    metaDia: number,
  ): number => {
    if (cmp.id === "meta") return modo === "acumulado" ? metaAcum : metaDia;
    if (cmp.id === "periodo") {
      const total = seletor(metricasPeriodo);
      return modo === "diario" ? total / diasPeriodoEfetivos : total;
    }
    const media = seletor(metricasRef) / diasRefEfetivos;
    return modo === "diario" ? media : media * diasPeriodoEfetivos;
  };

  type LinhaRef = { texto: string; delta: number | null };
  const linhaReferencia = (
    valor: number,
    ref: number,
    formato: (n: number) => string,
  ): LinhaRef => {
    if (cmp.id === "periodo") return { texto: `no período: ${formato(valor)}`, delta: null };
    if (ref <= 0) {
      return cmp.id === "meta"
        ? { texto: "meta não configurada", delta: null }
        : { texto: `${cmp.curto}: sem dados`, delta: null };
    }
    const delta = ((valor - ref) / ref) * 100;
    return {
      texto: `${cmp.curto}: ${formato(ref)} · ${delta >= 0 ? "+" : ""}${delta.toFixed(0)}%`,
      delta,
    };
  };

  /** Nunca exibe zero nem valor parcial enquanto o histórico não chega. */
  const renderLinhaComparacao = (linha: LinhaRef, title?: string, inverter = false): ReactNode => {
    if (comparacaoPendente) {
      return (
        <span className="flex items-center gap-1 text-[10px] text-slate-400">
          {comparacaoCarregando ? (
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
          ) : (
            <AlertTriangle className="h-2.5 w-2.5 text-amber-500" />
          )}
          {comparacaoCarregando ? "carregando comparação…" : "comparação indisponível"}
        </span>
      );
    }
    return (
      <div className={`text-[10px] font-medium ${corDelta(linha.delta, inverter)}`} title={title}>
        {linha.texto}
      </div>
    );
  };

  const rotulosEquipe = useMemo(() => {
    const mapa = new Map<string, { nome: string; variantes: Map<string, number> }>();
    for (const eq of equipes) {
      const chave = equipeChaveFinal(eq.nome_equipe, aliases.equipes, aliases.integrantes);
      let atual = mapa.get(chave);
      if (!atual) {
        atual = { nome: chave, variantes: new Map() };
        mapa.set(chave, atual);
      }
      atual.variantes.set(eq.nome_equipe, (atual.variantes.get(eq.nome_equipe) || 0) + 1);
    }
    for (const [chave, atual] of mapa) {
      atual.nome = equipeRotuloFinal(
        chave,
        [...atual.variantes].map(([texto, qtd]) => ({ texto, qtd })),
        aliases.equipes,
        aliases.integrantes,
      );
    }
    return mapa;
  }, [equipes, aliases.equipes, aliases.integrantes]);

  const nomeDaEquipe = useCallback(
    (chave: string) => rotulosEquipe.get(chave)?.nome || chave || "Sem equipe",
    [rotulosEquipe],
  );

  // ── Opções dos filtros da barra superior ───────────────────
  const opcoesEquipe = useMemo(
    () =>
      [...rotulosEquipe.entries()]
        .map(([chave, v]) => ({ chave, nome: v.nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [rotulosEquipe],
  );

  const opcoesTecnico = useMemo(
    () =>
      [...recursosList]
        .sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"))
        .map((r) => ({ id: r.id_recurso, nome: r.nome || `Técnico ${r.id_recurso}` })),
    [recursosList],
  );

  const opcoesLocal = useMemo(() => {
    const vistos = new Set<string>();
    for (const os of osPeriodo) if (os.planta) vistos.add(os.planta);
    return [...vistos].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [osPeriodo]);
  const filtrosAtivos = [
    ...(filtroEquipe
      ? [
          {
            label: `Equipe: ${opcoesEquipe.find((opcao) => opcao.chave === filtroEquipe)?.nome || filtroEquipe}`,
            limpar: () => setFiltroEquipe(""),
          },
        ]
      : []),
    ...(filtroTecnico
      ? [
          {
            label: `Técnico: ${opcoesTecnico.find((opcao) => String(opcao.id) === filtroTecnico)?.nome || filtroTecnico}`,
            limpar: () => setFiltroTecnico(""),
          },
        ]
      : []),
    ...(filtroTipo
      ? [{ label: `Tipo de OS: ${filtroTipo}`, limpar: () => setFiltroTipo("") }]
      : []),
    ...(filtroLocal
      ? [{ label: `Local / Elevatória: ${filtroLocal}`, limpar: () => setFiltroLocal("") }]
      : []),
    ...(filtroStatus
      ? [
          {
            label: `Status: ${STATUS_OS.find((status) => status.key === filtroStatus)?.rotulo || filtroStatus}`,
            limpar: () => setFiltroStatus(""),
          },
        ]
      : []),
  ];

  // ── Ranking de equipes (com meta individual) ───────────────
  const rankingEquipes = useMemo<LinhaEquipe[]>(() => {
    const info = new Map<
      string,
      {
        variantes: Map<string, number>;
        chavesOrigem: Set<string>;
        integrantes: Map<string, { total: number; rotulos: Map<string, number> }>;
        tecSet: Set<number>;
      }
    >();

    for (const eq of equipes) {
      const dia = diaPorId.get(eq.dia_id);
      if (!dia || !datasPeriodoSet.has(dia.data)) continue;
      const chave = equipeChaveFinal(eq.nome_equipe, aliases.equipes, aliases.integrantes);
      let cur = info.get(chave);
      if (!cur) {
        cur = {
          variantes: new Map(),
          chavesOrigem: new Set(),
          integrantes: new Map(),
          tecSet: new Set(),
        };
        info.set(chave, cur);
      }
      cur.variantes.set(eq.nome_equipe, (cur.variantes.get(eq.nome_equipe) || 0) + 1);
      cur.chavesOrigem.add(equipeChaveFinal(eq.nome_equipe, [], aliases.integrantes));
      for (const t of eq.tecnicos) cur.tecSet.add(t);

      const vistos = new Set<string>();
      for (const nome of eq.nome_equipe
        .split(/[&/+,]/)
        .map((parte) => parte.trim())
        .filter(Boolean)) {
        const chaveIntegrante = integranteChaveFinal(nome, aliases.integrantes);
        if (vistos.has(chaveIntegrante)) continue;
        vistos.add(chaveIntegrante);
        const atual = cur.integrantes.get(chaveIntegrante) || {
          total: 0,
          rotulos: new Map<string, number>(),
        };
        atual.total += 1;
        const rotulo = integranteRotuloFinal(nome, aliases.integrantes);
        atual.rotulos.set(rotulo, (atual.rotulos.get(rotulo) || 0) + 1);
        cur.integrantes.set(chaveIntegrante, atual);
      }
    }

    const contagem = new Map<
      string,
      { exec: number; susp: number; canc: number; total: number; corretivas: number }
    >();
    for (const chave of info.keys()) {
      contagem.set(chave, { exec: 0, susp: 0, canc: 0, total: 0, corretivas: 0 });
    }
    for (const os of osFiltradoDiario) {
      for (const chave of os.equipes) {
        const c = contagem.get(chave);
        if (!c) continue;
        c.total++;
        if (os.concluida) c.exec++;
        else if (os.suspensa) c.susp++;
        else if (os.cancelada) c.canc++;
        if (os.corretiva) c.corretivas++;
      }
    }

    const linhas: LinhaEquipe[] = [];
    for (const [chave, i] of info) {
      const c = contagem.get(chave) || { exec: 0, susp: 0, canc: 0, total: 0, corretivas: 0 };
      if (c.total === 0) continue;
      linhas.push({
        chave,
        nome: rotulosEquipe.get(chave)?.nome || chave || "Sem equipe",
        chavesOrigem: [...i.chavesOrigem],
        integrantes: [...i.integrantes].map(([k, integ]) => ({
          chave: k,
          rotulo: [...integ.rotulos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || k,
          total: integ.total,
        })),
        exec: c.exec,
        susp: c.susp,
        canc: c.canc,
        total: c.total,
        corretivas: c.corretivas,
        tecnicos: [...i.tecSet],
        contribPct: metaTotal > 0 ? (c.exec / metaTotal) * 100 : null,
        contribTotal: metaTotal,
      });
    }
    return linhas.sort((a, b) => b.exec - a.exec);
  }, [
    equipes,
    diaPorId,
    datasPeriodoSet,
    osFiltradoDiario,
    aliases.equipes,
    aliases.integrantes,
    metaTotal,
    rotulosEquipe,
  ]);

  // ── Ranking de técnicos ────────────────────────────────────
  const rankingTecnicos = useMemo<LinhaTecnico[]>(() => {
    // Só técnicos que estão registrados em equipe em algum dia do período.
    const membros = new Set<number>();
    const equipeDias = new Map<number, Map<string, number>>();
    const participadas = new Map<number, Set<string>>();
    const hhMin = new Map<number, number>();
    const diasSet = new Map<number, Set<string>>();

    for (const dia of dias) {
      if (!datasPeriodoSet.has(dia.data)) continue;
      const equipesDia = equipes.filter((e) => e.dia_id === dia.id);
      if (equipesDia.length === 0) continue;
      const osDia = osFiltradoDiario.filter((os) => os.concluida && os.datas.includes(dia.data));

      const tecsDia = new Set<number>();
      for (const e of equipesDia) for (const t of e.tecnicos) tecsDia.add(t);

      for (const tec of tecsDia) {
        membros.add(tec);
        // Dias trabalhados = dia em que o colaborador participa de equipe no período.
        const setD = diasSet.get(tec) || new Set<string>();
        setD.add(dia.data);
        diasSet.set(tec, setD);
        const minhasEqs = equipesDia.filter((e) => e.tecnicos.includes(tec));
        const eqSet = new Set<number>();
        for (const e of minhasEqs) for (const t of e.tecnicos) eqSet.add(t);
        const osEq = osDia.filter((os) => os.participantes.some((t) => eqSet.has(t)));
        // Conjunto em vez de soma: O.S. concluída em mais de um dia do período
        // vale 1 vez só (senão a contagem por dia passava da lista de O.S.).
        const minhasOs = participadas.get(tec) || new Set<string>();
        participadas.set(tec, minhasOs);
        for (const os of osEq) minhasOs.add(os.key);
        // HH da equipe/unidade de equipe na qual o colaborador participou no dia:
        // quando o horário é apontado sob um integrante, todos da equipe recebem.
        let hhDia = 0;
        for (const os of osEq) {
          for (const a of os.atividades) {
            if (a.dia_id === dia.id && eqSet.has(a.id_recurso)) {
              hhDia += Number(a.duracao_min) || 0;
            }
          }
        }
        if (hhDia > 0) hhMin.set(tec, (hhMin.get(tec) || 0) + hhDia);
        const mapaDia = equipeDias.get(tec) || new Map<string, number>();
        for (const e of minhasEqs) {
          const chave = equipeChaveFinal(e.nome_equipe, aliases.equipes, aliases.integrantes);
          mapaDia.set(chave, (mapaDia.get(chave) || 0) + 1);
        }
        equipeDias.set(tec, mapaDia);
      }
    }

    // O.S. com atividade própria no período (base da média individual).
    const proprias = new Map<number, number>();

    for (const os of osFiltradoDiario) {
      if (!os.concluida) continue;
      for (const tec of os.tecnicos) {
        if (!membros.has(tec)) continue;
        proprias.set(tec, (proprias.get(tec) || 0) + 1);
      }
    }

    const linhas: LinhaTecnico[] = [];
    let totalDiasTrabalhados = 0;
    for (const setD of diasSet.values()) totalDiasTrabalhados += setD.size;

    for (const tec of membros) {
      const pred =
        [...(equipeDias.get(tec)?.entries() || [])].sort((x, y) => y[1] - x[1])[0]?.[0] || "";
      let meta = metaIndividualPeriodo(cfg, tec, datasPeriodo);
      // Fallback: sem meta individual, usa a quota proporcional da meta global
      // do período conforme os dias trabalhados do colaborador.
      if (meta <= 0 && metaTotal > 0 && totalDiasTrabalhados > 0) {
        meta = metaTotal * ((diasSet.get(tec)?.size || 0) / totalDiasTrabalhados);
      }
      const minhasOs = participadas.get(tec) || new Set<string>();
      linhas.push({
        tecId: tec,
        nome: recursosMap.get(tec) || `Técnico ${tec}`,
        participadas: minhasOs.size,
        osParticipadas: minhasOs,
        proprias: proprias.get(tec) || 0,
        diasTrabalhados: diasSet.get(tec)?.size || 0,
        hhMin: hhMin.get(tec) || 0,
        meta,
        pct: meta > 0 ? (minhasOs.size / meta) * 100 : null,
        cor: getEquipeColor(pred).hex,
      });
    }
    return linhas
      .filter((l) => l.participadas > 0 || l.hhMin > 0)
      .sort((x, y) => y.participadas - x.participadas || y.hhMin - x.hhMin);
  }, [
    dias,
    datasPeriodoSet,
    equipes,
    osFiltradoDiario,
    cfg,
    datasPeriodo,
    metaTotal,
    aliases.equipes,
    aliases.integrantes,
    recursosMap,
  ]);

  // ── Evolução diária ────────────────────────────────────────
  const datasGraficoPeriodo = useMemo(() => {
    const datas = new Set(
      dias.filter((dia) => datasPeriodoSet.has(dia.data)).map((dia) => dia.data),
    );
    for (const os of osFiltrado) {
      for (const data of os.datas) if (datasPeriodoSet.has(data)) datas.add(data);
    }
    return [...datas].sort();
  }, [dias, datasPeriodoSet, osFiltrado]);

  const osPorDia = useMemo(() => {
    return datasGraficoPeriodo.map((dataCompleta) => {
      const doDia = osFiltrado.filter((os) => os.datas.includes(dataCompleta));
      const porEquipe = new Map<string, number>();
      for (const os of doDia) {
        if (!os.concluida) continue;
        for (const chave of os.equipes) porEquipe.set(chave, (porEquipe.get(chave) || 0) + 1);
      }
      return {
        data: dataCompleta.slice(5),
        dataCompleta,
        exec: doDia.filter((os) => os.concluida).length,
        corretivas: doDia.filter((os) => os.corretiva).length,
        equipes: [...porEquipe.entries()]
          .map(([chave, exec]) => ({
            chave,
            nome: rotulosEquipe.get(chave)?.nome || chave || "Sem equipe",
            exec,
          }))
          .sort((a, b) => b.exec - a.exec),
      };
    });
  }, [datasGraficoPeriodo, osFiltrado, rotulosEquipe]);

  const composicaoPorDia = useMemo(() => {
    return datasGraficoPeriodo.map((dataCompleta) => {
      const row: Record<string, number | string> = { data: dataCompleta.slice(5) };
      for (const cat of CATEGORIAS) row[cat] = 0;
      const vistos = new Set<string>();
      for (const os of osFiltrado) {
        if (!os.datas.includes(dataCompleta) || vistos.has(os.key)) continue;
        vistos.add(os.key);
        row[os.categoria] = (row[os.categoria] as number) + 1;
      }
      return row;
    });
  }, [datasGraficoPeriodo, osFiltrado]);

  // ── Alertas ────────────────────────────────────────────────
  const alertaCorretivas = useMemo<Alerta | null>(() => {
    if (limiteCorretivas <= 0) return null;
    const exec = metricasPeriodo.corretivas;
    const base = `${exec} de ${formatNumero(limiteCorretivas, 2)} corretivas no período`;
    if (exec > limiteCorretivas) {
      return {
        nivel: "critico",
        texto: "Corretivas acima do limite",
        detalhe: `${base} — reduza a volume de correções não planejadas.`,
      };
    }
    if (exec >= limiteCorretivas) {
      return {
        nivel: "atencao",
        texto: "Corretivas no limite",
        detalhe: `${base} — limite mensal atingido, atenção ao restante do período.`,
      };
    }
    return {
      nivel: "ok",
      texto: "Corretivas dentro do limite",
      detalhe: base,
    };
  }, [limiteCorretivas, metricasPeriodo.corretivas]);

  const destaques = useMemo(() => {
    if (rankingEquipes.length === 0) return null;
    const maisProdutiva = rankingEquipes[0];
    const maisCorretivas = [...rankingEquipes].sort((a, b) => b.corretivas - a.corretivas)[0];
    return { maisProdutiva, maisCorretivas };
  }, [rankingEquipes]);

  const equipesGerenciaveis = useMemo<EquipeGerenciavel[]>(
    () =>
      rankingEquipes.map((equipe) => ({
        chave: equipe.chave,
        rotulo: equipe.nome,
        total: equipe.exec,
        chavesOrigem: equipe.chavesOrigem,
        integrantes: equipe.integrantes,
      })),
    [rankingEquipes],
  );

  const mediaPorTecnico = useMemo(() => {
    return rankingTecnicos
      .map((t) => ({
        nome: t.nome,
        total: t.proprias,
        media: t.proprias / diasPeriodoEfetivos,
      }))
      .sort((a, b) => b.media - a.media);
  }, [rankingTecnicos, diasPeriodoEfetivos]);

  const equipeDetalheOs = useMemo(() => {
    if (!equipeDetalhe) return [];
    return osFiltrado
      .filter((os) => os.equipes.includes(equipeDetalhe.chave))
      .sort((a, b) => (b.datas.at(-1) || "").localeCompare(a.datas.at(-1) || "") || a.om - b.om);
  }, [equipeDetalhe, osFiltrado]);

  const drillOs = useMemo(() => {
    if (!drill) return [];
    return osFiltrado
      .filter(drill.filtro)
      .sort((a, b) => (b.datas.at(-1) || "").localeCompare(a.datas.at(-1) || "") || a.om - b.om);
  }, [drill, osFiltrado]);

  // ── Média HH por técnico (por ID/colaborador, não por equipe) ──
  const idsComApontamento = useMemo(() => {
    const ids = new Set<number>();
    for (const os of osFiltrado) {
      for (const a of os.atividades) {
        if ((Number(a.duracao_min) || 0) <= 0) continue;
        if (tecnicoFiltradoId !== undefined && a.id_recurso !== tecnicoFiltradoId) continue;
        if (a.id_recurso == null) continue;
        ids.add(a.id_recurso);
      }
    }
    return ids;
  }, [osFiltrado, tecnicoFiltradoId]);
  const tecnicosComAtividade = idsComApontamento.size;

  const idsComCorretiva = useMemo(() => {
    const ids = new Set<number>();
    for (const os of osFiltrado) {
      if (!os.concluida || !os.corretiva) continue;
      for (const [id, v] of Object.entries(os.hhPorTecnico)) {
        if ((Number(v) || 0) <= 0) continue;
        const t = Number(id);
        if (tecnicoFiltradoId !== undefined && t !== tecnicoFiltradoId) continue;
        ids.add(t);
      }
    }
    return ids;
  }, [osFiltrado, tecnicoFiltradoId]);
  const tecnicosComCorretiva = idsComCorretiva.size;

  const mediaHhTecnico =
    tecnicosComAtividade > 0 ? metricasPeriodo.hhExec / tecnicosComAtividade : 0;
  const mediaHhCorretivaTecnico =
    tecnicosComCorretiva > 0 ? metricasPeriodo.hhCorretiva / tecnicosComCorretiva : 0;

  const periodoTexto =
    periodo.type === "day"
      ? periodo.date
        ? formatDataBR(periodo.date)
        : "—"
      : periodo.type === "mes"
        ? formatMesBR(
            periodo.mes ||
              `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`,
          )
        : periodo.type === "custom"
          ? periodo.inicio && periodo.fim
            ? `${formatDataBR(periodo.inicio)} – ${formatDataBR(periodo.fim)}`
            : "—"
          : periodo.type === "7"
            ? "últimos 7 dias"
            : "últimos 30 dias";

  const nEquipesPeriodo = rankingEquipes.length || 1;
  const mediaOsDia = diasPeriodoEfetivos > 0 ? metricasPeriodo.osExec / diasPeriodoEfetivos : 0;
  const hhDia = diasPeriodoEfetivos > 0 ? metricasPeriodo.hhExec / diasPeriodoEfetivos : 0;
  const shareHhCorretiva =
    metricasPeriodo.hhExec > 0 ? (metricasPeriodo.hhCorretiva / metricasPeriodo.hhExec) * 100 : 0;
  const shareHhMelhoria =
    metricasPeriodo.hhExec > 0 ? (metricasPeriodo.hhMelhoria / metricasPeriodo.hhExec) * 100 : 0;

  const refOsExec = valorReferencia((m) => m.osExec, "acumulado", metaTotal, metaDiaria);
  const refMediaOs = valorReferencia((m) => m.osExec, "diario", metaTotal, metaDiaria);
  const refHh = valorReferencia((m) => m.hhExec, "acumulado", 0, 0);
  const refCorretivas = valorReferencia(
    (m) => m.corretivas,
    "acumulado",
    limiteCorretivas,
    limiteCorretivas > 0 ? limiteCorretivas / diasPeriodoEfetivos : 0,
  );
  const refHhCorretiva = valorReferencia((m) => m.hhCorretiva, "acumulado", 0, 0);
  const refHhMelhoria = valorReferencia((m) => m.hhMelhoria, "acumulado", 0, 0);
  const refOsExecDiario = calcularMetricas(
    osRefFiltrado.filter((os) => !os.key.startsWith("mes:")),
  ).osExec;
  const refMediaEquipe = refOsExecDiario / nEquipesPeriodo;

  const linhaOsExec = linhaReferencia(metricasPeriodo.osExec, refOsExec, (n) =>
    Math.round(n).toString(),
  );
  const linhaMedia = linhaReferencia(mediaOsDia, refMediaOs, (n) => formatNumero(n, 1));
  const linhaHh = linhaReferencia(metricasPeriodo.hhExec, refHh, formatMinutos);
  const linhaCorretivas = linhaReferencia(metricasPeriodo.corretivas, refCorretivas, (n) =>
    formatNumero(n, 2),
  );
  const linhaHhCorretiva = linhaReferencia(
    metricasPeriodo.hhCorretiva,
    refHhCorretiva,
    formatMinutos,
  );
  const linhaHhMelhoria = linhaReferencia(metricasPeriodo.hhMelhoria, refHhMelhoria, formatMinutos);
  const linhaMediaEquipe = linhaReferencia(
    metricasDiariasPeriodo.osExec / nEquipesPeriodo,
    refMediaEquipe,
    (n) => formatNumero(n, 1),
  );

  const abrirDrill = (titulo: string, filtro: (os: OsAgrupada) => boolean) =>
    setDrill({ titulo, subtitulo: `${periodoTexto} · ${datasPeriodo.length} dia(s)`, filtro });

  const atualizarDashboard = useCallback(() => {
    setLoading(true);
    invalidarCacheProdutividade();
    setRefreshKey((k) => k + 1);
  }, []);

  const exportarOsExecutadas = useCallback(async () => {
    const linhas = osFiltrado
      .filter((os) => os.concluida)
      .sort((a, b) => (a.datas[0] || "").localeCompare(b.datas[0] || "") || a.om - b.om);

    if (linhas.length === 0) {
      toast.warning("Nenhuma O.S. executada encontrada no período e filtros selecionados.");
      return;
    }

    setExportando(true);
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "EMEC Baixada 2";
      const worksheet = workbook.addWorksheet("O.S. Executadas");
      worksheet.columns = [
        { header: "Data(s)", key: "datas", width: 24 },
        { header: "O.S.", key: "om", width: 16 },
        { header: "Equipe(s)", key: "equipes", width: 32 },
        { header: "Técnico(s)", key: "tecnicos", width: 36 },
        { header: "Categoria", key: "categoria", width: 28 },
        { header: "Atividade", key: "atividade", width: 55 },
        { header: "Planta", key: "planta", width: 32 },
        { header: "HH", key: "hh", width: 12 },
      ];
      worksheet.addRows(
        linhas.map((os) => ({
          datas: os.datas.map(formatDataBR).join(", "),
          om: os.om || "",
          equipes: os.equipes.map(nomeDaEquipe).join(" / ") || "Sem equipe",
          tecnicos:
            os.tecnicos.map((id) => recursosMap.get(id) || `Técnico ${id}`).join(" / ") ||
            "Sem vínculo",
          categoria: os.categoria,
          atividade: os.texto || "",
          planta: os.planta || "",
          hh: formatMinutos(os.hh),
        })),
      );
      worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      worksheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF002D74" },
      };
      worksheet.autoFilter = { from: "A1", to: "H1" };
      worksheet.views = [{ state: "frozen", ySplit: 1 }];

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `os-executadas-${datasPeriodo[0] || hojeISO()}-${datasPeriodo.at(-1) || hojeISO()}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      toast.success(`${linhas.length} O.S. executadas exportadas.`);
    } catch (error) {
      console.error("Falha ao exportar O.S. executadas:", error);
      toast.error("Não foi possível exportar as O.S. executadas.");
    } finally {
      setExportando(false);
    }
  }, [osFiltrado, datasPeriodo, nomeDaEquipe, recursosMap]);

  const exportarDashboard = useCallback(() => {
    void exportarOsExecutadas();
  }, [exportarOsExecutadas]);

  useEffect(() => {
    if (!onActionsChange) return;
    onActionsChange({
      loading,
      exportando,
      atualizar: atualizarDashboard,
      exportar: exportarDashboard,
    });
  }, [onActionsChange, loading, exportando, atualizarDashboard, exportarDashboard]);

  useEffect(
    () => () => {
      onActionsChange?.(null);
    },
    [onActionsChange],
  );

  if (
    loading ||
    carregandoListaMeses ||
    carregandoMesAdicionado ||
    (!periodoCarregado && !erroPeriodo)
  ) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#1f7ad6]" />
      </div>
    );
  }

  const periodoAtivo = periodo.type !== "mes" || Boolean(periodo.mes);
  const filtroSelectClass = (ativo: boolean) =>
    `h-9 rounded-md border px-3 text-xs outline-none transition focus:ring-2 ${
      ativo
        ? "border-blue-500 bg-blue-50 text-blue-900 ring-1 ring-blue-200 dark:border-blue-500 dark:bg-blue-950/30 dark:text-blue-100"
        : "border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
    }`;
  const filtroLabelClass = (ativo: boolean) =>
    `text-[11px] font-medium ${
      ativo ? "text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"
    }`;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Card className="shadow-sm">
          <CardContent className="space-y-3 px-4 py-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex basis-full flex-col gap-1 sm:basis-auto">
                <label className={filtroLabelClass(periodoAtivo)} htmlFor="prod-periodo-tipo">
                  Período
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    id="prod-periodo-tipo"
                    value={periodo.type}
                    onChange={(e) => {
                      const k = e.target.value as Periodo["type"];
                      if (k === "day") setPeriodo({ type: "day", date: hojeISO() });
                      else if (k === "custom")
                        setPeriodo({
                          type: "custom",
                          inicio:
                            periodo.type === "custom"
                              ? periodo.inicio || ""
                              : adicionarDias(hojeISO(), -6),
                          fim: periodo.type === "custom" ? periodo.fim || "" : hojeISO(),
                        });
                      else
                        setPeriodo({
                          type: k,
                          mes: periodo.type === "mes" ? periodo.mes : undefined,
                        } as Periodo);
                    }}
                    className={`${filtroSelectClass(periodoAtivo)} w-[80px]`}
                  >
                    <option value="day">Hoje</option>
                    <option value="7">Últimos 7 dias</option>
                    <option value="30">Últimos 30 dias</option>
                    <option value="mes">Mês</option>
                    <option value="custom">Personalizado</option>
                  </select>
                  {periodo.type === "day" && (
                    <input
                      type="date"
                      aria-label="Data do período"
                      value={periodo.date || ""}
                      onChange={(e) => setPeriodo({ type: "day", date: e.target.value })}
                      className={`${filtroSelectClass(true)} w-[180px]`}
                    />
                  )}
                  {periodo.type === "mes" && (
                    <select
                      aria-label="Mês selecionado"
                      value={periodo.mes || ""}
                      onChange={(e) => setPeriodo({ type: "mes", mes: e.target.value })}
                      className={`${filtroSelectClass(periodoAtivo)} w-[180px]`}
                    >
                      <option value="">
                        Mês atual ({new Date().getMonth() + 1}/{new Date().getFullYear()})
                      </option>
                      {mesesDisponiveis.map((m) => (
                        <option key={m} value={m}>
                          {formatMesBR(m)}
                        </option>
                      ))}
                    </select>
                  )}
                  {periodo.type === "custom" && (
                    <div className="flex basis-full flex-wrap gap-2">
                      <label className="flex flex-col gap-1 text-[10px] text-slate-500">
                        De
                        <input
                          type="date"
                          aria-label="Início do período"
                          value={periodo.inicio || ""}
                          onChange={(e) =>
                            setPeriodo({ type: "custom", inicio: e.target.value, fim: periodo.fim })
                          }
                          className={`${filtroSelectClass(true)} w-[120px]`}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[10px] text-slate-500">
                        Até
                        <input
                          type="date"
                          aria-label="Fim do período"
                          value={periodo.fim || ""}
                          onChange={(e) =>
                            setPeriodo({
                              type: "custom",
                              inicio: periodo.inicio,
                              fim: e.target.value,
                            })
                          }
                          className={`${filtroSelectClass(true)} w-[120px]`}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {temDadosDiariosPeriodo && (
                <div className="flex min-w-0 basis-[calc(50%-0.375rem)] flex-col gap-1 sm:basis-auto">
                  <label className={filtroLabelClass(!!filtroEquipe)} htmlFor="prod-filtro-equipe">
                    Equipe
                  </label>
                  <select
                    id="prod-filtro-equipe"
                    value={filtroEquipe}
                    onChange={(e) => setFiltroEquipe(e.target.value)}
                    className={`${filtroSelectClass(!!filtroEquipe)} w-full sm:w-[220px]`}
                  >
                    <option value="">Todas</option>
                    {opcoesEquipe.map((o) => (
                      <option key={o.chave} value={o.chave}>
                        {o.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {temDadosDiariosPeriodo && (
                <div className="flex min-w-0 basis-[calc(50%-0.375rem)] flex-col gap-1 sm:basis-auto">
                  <label
                    className={filtroLabelClass(!!filtroTecnico)}
                    htmlFor="prod-filtro-tecnico"
                  >
                    Técnico
                  </label>
                  <select
                    id="prod-filtro-tecnico"
                    value={filtroTecnico}
                    onChange={(e) => setFiltroTecnico(e.target.value)}
                    className={`${filtroSelectClass(!!filtroTecnico)} w-full sm:w-[170px]`}
                  >
                    <option value="">Todos</option>
                    {opcoesTecnico.map((o) => (
                      <option key={o.id} value={String(o.id)}>
                        {o.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex min-w-0 basis-[calc(50%-0.375rem)] flex-col gap-1 sm:basis-auto">
                <label className={filtroLabelClass(!!filtroTipo)} htmlFor="prod-filtro-tipo">
                  Tipo de OS
                </label>
                <select
                  id="prod-filtro-tipo"
                  value={filtroTipo}
                  onChange={(e) => setFiltroTipo(e.target.value)}
                  className={`${filtroSelectClass(!!filtroTipo)} w-full sm:w-[170px]`}
                >
                  <option value="">Todos</option>
                  {CATEGORIAS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex min-w-0 basis-[calc(50%-0.375rem)] flex-col gap-1 sm:basis-auto">
                <label className={filtroLabelClass(!!filtroLocal)} htmlFor="prod-filtro-local">
                  Local / Elevatória
                </label>
                <select
                  id="prod-filtro-local"
                  value={filtroLocal}
                  onChange={(e) => setFiltroLocal(e.target.value)}
                  className={`${filtroSelectClass(!!filtroLocal)} w-full sm:w-[170px]`}
                >
                  <option value="">Todos</option>
                  {opcoesLocal.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex min-w-0 basis-[calc(50%-0.375rem)] flex-col gap-1 sm:basis-auto">
                <label className={filtroLabelClass(!!filtroStatus)} htmlFor="prod-filtro-status">
                  Status
                </label>
                <select
                  id="prod-filtro-status"
                  value={filtroStatus}
                  onChange={(e) => setFiltroStatus(e.target.value)}
                  className={`${filtroSelectClass(!!filtroStatus)} w-full sm:w-[130px]`}
                >
                  <option value="">Todos</option>
                  {STATUS_OS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.rotulo}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filtrosAtivos.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <span className="text-[11px] font-medium text-slate-500">Filtros ativos:</span>
                {filtrosAtivos.map((filtro) => (
                  <button
                    key={filtro.label}
                    type="button"
                    onClick={filtro.limpar}
                    aria-label={`Remover ${filtro.label}`}
                    title={`Remover ${filtro.label}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-left text-[11px] text-blue-800 transition hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200 dark:hover:bg-blue-900/60"
                  >
                    <span className="truncate">{filtro.label}</span>
                    <X className="h-3 w-3 shrink-0" />
                  </button>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    setFiltroEquipe("");
                    setFiltroTecnico("");
                    setFiltroTipo("");
                    setFiltroLocal("");
                    setFiltroStatus("");
                  }}
                >
                  Limpar filtros
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600 dark:text-slate-300">
          Comparação dos KPIs
        </span>
        <div
          role="group"
          aria-label="Comparação dos KPIs"
          className="inline-flex max-w-full flex-wrap overflow-hidden rounded-md border border-slate-300 dark:border-slate-600"
        >
          {COMPARACOES.map((c, i) => (
            <Button
              key={c.id}
              variant="ghost"
              size="sm"
              className={`h-8 rounded-none border-r border-slate-200 px-2 text-[10px] last:border-r-0 sm:px-3 sm:text-[11px] dark:border-slate-700 ${
                i === cmpIdx
                  ? "bg-[#0b3a73] text-white hover:bg-[#002d74] hover:text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
              onClick={() => setCmpIdx(i)}
            >
              {c.rotulo}
            </Button>
          ))}
        </div>
        <label className="inline-flex w-fit shrink-0 cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={!rotacaoPausada}
            onChange={(e) => setRotacaoPausada(!e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-[#0b3a73] focus:ring-[#1f7ad6]"
          />
          Alternar a cada {segundosRotacao}s
        </label>
        {!onActionsChange && (
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={loading}
            onClick={atualizarDashboard}
          >
            {loading ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
            )}
            Atualizar
          </Button>
        )}
        {historicoCarregando && (
          <span className="flex items-center gap-1 text-[10px] text-slate-400">
            <Loader2 className="h-3 w-3 animate-spin" /> carregando histórico para comparações…
          </span>
        )}
        {historicoErro && (
          <span className="flex items-center gap-1.5 text-[10px] text-amber-700">
            <AlertTriangle className="h-3 w-3" /> histórico para comparações não carregado
            <button
              type="button"
              className="font-semibold underline hover:text-amber-900"
              onClick={() => setTentativaHistorico((n) => n + 1)}
            >
              Tentar novamente
            </button>
          </span>
        )}
      </div>

      {erroPeriodo && (
        <Card className="border-amber-300 bg-amber-50 shadow-sm">
          <CardContent className="flex flex-wrap items-center gap-2 p-3 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Não foi possível carregar os dados do período: {erroPeriodo}</span>
            <Button
              variant="outline"
              size="sm"
              className="ml-auto h-7 text-[11px]"
              onClick={() => setTentativaPeriodo((n) => n + 1)}
            >
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      )}

      {erroMesAdicionado && (
        <Card className="border-amber-300 bg-amber-50 shadow-sm">
          <CardContent className="flex items-center gap-2 p-3 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Não foi possível carregar os meses adicionados: {erroMesAdicionado}
          </CardContent>
        </Card>
      )}

      {temMesAdicionadoPeriodo && (
        <Card className="border-sky-200 bg-sky-50 shadow-sm dark:border-sky-900 dark:bg-sky-950/30">
          <CardContent className="flex items-start gap-2 p-3 text-xs text-sky-900 dark:text-sky-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Os totais e gráficos incluem os meses adicionados. Os blocos de equipe e técnico usam
              somente os dias importados.
            </span>
          </CardContent>
        </Card>
      )}

      {avisosConfiguracaoBaixada.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 shadow-sm dark:border-amber-800 dark:bg-amber-950/30">
          <CardContent className="flex items-start gap-2 p-3 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              A soma da Baixada 1 e 2 está incompleta: {avisosConfiguracaoBaixada.join("; ")}.
              Configure os valores em Configurações.
            </span>
          </CardContent>
        </Card>
      )}

      {/* ── Alertas ────────────────────────────────────────── */}
      {alertaCorretivas ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Card
            className={`shadow-sm ${
              alertaCorretivas.nivel === "critico"
                ? "border-red-300 bg-red-50"
                : alertaCorretivas.nivel === "atencao"
                  ? "border-amber-300 bg-amber-50"
                  : "border-emerald-300 bg-emerald-50"
            }`}
          >
            <CardContent className="flex items-start gap-3 p-4">
              <span
                className="mt-1 h-3 w-3 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    alertaCorretivas.nivel === "critico"
                      ? "#ef4444"
                      : alertaCorretivas.nivel === "atencao"
                        ? "#f59e0b"
                        : "#22c55e",
                }}
              />
              <div>
                <div className="text-sm font-semibold text-slate-700">{alertaCorretivas.texto}</div>
                <div className="text-xs text-slate-500">{alertaCorretivas.detalhe}</div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-700">
          <CardContent className="flex items-start gap-3 p-4">
            <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-slate-400" />
            <div>
              <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                Alerta de corretivas desativado
              </div>
              <div className="text-xs text-slate-500">
                Defina o máximo de corretivas no mês em Configurações para ativar este alerta.
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── KPIs ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        <Card
          className="shadow-sm transition hover:border-[#1f7ad6]"
          onClick={() => abrirDrill("O.S. executadas no período", (os) => os.concluida)}
        >
          <CardContent className="flex items-start gap-3 p-3">
            <ClipboardList className="mt-1 h-7 w-7 shrink-0 text-[#0b3a73]" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">OS Executadas</div>
              <div className="text-2xl font-bold leading-tight">{metricasPeriodo.osExec}</div>
              <div className="text-[10px] text-slate-400">
                {temDadosDiariosPeriodo
                  ? `${metricasPeriodo.osSusp} suspensas · ${metricasPeriodo.osCanc} canceladas`
                  : "O.S. executadas no mês"}
              </div>
              {renderLinhaComparacao(linhaOsExec, cmp.rotulo)}
            </div>
            <ChevronRight className="ml-auto mt-1 h-4 w-4 shrink-0 text-slate-300" />
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <Target className="mt-1 h-7 w-7 shrink-0 text-emerald-600" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">Meta Realizada</div>
                <div className="text-2xl font-bold leading-tight">
                  {pctMeta !== null ? `${pctMeta.toFixed(0)}%` : "—"}
                </div>
                <div className="text-[10px] text-slate-400">
                  {metricasPeriodo.osExec} de {formatNumero(metaTotal, 1)} OS
                </div>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: `${Math.max(0, Math.min(100, pctMeta ?? 0))}%`,
                  backgroundColor: corProgresso(pctMeta ?? 0),
                }}
              />
            </div>
            <div className="mt-1 text-[10px] font-medium text-slate-500">
              {temMeta
                ? `meta ${periodoTexto}: ${formatNumero(metaTotal, 1)} OS`
                : "Meta não configurada — use ⚙ Configurações"}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="flex items-start gap-3 p-3">
            <Activity className="mt-1 h-7 w-7 shrink-0 text-violet-600" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Média diária de OS</div>
              <div className="text-2xl font-bold leading-tight">{formatNumero(mediaOsDia, 1)}</div>
              <div className="text-[10px] text-slate-400">
                em {diasPeriodoEfetivos} dia(s) com dados
              </div>
              {renderLinhaComparacao(linhaMedia)}
            </div>
          </CardContent>
        </Card>

        {temDadosDiariosPeriodo && (
          <Card
            className="shadow-sm transition hover:border-[#1f7ad6]"
            onClick={() => abrirDrill("O.S. executadas (horas apontadas)", (os) => os.concluida)}
          >
            <CardContent className="flex items-start gap-3 p-3">
              <Clock className="mt-1 h-7 w-7 shrink-0 text-teal-600" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">HH trabalhados</div>
                <div className="text-2xl font-bold leading-tight">
                  {formatMinutos(metricasPeriodo.hhExec)}
                </div>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="w-fit cursor-help border-b border-dotted border-slate-300 text-[10px] text-slate-500">
                        Média HH por técnico: {formatMinutos(mediaHhTecnico)}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      Como é calculado
                      <br />
                      HH total do período ÷ técnicos com apontamento no período.
                      <br />
                      Considera colaboradores (ID), não equipes.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <div className="text-[10px] text-slate-400">
                  média {formatMinutos(hhDia)} por dia
                </div>
                {renderLinhaComparacao(linhaHh)}
              </div>
              <ChevronRight className="ml-auto mt-1 h-4 w-4 shrink-0 text-slate-300" />
            </CardContent>
          </Card>
        )}

        <Card
          className="shadow-sm transition hover:border-[#1f7ad6]"
          onClick={() => abrirDrill("O.S. corretivas no período", (os) => os.corretiva)}
        >
          <CardContent className="flex items-start gap-3 p-3">
            <Flame className="mt-1 h-7 w-7 shrink-0 text-red-500" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Corretivas</div>
              <div className="text-2xl font-bold leading-tight">{metricasPeriodo.corretivas}</div>
              <div className="text-[10px] text-slate-400">
                {limiteCorretivas > 0
                  ? `limite ${formatNumero(limiteCorretivas, 2)} no período`
                  : "limite não configurado"}
              </div>
              {renderLinhaComparacao(linhaCorretivas, undefined, true)}
            </div>
            <ChevronRight className="ml-auto mt-1 h-4 w-4 shrink-0 text-slate-300" />
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="flex items-start gap-3 p-3">
            <Hammer className="mt-1 h-7 w-7 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Melhorias</div>
              <div className="text-2xl font-bold leading-tight">{melhoriasPeriodo}</div>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="flex items-start gap-3 p-3">
            <ListChecks className="mt-1 h-7 w-7 shrink-0 text-slate-500" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Demais tipos</div>
              <div className="text-2xl font-bold leading-tight">{demaisTiposPeriodo}</div>
            </div>
          </CardContent>
        </Card>

        {temDadosDiariosPeriodo && (
          <Card className="shadow-sm">
            <CardContent className="flex items-start gap-3 p-3">
              <Wrench className="mt-1 h-7 w-7 shrink-0 text-orange-500" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">HH Corretiva (concluída)</div>
                <div className="text-2xl font-bold leading-tight">
                  {formatMinutos(metricasPeriodo.hhCorretiva)}
                </div>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="w-fit cursor-help border-b border-dotted border-slate-300 text-[10px] text-slate-500">
                        Média por técnico: {formatMinutos(mediaHhCorretivaTecnico)}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      Como é calculado
                      <br />
                      HH de corretivas ÷ técnicos com HH de corretivas no período.
                      <br />
                      Considera Corretiva Emergencial + Corretiva Programada.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <div className="text-[10px] text-slate-400">
                  {formatNumero(shareHhCorretiva, 0)}% do HH executado
                </div>
                {renderLinhaComparacao(linhaHhCorretiva, undefined, true)}
              </div>
            </CardContent>
          </Card>
        )}

        {temDadosDiariosPeriodo && (
          <Card className="shadow-sm">
            <CardContent className="flex items-start gap-3 p-3">
              <Hammer className="mt-1 h-7 w-7 shrink-0 text-amber-600" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">HH Melhoria / Engenharia</div>
                <div className="text-2xl font-bold leading-tight">
                  {formatMinutos(metricasPeriodo.hhMelhoria)}
                </div>
                <div className="text-[10px] text-slate-400">
                  {formatNumero(shareHhMelhoria, 0)}% do HH executado
                </div>
                {renderLinhaComparacao(linhaHhMelhoria)}
              </div>
            </CardContent>
          </Card>
        )}

        {temDadosDiariosPeriodo && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Card className="cursor-help shadow-sm">
                  <CardContent className="flex items-start gap-3 p-3">
                    <Users className="mt-1 h-7 w-7 shrink-0 text-sky-600" />
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">Média por Equipe</div>
                      <div className="text-2xl font-bold leading-tight">
                        {formatNumero(metricasDiariasPeriodo.osExec / nEquipesPeriodo, 1)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {rankingEquipes.length} equipe(s) ativa(s)
                      </div>
                      {renderLinhaComparacao(linhaMediaEquipe)}
                    </div>
                  </CardContent>
                </Card>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                align="start"
                className="max-h-72 w-60 overflow-auto rounded-lg bg-white p-3 shadow-xl ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-600"
              >
                <p className="mb-2 border-b border-slate-100 pb-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
                  Média de O.S./dia por técnico
                </p>
                {mediaPorTecnico.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Sem dados no período</p>
                ) : (
                  mediaPorTecnico.map((t) => (
                    <div
                      key={t.nome}
                      className="flex items-center justify-between gap-3 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
                    >
                      <span className="truncate">{t.nome}</span>
                      <span className="shrink-0 font-semibold text-slate-800 dark:text-slate-100">
                        {t.media.toFixed(1)}
                      </span>
                    </div>
                  ))
                )}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>

      {osPorDia.length === 0 && (
        <p className="text-center py-8 text-sm text-slate-400">
          Nenhum dado encontrado para o período selecionado.
        </p>
      )}

      {/* ── Evolução diária ────────────────────────────────── */}
      {osPorDia.length > 0 && (
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Evolução diária</CardTitle>
            <p className="text-[11px] text-slate-500">
              Meta diária proporcional:{" "}
              <strong>
                {temMeta ? `${formatNumero(metaDiaria, 1)} OS/dia` : "não configurada"}
              </strong>{" "}
              · Limite de corretivas/dia:{" "}
              <strong>
                {limiteCorretivas > 0
                  ? formatNumero(limiteCorretivas / diasPeriodoEfetivos, 2)
                  : "—"}
              </strong>
            </p>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={230}>
              <LineChart data={osPorDia}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="data" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof osPorDia)[number];
                    return (
                      <div className="min-w-[200px] rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl dark:border-slate-600 dark:bg-slate-800">
                        <p className="mb-2 font-semibold text-slate-700 dark:text-slate-200">
                          {formatDataBR(row.dataCompleta)}
                        </p>
                        <p className="mb-1 text-slate-600 dark:text-slate-300">
                          Executadas: <strong>{row.exec}</strong>
                          <span className="text-slate-400"> · corretivas: {row.corretivas}</span>
                        </p>
                        <div className="border-t border-slate-100 pt-1 dark:border-slate-700">
                          {row.equipes.length === 0 ? (
                            <p className="text-slate-400">Sem equipes cadastradas</p>
                          ) : (
                            row.equipes.map((eq) => (
                              <div
                                key={`${row.data}-${eq.chave}`}
                                className="flex items-center justify-between gap-3 py-0.5"
                              >
                                <span className="flex items-center gap-1.5 text-slate-500">
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: getEquipeColor(eq.chave).hex }}
                                  />
                                  {eq.nome}
                                </span>
                                <strong className="text-slate-700 dark:text-slate-200">
                                  {eq.exec}
                                </strong>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="exec"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  name="Executadas"
                />
                <Line
                  type="monotone"
                  dataKey="corretivas"
                  stroke="#ef4444"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  name="Corretivas"
                />
                {temMeta && metaDiaria > 0 && (
                  <ReferenceLine
                    y={metaDiaria}
                    stroke="#22c55e"
                    strokeDasharray="5 4"
                    label={{
                      value: "meta/dia",
                      position: "insideTopRight",
                      fontSize: 10,
                      fill: "#22c55e",
                    }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {temDadosDiariosPeriodo && (
        <>
          {/* ── Ranking de equipes ─────────────────────────────── */}
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <div>
                <CardTitle className="text-sm font-semibold">Ranking de Equipes</CardTitle>
                <p className="text-[11px] text-slate-500">
                  Clique em uma linha para ver as O.S. da equipe.
                </p>
              </div>
              {podeUnificarEquipes && (
                <Button variant="outline" size="sm" onClick={() => setUnificarAberto(true)}>
                  <GitMerge className="mr-1.5 h-4 w-4" /> Unificar equipes
                </Button>
              )}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {rankingEquipes.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  Nenhuma equipe com O.S. no período selecionado.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">Equipe</th>
                      <th className="px-2 py-1.5 text-right">Téc.</th>
                      <th className="px-2 py-1.5 text-right">Executadas</th>
                      <th className="px-2 py-1.5 text-right">Susp./Canc.</th>
                      <th className="px-2 py-1.5">Contribuição à meta</th>
                      <th className="px-2 py-1.5 text-right">Corretivas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankingEquipes.map((equipe, i) => (
                      <tr
                        key={equipe.chave}
                        className="cursor-pointer border-t transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        onClick={() => setEquipeDetalhe(equipe)}
                      >
                        <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                        <td className="max-w-[260px] px-2 py-1.5">
                          <span className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: getEquipeColor(equipe.chave).hex }}
                            />
                            <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                              {equipe.nome}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right">{equipe.tecnicos.length}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">{equipe.exec}</td>
                        <td className="px-2 py-1.5 text-right text-muted-foreground">
                          {equipe.susp} / {equipe.canc}
                        </td>
                        <td className="px-2 py-1.5">
                          {equipe.contribPct !== null ? (
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="flex cursor-help items-center gap-2">
                                    <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                      <span
                                        className="block h-1.5 rounded-full bg-emerald-500"
                                        style={{
                                          width: `${Math.max(0, Math.min(100, equipe.contribPct))}%`,
                                        }}
                                      />
                                    </span>
                                    <span className="w-10 shrink-0 text-right font-semibold">
                                      {equipe.contribPct.toFixed(0)}%
                                    </span>
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top">
                                  {equipe.exec} O.S. de {formatNumero(equipe.contribTotal, 1)} da
                                  meta mensal global do período.
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <span
                            className={
                              equipe.corretivas > 0
                                ? "font-semibold text-red-500"
                                : "text-muted-foreground"
                            }
                          >
                            {equipe.corretivas}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {/* ── Ranking de técnicos ────────────────────────────── */}
          <Card className="shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Ranking de Técnicos</CardTitle>
              <p className="text-[11px] text-slate-500">
                Meta e % são individuais por colaborador. O.S. e HH são sumarizados pelas equipes em
                que o colaborador participou no período.
              </p>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {rankingTecnicos.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  Nenhum técnico em equipe no período selecionado.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">Técnico</th>
                      <th className="px-2 py-1.5">
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-block cursor-help border-b border-dotted border-slate-300">
                                Participadas
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                              Quantidade de O.S. executadas pela equipe/unidade de equipe da qual o
                              técnico participou no período.
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </th>
                      <th className="px-2 py-1.5 text-right">Dias trabalhados</th>
                      <th className="px-2 py-1.5">
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-block cursor-help border-b border-dotted border-slate-300">
                                HH trabalhado no período
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                              Soma do HH apontado pelas equipes em que o colaborador participou no
                              período: as horas contabilizam para todos os integrantes da equipe.
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </th>
                      <th className="px-2 py-1.5 text-right">Meta</th>
                      <th className="px-2 py-1.5">
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-block cursor-help border-b border-dotted border-slate-300">
                                % da meta
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                              O.S. sumarizadas das equipes em que o colaborador participou no
                              período ÷ a meta (individual ou quota proporcional da meta global).
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      return rankingTecnicos.map((tec, i) => (
                        <tr
                          key={tec.tecId}
                          className="cursor-pointer border-t transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          onClick={() =>
                            abrirDrill(`O.S. do técnico ${tec.nome}`, (os) =>
                              tec.osParticipadas.has(os.key),
                            )
                          }
                        >
                          <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                          <td className="max-w-[240px] px-2 py-1.5">
                            <span className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: tec.cor }}
                              />
                              <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                                {tec.nome}
                              </span>
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-right font-semibold">
                            {tec.participadas}
                          </td>
                          <td className="px-2 py-1.5 text-right text-muted-foreground">
                            {tec.diasTrabalhados}
                          </td>
                          <td className="px-2 py-1.5">
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="flex cursor-help justify-end">
                                    <span className="w-12 shrink-0 text-right font-mono font-semibold text-slate-800 dark:text-slate-100">
                                      {formatMinutos(tec.hhMin)}
                                    </span>
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="left">
                                  Soma do HH apontado pelas equipes em que o colaborador participou
                                  no período: as horas contabilizam para todos os integrantes da
                                  equipe.
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            {tec.meta > 0 ? formatNumero(tec.meta, 1) : "—"}
                          </td>
                          <td className="px-2 py-1.5">
                            <span className="flex items-center gap-2">
                              <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                <span
                                  className="block h-1.5 rounded-full"
                                  style={{
                                    width: `${Math.max(0, Math.min(100, tec.pct ?? 0))}%`,
                                    backgroundColor: corProgresso(tec.pct ?? 0),
                                  }}
                                />
                              </span>
                              <span className="w-10 shrink-0 text-right font-semibold">
                                {tec.pct !== null ? `${tec.pct.toFixed(0)}%` : "—"}
                              </span>
                            </span>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {/* ── Destaques ──────────────────────────────────────── */}
          {destaques && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Card className="shadow-sm border-amber-200 bg-amber-50">
                <CardContent className="flex items-start gap-3 p-4">
                  <Trophy className="mt-0.5 h-8 w-8 shrink-0 text-amber-600" />
                  <div>
                    <div className="text-xs font-semibold text-amber-800">
                      Equipe mais produtiva
                    </div>
                    <div className="text-lg font-bold text-amber-700">
                      {destaques.maisProdutiva.nome}
                    </div>
                    <div className="text-xs text-amber-600">
                      {destaques.maisProdutiva.exec} OS executadas no período
                      {destaques.maisProdutiva.contribPct !== null &&
                        ` · ${destaques.maisProdutiva.contribPct.toFixed(0)}% da meta mensal global`}
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card className="shadow-sm border-red-200 bg-red-50">
                <CardContent className="flex items-start gap-3 p-4">
                  <Flame className="mt-0.5 h-8 w-8 shrink-0 text-red-600" />
                  <div>
                    <div className="text-xs font-semibold text-red-800">
                      Mais O.S. corretivas no período
                    </div>
                    <div className="text-lg font-bold text-red-700">
                      {destaques.maisCorretivas.nome}
                    </div>
                    <div className="text-xs text-red-600">
                      {destaques.maisCorretivas.corretivas} corretivas
                      {limiteCorretivas > 0 &&
                        ` · limite proporcional: ${formatNumero(limiteCorretivas, 2)}`}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* ── Barras: equipes e técnicos ─────────────────────── */}
          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">OS Executadas por Equipe</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer
                  width="100%"
                  height={Math.max(150, rankingEquipes.length * 35)}
                >
                  <BarChart
                    data={rankingEquipes}
                    layout="vertical"
                    margin={{ left: 10, right: 30 }}
                  >
                    <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="nome"
                      width={130}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
                    />
                    <RechartsTooltip
                      cursor={{ fill: "transparent" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload as LinhaEquipe;
                        return (
                          <div className="min-w-[200px] rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl dark:border-slate-600 dark:bg-slate-800">
                            <div className="mb-1 font-bold text-slate-800 dark:text-slate-100">
                              {d.nome}
                            </div>
                            <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
                              <div>
                                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                                Executadas: <strong>{d.exec}</strong>
                              </div>
                              <div>
                                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />
                                Suspensas: <strong>{d.susp}</strong>
                              </div>
                              <div>
                                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-red-500" />
                                Canceladas: <strong>{d.canc}</strong>
                              </div>
                              <div className="pt-1 text-slate-500">
                                Corretivas: <strong>{d.corretivas}</strong>
                              </div>
                              <div className="text-slate-500">
                                Contribuição à meta:{" "}
                                <strong>
                                  {d.contribPct !== null ? `${d.contribPct.toFixed(0)}%` : "—"}
                                </strong>
                              </div>
                              <div className="text-slate-500">
                                Técnicos: <strong>{d.tecnicos.length}</strong>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="exec" radius={[0, 4, 4, 0]}>
                      {rankingEquipes.map((equipe) => (
                        <Cell
                          key={equipe.chave}
                          fill={getEquipeColor(equipe.chave).hex}
                          cursor="pointer"
                          onClick={() => setEquipeDetalhe(equipe)}
                        />
                      ))}
                      <LabelList
                        dataKey="exec"
                        position="right"
                        className="fill-slate-700 dark:fill-slate-200"
                        fontSize={12}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">OS Participadas por Técnico</CardTitle>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Considera apenas O.S. executadas pela equipe (ou união de equipes) do técnico.
                </p>
              </CardHeader>
              <CardContent>
                {rankingTecnicos.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-400">
                    Sem técnicos em equipe no período selecionado.
                  </p>
                ) : (
                  <ResponsiveContainer
                    width="100%"
                    height={Math.max(150, rankingTecnicos.length * 35)}
                  >
                    <BarChart
                      data={rankingTecnicos}
                      layout="vertical"
                      margin={{ left: 10, right: 40 }}
                    >
                      <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <YAxis
                        type="category"
                        dataKey="nome"
                        width={150}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)}
                      />
                      <RechartsTooltip
                        cursor={{ fill: "transparent" }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const d = payload[0].payload as LinhaTecnico;
                          return (
                            <div className="min-w-[220px] rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl dark:border-slate-600 dark:bg-slate-800">
                              <div className="mb-1 font-bold text-slate-800 dark:text-slate-100">
                                {d.nome}
                              </div>
                              <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
                                <div>
                                  O.S. participadas: <strong>{d.participadas}</strong>
                                </div>
                                <div>
                                  Dias trabalhados: <strong>{d.diasTrabalhados}</strong>
                                </div>
                                <div>
                                  HH das equipes: <strong>{formatMinutos(d.hhMin)}</strong>
                                </div>
                                <div>
                                  Meta:{" "}
                                  <strong>{d.meta > 0 ? formatNumero(d.meta, 1) : "—"}</strong>
                                  {d.pct !== null && ` · ${d.pct.toFixed(0)}%`}
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="participadas" radius={[0, 4, 4, 0]}>
                        {rankingTecnicos.map((r) => (
                          <Cell key={r.tecId} fill={r.cor} />
                        ))}
                        <LabelList
                          dataKey="participadas"
                          position="right"
                          className="fill-slate-700 dark:fill-slate-200"
                          fontSize={12}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* ── Composição por categoria ───────────────────────── */}
      {composicaoPorDia.length > 0 && (
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Composição de OS por Tipo de Serviço
            </CardTitle>
            <p className="text-[11px] text-slate-500">
              Corretiva = emergencial + programada · Preventiva = frequência + condição · Melhoria =
              engenharia de manutenção.
            </p>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={composicaoPorDia} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="data" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <RechartsTooltip />
                <Legend />
                {CATEGORIAS.map((cat) => (
                  <Bar
                    key={cat}
                    dataKey={cat}
                    stackId="categoria"
                    fill={corCategoria(cat)}
                    radius={[4, 4, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* ── Diálogos ───────────────────────────────────────── */}
      <UnificarEquipesDialog
        open={unificarAberto}
        onOpenChange={setUnificarAberto}
        equipes={equipesGerenciaveis}
        aliasesEquipe={aliases.equipes}
        aliasesIntegrante={aliases.integrantes}
        sugestoesIgnoradas={aliases.ignoradas}
        userId={user?.id || null}
        onAliasesChanged={() => void aliases.recarregar()}
      />

      <Dialog open={!!equipeDetalhe} onOpenChange={(aberto) => !aberto && setEquipeDetalhe(null)}>
        <DialogContent className="max-h-[85vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{
                  backgroundColor: equipeDetalhe
                    ? getEquipeColor(equipeDetalhe.chave).hex
                    : "#94a3b8",
                }}
              />
              {equipeDetalhe?.nome}
            </DialogTitle>
            <DialogDescription>
              {equipeDetalheOs.length} O.S. no período · {equipeDetalhe?.exec || 0} executadas ·{" "}
              {equipeDetalhe?.corretivas || 0} corretivas
              {equipeDetalhe?.contribPct !== null && equipeDetalhe?.contribPct !== undefined
                ? ` · contribui ${equipeDetalhe.contribPct.toFixed(0)}% da meta mensal global`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <TabelaOs
            linhas={equipeDetalheOs}
            nomeEquipe={nomeDaEquipe}
            nomeTecnico={(id) =>
              id == null ? "Sem vínculo" : recursosMap.get(id) || `Técnico ${id}`
            }
            onSelecionar={(os) => setOsDetalhe(os)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!drill} onOpenChange={(aberto) => !aberto && setDrill(null)}>
        <DialogContent className="max-h-[85vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-[#0b3a73]" /> {drill?.titulo}
            </DialogTitle>
            <DialogDescription>
              {drill?.subtitulo} · {drillOs.length} O.S. · clique em uma linha para ver os detalhes
            </DialogDescription>
          </DialogHeader>
          <TabelaOs
            linhas={drillOs}
            nomeEquipe={nomeDaEquipe}
            nomeTecnico={(id) =>
              id == null ? "Sem vínculo" : recursosMap.get(id) || `Técnico ${id}`
            }
            onSelecionar={(os) => setOsDetalhe(os)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!osDetalhe} onOpenChange={(aberto) => !aberto && setOsDetalhe(null)}>
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{osDetalhe?.om ? `O.S. ${osDetalhe.om}` : "Atividade avulsa"}</DialogTitle>
            <DialogDescription>
              {osDetalhe ? `${osDetalhe.categoria} · ${osDetalhe.texto || "sem descrição"}` : ""}
            </DialogDescription>
          </DialogHeader>
          {osDetalhe && (
            <DetalheOs
              os={osDetalhe}
              nomeEquipe={nomeDaEquipe}
              nomeTecnico={(id) =>
                id == null ? "Sem vínculo" : recursosMap.get(id) || `Técnico ${id}`
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Componentes auxiliares ───────────────────────────────────

function rotuloStatus(os: OsAgrupada): { texto: string; cor: string } {
  if (os.concluida) return { texto: "Executada", cor: "text-emerald-600" };
  if (os.suspensa) return { texto: "Suspensa", cor: "text-amber-600" };
  if (os.cancelada) return { texto: "Cancelada", cor: "text-red-500" };
  return { texto: "Pendente", cor: "text-slate-500" };
}

function TabelaOs({
  linhas,
  nomeEquipe,
  nomeTecnico,
  onSelecionar,
}: {
  linhas: OsAgrupada[];
  nomeEquipe: (chave: string) => string;
  nomeTecnico: (id: number) => string;
  onSelecionar: (os: OsAgrupada) => void;
}) {
  const [busca, setBusca] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [equipeFiltro, setEquipeFiltro] = useState("");
  const [tecnicoFiltro, setTecnicoFiltro] = useState("");
  const [categoriaFiltro, setCategoriaFiltro] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("");
  const [plantaFiltro, setPlantaFiltro] = useState("");

  const equipes = useMemo(
    () =>
      [...new Set(linhas.flatMap((os) => os.equipes))].sort((a, b) =>
        nomeEquipe(a).localeCompare(nomeEquipe(b), "pt-BR"),
      ),
    [linhas, nomeEquipe],
  );
  const tecnicos = useMemo(
    () =>
      [...new Set(linhas.flatMap((os) => os.participantes))].sort((a, b) =>
        nomeTecnico(a).localeCompare(nomeTecnico(b), "pt-BR"),
      ),
    [linhas, nomeTecnico],
  );
  const categorias = useMemo(
    () =>
      [...new Set(linhas.map((os) => os.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [linhas],
  );
  const plantas = useMemo(
    () =>
      [...new Set(linhas.map((os) => os.planta).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [linhas],
  );
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return linhas.filter((os) => {
      const status = rotuloStatus(os).texto;
      const textoBusca = [
        os.om,
        os.texto,
        os.planta,
        os.categoria,
        ...os.equipes.map(nomeEquipe),
        ...os.participantes.map(nomeTecnico),
        ...os.participantes,
      ]
        .join(" ")
        .toLocaleLowerCase("pt-BR");
      const dentroDoPeriodo =
        (!dataInicio && !dataFim) ||
        os.datas.some(
          (data) => (!dataInicio || data >= dataInicio) && (!dataFim || data <= dataFim),
        );
      return (
        (!termo || textoBusca.includes(termo)) &&
        dentroDoPeriodo &&
        (!equipeFiltro || os.equipes.includes(equipeFiltro)) &&
        (!tecnicoFiltro || os.participantes.includes(Number(tecnicoFiltro))) &&
        (!categoriaFiltro || os.categoria === categoriaFiltro) &&
        (!statusFiltro || status === statusFiltro) &&
        (!plantaFiltro || os.planta === plantaFiltro)
      );
    });
  }, [
    linhas,
    busca,
    dataInicio,
    dataFim,
    equipeFiltro,
    tecnicoFiltro,
    categoriaFiltro,
    statusFiltro,
    plantaFiltro,
    nomeEquipe,
    nomeTecnico,
  ]);

  const filtroCls =
    "h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground";
  const temFiltro =
    busca ||
    dataInicio ||
    dataFim ||
    equipeFiltro ||
    tecnicoFiltro ||
    categoriaFiltro ||
    statusFiltro ||
    plantaFiltro;
  if (linhas.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-slate-400">
        Nenhuma O.S. encontrada para este filtro.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          className={filtroCls}
          placeholder="Buscar O.S., atividade, técnico..."
          value={busca}
          onChange={(event) => setBusca(event.target.value)}
        />
        <select
          className={filtroCls}
          value={equipeFiltro}
          onChange={(event) => setEquipeFiltro(event.target.value)}
        >
          <option value="">Todas as equipes</option>
          {equipes.map((chave) => (
            <option key={chave} value={chave}>
              {nomeEquipe(chave)}
            </option>
          ))}
        </select>
        <select
          className={filtroCls}
          value={tecnicoFiltro}
          onChange={(event) => setTecnicoFiltro(event.target.value)}
        >
          <option value="">Todos os técnicos</option>
          {tecnicos.map((id) => (
            <option key={id} value={id}>
              {nomeTecnico(id)}
            </option>
          ))}
        </select>
        <select
          className={filtroCls}
          value={categoriaFiltro}
          onChange={(event) => setCategoriaFiltro(event.target.value)}
        >
          <option value="">Todas as categorias</option>
          {categorias.map((categoria) => (
            <option key={categoria} value={categoria}>
              {categoria}
            </option>
          ))}
        </select>
        <select
          className={filtroCls}
          value={statusFiltro}
          onChange={(event) => setStatusFiltro(event.target.value)}
        >
          <option value="">Todos os status</option>
          {["Executada", "Pendente", "Suspensa", "Cancelada"].map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
        <select
          className={filtroCls}
          value={plantaFiltro}
          onChange={(event) => setPlantaFiltro(event.target.value)}
        >
          <option value="">Todas as plantas</option>
          {plantas.map((planta) => (
            <option key={planta} value={planta}>
              {planta}
            </option>
          ))}
        </select>
        <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">De</span>
          <input
            className={`${filtroCls} w-full`}
            type="date"
            value={dataInicio}
            onChange={(event) => setDataInicio(event.target.value)}
          />
        </label>
        <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">Até</span>
          <input
            className={`${filtroCls} w-full`}
            type="date"
            value={dataFim}
            onChange={(event) => setDataFim(event.target.value)}
          />
        </label>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
          <span>
            Exibindo {filtradas.length} de {linhas.length} O.S.
          </span>
          {temFiltro && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setBusca("");
                setDataInicio("");
                setDataFim("");
                setEquipeFiltro("");
                setTecnicoFiltro("");
                setCategoriaFiltro("");
                setStatusFiltro("");
                setPlantaFiltro("");
              }}
            >
              Limpar filtros
            </Button>
          )}
        </div>
      </div>
      {filtradas.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">
          Nenhuma O.S. encontrada com os filtros selecionados.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Data</th>
                <th className="px-3 py-2">O.S.</th>
                <th className="px-3 py-2">Equipe</th>
                <th className="px-3 py-2">Categoria</th>
                <th className="px-3 py-2">Atividade</th>
                <th className="px-3 py-2 text-right">HH</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Planta</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((os) => {
                const status = rotuloStatus(os);
                return (
                  <tr
                    key={os.key}
                    className="cursor-pointer border-t transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    onClick={() => onSelecionar(os)}
                  >
                    <td className="whitespace-nowrap px-3 py-2">
                      {os.datas.length === 0
                        ? "—"
                        : os.datas.length === 1
                          ? formatDataBR(os.datas[0])
                          : `${formatDataBR(os.datas[0])} (+${os.datas.length - 1})`}
                    </td>
                    <td className="px-3 py-2 font-mono">{os.om || "—"}</td>
                    <td className="max-w-[160px] px-3 py-2">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: os.equipes[0]
                              ? getEquipeColor(os.equipes[0]).hex
                              : "#cbd5e1",
                          }}
                        />
                        <span className="truncate">
                          {os.equipes.length > 0
                            ? os.equipes.map((c) => nomeEquipe(c)).join(" / ")
                            : "—"}
                        </span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                        style={{ backgroundColor: corCategoria(os.categoria) }}
                      >
                        {os.categoria}
                      </span>
                    </td>
                    <td className="max-w-[240px] px-3 py-2">
                      <span className="block truncate">{os.texto || "—"}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{formatMinutos(os.hh)}</td>
                    <td className={`whitespace-nowrap px-3 py-2 font-medium ${status.cor}`}>
                      {status.texto}
                    </td>
                    <td className="max-w-[140px] px-3 py-2">
                      <span className="block truncate">{os.planta || "—"}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DetalheOs({
  os,
  nomeEquipe,
  nomeTecnico,
}: {
  os: OsAgrupada;
  nomeEquipe: (chave: string) => string;
  nomeTecnico: (id: number) => string;
}) {
  const [buscaAtividade, setBuscaAtividade] = useState("");
  const [tecnicoFiltro, setTecnicoFiltro] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("");
  const status = rotuloStatus(os);
  const linhas = useMemo(() => {
    const termo = buscaAtividade.trim().toLocaleLowerCase("pt-BR");
    return [...os.atividades]
      .filter((atividade) => {
        const nome = nomeTecnico(atividade.id_recurso);
        const texto =
          `${atividade.tipo_atividade} ${atividade.texto_breve} ${atividade.id_recurso} ${nome}`.toLocaleLowerCase(
            "pt-BR",
          );
        return (
          (!termo || texto.includes(termo)) &&
          (!tecnicoFiltro || atividade.id_recurso === Number(tecnicoFiltro)) &&
          (!statusFiltro || normalizeStatus(atividade.status) === statusFiltro)
        );
      })
      .sort((a, b) => a.id - b.id);
  }, [os.atividades, buscaAtividade, tecnicoFiltro, statusFiltro, nomeTecnico]);
  const filtroCls =
    "h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground";
  const tecnicos = [...new Set(os.atividades.map((atividade) => atividade.id_recurso))]
    .filter((id): id is number => id != null)
    .sort((a, b) => nomeTecnico(a).localeCompare(nomeTecnico(b), "pt-BR"));
  const statusAtividades = [
    ...new Set(os.atividades.map((atividade) => normalizeStatus(atividade.status)).filter(Boolean)),
  ];
  const temFiltroAtividade = buscaAtividade || tecnicoFiltro || statusFiltro;
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
          <div className="text-[10px] uppercase text-slate-400">Status</div>
          <div className={`text-sm font-semibold ${status.cor}`}>{status.texto}</div>
        </div>
        <div className="rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
          <div className="text-[10px] uppercase text-slate-400">Horas (HH)</div>
          <div className="text-sm font-semibold">{formatMinutos(os.hh)}</div>
        </div>
        <div className="rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
          <div className="text-[10px] uppercase text-slate-400">Categoria</div>
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: corCategoria(os.categoria) }}
            />
            {os.categoria}
          </div>
        </div>
        <div className="rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
          <div className="text-[10px] uppercase text-slate-400">Datas</div>
          <div className="text-sm font-semibold">{os.datas.map(formatDataBR).join(", ")}</div>
        </div>
        <div className="rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
          <div className="text-[10px] uppercase text-slate-400">Planta / Área</div>
          <div className="text-sm font-semibold">
            {os.planta || "—"}
            {os.area ? ` · ${os.area}` : ""}
          </div>
        </div>
        <div className="rounded-md border border-slate-200 p-2.5 dark:border-slate-700">
          <div className="text-[10px] uppercase text-slate-400">Equipe(s)</div>
          <div className="text-sm font-semibold">
            {os.equipes.length > 0 ? os.equipes.map((c) => nomeEquipe(c)).join(" / ") : "—"}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Técnicos envolvidos
        </div>
        <div className="flex flex-wrap gap-1.5">
          {os.participantes.length === 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-700">
              Sem vínculo
            </span>
          )}
          {os.participantes.map((t) => (
            <span
              key={t}
              className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              {t}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <input
          className={filtroCls}
          placeholder="Buscar atividade ou técnico..."
          value={buscaAtividade}
          onChange={(event) => setBuscaAtividade(event.target.value)}
        />
        <select
          className={filtroCls}
          value={tecnicoFiltro}
          onChange={(event) => setTecnicoFiltro(event.target.value)}
        >
          <option value="">Todos os técnicos</option>
          {tecnicos.map((id) => (
            <option key={id} value={id}>
              {nomeTecnico(id)}
            </option>
          ))}
        </select>
        <select
          className={filtroCls}
          value={statusFiltro}
          onChange={(event) => setStatusFiltro(event.target.value)}
        >
          <option value="">Todos os status</option>
          {statusAtividades.map((valor) => (
            <option key={valor} value={valor}>
              {valor}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Exibindo {linhas.length} de {os.atividades.length} atividade(s)
        </span>
        {temFiltroAtividade && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setBuscaAtividade("");
              setTecnicoFiltro("");
              setStatusFiltro("");
            }}
          >
            Limpar filtros
          </Button>
        )}
      </div>
      {linhas.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">
          Nenhuma atividade encontrada com os filtros selecionados.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Atividade</th>
                <th className="px-3 py-2">Técnico</th>
                <th className="px-3 py-2">Início</th>
                <th className="px-3 py-2">Fim</th>
                <th className="px-3 py-2 text-right">Duração</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="max-w-[260px] px-3 py-2">
                    <span className="block truncate">
                      {a.tipo_atividade || a.texto_breve || "—"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{nomeTecnico(a.id_recurso)}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    {a.inicio ? a.inicio.slice(11, 16) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    {a.fim ? a.fim.slice(11, 16) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                    {formatMinutos(Number(a.duracao_min) || 0)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {normalizeStatus(a.status) || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
