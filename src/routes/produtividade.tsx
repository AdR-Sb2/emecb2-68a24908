import { createFileRoute, Link, useNavigate, useLocation, Outlet } from "@tanstack/react-router";
import {
  Component,
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import * as XLSX from "xlsx";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import {
  Upload,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  CalendarDays,
  ClipboardList,
  CheckCircle2,
  PauseCircle,
  XCircle,
  BarChart3,
  Download,
  Save,
  Loader2,
  RefreshCw,
  Plus,
  Trash2,
  Users,
  Pencil,
  Share2,
  Link2Off,
  Link2,
  ArrowLeftRight,
  MapPin,
  AlertTriangle,
  Settings,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { getPermissoesCargo, temPermissao } from "@/lib/permissoes";
import {
  caminhoLinkPublicoProdutividade,
  podeGerenciarLinkProdutividade,
  resolverBotoesLinkProdutividade,
  urlLinkPublicoProdutividade,
} from "@/lib/produtividade-link";
import {
  equipeChaveFinal,
  equipeRotulo,
  equipeRotuloFinal,
  type AliasEquipe,
  type AliasIntegrante,
} from "@/lib/equipe-utils";
import { useEquipeAliases } from "@/hooks/use-equipe-aliases";
import { toast } from "sonner";
import { NavVoltarHome } from "@/components/nav-voltar-home";
import { DashboardComparacao, type DashboardActions } from "@/components/produtividade-dashboard";
import { invalidarCacheProdutividade } from "@/lib/produtividade-cache";
import { atividadePertenceEquipe } from "@/lib/produtividade-vinculos";
import { construirOperacoesEdicaoDia, chaveNotasColetor } from "@/lib/produtividade-edicao-equipes";
import { isAtividadeAdministrativa, isOrdemServicoContabilizada } from "@/lib/produtividade-os";
import { diaBloqueadoPorMesAdicionado } from "@/lib/produtividade-mes";
import { ConfiguracoesDialog } from "@/components/produtividade-configuracoes";
import { ProdutividadeAdicionarMes } from "@/components/produtividade-adicionar-mes";
import { SeletorBaixada } from "@/components/seletor-baixada";
import { useBaixada } from "@/lib/baixada-context";
import {
  BAIXADA_PADRAO,
  type Baixada,
  type SelecaoBaixada,
  applyBaixadaFilter,
  baixadaLabel,
  baixadaSelecionadaEhRegistro,
  baixadaShortLabel,
} from "@/lib/baixada";
import logoHeader from "@/assets/logo-branca.png";

import ProdutividadeMap from "@/components/produtividade-map";

export const Route = createFileRoute("/produtividade")({
  component: ProdutividadeLayout,
});

function ProdutividadeLayout() {
  const location = useLocation();
  if (location.pathname.startsWith("/produtividade/publico/")) {
    return <Outlet />;
  }
  return <ProdutividadePage />;
}

// Evita que uma falha ao carregar o mapa derrube a página inteira.
class MapLoadError extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { falhou: boolean; erro: string }
> {
  state = { falhou: false, erro: "" };
  static getDerivedStateFromError(error: unknown) {
    return { falhou: true, erro: error instanceof Error ? error.message : String(error) };
  }
  componentDidCatch(error: unknown) {
    console.error("Erro ao carregar o mapa de produtividade:", error);
  }
  render() {
    if (this.state.falhou) {
      return (
        <div className="space-y-3">
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            <div>
              Não foi possível carregar o mapa.
              <button className="ml-2 underline" onClick={() => window.location.reload()}>
                Tentar novamente
              </button>
            </div>
            {this.state.erro && (
              <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words text-[10px] text-red-500 dark:text-red-400">
                {this.state.erro}
              </pre>
            )}
          </div>
          {this.props.fallback}
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Types ────────────────────────────────────────────────────

type FieldDia = {
  id: number;
  data: string;
  baixada: Baixada;
  criado_em: string;
  observacao_geral: string;
  vinculo_revisado?: boolean;
};

type FieldEquipe = {
  id: number;
  dia_id: number;
  nome_equipe: string;
  tecnicos: number[];
};

type MudancaColetorPendente = {
  equipeOrigemId: number;
  recursoId: number;
  equipeDestinoId: number | null;
};

type FieldAtividade = {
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

type FieldJustificativa = {
  id: number;
  dia_id: number;
  equipe_id: number;
  tipo: string;
  id_atividade: number | null;
  texto: string;
};

type PlantaCoord = {
  planta: string;
  nome: string;
  lat: number;
  lon: number;
};

type PlantaInfo = {
  municipio: string | null;
  endereco: string | null;
};

type FieldRecurso = {
  id: number;
  id_recurso: number;
  nome: string;
  baixada: Baixada;
};

// ─── Constants ────────────────────────────────────────────────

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

const TIPO_SERVICO_MAP: Record<string, string> = {
  "MANUTENÇÃO PREVENTIVA POR FREQUÊNCIA": "Preventiva por Frequência",
  "MANUTENÇÃO PREVENTIVA POR CONDIÇÃO": "Preventiva por Condição",
  "MANUTENÇÃO CORRETIVA EMERGENCIAL": "Corretiva Emergencial",
  "ENGENHARIA DE MANUTENÇÃO": "Engenharia de Manutenção",
  SERVIÇOS: "Serviços",
};

const TIPO_SERVICO_KEYS = Object.keys(TIPO_SERVICO_MAP);

const TIPO_SERVICO_COLORS = ["#3b82f6", "#22c55e", "#ef4444", "#f59e0b", "#8b5cf6"];

const CAPACIDADE_PADRAO_HORAS = 10;

function getEquipeColor(idx: number) {
  return EQUIPE_COLORS[idx % EQUIPE_COLORS.length];
}

function normalizeStatus(s: string): string {
  const lower = (s || "").toLowerCase().trim();
  if (lower === "concluído" || lower === "concluido") return "concluido";
  if (lower === "suspenso" || lower === "pendente") return "suspenso";
  if (lower === "cancelado") return "cancelado";
  return lower;
}

function breakdownHoras(atividades: FieldAtividade[]): {
  os: number;
  dds: number;
  almoco: number;
  desloc: number;
  outras: number;
} {
  const b = { os: 0, dds: 0, almoco: 0, desloc: 0, outras: 0 };
  for (const a of atividades) {
    const m = durMin(a);
    if (m <= 0) continue;
    const norm = (a.tipo_atividade || "").toUpperCase().trim();
    if (norm === "DDS") b.dds += m;
    else if (norm === "ALMOÇO" || norm === "ALMOCO") b.almoco += m;
    else if (norm === "RETORNO PARA BASE") b.desloc += m;
    else if (
      isAtividadeAdministrativa(a.tipo_atividade) ||
      norm.startsWith("ABASTECIMENTO") ||
      String(a.ordem_manutencao ?? "").startsWith("39")
    )
      b.outras += m;
    else b.os += m;
  }
  return b;
}

function horasTrabalhadasMin(atividades: FieldAtividade[]): number {
  let total = 0;
  for (const a of atividades) total += durMin(a);
  return total;
}

function formatHorasCap(horas: number): string {
  if (!Number.isFinite(horas) || horas < 0) horas = 0;
  const totalMin = Math.round(horas * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0 && m === 0) return "0h";
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, "0")}min`;
}

function formatTime(h: string | null | undefined): string {
  if (!h) return "—";
  return h.slice(0, 5);
}

function diffMinutes(inicio: string | null, fim: string | null): number {
  if (!inicio || !fim) return 0;
  const [h1, m1] = inicio.split(":").map(Number);
  const [h2, m2] = fim.split(":").map(Number);
  if (!Number.isFinite(h1) || !Number.isFinite(h2) || !Number.isFinite(m1) || !Number.isFinite(m2))
    return 0;
  const start = h1 * 60 + m1;
  let end = h2 * 60 + m2;
  // Virada de meia-noite: se o Fim for menor que o Início, soma 24h ao Fim.
  if (end < start) end += 24 * 60;
  return end - start;
}

function durMin(a: FieldAtividade): number {
  if (a.duracao_min != null) return a.duracao_min;
  return diffMinutes(a.inicio, a.fim);
}

function formatDuracao(min: number): string {
  if (min <= 0) return "0min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, "0")}min`;
}

function calcAlmocoMin(atividades: FieldAtividade[]): number {
  let total = 0;
  for (const a of atividades) {
    if (
      (a.tipo_atividade || "").toUpperCase().trim() === "ALMOÇO" ||
      (a.tipo_atividade || "").toUpperCase().trim() === "ALMOCO"
    ) {
      total += durMin(a);
    }
  }
  return total;
}

function dedupOS(atividades: FieldAtividade[]) {
  const groups = new Map<number, string[]>();
  for (const a of atividades) {
    if (!isOrdemServicoContabilizada(a.ordem_manutencao, a.tipo_atividade)) continue;
    const om = a.ordem_manutencao;
    const arr = groups.get(om);
    if (arr) arr.push(normalizeStatus(a.status));
    else groups.set(om, [normalizeStatus(a.status)]);
  }
  let exec = 0;
  let susp = 0;
  let canc = 0;
  for (const statuses of groups.values()) {
    if (statuses.includes("concluido")) exec++;
    else if (statuses.every((s) => s === "suspenso")) susp++;
    else if (statuses.every((s) => s === "cancelado")) canc++;
  }
  return { total: exec + susp + canc, exec, susp, canc, osIds: [...groups.keys()] };
}

// ─── CSV Parsing ──────────────────────────────────────────────

function parseCsvData(rows: Record<string, unknown>[]): {
  atividades: Omit<FieldAtividade, "id" | "dia_id">[];
  recursos: Set<number>;
  data: string | null;
} {
  const recursos = new Set<number>();
  const atividades: Omit<FieldAtividade, "id" | "dia_id">[] = [];
  const order = detectDateOrder(rows);
  let dataDia: string | null = null;

  for (const row of rows) {
    // Valor cru da célula (números seriais do Excel passam intactos para os parsers)
    const get = (key: string): unknown =>
      row[key] ?? row[key.toLowerCase()] ?? row[key.toUpperCase()] ?? "";
    const txt = (key: string): string => excelValueToText(get(key));

    const idRecurso = parseInt(
      String(get("ID do Recurso") || get("Id do Recurso") || get("id_recurso") || "0"),
      10,
    );
    if (idRecurso) recursos.add(idRecurso);

    const rawDate = get("Data") || get("data");
    if (rawDate !== "" && rawDate != null && !dataDia) {
      const parsed = parseFieldDate(rawDate, order);
      if (parsed) dataDia = parsed;
    }

    const tipoAtividade = txt("Tipo de Atividade") || txt("Tipo de atividade") || "";
    const paradaRaw = txt("PARADA") || txt("Parada") || "";
    const parada = paradaRaw === "X" || paradaRaw.toLowerCase() === "true" || paradaRaw === "1";

    atividades.push({
      id_recurso: idRecurso,
      id_atividade: parseInt(
        String(get("ID da Atividade") || get("Id da Atividade") || get("id_atividade") || "0"),
        10,
      ),
      ordem_manutencao: parseInt(
        String(
          get("Ordem de Manutenção") ||
            get("Ordem de manutenção") ||
            get("ordem_manutencao") ||
            "0",
        ),
        10,
      ),
      status: txt("Status da Atividade") || txt("Status") || "",
      tipo_atividade: tipoAtividade,
      prioridade: txt("Prioridade") || "",
      area_trabalho: txt("Área de Trabalho") || txt("Area de Trabalho") || "",
      texto_breve: txt("TEXTO BREVE") || txt("Texto Breve") || "",
      centro_trabalho: txt("Centro de Trabalho") || txt("Centro de trabalho") || "",
      criticidade: txt("Criticidade") || "",
      parada,
      inicio: normalizeTime(get("INÍCIO") || get("Inicio") || get("início") || ""),
      fim: normalizeTime(get("FIM") || get("Fim") || ""),
      duracao_min: parseDuracaoMin(get("DURAÇÃO") || get("Duracao") || get("Duração") || ""),
      motivo_paralisacao: txt("Motivo da Paralisação") || txt("Motivo da paralisação") || "",
      planta: cleanPlantaCode(txt("PLANTA") || txt("Planta") || ""),
      cidade: txt("Cidade") || txt("CIDADE") || "",
    });
  }

  return { atividades, recursos, data: dataDia };
}

// Converte valores vindos de planilhas Excel (Date objects e seriais) para
// texto legível, preservando datas/horas para os parsers abaixo.
function excelValueToText(raw: unknown): string {
  if (raw == null) return "";
  if (raw instanceof Date) {
    const h = raw.getHours();
    const min = raw.getMinutes();
    const s = raw.getSeconds();
    if (h || min || s) {
      return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(raw.getDate()).padStart(2, "0")}/${String(raw.getMonth() + 1).padStart(2, "0")}/${raw.getFullYear()}`;
  }
  return String(raw);
}

// Serial do Excel (dias desde 1899-12-30) -> data UTC.
function excelSerialToDate(serial: number): Date | null {
  if (!isFinite(serial) || serial <= 0 || serial > 60000) return null;
  return new Date(Math.round((serial - 25569) * 86400 * 1000));
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function fmtYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function formatDateBR(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function detectDateOrder(rows: Record<string, unknown>[]): "DMY" | "MDY" {
  let dmy = 0;
  let mdy = 0;
  for (const row of rows) {
    const raw = row["Data"] ?? row["data"] ?? row["DATA"] ?? "";
    const t = excelValueToText(raw).trim();
    if (!t) continue;
    const parts = t.split(/[/-]/);
    if (parts.length !== 3) continue;
    const [a, b, c] = parts.map((p) => parseInt(p, 10));
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) continue;
    if (c > 1900) {
      if (a > 12 && b >= 1 && b <= 12) dmy++;
      else if (b > 12 && a >= 1 && a <= 12) mdy++;
    }
  }
  if (mdy > dmy) return "MDY";
  return "DMY";
}

function parseFieldDate(raw: unknown, order: "DMY" | "MDY" = "DMY"): string | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    const y = raw.getFullYear();
    if (y > 1900) {
      return `${y}-${String(raw.getMonth() + 1).padStart(2, "0")}-${String(raw.getDate()).padStart(2, "0")}`;
    }
    // Célula de hora (1899-12-30T...) — não é uma data.
    return null;
  }
  if (typeof raw === "number") {
    const d = excelSerialToDate(raw);
    if (d) {
      const y = d.getUTCFullYear();
      if (y > 1900) {
        return `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      }
    }
    return null;
  }
  const t = excelValueToText(raw).trim();
  if (!t) return null;
  const parts = t.split(/[/-]/);
  if (parts.length === 3) {
    const [a, b, c] = parts.map((p) => parseInt(p, 10));
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;
    if (a > 1900) {
      // YYYY-MM-DD
      if (isValidYmd(a, b, c)) return fmtYmd(a, b, c);
    } else if (c > 1900) {
      // Desambigua por evidência no arquivo; se ambos <= 12 usa a ordem detectada.
      if (a > 12 && b >= 1 && b <= 12) return fmtYmd(c, b, a); // DD/MM/YYYY
      if (b > 12 && a >= 1 && a <= 12) return fmtYmd(c, a, b); // MM/DD/YYYY
      if (order === "MDY") {
        if (isValidYmd(c, a, b)) return fmtYmd(c, a, b);
        if (isValidYmd(c, b, a)) return fmtYmd(c, b, a);
      } else {
        if (isValidYmd(c, b, a)) return fmtYmd(c, b, a);
        if (isValidYmd(c, a, b)) return fmtYmd(c, a, b);
      }
    }
  }
  // Último recurso: ISO YYYY-MM-DD
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidYmd(y, m, d)) return fmtYmd(y, m, d);
  }
  return null;
}

function normalizeTime(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return `${String(raw.getHours()).padStart(2, "0")}:${String(raw.getMinutes()).padStart(2, "0")}`;
  }
  if (typeof raw === "number") {
    if (raw > 0 && raw < 1) {
      const totalMin = Math.round(raw * 24 * 60);
      return `${String(Math.floor(totalMin / 60) % 24).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
    }
    return null;
  }
  const t = excelValueToText(raw).trim();
  if (!t) return null;
  const ampm = t.match(/\b(AM|PM)\b/i);
  const only = t.replace(/\b(AM|PM)\b/i, "").trim();
  const m = only.match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2];
  if (ampm) {
    const isPm = ampm[1].toUpperCase() === "PM";
    if (isPm && h < 12) h += 12;
    if (!isPm && h === 12) h = 0;
  }
  return `${String(h).padStart(2, "0")}:${min}`;
}

function parseDuracaoMin(raw: unknown): number | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return raw.getHours() * 60 + raw.getMinutes();
  }
  if (typeof raw === "number") {
    if (raw > 0 && raw < 1) return Math.round(raw * 24 * 60);
    return Math.round(raw);
  }
  const t = excelValueToText(raw).trim();
  if (!t) return null;
  const m = t.match(/(\d{1,}):(\d{2})(:(\d{2}))?/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const min = parseInt(t, 10);
  return isNaN(min) ? null : min;
}

function cleanPlantaCode(raw: string): string {
  if (!raw) return "";
  const t = raw.trim();
  if (!t) return "";
  // Extrai o código antes do primeiro espaço (o código pode conter hífens internos)
  const idx = t.search(/\s/);
  const code = idx === -1 ? t : t.slice(0, idx);
  return code.trim().toUpperCase();
}

// ─── Summary Cards ────────────────────────────────────────────

function SummaryCards({
  atividades,
  numEquipes,
  tecnicosEmEquipe,
  equipesIds,
  vinculoRevisado,
}: {
  atividades: FieldAtividade[];
  numEquipes: number;
  tecnicosEmEquipe: Set<number>;
  equipesIds: Set<number>;
  vinculoRevisado: boolean;
}) {
  const tecnicas = atividades.filter(
    (a) =>
      !isAtividadeAdministrativa(a.tipo_atividade) &&
      // O.S. desvinculada de um ID continua contando no total do dia.
      (a.id_recurso == null ||
        (vinculoRevisado
          ? a.equipe_id != null && equipesIds.has(a.equipe_id)
          : tecnicosEmEquipe.has(a.id_recurso))),
  );
  const { exec, susp, canc } = dedupOS(tecnicas);
  const mediaOS = numEquipes > 0 ? (exec / numEquipes).toFixed(1) : "0";

  const cards = [
    {
      label: "Total O.S.",
      value: exec + susp + canc,
      icon: ClipboardList,
      color: "text-[#0b3a73]",
    },
    { label: "Executadas", value: exec, icon: CheckCircle2, color: "text-emerald-600" },
    { label: "Suspensas", value: susp, icon: PauseCircle, color: "text-amber-600" },
    { label: "Canceladas", value: canc, icon: XCircle, color: "text-red-600" },
    {
      label: "Média OS/Equipe",
      value: mediaOS,
      icon: BarChart3,
      color: "text-violet-600",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((c) => (
        <Card key={c.label} className="shadow-sm">
          <CardContent className="flex items-center gap-3 p-3">
            <c.icon className={`h-8 w-8 shrink-0 ${c.color}`} />
            <div>
              <div className="text-2xl font-bold">{c.value}</div>
              <div className="text-[11px] text-slate-500">{c.label}</div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ─── Vínculos de O.S. (transferir / desvincular) ──────────────

type VinculoOS = {
  key: string;
  om: number;
  tecnico: number | null;
  texto: string;
  status: string;
};

const STATUS_OS_LABEL: Record<string, string> = {
  concluido: "Concluída",
  suspenso: "Suspensa",
  cancelado: "Cancelada",
};

function statusOS(statuses: string[], fallback: string): string {
  if (statuses.includes("concluido")) return "concluido";
  if (statuses.length > 0 && statuses.every((s) => s === "suspenso")) return "suspenso";
  if (statuses.length > 0 && statuses.every((s) => s === "cancelado")) return "cancelado";
  return fallback;
}

function VinculosOSCard({
  atividades,
  recursosMap,
  onAlterar,
  editable,
}: {
  atividades: FieldAtividade[];
  recursosMap: Map<number, string>;
  onAlterar: (om: number, deTec: number | null, paraTec: number | null) => Promise<void>;
  editable: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);

  const { linhas, semVinculo, tecnicos } = useMemo(() => {
    const mapa = new Map<string, VinculoOS>();
    const statusPorOm = new Map<number, string[]>();
    const tecSet = new Set<number>();
    for (const a of atividades) {
      if (a.id_recurso) tecSet.add(a.id_recurso);
      if (!a.ordem_manutencao || isAtividadeAdministrativa(a.tipo_atividade)) continue;
      const om = a.ordem_manutencao;
      const st = normalizeStatus(a.status);
      const arr = statusPorOm.get(om);
      if (arr) arr.push(st);
      else statusPorOm.set(om, [st]);
      const tecnico = a.id_recurso || null;
      const key = `${om}:${tecnico ?? "sem"}`;
      if (!mapa.has(key)) {
        mapa.set(key, {
          key,
          om,
          tecnico,
          texto: a.texto_breve || a.tipo_atividade || "",
          status: st,
        });
      }
    }
    const lista = [...mapa.values()]
      .map((l) => ({ ...l, status: statusOS(statusPorOm.get(l.om) || [l.status], l.status) }))
      .sort((a, b) => b.om - a.om || (a.tecnico ?? 0) - (b.tecnico ?? 0));
    const ordem = (a: number, b: number) =>
      (recursosMap.get(a) || String(a)).localeCompare(recursosMap.get(b) || String(b), "pt-BR");
    return {
      linhas: lista,
      semVinculo: lista.filter((l) => l.tecnico === null).length,
      tecnicos: [...tecSet].sort(ordem),
    };
  }, [atividades, recursosMap]);

  const executar = async (linha: VinculoOS, paraTec: number | null) => {
    setSalvando(linha.key);
    try {
      await onAlterar(linha.om, linha.tecnico, paraTec);
    } finally {
      setSalvando(null);
    }
  };

  const nomeTecnico = (id: number) => recursosMap.get(id) || `Técnico ${id}`;

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold">
            Vínculos de O.S.
            <span className="ml-2 text-[11px] font-normal text-slate-500">
              {linhas.length} O.S./técnico(s) · {semVinculo} sem vínculo
            </span>
          </CardTitle>
          {editable && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => setAberto((v) => !v)}
            >
              <ArrowLeftRight className="mr-1 h-3.5 w-3.5" />
              {aberto ? "Ocultar" : "Transferir / Desvincular"}
              <ChevronDown className={`ml-1 h-3.5 w-3.5 ${aberto ? "rotate-180" : ""}`} />
            </Button>
          )}
        </div>
      </CardHeader>
      {editable && aberto && (
        <CardContent>
          {linhas.length === 0 ? (
            <p className="text-xs text-slate-400">
              Nenhuma O.S. com ordem de manutenção neste dia.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="pb-1 pr-2 font-semibold">O.S.</th>
                    <th className="pb-1 pr-2 font-semibold">Descrição</th>
                    <th className="pb-1 pr-2 font-semibold">Status</th>
                    <th className="pb-1 pr-2 font-semibold">Técnico (ID)</th>
                    <th className="pb-1 font-semibold">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr
                      key={l.key}
                      className="border-b border-slate-50 dark:border-slate-700/50 align-top"
                    >
                      <td className="py-1.5 pr-2 font-mono text-slate-700 dark:text-slate-200">
                        {l.om}
                      </td>
                      <td className="max-w-[220px] truncate py-1.5 pr-2 text-slate-600">
                        {l.texto || "—"}
                      </td>
                      <td className="py-1.5 pr-2 text-slate-600">
                        {STATUS_OS_LABEL[l.status] || l.status || "—"}
                      </td>
                      <td className="py-1.5 pr-2">
                        {l.tecnico === null ? (
                          <Badge variant="outline" className="text-[10px] text-amber-700">
                            Sem vínculo
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            {nomeTecnico(l.tecnico)}
                          </Badge>
                        )}
                      </td>
                      <td className="py-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <select
                            className="rounded border border-slate-200 px-1 py-0.5 text-[10px]"
                            value=""
                            disabled={salvando === l.key}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (!v) return;
                              void executar(l, parseInt(v, 10));
                            }}
                          >
                            <option value="">
                              {l.tecnico === null ? "Vincular a…" : "Transferir para…"}
                            </option>
                            {tecnicos
                              .filter((t) => t !== l.tecnico)
                              .map((t) => (
                                <option key={t} value={t}>
                                  {nomeTecnico(t)}
                                </option>
                              ))}
                          </select>
                          {l.tecnico !== null && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-1.5 text-[10px] text-red-500 hover:text-red-700"
                              disabled={salvando === l.key}
                              onClick={() => void executar(l, null)}
                              title="Remove o técnico da O.S. — a O.S. continua contando no total"
                            >
                              <Link2Off className="h-3 w-3" />
                              Desvincular
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ─── Tipo de Serviço Chart ────────────────────────────────────

function TipoServicoChart({
  atividades,
  equipes,
  vinculoRevisado,
  aliasesEquipes,
  aliasesIntegrantes,
  onFilterByTipo,
  filtroTipoAtivo,
}: {
  atividades: FieldAtividade[];
  equipes: FieldEquipe[];
  vinculoRevisado: boolean;
  aliasesEquipes: AliasEquipe[];
  aliasesIntegrantes: AliasIntegrante[];
  onFilterByTipo: (tipo: string | null) => void;
  filtroTipoAtivo: string | null;
}) {
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const k of TIPO_SERVICO_KEYS) map[k] = 0;

    // Considera apenas O.S. executadas (que tiveram alguma atividade
    // concluída) e conta cada ordem de manutenção uma única vez.
    const executadas = new Map<string, { norm: string; atividades: FieldAtividade[] }>();
    for (const a of atividades) {
      if (
        !equipes.some((equipe) =>
          atividadePertenceEquipe(a, { id: a.dia_id, vinculo_revisado: vinculoRevisado }, equipe),
        )
      ) {
        continue;
      }
      const norm = (a.tipo_atividade || "").toUpperCase().trim();
      if (map[norm] === undefined) continue;
      const key = a.ordem_manutencao ? `om:${a.ordem_manutencao}` : `at:${a.id_atividade}`;
      if (normalizeStatus(a.status) !== "concluido") continue;
      const existente = executadas.get(key);
      if (existente) existente.atividades.push(a);
      else executadas.set(key, { norm, atividades: [a] });
    }

    for (const { norm } of executadas.values()) map[norm]++;

    return TIPO_SERVICO_KEYS.map((k, i) => ({
      key: k,
      name: TIPO_SERVICO_MAP[k],
      value: map[k],
      color: TIPO_SERVICO_COLORS[i],
    }));
  }, [atividades, equipes, vinculoRevisado]);

  const tipoEquipes = useMemo(() => {
    const porChave: Record<
      string,
      Record<string, { total: number; variantes: Map<string, number> }>
    > = {};
    for (const k of TIPO_SERVICO_KEYS) porChave[k] = {};

    // Mesma lógica de execução: só O.S. concluídas, cada uma contada uma vez.
    const executadas = new Map<string, { norm: string; atividades: FieldAtividade[] }>();
    for (const a of atividades) {
      if (
        !equipes.some((equipe) =>
          atividadePertenceEquipe(a, { id: a.dia_id, vinculo_revisado: vinculoRevisado }, equipe),
        )
      ) {
        continue;
      }
      const norm = (a.tipo_atividade || "").toUpperCase().trim();
      if (!(norm in porChave)) continue;
      const key = a.ordem_manutencao ? `om:${a.ordem_manutencao}` : `at:${a.id_atividade}`;
      if (normalizeStatus(a.status) !== "concluido") continue;
      const existente = executadas.get(key);
      if (existente) existente.atividades.push(a);
      else executadas.set(key, { norm, atividades: [a] });
    }
    for (const { norm, atividades: linhas } of executadas.values()) {
      for (const eq of equipes) {
        if (
          linhas.some((atividade) =>
            atividadePertenceEquipe(
              atividade,
              { id: atividade.dia_id, vinculo_revisado: vinculoRevisado },
              eq,
            ),
          )
        ) {
          const chave = equipeChaveFinal(eq.nome_equipe, aliasesEquipes, aliasesIntegrantes);
          const grupo = porChave[norm][chave] || {
            total: 0,
            variantes: new Map<string, number>(),
          };
          grupo.total++;
          grupo.variantes.set(eq.nome_equipe, (grupo.variantes.get(eq.nome_equipe) || 0) + 1);
          porChave[norm][chave] = grupo;
        }
      }
    }
    return Object.fromEntries(
      Object.entries(porChave).map(([tipo, grupos]) => [
        tipo,
        Object.fromEntries(
          Object.entries(grupos).map(([chave, grupo]) => [
            equipeRotuloFinal(
              chave,
              [...grupo.variantes].map(([texto, qtd]) => ({ texto, qtd })),
              aliasesEquipes,
              aliasesIntegrantes,
            ) || equipeRotulo([...grupo.variantes].map(([texto, qtd]) => ({ texto, qtd }))),
            grupo.total,
          ]),
        ),
      ]),
    );
  }, [atividades, equipes, vinculoRevisado, aliasesEquipes, aliasesIntegrantes]);

  const maxVal = Math.max(...counts.map((c) => c.value), 1);

  const CustomTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: Array<{ payload: (typeof counts)[number] }>;
  }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    const eqBreak = tipoEquipes[d.key] || {};
    const sorted = Object.entries(eqBreak)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 6);
    return (
      <div className="min-w-[200px] rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl dark:border-slate-600 dark:bg-slate-800">
        <div className="mb-1 font-bold" style={{ color: d.color }}>
          {d.name}
        </div>
        <div className="mb-2 text-slate-600 dark:text-slate-300">{d.value} OS</div>
        {sorted.length > 0 && (
          <div className="space-y-1">
            {sorted.map(([eqNome, cnt]) => {
              const pct = d.value > 0 ? (cnt / d.value) * 100 : 0;
              return (
                <div key={eqNome} className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-slate-600 dark:text-slate-400">{eqNome}</span>
                    <span className="font-medium text-slate-700 dark:text-slate-200">{cnt}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, background: d.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <BarChart3 className="h-4 w-4 text-[#0b3a73]" /> Distribuição por Tipo de Serviço
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={Math.max(180, counts.length * 40)}>
          <BarChart data={counts} layout="vertical" margin={{ left: 10, right: 30 }}>
            <XAxis type="number" domain={[0, maxVal]} tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11 }} />
            <RechartsTooltip content={<CustomTooltip />} />
            <Bar
              dataKey="value"
              radius={[0, 4, 4, 0]}
              cursor="pointer"
              onClick={(data) => {
                const clickedKey = data?.key;
                if (clickedKey) {
                  const tipo = TIPO_SERVICO_MAP[clickedKey] || clickedKey;
                  onFilterByTipo(filtroTipoAtivo === tipo ? null : tipo);
                }
              }}
            >
              {counts.map((entry, i) => (
                <Cell key={i} fill={entry.color} opacity={1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

// ─── Equipe Section ───────────────────────────────────────────

function EquipeSection({
  equipe,
  atividades,
  vinculoRevisado,
  equipeIdx,
  justificativas,
  onSalvar,
  editable,
  recursosMap,
  metaOS,
  filtroTipoAtivo,
  capMap,
}: {
  equipe: FieldEquipe;
  atividades: FieldAtividade[];
  vinculoRevisado: boolean;
  equipeIdx: number;
  justificativas: FieldJustificativa[];
  onSalvar: (equipeId: number, tipo: string, idAtividade: number | null, texto: string) => void;
  editable: boolean;
  recursosMap: Map<number, string>;
  metaOS: number;
  filtroTipoAtivo: string | null;
  capMap: Map<number, number>;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = getEquipeColor(equipeIdx);

  const equipeAtividades = useMemo(() => {
    return atividades.filter((a) =>
      atividadePertenceEquipe(a, { id: a.dia_id, vinculo_revisado: vinculoRevisado }, equipe),
    );
  }, [atividades, equipe, vinculoRevisado]);

  const equipeDedup = useMemo(() => dedupOS(equipeAtividades), [equipeAtividades]);

  const tiposEquipe = useMemo(() => {
    const map: Record<string, number> = {};
    const vistos = new Set<string>();
    for (const a of equipeAtividades) {
      if (!isOrdemServicoContabilizada(a.ordem_manutencao, a.tipo_atividade)) continue;
      const key = a.ordem_manutencao ? `om:${a.ordem_manutencao}` : `at:${a.id_atividade}`;
      if (vistos.has(key)) continue;
      vistos.add(key);
      const norm = (a.tipo_atividade || "").toUpperCase().trim();
      const label = TIPO_SERVICO_MAP[norm] || norm || "Outro";
      map[label] = (map[label] || 0) + 1;
    }
    return map;
  }, [equipeAtividades]);

  const tempoCorretivaEquipe = useMemo(() => {
    let total = 0;
    for (const a of equipeAtividades) {
      if ((a.tipo_atividade || "").toUpperCase().trim() === "MANUTENÇÃO CORRETIVA EMERGENCIAL") {
        total += durMin(a);
      }
    }
    return total;
  }, [equipeAtividades]);

  const almocoEquipe = useMemo(() => calcAlmocoMin(equipeAtividades), [equipeAtividades]);

  const techData = useMemo(() => {
    return equipe.tecnicos.map((tecId) => {
      const techAtividades = equipeAtividades.filter((a) => a.id_recurso === tecId);
      const techDedup = dedupOS(techAtividades);
      const techAlmoco = calcAlmocoMin(techAtividades);
      const techAreas = [...new Set(techAtividades.map((a) => a.area_trabalho).filter(Boolean))];
      const tempoCorretiva = techAtividades
        .filter(
          (a) =>
            (a.tipo_atividade || "").toUpperCase().trim() === "MANUTENÇÃO CORRETIVA EMERGENCIAL",
        )
        .reduce((acc, a) => acc + durMin(a), 0);
      const tipos: Record<string, { count: number; minutos: number }> = {};
      const vistosTec = new Set<string>();
      for (const a of techAtividades) {
        const norm = (a.tipo_atividade || "").toUpperCase().trim();
        if (!isOrdemServicoContabilizada(a.ordem_manutencao, a.tipo_atividade)) continue;
        const key = a.ordem_manutencao ? `om:${a.ordem_manutencao}` : `at:${a.id_atividade}`;
        if (vistosTec.has(key)) continue;
        vistosTec.add(key);
        const label = TIPO_SERVICO_MAP[norm] || norm || "Outro";
        if (!tipos[label]) tipos[label] = { count: 0, minutos: 0 };
        tipos[label].count++;
        tipos[label].minutos += durMin(a);
      }
      let status: "verde" | "amarelo" | "cinza" = "cinza";
      if (techDedup.total > 0) {
        status = techDedup.exec >= metaOS ? "verde" : "amarelo";
      }
      const trabalhadasMin = horasTrabalhadasMin(techAtividades);
      const capHoras = capMap.get(tecId) ?? CAPACIDADE_PADRAO_HORAS;
      const ociosasMin = Math.round(capHoras * 60) - trabalhadasMin;
      const breakdown = breakdownHoras(techAtividades);
      return {
        tecId,
        nome: recursosMap.get(tecId) || String(tecId),
        ...techDedup,
        almocoMin: techAlmoco,
        areas: techAreas,
        tempoCorretiva,
        tipos,
        status,
        trabalhadasMin,
        capHoras,
        ociosasMin,
        breakdown,
      };
    });
  }, [equipe.tecnicos, equipeAtividades, recursosMap, metaOS, capMap]);

  const trabalhadasEquipe = useMemo(
    () => horasTrabalhadasMin(equipeAtividades),
    [equipeAtividades],
  );

  const suspensas = equipeDedup.osIds.filter((om) => {
    const statuses = equipeAtividades
      .filter((a) => a.ordem_manutencao === om)
      .map((a) => normalizeStatus(a.status));
    return statuses.every((s) => s === "suspenso");
  });

  const canceladas = equipeDedup.osIds.filter((om) => {
    const statuses = equipeAtividades
      .filter((a) => a.ordem_manutencao === om)
      .map((a) => normalizeStatus(a.status));
    return statuses.every((s) => s === "cancelado");
  });

  const suspAtividades = equipeAtividades.filter(
    (a) => suspensas.includes(a.ordem_manutencao) && !isAtividadeAdministrativa(a.tipo_atividade),
  );

  const cancAtividades = equipeAtividades.filter(
    (a) => canceladas.includes(a.ordem_manutencao) && !isAtividadeAdministrativa(a.tipo_atividade),
  );

  const getJustText = (tipo: string, idAtividade: number | null) =>
    justificativas.find(
      (j) => j.equipe_id === equipe.id && j.tipo === tipo && j.id_atividade === idAtividade,
    )?.texto || "";

  const statusColorMap: Record<string, string> = {
    verde: "bg-emerald-100 text-emerald-700",
    amarelo: "bg-amber-100 text-amber-700",
    cinza: "bg-slate-100 text-slate-500",
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-3 p-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0" />
        )}
        <Badge className={`${color.bg} ${color.text} ${color.border} border`}>
          {equipe.nome_equipe}
        </Badge>
        <span className="text-xs text-slate-500">
          {equipe.tecnicos.length} técnico(s) · {equipeDedup.exec} exec · {equipeDedup.susp} susp ·{" "}
          {equipeDedup.canc} canc
        </span>
      </button>
      {expanded && (
        <div className="border-t border-slate-100 dark:border-slate-700 p-3 space-y-4">
          {/* Tabela individual por técnico */}
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-600 text-left">
                  <th className="pb-1 pr-2 font-semibold text-slate-500" />
                  <th className="pb-1 pr-2 font-semibold text-slate-500">Técnico</th>
                  <th className="pb-1 pr-2 text-center font-semibold text-slate-500">Exec</th>
                  <th className="pb-1 pr-2 text-center font-semibold text-slate-500">Susp</th>
                  <th className="pb-1 pr-2 text-center font-semibold text-slate-500">Canc</th>
                  <th className="pb-1 pr-2 font-semibold text-slate-500">Almoço</th>
                  <th className="pb-1 pr-2 font-semibold text-slate-500">Corretiva</th>
                  <th className="pb-1 pr-2 font-semibold text-slate-500">Horas Trabalhadas</th>
                  <th className="pb-1 pr-2 font-semibold text-slate-500">Cap.</th>
                  <th className="pb-1 pr-2 font-semibold text-slate-500">Horas Ociosas</th>
                  <th className="pb-1 font-semibold text-slate-500">Áreas</th>
                </tr>
              </thead>
              <tbody>
                {techData.map((td) => (
                  <tr key={td.tecId} className="border-b border-slate-50 dark:border-slate-700/50">
                    <td className="py-1.5 pr-2">
                      <span
                        className={`inline-block h-2.5 w-2.5 rounded-full ${statusColorMap[td.status]}`}
                        title={
                          td.status === "verde"
                            ? `Meta atingida (${td.exec} ≥ ${metaOS})`
                            : td.status === "amarelo"
                              ? `Abaixo da meta (${td.exec} < ${metaOS})`
                              : "Sem OS técnicas"
                        }
                      />
                    </td>
                    <td className="py-1.5 pr-2 font-medium text-slate-700 dark:text-slate-200">
                      {td.nome}
                    </td>
                    <td className="py-1.5 pr-2 text-center text-emerald-700 font-medium">
                      {td.exec}
                    </td>
                    <td className="py-1.5 pr-2 text-center text-amber-700 font-medium">
                      {td.susp}
                    </td>
                    <td className="py-1.5 pr-2 text-center text-red-600 font-medium">{td.canc}</td>
                    <td className="py-1.5 pr-2 text-slate-600">
                      {td.almocoMin > 0 ? formatDuracao(td.almocoMin) : "Sem almoço"}
                    </td>
                    <td className="py-1.5 pr-2 text-slate-600">
                      {td.tempoCorretiva > 0 ? formatDuracao(td.tempoCorretiva) : "—"}
                    </td>
                    <td className="py-1.5 pr-2 text-slate-700 dark:text-slate-200">
                      <TooltipProvider delayDuration={100}>
                        <Tooltip>
                          <TooltipTrigger className="cursor-help underline decoration-dotted underline-offset-2">
                            {formatDuracao(td.trabalhadasMin)}
                          </TooltipTrigger>
                          <TooltipContent className="min-w-[220px]">
                            <div className="space-y-1 text-[11px]">
                              <div className="flex w-full items-center justify-between gap-4">
                                <span>OS Técnicas</span>
                                <strong>{formatDuracao(td.breakdown.os)}</strong>
                              </div>
                              <div className="flex w-full items-center justify-between gap-4">
                                <span>DDS</span>
                                <strong>{formatDuracao(td.breakdown.dds)}</strong>
                              </div>
                              <div className="flex w-full items-center justify-between gap-4">
                                <span>Almoço</span>
                                <strong>{formatDuracao(td.breakdown.almoco)}</strong>
                              </div>
                              <div className="flex w-full items-center justify-between gap-4">
                                <span>Deslocamento (Retorno para Base)</span>
                                <strong>{formatDuracao(td.breakdown.desloc)}</strong>
                              </div>
                              <div className="flex w-full items-center justify-between gap-4">
                                <span>Outras</span>
                                <strong>{formatDuracao(td.breakdown.outras)}</strong>
                              </div>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </td>
                    <td className="py-1.5 pr-2 text-slate-600">{formatHorasCap(td.capHoras)}</td>
                    <td className="py-1.5 pr-2 whitespace-nowrap">
                      {td.ociosasMin < 0 ? (
                        <span className="flex items-center gap-1 text-red-600">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span
                            className="cursor-help underline decoration-dotted underline-offset-2"
                            title="Técnico trabalhou além da capacidade"
                          >
                            0h 00min
                          </span>
                        </span>
                      ) : (
                        <span
                          className={
                            td.ociosasMin > 60
                              ? "font-medium text-red-600"
                              : td.ociosasMin >= 30
                                ? "font-medium text-amber-600"
                                : "font-medium text-emerald-600"
                          }
                        >
                          {formatDuracao(td.ociosasMin)}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 text-slate-500">
                      {td.areas.length > 0 ? td.areas.join(", ") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tempo por tipo de serviço por técnico */}
          {techData.some((td) => Object.keys(td.tipos).length > 0) && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">Tempo por Tipo de Serviço</div>
              {techData.map(
                (td) =>
                  Object.keys(td.tipos).length > 0 && (
                    <div key={td.tecId} className="flex flex-wrap gap-1 items-center">
                      <span className="text-[10px] text-slate-500 mr-1 w-24 shrink-0 truncate">
                        {td.nome}
                      </span>
                      {Object.entries(td.tipos)
                        .sort(([, a], [, b]) => b.count - a.count)
                        .map(([tipo, info]) => (
                          <Badge key={tipo} variant="secondary" className="text-[10px]">
                            {tipo}: {info.count} OS · {formatDuracao(info.minutos)}
                          </Badge>
                        ))}
                    </div>
                  ),
              )}
            </div>
          )}

          {/* Totais da equipe */}
          <div className="space-y-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
            <div className="flex flex-wrap gap-3 text-[11px]">
              <span className="font-semibold text-slate-600">
                Total: {equipeDedup.exec} exec · {equipeDedup.susp} susp · {equipeDedup.canc} canc
              </span>
              <span className="text-slate-500">
                Corretiva: {formatDuracao(tempoCorretivaEquipe)}
              </span>
              <span className="text-slate-500">
                Almoço: {almocoEquipe > 0 ? formatDuracao(almocoEquipe) : "Sem almoço"}
              </span>
              <span className="text-slate-500">
                Horas trabalhadas: {formatDuracao(trabalhadasEquipe)}
              </span>
            </div>
            {Object.keys(tiposEquipe).length > 0 && (
              <div className="flex flex-wrap gap-1">
                {Object.entries(tiposEquipe)
                  .sort(([, a], [, b]) => b - a)
                  .map(([k, v]) => (
                    <Badge key={k} variant="secondary" className="text-[10px]">
                      {k}: {v}
                    </Badge>
                  ))}
              </div>
            )}
          </div>

          {/* Filtro por tipo ativo */}
          {filtroTipoAtivo && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">
                Filtrando por: <strong>{filtroTipoAtivo}</strong>
              </span>
            </div>
          )}

          {/* Justificativas */}
          {suspAtividades.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-amber-700">OS Suspensas</div>
              {suspAtividades.map((a) => (
                <div key={a.id} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 font-mono text-[11px] text-slate-600">
                    {a.ordem_manutencao}
                  </span>
                  <Input
                    disabled={!editable}
                    defaultValue={getJustText("suspensa", a.id)}
                    onBlur={(e) => onSalvar(equipe.id, "suspensa", a.id, e.target.value)}
                    placeholder="Justificativa..."
                    className="h-7 text-[11px]"
                  />
                </div>
              ))}
            </div>
          )}
          {cancAtividades.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-red-700">OS Canceladas</div>
              {cancAtividades.map((a) => (
                <div key={a.id} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 font-mono text-[11px] text-slate-600">
                    {a.ordem_manutencao}
                  </span>
                  <Input
                    disabled={!editable}
                    defaultValue={getJustText("cancelada", a.id)}
                    onBlur={(e) => onSalvar(equipe.id, "cancelada", a.id, e.target.value)}
                    placeholder="Justificativa..."
                    className="h-7 text-[11px]"
                  />
                </div>
              ))}
            </div>
          )}
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-600">Observação Geral</div>
            <Textarea
              disabled={!editable}
              defaultValue={getJustText("observacao", null)}
              onBlur={(e) => onSalvar(equipe.id, "observacao", null, e.target.value)}
              placeholder="Observação sobre a equipe no dia..."
              className="text-[11px]"
              rows={2}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Upload Modal ─────────────────────────────────────────────

function UploadModal({
  open,
  onClose,
  onSaved,
  diasExistentes,
  baixadaSelecionada,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Dias já cadastrados (para bloquear duplicidade por data+baixada). */
  diasExistentes: FieldDia[];
  baixadaSelecionada: SelecaoBaixada;
}) {
  const [step, setStep] = useState<"upload" | "equipes">("upload");
  const [isSaving, setIsSaving] = useState(false);
  const [atividades, setAtividades] = useState<Omit<FieldAtividade, "id" | "dia_id">[]>([]);
  const [recursos, setRecursos] = useState<number[]>([]);
  const [recursosImportadosMap, setRecursosImportadosMap] = useState<Map<number, string>>(
    new Map(),
  );
  const [idsSemCadastro, setIdsSemCadastro] = useState<number[]>([]);
  const [dataDia, setDataDia] = useState<string | null>(null);
  const [equipes, setEquipes] = useState<{ nome: string; tecnicos: number[] }[]>([]);
  const [equipeAmbiguaPorRecurso, setEquipeAmbiguaPorRecurso] = useState<Record<number, number>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [salvarPadrao, setSalvarPadrao] = useState(false);
  const [padraoCarregado, setPadraoCarregado] = useState(false);
  const [capacidades, setCapacidades] = useState<Record<number, number>>({});
  const [salvarCapPadrao, setSalvarCapPadrao] = useState(false);
  const [baixadaImport, setBaixadaImport] = useState<Baixada | "">(
    baixadaSelecionadaEhRegistro(baixadaSelecionada) ? baixadaSelecionada : "",
  );
  const recursosMap = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const [id, nome] of recursosImportadosMap) mapa.set(String(id).trim(), nome);
    return mapa;
  }, [recursosImportadosMap]);
  const nomeRecurso = (id: number) => recursosMap.get(String(id).trim()) || String(id);
  const baixadaImportRef = useRef<Baixada | "">(
    baixadaSelecionadaEhRegistro(baixadaSelecionada) ? baixadaSelecionada : "",
  );

  useEffect(() => {
    baixadaImportRef.current = baixadaImport;
  }, [baixadaImport]);

  useEffect(() => {
    if (open) {
      const inicial = baixadaSelecionadaEhRegistro(baixadaSelecionada) ? baixadaSelecionada : "";
      setBaixadaImport(inicial);
      baixadaImportRef.current = inicial;
    }
  }, [open, baixadaSelecionada]);

  const existingDates = useMemo(() => {
    const b = baixadaImport;
    if (b !== 1 && b !== 2) return new Set<string>();
    return new Set(diasExistentes.filter((d) => d.baixada === b).map((d) => d.data));
  }, [diasExistentes, baixadaImport]);

  const loadEquipesPadrao = useCallback(async (baixada: Baixada) => {
    const { data } = await supabase
      .from("field_equipes_padrao")
      .select("nome_equipe, tecnicos")
      .eq("baixada", baixada)
      .order("id");
    if (data && data.length > 0) {
      return data.map((d) => ({
        nome: d.nome_equipe,
        tecnicos: (d.tecnicos as number[]) || [],
      }));
    }
    return null;
  }, []);

  const aplicarPadraoParaBaixada = useCallback(
    async (baixada: Baixada | null, recursosAtuais: number[]) => {
      // Capacidades padrão (por baixada; fallback para o valor padrão).
      if (baixada) {
        const { data: capData } = await supabase
          .from("field_capacidade_padrao")
          .select("id_recurso, capacidade_horas")
          .eq("baixada", baixada);
        const capPadrao = new Map<number, number>();
        for (const c of capData || []) capPadrao.set(c.id_recurso, Number(c.capacidade_horas));
        const caps: Record<number, number> = {};
        for (const r of recursosAtuais) caps[r] = capPadrao.get(r) ?? CAPACIDADE_PADRAO_HORAS;
        setCapacidades(caps);
      } else {
        const caps: Record<number, number> = {};
        for (const r of recursosAtuais) caps[r] = CAPACIDADE_PADRAO_HORAS;
        setCapacidades(caps);
      }

      const padrao = baixada ? await loadEquipesPadrao(baixada) : null;
      if (padrao && padrao.length > 0) {
        const recursoSet = new Set(recursosAtuais);
        setEquipes(
          padrao.map((p) => ({
            nome: p.nome,
            tecnicos: p.tecnicos.filter((t) => recursoSet.has(t)),
          })),
        );
        setPadraoCarregado(true);
      } else {
        setEquipes([{ nome: "Equipe 1", tecnicos: [] }]);
        setPadraoCarregado(false);
      }
    },
    [loadEquipesPadrao],
  );

  // Quando a baixada de importação muda (ex.: usuário estava em "Baixada" e escolheu B1/B2),
  // recarrega o padrão de equipes/capacidades dessa baixada.
  useEffect(() => {
    if (step !== "equipes") return;
    const b = baixadaImport;
    if (b !== 1 && b !== 2) return;
    void aplicarPadraoParaBaixada(b, recursos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baixadaImport]);

  const handleFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setError(null);

      try {
        const buf = await file.arrayBuffer();
        let wb: XLSX.WorkBook;
        try {
          // Sem cellDates: datas/horas vêm como seriais numéricos do Excel,
          // convertidos depois com matemática exata (imune ao fuso do navegador).
          wb = XLSX.read(buf, { type: "array" });
        } catch {
          // Fallback: planilhas salvas como HTML/texto (comuns em exports de sistemas)
          const text = new TextDecoder("utf-8").decode(buf);
          wb = XLSX.read(text, { type: "string" });
        }
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);

        if (rows.length === 0) {
          setError("Arquivo vazio ou formato inválido.");
          return;
        }

        const parsed = parseCsvData(rows);

        const idsPlanilha = [...parsed.recursos];
        const { data: recursosCadastrados, error: recursosError } =
          idsPlanilha.length > 0
            ? await supabase
                .from("field_recursos")
                .select("id_recurso, nome")
                .in("id_recurso", idsPlanilha)
            : { data: [], error: null };
        if (recursosError)
          throw new Error(`Falha ao carregar nomes dos IDs: ${recursosError.message}`);
        const mapaImportado = new Map(
          (recursosCadastrados || []).map((recurso) => [Number(recurso.id_recurso), recurso.nome]),
        );
        setRecursosImportadosMap(mapaImportado);
        const idsEncontrados = new Set([...mapaImportado.keys()].map(String));
        setIdsSemCadastro(idsPlanilha.filter((id) => !idsEncontrados.has(String(id))));

        setAtividades(parsed.atividades);
        setRecursos([...parsed.recursos].sort((a, b) => a - b));
        setDataDia(parsed.data);

        const selAtual = baixadaImportRef.current;
        if (!parsed.data) {
          setError(
            "Não foi possível detectar a data no arquivo. Selecione a data manualmente abaixo.",
          );
        } else if (selAtual === 1 || selAtual === 2) {
          const dup = diasExistentes.some((d) => d.data === parsed.data && d.baixada === selAtual);
          if (dup) {
            setError(
              `A data detectada (${formatDateBR(parsed.data)}) já foi importada na ${baixadaLabel(selAtual)}. Confira a data ou exclua o dia existente antes de salvar.`,
            );
          }
        }
        setPadraoCarregado(false);
        setEquipes([]);
        setCapacidades({});

        // Pré-preenche capacidades/equipes com padrão da baixada (se já definida).
        const selImport = baixadaImportRef.current;
        const baixadaPadrao: Baixada | null =
          selImport === 1 || selImport === 2
            ? selImport
            : baixadaSelecionadaEhRegistro(baixadaSelecionada)
              ? baixadaSelecionada
              : null;
        await aplicarPadraoParaBaixada(
          baixadaPadrao,
          [...parsed.recursos].sort((a, b) => a - b),
        );
        setStep("equipes");
      } catch (err) {
        console.error("Erro ao processar o arquivo de produtividade:", err);
        setError(err instanceof Error ? err.message : "Erro ao processar o arquivo.");
      }
    },
    [diasExistentes, aplicarPadraoParaBaixada, baixadaSelecionada],
  );

  const moveTecnico = (recurso: number, fromIdx: number | -1, toIdx: number) => {
    setEquipes((prev) => {
      const next = prev.map((e) => ({ ...e, tecnicos: [...e.tecnicos] }));
      if (fromIdx >= 0) {
        next[fromIdx].tecnicos = next[fromIdx].tecnicos.filter((t) => t !== recurso);
      }
      if (!next[toIdx].tecnicos.includes(recurso)) {
        next[toIdx].tecnicos.push(recurso);
        next[toIdx].tecnicos.sort((a, b) => a - b);
      }
      return next;
    });
  };

  // Adiciona sem tirar da equipe atual — permite o mesmo ID em duas equipes no dia.
  const addTecnico = (recurso: number, toIdx: number) => {
    setEquipes((prev) => {
      const next = prev.map((e) => ({ ...e, tecnicos: [...e.tecnicos] }));
      if (!next[toIdx].tecnicos.includes(recurso)) {
        next[toIdx].tecnicos.push(recurso);
        next[toIdx].tecnicos.sort((a, b) => a - b);
      }
      return next;
    });
  };

  const removeTecnico = (recurso: number, fromIdx: number) => {
    setEquipes((prev) => {
      const next = prev.map((e) => ({ ...e, tecnicos: [...e.tecnicos] }));
      next[fromIdx].tecnicos = next[fromIdx].tecnicos.filter((t) => t !== recurso);
      return next;
    });
  };

  const assigned = new Set(equipes.flatMap((e) => e.tecnicos));
  const unassigned = recursos.filter((r) => !assigned.has(r));
  const coletoresAmbiguos = useMemo(
    () =>
      recursos.filter(
        (recurso) =>
          atividades.some((atividade) => atividade.id_recurso === recurso) &&
          equipes.filter((equipe) => equipe.tecnicos.includes(recurso)).length > 1,
      ),
    [atividades, equipes, recursos],
  );

  const handleSave = async () => {
    if (!dataDia) {
      toast.error("Selecione a data do dia.");
      return;
    }
    if (baixadaImport !== 1 && baixadaImport !== 2) {
      toast.error("Selecione a baixada (Baixada 1 ou Baixada 2) antes de importar.");
      return;
    }
    const baixadaDestino: Baixada = baixadaImport;
    // A data pode ter sido trocada à mão depois do arquivo (ou já existir no banco).
    if (existingDates.has(dataDia)) {
      toast.error(
        `Já existe um dia cadastrado com a data ${formatDateBR(dataDia)} na ${baixadaLabel(baixadaDestino)}. Abra esse dia e use "Excluir dia" antes de importar novamente.`,
      );
      return;
    }
    const coletoresSemDestino = coletoresAmbiguos.filter((recurso) => {
      const equipeIdx = equipeAmbiguaPorRecurso[recurso];
      return equipeIdx === undefined || !equipes[equipeIdx]?.tecnicos.includes(recurso);
    });
    if (coletoresSemDestino.length > 0) {
      toast.error(
        `Escolha a equipe das atividades para cada coletor compartilhado: ${coletoresSemDestino.join(", ")}.`,
      );
      return;
    }
    const mesSelecionado = `${dataDia.slice(0, 7)}-01`;
    const { data: mesAdicionado, error: mesError } = await supabase
      .from("field_produtividade_meses")
      .select("id,mes,baixada")
      .eq("mes", mesSelecionado)
      .eq("baixada", baixadaDestino)
      .maybeSingle();
    const tabelaMesesIndisponivel =
      mesError?.code === "42P01" ||
      mesError?.code === "PGRST205" ||
      mesError?.message.includes("field_produtividade_meses");
    if (mesError && !tabelaMesesIndisponivel) {
      toast.error(`Não foi possível verificar se o mês foi adicionado: ${mesError.message}`);
      return;
    }
    if (
      diaBloqueadoPorMesAdicionado(
        mesAdicionado
          ? { mes: String(mesAdicionado.mes), baixada: Number(mesAdicionado.baixada) }
          : null,
        dataDia,
        baixadaDestino,
      )
    ) {
      toast.error(
        `Este mês já foi adicionado na ${baixadaLabel(baixadaDestino)}. Exclua o mês adicionado antes de importar dias deste período.`,
      );
      return;
    }
    setIsSaving(true);
    let createdDiaId: number | null = null;
    try {
      const { data: recursosAtuais, error: recursosErr } =
        recursos.length > 0
          ? await supabase
              .from("field_recursos")
              .select("id_recurso, baixada")
              .in("id_recurso", recursos)
          : { data: [], error: null };
      if (recursosErr) throw new Error(`Falha ao carregar IDs cadastrados: ${recursosErr.message}`);

      // Cria o dia. Nunca faz upsert que sobrescreve um dia existente.
      const { data: existente } = await supabase
        .from("field_dias")
        .select("id, data, baixada")
        .eq("data", dataDia)
        .eq("baixada", baixadaDestino)
        .maybeSingle();
      if (existente) {
        toast.error(
          `Já existe um dia cadastrado com a data ${formatDateBR(dataDia)} na ${baixadaLabel(baixadaDestino)}. Abra esse dia e use "Excluir dia" antes de importar novamente.`,
        );
        await onSaved();
        setIsSaving(false);
        return;
      }

      const { data: inserted, error: diaErr } = await supabase
        .from("field_dias")
        .insert({ data: dataDia, baixada: baixadaDestino, vinculo_revisado: true })
        .select("id,data,baixada,vinculo_revisado")
        .single();
      if (diaErr) {
        if (diaErr.code === "23505" || (diaErr.message || "").includes("duplicate")) {
          toast.error(
            `Já existe um dia cadastrado com a data ${formatDateBR(dataDia)} na ${baixadaLabel(baixadaDestino)}. Abra esse dia e use "Excluir dia" antes de importar novamente.`,
          );
          await onSaved();
          setIsSaving(false);
          return;
        }
        throw new Error(diaErr.message || "Erro ao salvar dia");
      }
      const diaData = inserted as { id: number; data: string; baixada: Baixada };

      createdDiaId = diaData.id;

      const equipeIds: number[] = [];
      for (const equipe of equipes) {
        const { data: inserida, error: eqErr } = await supabase
          .from("field_equipes")
          .insert({ dia_id: diaData.id, nome_equipe: equipe.nome, tecnicos: equipe.tecnicos })
          .select("id")
          .single();
        if (eqErr) throw new Error(eqErr.message);
        equipeIds.push(Number(inserida.id));
      }

      const equipePorRecurso = new Map<number, number>();
      recursos.forEach((recurso) => {
        const indices = equipes.flatMap((equipe, index) =>
          equipe.tecnicos.includes(recurso) ? [index] : [],
        );
        const indice = indices.length === 1 ? indices[0] : equipeAmbiguaPorRecurso[recurso];
        if (indice !== undefined && equipeIds[indice] !== undefined) {
          equipePorRecurso.set(recurso, equipeIds[indice]);
        }
      });

      // Capacidade configurada por técnico para este dia
      // O mesmo técnico pode estar em duas equipes; não duplicar (PK dia_id,id_recurso)
      const capMap = new Map<number, number>();
      for (const e of equipes) {
        for (const t of e.tecnicos) {
          if (!capMap.has(t)) {
            capMap.set(t, capacidades[t] ?? CAPACIDADE_PADRAO_HORAS);
          }
        }
      }
      const capRows = Array.from(capMap.entries()).map(([id_recurso, capacidade_horas]) => ({
        dia_id: diaData.id,
        id_recurso,
        capacidade_horas,
      }));
      if (capRows.length > 0) {
        const { error: capErr } = await supabase.from("field_capacidade_dia").insert(capRows);
        if (capErr) throw new Error(capErr.message);
      }

      if (salvarCapPadrao) {
        const padraoCapRows = Object.entries(capacidades).map(([r, h]) => ({
          id_recurso: Number(r),
          capacidade_horas: h,
          baixada: baixadaDestino,
        }));
        if (padraoCapRows.length > 0) {
          const { error: capPadraoErr } = await supabase
            .from("field_capacidade_padrao")
            .upsert(padraoCapRows, { onConflict: "id_recurso,baixada" });
          if (capPadraoErr) throw new Error(capPadraoErr.message);
        }
        toast.success(`Capacidades salvas como padrão (${baixadaLabel(baixadaDestino)})!`);
      }

      if (salvarPadrao) {
        // IMPORTANTE: apaga/recria SOMENTE o padrão da baixada selecionada.
        const { error: delPadraoErr } = await supabase
          .from("field_equipes_padrao")
          .delete()
          .eq("baixada", baixadaDestino);
        if (delPadraoErr) throw new Error(delPadraoErr.message);
        const padraoRows = equipes.map((e) => ({
          nome_equipe: e.nome,
          tecnicos: e.tecnicos,
          baixada: baixadaDestino,
        }));
        if (padraoRows.length > 0) {
          const { error: insPadraoErr } = await supabase
            .from("field_equipes_padrao")
            .insert(padraoRows);
          if (insPadraoErr) throw new Error(insPadraoErr.message);
        }
        toast.success(
          `Configuração de equipes salva como padrão (${baixadaLabel(baixadaDestino)})!`,
        );
      }

      const ativRows = atividades.map((a) => ({
        ...a,
        dia_id: diaData.id,
        equipe_id: equipePorRecurso.get(a.id_recurso) ?? null,
        coletor_origem_id_recurso: a.id_recurso || null,
      }));
      const CHUNK = 500;
      for (let i = 0; i < ativRows.length; i += CHUNK) {
        const { error } = await supabase
          .from("field_atividades")
          .insert(ativRows.slice(i, i + CHUNK));
        if (error) throw new Error(error.message);
      }

      // Registrar apenas IDs novos, com a baixada do dia importado.
      // ID já cadastrado não muda de baixada sozinho: apenas avisar se vier da outra.
      const baixadaAtualPorId = new Map(
        (recursosAtuais || []).map((r) => [Number(r.id_recurso), Number(r.baixada) as Baixada]),
      );
      const divergentes: string[] = [];
      for (const r of recursos) {
        const baixadaAtual = baixadaAtualPorId.get(r);
        if (baixadaAtual != null) {
          if (baixadaAtual !== baixadaDestino) {
            divergentes.push(`${r} (${baixadaShortLabel(baixadaAtual)})`);
          }
          continue;
        }
        const { error } = await supabase
          .from("field_recursos")
          .upsert(
            { id_recurso: r, nome: String(r), baixada: baixadaDestino },
            { onConflict: "id_recurso", ignoreDuplicates: true },
          );
        if (error) throw new Error(error.message);
      }
      if (divergentes.length > 0) {
        toast.warning(
          `IDs já cadastrados em outra baixada não foram alterados: ${divergentes.join(", ")}. Ajuste em Gerenciar IDs se desejar movê-los.`,
        );
      }

      createdDiaId = null;
      toast.success("Dia salvo com sucesso!");
      onSaved();
      onClose();
    } catch (err) {
      // Se o dia foi criado mas algo falhou depois, desfaz para não deixar um dia
      // órfão que causaria chave duplicada na próxima tentativa.
      if (createdDiaId != null) {
        try {
          await supabase.from("field_dias").delete().eq("id", createdDiaId);
        } catch {
          // ignore
        }
        await onSaved();
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("MES_PRODUTIVIDADE_CONFLITA_DIARIO")) {
        toast.error(
          `Este mês já foi adicionado na ${baixadaLabel(baixadaDestino)}. Exclua o mês adicionado antes de importar dias deste período.`,
        );
      } else if (msg.includes("field_dias_data_key")) {
        toast.error(
          "Já existe um dia cadastrado com essa data. Atualize a lista ou exclua o dia existente e tente novamente.",
        );
      } else if (msg.includes("field_capacidade_dia")) {
        toast.error("Erro ao salvar capacidades por técnico. Tente novamente.");
      } else if (msg.includes("duplicate key")) {
        toast.error("Erro de chave duplicada ao salvar o dia. Atualize a lista e tente novamente.");
      } else {
        toast.error(msg);
      }
      setIsSaving(false);
    }
  };

  const reset = () => {
    setStep("upload");
    setIsSaving(false);
    setAtividades([]);
    setRecursos([]);
    setDataDia(null);
    setEquipes([]);
    setEquipeAmbiguaPorRecurso({});
    setError(null);
    setSalvarPadrao(false);
    setPadraoCarregado(false);
    setCapacidades({});
    setSalvarCapPadrao(false);
    const inicial = baixadaSelecionadaEhRegistro(baixadaSelecionada) ? baixadaSelecionada : "";
    setBaixadaImport(inicial);
    baixadaImportRef.current = inicial;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar Dia</DialogTitle>
        </DialogHeader>

        {step === "upload" && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Selecione o arquivo exportado do FIELD (CSV, XLSX, XLS, XLSM, ODS ou qualquer
              planilha).
            </p>
            <Input type="file" onChange={handleFile} />
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        )}

        {step === "equipes" && (
          <div className="space-y-4">
            {padraoCarregado && (
              <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Configuração de equipes carregada automaticamente. Ajuste se necessário.
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <div className="text-xs text-slate-500">Baixada</div>
                  <select
                    value={baixadaImport === "" ? "" : String(baixadaImport)}
                    onChange={(e) => {
                      const v = e.target.value;
                      setBaixadaImport(v === "1" ? 1 : v === "2" ? 2 : "");
                      setError(null);
                    }}
                    className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="">Selecione...</option>
                    <option value="1">Baixada 1</option>
                    <option value="2">Baixada 2</option>
                  </select>
                  {baixadaImport === "" && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Escolha a baixada para este dia.
                    </p>
                  )}
                </div>
                <div>
                  <div className="text-xs text-slate-500">Data do dia</div>
                  <input
                    type="date"
                    value={dataDia || ""}
                    onChange={(e) => {
                      setDataDia(e.target.value || null);
                      setError(null);
                    }}
                    className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                  {dataDia &&
                    (baixadaImport === 1 || baixadaImport === 2) &&
                    existingDates.has(dataDia) && (
                      <p className="mt-1 text-[11px] text-red-600">
                        Esta data já foi importada na {baixadaLabel(baixadaImport as Baixada)}.
                        Exclua o dia existente antes de salvar.
                      </p>
                    )}
                  {error &&
                    !(
                      dataDia &&
                      (baixadaImport === 1 || baixadaImport === 2) &&
                      existingDates.has(dataDia)
                    ) && <p className="mt-1 text-[11px] text-amber-700">{error}</p>}
                </div>
                <div className="text-xs text-slate-500">
                  {atividades.length} atividades, {recursos.length} técnicos
                </div>
              </div>
              {idsSemCadastro.length > 0 && (
                <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  IDs não encontrados em field_recursos.id_recurso: {idsSemCadastro.join(", ")}
                </p>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setEquipes((p) => [...p, { nome: `Equipe ${p.length + 1}`, tecnicos: [] }])
                }
              >
                <Plus className="h-3 w-3 mr-1" /> Nova Equipe
              </Button>
            </div>

            {coletoresAmbiguos.length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-semibold">
                  Escolha a equipe que receberá as atividades de cada coletor compartilhado.
                </p>
                {coletoresAmbiguos.map((recurso) => (
                  <label key={recurso} className="flex flex-wrap items-center gap-2">
                    <span>{nomeRecurso(recurso)}</span>
                    <select
                      className="h-8 rounded-md border border-amber-300 bg-white px-2"
                      value={equipeAmbiguaPorRecurso[recurso] ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        setEquipeAmbiguaPorRecurso((prev) => {
                          const next = { ...prev };
                          if (value === "") delete next[recurso];
                          else next[recurso] = Number(value);
                          return next;
                        });
                      }}
                    >
                      <option value="">Selecione a equipe...</option>
                      {equipes.flatMap((equipe, index) =>
                        equipe.tecnicos.includes(recurso) ? (
                          <option key={index} value={index}>
                            {equipe.nome} · cadastro {index + 1}
                          </option>
                        ) : (
                          []
                        ),
                      )}
                    </select>
                  </label>
                ))}
              </div>
            )}

            {/* Unassigned */}
            {unassigned.length > 0 && (
              <div className="rounded-lg border border-dashed border-slate-300 p-3">
                <div className="mb-2 text-xs font-semibold text-slate-500">
                  Sem equipe ({unassigned.length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {unassigned.map((r) => (
                    <div key={r} className="flex items-center gap-1">
                      <Badge variant="outline" className="text-[10px]">
                        {nomeRecurso(r)}
                      </Badge>
                      <select
                        className="rounded border border-slate-200 px-1 py-0.5 text-[10px]"
                        value=""
                        onChange={(e) => {
                          if (e.target.value === "") return;
                          const idx = parseInt(e.target.value, 10);
                          moveTecnico(r, -1, idx);
                        }}
                      >
                        <option value="">Mover para...</option>
                        {equipes.map((eq, i) => (
                          <option key={i} value={i}>
                            {eq.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Teams */}
            <div className="space-y-3">
              {equipes.map((eq, eqIdx) => (
                <div
                  key={eqIdx}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-3"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <Input
                      value={eq.nome}
                      onChange={(e) => {
                        const next = [...equipes];
                        next[eqIdx] = { ...next[eqIdx], nome: e.target.value };
                        setEquipes(next);
                      }}
                      className="h-7 w-40 text-xs font-semibold"
                    />
                    <span className="text-[10px] text-slate-400">{eq.tecnicos.length} téc.</span>
                    {equipes.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-red-500"
                        onClick={() => {
                          setEquipes((p) => p.filter((_, i) => i !== eqIdx));
                          setEquipeAmbiguaPorRecurso({});
                        }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {eq.tecnicos.map((r) => (
                      <div key={r} className="flex items-center gap-1">
                        <Badge
                          className={`${getEquipeColor(eqIdx).bg} ${getEquipeColor(eqIdx).text} text-[10px]`}
                        >
                          {nomeRecurso(r)}
                        </Badge>
                        <label className="flex items-center gap-0.5 text-[9px] text-slate-400">
                          Cap. (h)
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            value={capacidades[r] ?? CAPACIDADE_PADRAO_HORAS}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              setCapacidades((p) => ({
                                ...p,
                                [r]: Number.isFinite(v) ? v : CAPACIDADE_PADRAO_HORAS,
                              }));
                            }}
                            className="h-6 w-14 px-1 text-[10px]"
                          />
                        </label>
                        <select
                          className="rounded border border-slate-200 px-1 py-0.5 text-[10px]"
                          value={eqIdx}
                          onChange={(e) => moveTecnico(r, eqIdx, parseInt(e.target.value, 10))}
                        >
                          {equipes.map((e2, i) => (
                            <option key={i} value={i}>
                              {e2.nome}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => removeTecnico(r, eqIdx)}
                          className="text-red-400 hover:text-red-600"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                    {eq.tecnicos.length === 0 && (
                      <span className="text-[10px] text-slate-400 italic">
                        Arraste técnicos para esta equipe
                      </span>
                    )}
                    <select
                      className="rounded border border-dashed border-slate-300 px-1 py-0.5 text-[10px] text-slate-500"
                      value=""
                      onChange={(e) => {
                        const r = parseInt(e.target.value, 10);
                        if (!Number.isFinite(r)) return;
                        addTecnico(r, eqIdx);
                      }}
                      title="Adiciona sem tirar da equipe atual (o mesmo técnico pode estar em duas equipes)"
                    >
                      <option value="">+ Adicionar técnico</option>
                      {recursos
                        .filter((r) => !eq.tecnicos.includes(r))
                        .map((r) => (
                          <option key={r} value={r}>
                            {nomeRecurso(r)}
                            {equipes.some((e2, i2) => i2 !== eqIdx && e2.tecnicos.includes(r))
                              ? " (também em outra equipe)"
                              : ""}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                  <Checkbox checked={salvarPadrao} onCheckedChange={(v) => setSalvarPadrao(!!v)} />
                  Salvar esta configuração de equipes como padrão
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                  <Checkbox
                    checked={salvarCapPadrao}
                    onCheckedChange={(v) => setSalvarCapPadrao(!!v)}
                  />
                  Salvar capacidades como padrão
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (baixadaImport !== 1 && baixadaImport !== 2) {
                      toast.error("Selecione a baixada antes de redefinir o padrão.");
                      return;
                    }
                    const bImp: Baixada = baixadaImport;
                    const { error: delErr } = await supabase
                      .from("field_equipes_padrao")
                      .delete()
                      .eq("baixada", bImp);
                    if (delErr) {
                      toast.error("Erro ao redefinir padrão: " + delErr.message);
                      return;
                    }
                    setPadraoCarregado(false);
                    setSalvarPadrao(false);
                    setEquipes([{ nome: "Equipe 1", tecnicos: [] }]);
                    toast.info(`Configuração padrão da ${baixadaLabel(bImp)} redefinida.`);
                  }}
                  className="text-left text-[10px] text-red-500 hover:text-red-700 sm:text-center"
                >
                  Redefinir equipes padrão
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setStep("upload")}>
                  Voltar
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={
                    isSaving ||
                    (baixadaImport !== 1 && baixadaImport !== 2) ||
                    (dataDia != null && existingDates.has(dataDia))
                  }
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Save className="h-4 w-4 mr-1" />
                  )}
                  Salvar
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function equipeTemTipo(
  eq: FieldEquipe,
  atividades: FieldAtividade[],
  tipoNorm: string,
  dia: FieldDia,
): boolean {
  return atividades.some(
    (a) =>
      atividadePertenceEquipe(a, dia, eq) &&
      (a.tipo_atividade || "").toUpperCase().trim() === tipoNorm,
  );
}

// ─── Day Detail ───────────────────────────────────────────────

function DayDetail({
  dia,
  onBack,
  recursosMap,
  onExcluir,
  onSaved,
  podeEditar,
}: {
  dia: FieldDia;
  onBack: () => void;
  recursosMap: Map<number, string>;
  onExcluir: () => void;
  onSaved: (vinculoRevisado: boolean) => void;
  podeEditar: boolean;
}) {
  const [atividades, setAtividades] = useState<FieldAtividade[]>([]);
  const [equipes, setEquipes] = useState<FieldEquipe[]>([]);
  const [justificativas, setJustificativas] = useState<FieldJustificativa[]>([]);
  const [plantas, setPlantas] = useState<PlantaCoord[]>([]);
  const [informacoesPlantas, setInformacoesPlantas] = useState<Map<string, PlantaInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [filtroEquipes, setFiltroEquipes] = useState<string[]>([]);
  const [filtroStatus, setFiltroStatus] = useState<string[]>([]);
  const [filtroTipo, setFiltroTipo] = useState<string[]>([]);
  const [metaOS, setMetaOS] = useState(8);
  const [filtroTipoAtivo, setFiltroTipoAtivo] = useState<string | null>(null);
  const [capMap, setCapMap] = useState<Map<number, number>>(new Map());
  const [vinculoRevisado, setVinculoRevisado] = useState(!!dia.vinculo_revisado);
  const [editandoEquipes, setEditandoEquipes] = useState(false);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [equipesEdicao, setEquipesEdicao] = useState<FieldEquipe[]>([]);
  const [proximoIdTemporario, setProximoIdTemporario] = useState(-1);
  const [buscaColetor, setBuscaColetor] = useState("");
  const [recursoParaAdicionar, setRecursoParaAdicionar] = useState("");
  const [equipeParaAdicionar, setEquipeParaAdicionar] = useState("");
  const [mudancaColetorPendente, setMudancaColetorPendente] =
    useState<MudancaColetorPendente | null>(null);
  const [modoNotasPendente, setModoNotasPendente] = useState<"manter" | "acompanhar">("manter");
  const [destinoNotasPendente, setDestinoNotasPendente] = useState("");
  const [ordensSelecionadas, setOrdensSelecionadas] = useState<number[]>([]);
  const [equipeDestino, setEquipeDestino] = useState("");
  const [equipeRascunhoPorOm, setEquipeRascunhoPorOm] = useState<Record<number, number | null>>({});
  const [somenteOrdensServico, setSomenteOrdensServico] = useState(true);
  const [tiposAtividadeSelecionados, setTiposAtividadeSelecionados] = useState<string[]>([]);
  const [notasAcompanham, setNotasAcompanham] = useState<Record<string, boolean>>({});
  const [destinoNotasPorColetor, setDestinoNotasPorColetor] = useState<
    Record<string, number | null>
  >({});
  const [marcarRevisado, setMarcarRevisado] = useState(false);
  const [ambiguidadesPendentes, setAmbiguidadesPendentes] = useState(0);
  const [erroAmbiguidades, setErroAmbiguidades] = useState<string | null>(null);
  const [confirmarAmbiguidades, setConfirmarAmbiguidades] = useState(false);
  const [refreshDia, setRefreshDia] = useState(0);
  const aliases = useEquipeAliases();

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [ativRes, eqRes, justRes, plantRes, capRes, ambiguosRes] = await Promise.all([
        supabase
          .from("field_atividades")
          .select(
            "id,dia_id,id_recurso,equipe_id,coletor_origem_id_recurso,id_atividade,ordem_manutencao,status,tipo_atividade,texto_breve,planta,area_trabalho,inicio,fim,duracao_min",
          )
          .eq("dia_id", dia.id),
        supabase
          .from("field_equipes")
          .select("id,dia_id,nome_equipe,tecnicos")
          .eq("dia_id", dia.id),
        supabase.from("field_justificativas").select("*").eq("dia_id", dia.id),
        supabase
          .from("elevatorias")
          .select("planta, nome, latitude, longitude, municipio, endereco"),
        supabase
          .from("field_capacidade_dia")
          .select("id_recurso, capacidade_horas")
          .eq("dia_id", dia.id),
        supabase
          .from("field_vinculos_ambiguos")
          .select("id_recurso", { count: "exact", head: true })
          .eq("dia_id", dia.id)
          .eq("resolvido", false),
      ]);
      if (ativRes.data) setAtividades(ativRes.data as FieldAtividade[]);
      if (eqRes.data) setEquipes(eqRes.data as FieldEquipe[]);
      if (justRes.data) setJustificativas(justRes.data as FieldJustificativa[]);
      if (plantRes.data) {
        const dadosElevatorias = plantRes.data as Array<{
          planta: string | null;
          nome: string;
          latitude: number | null;
          longitude: number | null;
          municipio: string | null;
          endereco: string | null;
        }>;
        const infoPorPlanta = new Map<string, PlantaInfo>();
        for (const elevatoria of dadosElevatorias) {
          if (!elevatoria.planta) continue;
          infoPorPlanta.set(elevatoria.planta.trim().toUpperCase(), {
            municipio: elevatoria.municipio,
            endereco: elevatoria.endereco,
          });
        }
        setInformacoesPlantas(infoPorPlanta);
      }
      const cap = new Map<number, number>();
      for (const c of capRes.data || []) cap.set(c.id_recurso, Number(c.capacidade_horas));
      setCapMap(cap);
      if (ambiguosRes.error) {
        console.error("Falha ao carregar vínculos ambíguos pendentes:", ambiguosRes.error);
        setErroAmbiguidades(ambiguosRes.error.message);
      } else {
        setErroAmbiguidades(null);
        setAmbiguidadesPendentes(ambiguosRes.count || 0);
      }
      if (plantRes.data) {
        setPlantas(
          (
            plantRes.data as Array<{
              planta: string | null;
              nome: string;
              latitude: number | null;
              longitude: number | null;
            }>
          )
            .filter((p) => p.planta && p.latitude != null && p.longitude != null)
            .map((p) => ({
              planta: p.planta!.trim().toUpperCase(),
              nome: p.nome,
              lat: p.latitude!,
              lon: p.longitude!,
            })),
        );
      }
      setLoading(false);
    };
    load();
  }, [dia.id, refreshDia]);

  const ordensParaMover = useMemo(() => {
    const grupos = new Map<number, FieldAtividade[]>();
    for (const atividade of atividades) {
      const chave = atividade.ordem_manutencao > 0 ? atividade.ordem_manutencao : -atividade.id;
      const grupo = grupos.get(chave) || [];
      grupo.push(atividade);
      grupos.set(chave, grupo);
    }
    return [...grupos.entries()].sort(([a], [b]) => a - b);
  }, [atividades]);

  const tiposAtividadeDisponiveis = useMemo(
    () =>
      [
        ...new Set(
          atividades.map((atividade) => (atividade.tipo_atividade || "").trim()).filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [atividades],
  );

  const ordensFiltradas = useMemo(
    () =>
      ordensParaMover.filter(([, linhas]) => {
        if (
          somenteOrdensServico &&
          !linhas.some((atividade) =>
            isOrdemServicoContabilizada(atividade.ordem_manutencao, atividade.tipo_atividade),
          )
        ) {
          return false;
        }
        return (
          tiposAtividadeSelecionados.length === 0 ||
          linhas.some((atividade) =>
            tiposAtividadeSelecionados.includes((atividade.tipo_atividade || "").trim()),
          )
        );
      }),
    [ordensParaMover, somenteOrdensServico, tiposAtividadeSelecionados],
  );

  const equipesElegiveisPorOm = useMemo(() => {
    const mapa = new Map<number, FieldEquipe[]>();
    for (const [om, linhas] of ordensParaMover) {
      const recursosOS = new Set(
        linhas.map((atividade) => atividade.id_recurso).filter((id): id is number => id != null),
      );
      const equipesRegistradasOS = new Set(
        linhas.map((atividade) => atividade.equipe_id).filter((id): id is number => id != null),
      );
      mapa.set(
        om,
        equipesEdicao.filter(
          (equipe) =>
            recursosOS.size === 0 ||
            equipe.tecnicos.some((id) => recursosOS.has(id)) ||
            equipesRegistradasOS.has(equipe.id),
        ),
      );
    }
    return mapa;
  }, [ordensParaMover, equipesEdicao]);

  const equipesAtuaisPorOm = useMemo(() => {
    const mapa = new Map<number, number[]>();
    for (const [om, linhas] of ordensParaMover) {
      const equipesPersistidas = [
        ...new Set(
          linhas.map((atividade) => atividade.equipe_id).filter((id): id is number => id != null),
        ),
      ];
      const ids =
        equipesPersistidas.length > 0
          ? equipesPersistidas
          : vinculoRevisado
            ? []
            : equipes
                .filter((equipe) =>
                  linhas.some((atividade) =>
                    atividadePertenceEquipe(atividade, { ...dia, vinculo_revisado: false }, equipe),
                  ),
                )
                .map((equipe) => equipe.id);
      mapa.set(om, ids);
    }
    return mapa;
  }, [ordensParaMover, equipes, vinculoRevisado, dia]);

  const itensAmbiguosSemDestino = useMemo(
    () =>
      ordensParaMover.filter(([om]) => {
        if (equipeRascunhoPorOm[om] !== undefined) return false;
        const atuais = equipesAtuaisPorOm.get(om) || [];
        return atuais.length !== 1 && (equipesElegiveisPorOm.get(om)?.length || 0) > 1;
      }),
    [ordensParaMover, equipeRascunhoPorOm, equipesAtuaisPorOm, equipesElegiveisPorOm],
  );

  const ordensSelecionadasVisiveis = ordensSelecionadas.filter((om) =>
    ordensFiltradas.some(([ordem]) => ordem === om),
  );

  const equipesComunsSelecionadas = useMemo(() => {
    if (ordensSelecionadasVisiveis.length === 0) return [];
    const elegiveis = equipesElegiveisPorOm.get(ordensSelecionadasVisiveis[0]) || [];
    return elegiveis.filter((equipe) =>
      ordensSelecionadasVisiveis.every((om) =>
        (equipesElegiveisPorOm.get(om) || []).some((candidata) => candidata.id === equipe.id),
      ),
    );
  }, [ordensSelecionadasVisiveis, equipesElegiveisPorOm]);

  const destinosOSParaSalvar = useMemo(() => {
    const destinos = { ...equipeRascunhoPorOm };
    if (!marcarRevisado || vinculoRevisado) return destinos;
    for (const [om, linhas] of ordensParaMover) {
      if (destinos[om] !== undefined) continue;
      const equipesAtuais = equipesAtuaisPorOm.get(om) || [];
      if (equipesAtuais.length === 1) {
        const jaTodasVinculadas =
          linhas.length > 0 &&
          linhas.every((atividade) => atividade.equipe_id === equipesAtuais[0]);
        if (!jaTodasVinculadas) destinos[om] = equipesAtuais[0];
        continue;
      }
      const elegiveis = equipesElegiveisPorOm.get(om) || [];
      if (elegiveis.length === 1) destinos[om] = elegiveis[0].id;
      else if (elegiveis.length === 0) destinos[om] = null;
    }
    return destinos;
  }, [
    equipeRascunhoPorOm,
    marcarRevisado,
    vinculoRevisado,
    ordensParaMover,
    equipesAtuaisPorOm,
    equipesElegiveisPorOm,
  ]);

  const atividadesPorOm = useMemo(() => {
    return new Map(
      ordensParaMover.map(([chave, linhas]) => [chave, linhas.map((linha) => linha.id)]),
    );
  }, [ordensParaMover]);

  const previewEdicao = useMemo(
    () =>
      construirOperacoesEdicaoDia(
        equipes,
        equipesEdicao,
        destinosOSParaSalvar,
        atividadesPorOm,
        notasAcompanham,
        marcarRevisado && !vinculoRevisado,
        destinoNotasPorColetor,
      ),
    [
      equipes,
      equipesEdicao,
      destinosOSParaSalvar,
      atividadesPorOm,
      notasAcompanham,
      marcarRevisado,
      vinculoRevisado,
      destinoNotasPorColetor,
    ],
  );

  const recursosDisponiveis = useMemo(() => {
    const termo = buscaColetor.trim().toLocaleLowerCase("pt-BR");
    const jaAlocados = new Set(equipesEdicao.flatMap((equipe) => equipe.tecnicos));
    return [...recursosMap.entries()]
      .filter(
        ([id, nome]) =>
          !jaAlocados.has(id) &&
          (!termo || String(id).includes(termo) || nome.toLocaleLowerCase("pt-BR").includes(termo)),
      )
      .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [buscaColetor, equipesEdicao, recursosMap]);

  const osJaNaEquipe = (om: number, destino: number | null) => {
    const atividadeIds = new Set(atividadesPorOm.get(om) || []);
    const linhas = atividades.filter((atividade) => atividadeIds.has(atividade.id));
    if (linhas.length === 0) return true;
    return linhas.every((atividade) => {
      if (vinculoRevisado || marcarRevisado) return atividade.equipe_id === destino;
      const equipeAssociada = equipes.filter((equipe) =>
        atividadePertenceEquipe(atividade, { ...dia, vinculo_revisado: false }, equipe),
      );
      return destino === null
        ? equipeAssociada.length === 0
        : equipeAssociada.length === 1 && equipeAssociada[0].id === destino;
    });
  };

  const equipeTemOS = (equipe: FieldEquipe) =>
    atividades.some((atividade) => {
      const chaveAtividade =
        atividade.ordem_manutencao > 0 ? atividade.ordem_manutencao : -atividade.id;
      const destinoPlanejado = equipeRascunhoPorOm[chaveAtividade];
      if (destinoPlanejado !== undefined) return destinoPlanejado === equipe.id;
      if (atividade.ordem_manutencao <= 0) return false;
      if (atividade.equipe_id === equipe.id) return true;
      if (vinculoRevisado || marcarRevisado) {
        return atividade.equipe_id === equipe.id;
      }
      return atividadePertenceEquipe(atividade, { ...dia, vinculo_revisado: false }, equipe);
    });

  const iniciarEdicaoEquipes = () => {
    setEquipesEdicao(equipes.map((equipe) => ({ ...equipe, tecnicos: [...equipe.tecnicos] })));
    setProximoIdTemporario(-1);
    setEquipeRascunhoPorOm({});
    setSomenteOrdensServico(true);
    setTiposAtividadeSelecionados([]);
    setNotasAcompanham({});
    setDestinoNotasPorColetor({});
    setMarcarRevisado(false);
    setConfirmarAmbiguidades(false);
    setEditandoEquipes(true);
  };

  const cancelarEdicaoEquipes = () => {
    setEditandoEquipes(false);
    setEquipesEdicao([]);
    setEquipeRascunhoPorOm({});
    setSomenteOrdensServico(true);
    setTiposAtividadeSelecionados([]);
    setNotasAcompanham({});
    setDestinoNotasPorColetor({});
    setOrdensSelecionadas([]);
    setMarcarRevisado(false);
    setConfirmarAmbiguidades(false);
    setMudancaColetorPendente(null);
    setBuscaColetor("");
    setRecursoParaAdicionar("");
    setEquipeParaAdicionar("");
    setEquipeDestino("");
  };

  const abrirMudancaColetor = (
    equipeOrigemId: number,
    recursoId: number,
    equipeDestinoId: number | null,
  ) => {
    setModoNotasPendente("manter");
    setDestinoNotasPendente("");
    setMudancaColetorPendente({ equipeOrigemId, recursoId, equipeDestinoId });
  };

  const aplicarMudancaColetor = () => {
    if (!mudancaColetorPendente) return;
    const { equipeOrigemId, recursoId, equipeDestinoId } = mudancaColetorPendente;
    const destinoId =
      equipeDestinoId ??
      (modoNotasPendente === "acompanhar" && destinoNotasPendente !== ""
        ? Number(destinoNotasPendente)
        : null);
    if (modoNotasPendente === "acompanhar" && destinoId === null) {
      toast.error("Selecione a equipe para onde as notas devem acompanhar o coletor.");
      return;
    }
    if (destinoId === equipeOrigemId) {
      toast.error("Escolha uma equipe diferente da origem.");
      return;
    }

    setEquipesEdicao((anteriores) =>
      anteriores.map((equipe) => {
        if (equipe.id === equipeOrigemId) {
          return {
            ...equipe,
            tecnicos: equipe.tecnicos.filter((id) => id !== recursoId),
          };
        }
        if (destinoId !== null && equipe.id === destinoId && !equipe.tecnicos.includes(recursoId)) {
          return { ...equipe, tecnicos: [...equipe.tecnicos, recursoId].sort((a, b) => a - b) };
        }
        return equipe;
      }),
    );
    setNotasAcompanham((anteriores) => ({
      ...anteriores,
      [chaveNotasColetor(equipeOrigemId, recursoId)]: modoNotasPendente === "acompanhar",
    }));
    setDestinoNotasPorColetor((anteriores) => ({
      ...anteriores,
      [chaveNotasColetor(equipeOrigemId, recursoId)]:
        modoNotasPendente === "acompanhar" ? destinoId : null,
    }));
    setMudancaColetorPendente(null);
  };

  const plantaMap = useMemo(() => {
    const m = new Map<string, PlantaCoord>();
    for (const p of plantas) m.set(p.planta, p);
    return m;
  }, [plantas]);

  const equipesAgrupadas = useMemo(() => {
    const grupos = new Map<
      string,
      { chave: string; equipes: FieldEquipe[]; variantes: Map<string, number> }
    >();
    for (const equipe of equipes) {
      const chave = equipeChaveFinal(equipe.nome_equipe, aliases.equipes, aliases.integrantes);
      const grupo = grupos.get(chave) || {
        chave,
        equipes: [],
        variantes: new Map<string, number>(),
      };
      grupo.equipes.push(equipe);
      const osEquipe = atividades.filter(
        (atividade) =>
          atividade.dia_id === equipe.dia_id &&
          atividadePertenceEquipe(atividade, { ...dia, vinculo_revisado: vinculoRevisado }, equipe),
      );
      grupo.variantes.set(
        equipe.nome_equipe,
        (grupo.variantes.get(equipe.nome_equipe) || 0) + (dedupOS(osEquipe).total || 1),
      );
      grupos.set(chave, grupo);
    }
    return [...grupos.values()]
      .map((grupo) => ({
        ...grupo,
        rotulo: equipeRotuloFinal(
          grupo.chave,
          [...grupo.variantes].map(([texto, qtd]) => ({ texto, qtd })),
          aliases.equipes,
          aliases.integrantes,
        ),
      }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [equipes, atividades, dia, vinculoRevisado, aliases.equipes, aliases.integrantes]);

  const handleSalvarJust = async (
    equipeId: number,
    tipo: string,
    idAtividade: number | null,
    texto: string,
  ) => {
    if (!podeEditar) return;
    const existing = justificativas.find(
      (j) => j.equipe_id === equipeId && j.tipo === tipo && j.id_atividade === idAtividade,
    );
    if (existing) {
      const { error } = await supabase
        .from("field_justificativas")
        .update({ texto })
        .eq("id", existing.id);
      if (!error) {
        setJustificativas((prev) => prev.map((j) => (j.id === existing.id ? { ...j, texto } : j)));
      }
    } else {
      const { data, error } = await supabase
        .from("field_justificativas")
        .insert({ dia_id: dia.id, equipe_id: equipeId, tipo, id_atividade: idAtividade, texto })
        .select()
        .single();
      if (!error && data) {
        setJustificativas((prev) => [...prev, data as FieldJustificativa]);
      }
    }
  };

  const nomeTecnico = (id: number) => recursosMap.get(id) || `Técnico ${id}`;

  const alterarVinculo = async (om: number, deTec: number | null, paraTec: number | null) => {
    if (!podeEditar) return;
    try {
      const base = supabase
        .from("field_atividades")
        .update({ id_recurso: paraTec })
        .eq("dia_id", dia.id)
        .eq("ordem_manutencao", om);
      const { data, error } = await (
        deTec === null ? base.is("id_recurso", null) : base.eq("id_recurso", deTec)
      ).select("id");
      if (error) throw new Error(error.message);
      // RLS/anon pode bloquear a escrita sem retornar erro: detecta 0 linhas.
      if (!data || data.length === 0) {
        throw new Error(
          "Nenhuma O.S. atualizada — faça login para editar a Produtividade (RLS bloqueia escrita sem sessão).",
        );
      }
      invalidarCacheProdutividade();
      setAtividades((prev) =>
        prev.map((a) =>
          a.dia_id === dia.id && a.ordem_manutencao === om && (a.id_recurso || null) === deTec
            ? { ...a, id_recurso: paraTec as number }
            : a,
        ),
      );
      if (paraTec === null) {
        toast.success(`O.S. ${om} desvinculada — continua no total do dia`);
      } else {
        toast.success(
          `O.S. ${om}: ${
            deTec === null ? "sem vínculo" : nomeTecnico(deTec)
          } → ${nomeTecnico(paraTec)}`,
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar vínculo da O.S.");
    }
  };

  const executarEdicaoEquipes = async () => {
    if (previewEdicao.alteracoes === 0) {
      cancelarEdicaoEquipes();
      return;
    }
    if (equipesEdicao.some((equipe) => !equipe.nome_equipe.trim())) {
      toast.error("Todas as equipes precisam ter um nome.");
      return;
    }
    if (marcarRevisado && ambiguidadesPendentes !== 0 && !confirmarAmbiguidades) {
      toast.error("Confirme que revisou os vínculos ambíguos pendentes antes de finalizar.");
      return;
    }
    if (marcarRevisado && itensAmbiguosSemDestino.length > 0) {
      toast.error(
        `Escolha uma equipe para cada O.S. ou atividade ambígua (${itensAmbiguosSemDestino.length} pendente(s)).`,
      );
      return;
    }
    if (marcarRevisado && erroAmbiguidades) {
      toast.error(
        "Não foi possível verificar os vínculos ambíguos. Reabra o dia e tente novamente.",
      );
      return;
    }

    setSalvandoEdicao(true);
    try {
      const { error } = await supabase.rpc("aplicar_edicao_dia", {
        p_dia_id: dia.id,
        p_lote_id: crypto.randomUUID(),
        p_operacoes: {
          ...previewEdicao.operacoes,
          confirmar_pendencias:
            marcarRevisado && ambiguidadesPendentes > 0 && confirmarAmbiguidades,
        },
      });
      if (error) throw new Error(error.message);

      const vinculoAtualizado = vinculoRevisado || marcarRevisado;
      setVinculoRevisado(vinculoAtualizado);
      setRefreshDia((n) => n + 1);
      onSaved(vinculoAtualizado);
      cancelarEdicaoEquipes();
      toast.success(
        `${previewEdicao.alteracoes} ${
          previewEdicao.alteracoes === 1 ? "alteração salva" : "alterações salvas"
        }${marcarRevisado && !vinculoRevisado ? " e vínculos revisados" : ""}.`,
      );
    } catch (error) {
      console.error("Erro ao aplicar edição do dia:", error);
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar as equipes.");
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const dateStr = new Date(dia.data + "T12:00:00").toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#1f7ad6]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="h-4 w-4 mr-1" /> Voltar
        </Button>
        <div className="flex-1">
          <h2 className="text-lg font-bold capitalize">{dateStr}</h2>
          <p className="text-xs text-slate-500">{atividades.length} atividades carregadas</p>
          {!vinculoRevisado && (
            <p className="mt-1 text-xs font-medium text-amber-700">
              Vínculos não revisados — os totais continuam usando a associação legada por técnico.
            </p>
          )}
        </div>
        {podeEditar && (
          <Button
            variant={editandoEquipes ? "outline" : "default"}
            size="sm"
            disabled={salvandoEdicao}
            onClick={editandoEquipes ? cancelarEdicaoEquipes : iniciarEdicaoEquipes}
          >
            {editandoEquipes ? "Cancelar edição" : "Editar equipes"}
          </Button>
        )}
        {podeEditar && (
          <Button
            variant="ghost"
            size="sm"
            className="text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
            onClick={onExcluir}
          >
            <Trash2 className="h-4 w-4 mr-1" /> Excluir dia
          </Button>
        )}
      </div>

      {editandoEquipes && (
        <Card className="overflow-hidden border-blue-200 shadow-sm dark:border-blue-900">
          <CardHeader className="border-b bg-blue-50/70 pb-4 dark:bg-blue-950/20">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-blue-100 p-2 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                  <Users className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <CardTitle className="text-sm">
                    Editar equipes, coletores e vínculos das O.S.
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Organize os coletores e distribua as ordens de serviço entre as equipes.
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="bg-background">
                {equipesEdicao.length} {equipesEdicao.length === 1 ? "equipe" : "equipes"}
              </Badge>
            </div>
            {!vinculoRevisado && (
              <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                As mudanças serão salvas, mas os totais só serão atualizados depois de revisar os
                vínculos.
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-5 p-4 sm:p-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Equipes e coletores</h3>
                  <p className="text-xs text-muted-foreground">
                    Altere os nomes, mova ou adicione coletores.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => {
                    const id = proximoIdTemporario;
                    setProximoIdTemporario((valor) => valor - 1);
                    setEquipesEdicao((anteriores) => [
                      ...anteriores,
                      { id, dia_id: dia.id, nome_equipe: "", tecnicos: [] },
                    ]);
                  }}
                >
                  Criar equipe
                </Button>
              </div>
              <div className="space-y-2">
                {equipesEdicao.map((equipe) => {
                  const temOS = equipeTemOS(equipe);
                  return (
                    <div
                      key={equipe.id}
                      className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-900/40"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          aria-label="Nome da equipe"
                          className="h-10 min-w-48 flex-1 bg-background font-medium"
                          placeholder="Nome da equipe"
                          value={equipe.nome_equipe}
                          onChange={(event) =>
                            setEquipesEdicao((anteriores) =>
                              anteriores.map((item) =>
                                item.id === equipe.id
                                  ? { ...item, nome_equipe: event.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-muted-foreground"
                          disabled={temOS}
                          title={temOS ? "Mova as O.S. antes de excluir esta equipe." : undefined}
                          onClick={() =>
                            setEquipesEdicao((anteriores) =>
                              anteriores.filter((item) => item.id !== equipe.id),
                            )
                          }
                        >
                          Excluir equipe
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {equipe.tecnicos.length === 0 ? (
                          <span className="rounded-full border border-dashed px-3 py-1.5 text-xs text-muted-foreground">
                            Nenhum coletor nesta equipe
                          </span>
                        ) : (
                          equipe.tecnicos.map((recursoId) => (
                            <div
                              key={recursoId}
                              className="flex flex-wrap items-center gap-2 rounded-full border bg-background py-1 pl-3 pr-1 text-xs shadow-sm"
                            >
                              <span className="font-medium">
                                {recursosMap.get(recursoId) || `Coletor ${recursoId}`} ({recursoId})
                              </span>
                              <select
                                aria-label={`Equipe de destino de ${recursosMap.get(recursoId) || recursoId}`}
                                className="h-7 max-w-48 rounded-full border-0 bg-slate-100 px-2 text-xs dark:bg-slate-800"
                                value=""
                                onChange={(event) => {
                                  if (event.target.value === "remover") {
                                    abrirMudancaColetor(equipe.id, recursoId, null);
                                  } else if (event.target.value !== "") {
                                    abrirMudancaColetor(
                                      equipe.id,
                                      recursoId,
                                      Number(event.target.value),
                                    );
                                  }
                                }}
                              >
                                <option value="">Ações...</option>
                                {equipesEdicao
                                  .filter((destino) => destino.id !== equipe.id)
                                  .map((destino) => (
                                    <option key={destino.id} value={String(destino.id)}>
                                      Mover para {destino.nome_equipe || "equipe sem nome"}
                                    </option>
                                  ))}
                                <option value="remover">Remover da equipe</option>
                              </select>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
                {equipesEdicao.length === 0 && (
                  <p className="rounded border border-dashed p-3 text-xs text-slate-500">
                    Nenhuma equipe. Crie uma equipe para vincular coletores ou O.S.
                  </p>
                )}
              </div>
              <div className="grid gap-2 rounded-lg border border-dashed border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900 dark:bg-blue-950/10 sm:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1fr)_auto]">
                <Input
                  aria-label="Buscar coletor por nome ou ID"
                  placeholder="Buscar coletor por nome ou ID"
                  value={buscaColetor}
                  onChange={(event) => setBuscaColetor(event.target.value)}
                  className="bg-background"
                />
                <select
                  aria-label="Coletor disponível"
                  className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                  value={recursoParaAdicionar}
                  onChange={(event) => setRecursoParaAdicionar(event.target.value)}
                >
                  <option value="">Selecione um coletor...</option>
                  {recursosDisponiveis.map(([id, nome]) => (
                    <option key={id} value={String(id)}>
                      {nome} ({id})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <select
                    aria-label="Equipe para adicionar coletor"
                    className="h-10 min-w-32 rounded-md border border-input bg-background px-2 text-sm"
                    value={equipeParaAdicionar}
                    onChange={(event) => setEquipeParaAdicionar(event.target.value)}
                  >
                    <option value="">Equipe...</option>
                    {equipesEdicao.map((equipe) => (
                      <option key={equipe.id} value={String(equipe.id)}>
                        {equipe.nome_equipe || "Equipe sem nome"}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!recursoParaAdicionar || !equipeParaAdicionar}
                    onClick={() => {
                      const recursoId = Number(recursoParaAdicionar);
                      const equipeId = Number(equipeParaAdicionar);
                      setEquipesEdicao((anteriores) =>
                        anteriores.map((equipe) =>
                          equipe.id === equipeId && !equipe.tecnicos.includes(recursoId)
                            ? {
                                ...equipe,
                                tecnicos: [...equipe.tecnicos, recursoId].sort((a, b) => a - b),
                              }
                            : equipe,
                        ),
                      );
                      setRecursoParaAdicionar("");
                      setBuscaColetor("");
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
            </div>

            <section className="space-y-3 border-t pt-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Distribuição por equipe</h3>
                  <p className="text-xs text-muted-foreground">
                    Defina a equipe de cada ordem. A equipe escolhida precisa ter um dos coletores
                    da O.S.
                  </p>
                </div>
                <Badge variant="secondary">
                  {ordensFiltradas.length} de {ordensParaMover.length} itens
                </Badge>
              </div>
              <div className="space-y-3 rounded-lg border bg-background p-3">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <Checkbox
                    className="mt-0.5"
                    checked={somenteOrdensServico}
                    onCheckedChange={(checked) => setSomenteOrdensServico(checked === true)}
                  />
                  <span>
                    <span className="block text-sm font-medium">Ordem de Serviço</span>
                    <span className="block text-xs text-muted-foreground">
                      Ligado por padrão; oculta DDS, abastecimento, atividades administrativas e
                      ordens iniciadas por 39. Este filtro só altera a lista, não os totais salvos.
                    </span>
                  </span>
                </label>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Tipo de atividade</p>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    <button
                      type="button"
                      aria-pressed={tiposAtividadeSelecionados.length === 0}
                      className={`rounded-full border px-2.5 py-1 text-[11px] ${
                        tiposAtividadeSelecionados.length === 0
                          ? "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
                          : "text-muted-foreground hover:bg-muted"
                      }`}
                      onClick={() => setTiposAtividadeSelecionados([])}
                    >
                      Todos os tipos
                    </button>
                    {tiposAtividadeDisponiveis.map((tipo) => {
                      const selecionado = tiposAtividadeSelecionados.includes(tipo);
                      return (
                        <button
                          key={tipo}
                          type="button"
                          aria-pressed={selecionado}
                          className={`max-w-full truncate rounded-full border px-2.5 py-1 text-[11px] ${
                            selecionado
                              ? "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
                              : "text-muted-foreground hover:bg-muted"
                          }`}
                          title={tipo}
                          onClick={() =>
                            setTiposAtividadeSelecionados((anteriores) =>
                              selecionado
                                ? anteriores.filter((item) => item !== tipo)
                                : [...anteriores, tipo],
                            )
                          }
                        >
                          {tipo}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900/50">
                <select
                  aria-label="Equipe de destino das ordens selecionadas"
                  className="h-9 min-w-52 rounded-md border border-input bg-background px-2 text-sm"
                  value={equipeDestino}
                  onChange={(event) => setEquipeDestino(event.target.value)}
                >
                  <option value="">Mover selecionadas para...</option>
                  {equipesComunsSelecionadas.map((equipe) => (
                    <option key={equipe.id} value={String(equipe.id)}>
                      {equipe.nome_equipe || "Equipe sem nome"}
                    </option>
                  ))}
                  <option value="sem-equipe">Sem equipe</option>
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    ordensSelecionadasVisiveis.length === 0 ||
                    !equipeDestino ||
                    (equipeDestino !== "sem-equipe" &&
                      !equipesComunsSelecionadas.some(
                        (equipe) => String(equipe.id) === equipeDestino,
                      ))
                  }
                  onClick={() => {
                    const destino = equipeDestino === "sem-equipe" ? null : Number(equipeDestino);
                    setEquipeRascunhoPorOm((anterior) => {
                      const proximo = { ...anterior };
                      for (const om of ordensSelecionadasVisiveis) {
                        if (osJaNaEquipe(om, destino)) delete proximo[om];
                        else proximo[om] = destino;
                      }
                      return proximo;
                    });
                    setOrdensSelecionadas([]);
                    setEquipeDestino("");
                  }}
                >
                  <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                  Mover para equipe
                </Button>
                <span className="text-xs text-muted-foreground">
                  {ordensSelecionadasVisiveis.length} selecionada(s)
                </span>
              </div>
              <div className="max-h-96 space-y-1 overflow-y-auto rounded-lg border bg-background p-2">
                {ordensFiltradas.map(([om, linhas]) => {
                  const equipesAtuais = equipesAtuaisPorOm.get(om) || [];
                  const equipesElegiveis = equipesElegiveisPorOm.get(om) || [];
                  const pendente = equipeRascunhoPorOm[om];
                  const destinoAtual =
                    pendente !== undefined
                      ? pendente
                      : equipesAtuais.length === 1
                        ? equipesAtuais[0]
                        : equipesAtuais.length === 0 && equipesElegiveis.length === 1
                          ? equipesElegiveis[0].id
                          : equipesAtuais.length === 0 && equipesElegiveis.length === 0
                            ? null
                            : undefined;
                  const atividadeOS = linhas[0];
                  const plantaOS = linhas.find((atividade) => atividade.planta)?.planta || "";
                  const infoPlanta = informacoesPlantas.get(plantaOS.trim().toUpperCase());
                  const coletoresOS = [
                    ...new Set(
                      linhas
                        .map((atividade) => atividade.id_recurso)
                        .filter((id): id is number => id != null),
                    ),
                  ];
                  return (
                    <div
                      key={om}
                      className={`flex flex-col gap-2 rounded-md border px-3 py-2.5 text-xs transition-colors sm:flex-row sm:items-center ${
                        ordensSelecionadas.includes(om)
                          ? "border-blue-300 bg-blue-50/70 dark:border-blue-800 dark:bg-blue-950/30"
                          : "border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-700 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <Checkbox
                          className="mt-0.5"
                          aria-label={`Selecionar ${om > 0 ? `O.S. ${om}` : atividadeOS?.tipo_atividade || "atividade"}`}
                          checked={ordensSelecionadas.includes(om)}
                          onCheckedChange={(checked) =>
                            setOrdensSelecionadas((anteriores) =>
                              checked === true
                                ? [...anteriores, om]
                                : anteriores.filter((selecionada) => selecionada !== om),
                            )
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {om > 0 ? `O.S. ${om}` : atividadeOS?.tipo_atividade || "Atividade"}
                            </span>
                            <span className="truncate text-muted-foreground">
                              {atividadeOS?.texto_breve ||
                                atividadeOS?.tipo_atividade ||
                                "Sem descrição"}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 shrink-0" />
                              {plantaOS || "Planta não informada"}
                            </span>
                            <span>
                              <span className="font-medium text-foreground/70">Município:</span>{" "}
                              {infoPlanta?.municipio || "—"}
                            </span>
                            <span>
                              <span className="font-medium text-foreground/70">Coletores:</span>{" "}
                              {coletoresOS.length > 0
                                ? coletoresOS
                                    .map((id) => `${recursosMap.get(id) || id} (${id})`)
                                    .join(", ")
                                : "Sem coletor"}
                            </span>
                            <span
                              className="min-w-0 truncate"
                              title={infoPlanta?.endereco || undefined}
                            >
                              <span className="font-medium text-foreground/70">Endereço:</span>{" "}
                              {infoPlanta?.endereco || "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                      <select
                        aria-label={`Equipe responsável por ${
                          om > 0 ? `O.S. ${om}` : atividadeOS?.tipo_atividade || "atividade"
                        }`}
                        className={`h-8 max-w-full shrink-0 rounded-md border px-2 text-[11px] sm:max-w-56 ${
                          pendente !== undefined
                            ? "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200"
                            : "border-input bg-background"
                        }`}
                        value={
                          destinoAtual === undefined
                            ? ""
                            : destinoAtual === null
                              ? "sem-equipe"
                              : String(destinoAtual)
                        }
                        onChange={(event) =>
                          setEquipeRascunhoPorOm((anterior) => ({
                            ...anterior,
                            [om]:
                              event.target.value === "sem-equipe"
                                ? null
                                : Number(event.target.value),
                          }))
                        }
                      >
                        <option value="">
                          {equipesAtuais.length > 1 || equipesElegiveis.length > 1
                            ? "Escolha equipe (vínculo ambíguo)"
                            : "Equipe não selecionada"}
                        </option>
                        {equipesElegiveis.map((equipe) => (
                          <option key={equipe.id} value={String(equipe.id)}>
                            {equipe.nome_equipe || "Equipe sem nome"}
                          </option>
                        ))}
                        <option value="sem-equipe">Sem equipe</option>
                      </select>
                    </div>
                  );
                })}
                {ordensFiltradas.length === 0 && (
                  <p className="p-2 text-xs text-slate-500">
                    Nenhuma atividade encontrada com os filtros selecionados.
                  </p>
                )}
              </div>
            </section>
            {!vinculoRevisado && (
              <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                {erroAmbiguidades ? (
                  <p className="font-medium text-red-700">
                    Não foi possível verificar vínculos ambíguos ({erroAmbiguidades}). Reabra o dia
                    antes de marcar como revisado.
                  </p>
                ) : (
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={marcarRevisado}
                      onCheckedChange={(checked) => setMarcarRevisado(checked === true)}
                    />
                    <span className="font-medium">
                      Revisar vínculos e usar as equipes selecionadas nos totais
                    </span>
                  </label>
                )}
                {!erroAmbiguidades && marcarRevisado && ambiguidadesPendentes > 0 && (
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={confirmarAmbiguidades}
                      onCheckedChange={(checked) => setConfirmarAmbiguidades(checked === true)}
                    />
                    Confirmo que revisei os {ambiguidadesPendentes} vínculo(s) ambíguo(s)
                    pendente(s).
                  </label>
                )}
                {marcarRevisado && itensAmbiguosSemDestino.length > 0 && (
                  <p className="font-medium text-amber-800">
                    Selecione uma equipe para os {itensAmbiguosSemDestino.length} vínculos ambíguos
                    antes de marcar o dia como revisado.
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t pt-3">
              <span className="mr-auto self-center text-xs font-medium text-slate-600">
                {previewEdicao.alteracoes}{" "}
                {previewEdicao.alteracoes === 1 ? "alteração" : "alterações"}
              </span>
              <Button variant="outline" disabled={salvandoEdicao} onClick={cancelarEdicaoEquipes}>
                Cancelar
              </Button>
              <Button
                disabled={
                  salvandoEdicao ||
                  previewEdicao.alteracoes === 0 ||
                  (marcarRevisado && itensAmbiguosSemDestino.length > 0)
                }
                onClick={() => void executarEdicaoEquipes()}
              >
                {salvandoEdicao && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={mudancaColetorPendente !== null}
        onOpenChange={(open) => {
          if (!open) setMudancaColetorPendente(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>O que fazer com as notas existentes?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Ao trocar ou remover um coletor, escolha se as notas atuais ficam na equipe de origem ou
            acompanham o coletor.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={modoNotasPendente === "manter" ? "default" : "outline"}
              onClick={() => setModoNotasPendente("manter")}
            >
              Manter na origem (padrão)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={modoNotasPendente === "acompanhar" ? "default" : "outline"}
              onClick={() => setModoNotasPendente("acompanhar")}
            >
              Acompanhar coletor
            </Button>
          </div>
          {mudancaColetorPendente?.equipeDestinoId === null &&
            modoNotasPendente === "acompanhar" && (
              <select
                aria-label="Equipe destino das notas"
                className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-800"
                value={destinoNotasPendente}
                onChange={(event) => setDestinoNotasPendente(event.target.value)}
              >
                <option value="">Selecione a equipe de destino...</option>
                {equipesEdicao
                  .filter((equipe) => equipe.id !== mudancaColetorPendente?.equipeOrigemId)
                  .map((equipe) => (
                    <option key={equipe.id} value={String(equipe.id)}>
                      {equipe.nome_equipe || "Equipe sem nome"}
                    </option>
                  ))}
              </select>
            )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMudancaColetorPendente(null)}>
              Cancelar
            </Button>
            <Button type="button" onClick={aplicarMudancaColetor}>
              Aplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Summary Cards */}
      <SummaryCards
        atividades={atividades}
        numEquipes={
          new Set(
            equipes.map((equipe) =>
              equipeChaveFinal(equipe.nome_equipe, aliases.equipes, aliases.integrantes),
            ),
          ).size
        }
        tecnicosEmEquipe={new Set(equipes.flatMap((eq) => eq.tecnicos))}
        equipesIds={new Set(equipes.map((equipe) => equipe.id))}
        vinculoRevisado={vinculoRevisado}
      />

      {/* Vínculos de O.S. */}
      <VinculosOSCard
        atividades={atividades}
        recursosMap={recursosMap}
        onAlterar={alterarVinculo}
        editable={podeEditar}
      />

      {/* Map */}
      <MapLoadError
        fallback={
          <div className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="border-b border-slate-100 px-3 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-700">
              <MapPin className="mr-1 inline h-3.5 w-3.5" />
              Lista de O.S. por Planta
            </div>
            <div className="max-h-[380px] overflow-auto p-3">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-left text-slate-400">
                    <th className="pr-3">Planta</th>
                    <th className="pr-3">Equipe</th>
                    <th className="pr-3">Técnico</th>
                    <th className="pr-3">Status</th>
                    <th className="pr-3">Horário</th>
                    <th>OS</th>
                  </tr>
                </thead>
                <tbody>
                  {atividades.map((a) => (
                    <tr
                      key={a.id}
                      className="border-t border-slate-100 align-top dark:border-slate-700"
                    >
                      <td className="pr-3 py-1 font-medium">{a.planta || "—"}</td>
                      <td className="pr-3 py-1">
                        {(() => {
                          const nome = equipes.find((e) =>
                            atividadePertenceEquipe(
                              a,
                              {
                                ...dia,
                                vinculo_revisado: vinculoRevisado,
                              },
                              e,
                            ),
                          )?.nome_equipe;
                          if (!nome) return "—";
                          const chave = equipeChaveFinal(
                            nome,
                            aliases.equipes,
                            aliases.integrantes,
                          );
                          return equipeRotuloFinal(
                            chave,
                            [{ texto: nome, qtd: 1 }],
                            aliases.equipes,
                            aliases.integrantes,
                          );
                        })()}
                      </td>
                      <td className="pr-3 py-1">
                        {a.id_recurso == null
                          ? "Sem vínculo"
                          : recursosMap.get(a.id_recurso) || a.id_recurso}
                      </td>
                      <td className="pr-3 py-1">{a.status}</td>
                      <td className="pr-3 py-1 whitespace-nowrap">
                        {a.inicio || "—"} ~ {a.fim || "—"}
                      </td>
                      <td className="py-1">{a.texto_breve || a.tipo_atividade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        }
      >
        <ProdutividadeMap
          atividades={atividades}
          plantaMap={plantaMap}
          equipes={equipes}
          vinculoRevisado={vinculoRevisado}
          recursosMap={recursosMap}
          aliasesEquipes={aliases.equipes}
          aliasesIntegrantes={aliases.integrantes}
          filtroEquipes={filtroEquipes}
          setFiltroEquipes={setFiltroEquipes}
          filtroStatus={filtroStatus}
          setFiltroStatus={setFiltroStatus}
          filtroTipo={filtroTipo}
          setFiltroTipo={setFiltroTipo}
        />
      </MapLoadError>

      {/* Tipo de Serviço Chart */}
      <TipoServicoChart
        atividades={atividades}
        equipes={equipes}
        vinculoRevisado={vinculoRevisado}
        aliasesEquipes={aliases.equipes}
        aliasesIntegrantes={aliases.integrantes}
        onFilterByTipo={setFiltroTipoAtivo}
        filtroTipoAtivo={filtroTipoAtivo}
      />

      {/* Equipes */}
      <Card className="shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">Distribuição por Equipe</CardTitle>
            <div className="flex items-center gap-2">
              <label className="text-[10px] text-slate-500">Meta OS:</label>
              <Input
                type="number"
                min={0}
                value={metaOS}
                disabled={!podeEditar}
                onChange={(e) => setMetaOS(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="h-6 w-14 text-[10px] text-center"
              />
            </div>
          </div>
          {filtroTipoAtivo && (
            <div className="flex items-center gap-2 text-[11px]">
              <span className="text-slate-500">
                Filtrando por: <strong className="text-[#0b3a73]">{filtroTipoAtivo}</strong>
              </span>
              <button
                onClick={() => setFiltroTipoAtivo(null)}
                className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] text-red-600 hover:bg-red-200"
              >
                ✕ Limpar
              </button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-2">
          {equipesAgrupadas.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhuma equipe configurada para este dia.</p>
          ) : (
            equipesAgrupadas.map((grupo) => {
              const equipesVisiveis = grupo.equipes.filter((equipe) => {
                if (!filtroTipoAtivo) return true;
                const norm = filtroTipoAtivo.toUpperCase().trim();
                return equipeTemTipo(equipe, atividades, norm, {
                  ...dia,
                  vinculo_revisado: vinculoRevisado,
                });
              });
              if (equipesVisiveis.length === 0) return null;
              return (
                <section key={grupo.chave} className="space-y-2 rounded-md border p-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-xs font-semibold">{grupo.rotulo}</span>
                    <span className="text-[10px] text-slate-500">
                      {equipesVisiveis.length} cadastro(s) de equipe
                    </span>
                  </div>
                  {equipesVisiveis.map((equipe, indice) => (
                    <EquipeSection
                      key={equipe.id}
                      equipe={equipe}
                      atividades={atividades}
                      vinculoRevisado={vinculoRevisado}
                      equipeIdx={indice}
                      justificativas={justificativas}
                      onSalvar={handleSalvarJust}
                      editable={podeEditar}
                      recursosMap={recursosMap}
                      metaOS={metaOS}
                      filtroTipoAtivo={filtroTipoAtivo}
                      capMap={capMap}
                    />
                  ))}
                </section>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────

function ProdutividadePage() {
  const location = useLocation();
  const { user, profile } = useAuth();
  const abrirDashboardDoHub = new URLSearchParams(location.searchStr).get("aba") === "dashboard";
  const { selecionada: baixadaSel } = useBaixada();
  const [dias, setDias] = useState<FieldDia[]>([]);
  const [recursos, setRecursos] = useState<FieldRecurso[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [mesOpen, setMesOpen] = useState(false);
  const [selectedDia, setSelectedDia] = useState<FieldDia | null>(null);
  const [tab, setTab] = useState<"dias" | "dashboard">(() =>
    new URLSearchParams(location.searchStr).get("aba") === "dashboard" ? "dashboard" : "dias",
  );
  const [dashboardActions, setDashboardActions] = useState<DashboardActions | null>(null);
  const [gerenciarOpen, setGerenciarOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [recursosToSave, setRecursosToSave] = useState<Record<string, string>>({});
  const [baixadasToSave, setBaixadasToSave] = useState<Record<string, Baixada>>({});
  const [novoIdBaixada, setNovoIdBaixada] = useState<Baixada>(BAIXADA_PADRAO);
  const [buscaRecursos, setBuscaRecursos] = useState("");
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [podeGerenciarLink, setPodeGerenciarLink] = useState(false);
  const [podeEditarProdutividade, setPodeEditarProdutividade] = useState(false);
  const [confirmarExcluirLink, setConfirmarExcluirLink] = useState(false);
  const gerenciarWasOpen = useRef(false);

  useEffect(() => {
    if (gerenciarOpen && !gerenciarWasOpen.current) {
      setNovoIdBaixada(baixadaSelecionadaEhRegistro(baixadaSel) ? baixadaSel : BAIXADA_PADRAO);
    }
    gerenciarWasOpen.current = gerenciarOpen;
  }, [gerenciarOpen, baixadaSel]);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase
          .from("field_config")
          .select("link_publico_token")
          .eq("id", 1)
          .single();
        setLinkToken(data?.link_publico_token ?? null);
      } catch {
        setLinkToken(null);
      }
    })();
  }, []);

  useEffect(() => {
    if (!profile?.cargo_id) {
      setPodeGerenciarLink(false);
      setPodeEditarProdutividade(false);
      return;
    }
    let ativo = true;
    (async () => {
      const perms = await getPermissoesCargo(profile.cargo_id, user?.id);
      if (ativo) {
        setPodeGerenciarLink(podeGerenciarLinkProdutividade(perms));
        setPodeEditarProdutividade(temPermissao(perms, "produtividade", "editar"));
      }
    })().catch((error: unknown) => {
      console.error("Falha ao carregar permissões da Produtividade:", error);
      if (ativo) {
        setPodeGerenciarLink(false);
        setPodeEditarProdutividade(false);
      }
    });
    return () => {
      ativo = false;
    };
  }, [profile?.cargo_id, user?.id]);

  const gerarLinkPublico = async () => {
    if (!podeGerenciarLink) return;
    const token = crypto.randomUUID();
    const url = urlLinkPublicoProdutividade(token, window.location.origin);
    try {
      await supabase
        .from("field_config")
        .upsert({ id: 1, link_publico_token: token }, { onConflict: "id" });
      setLinkToken(token);
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      toast.success("Link público copiado!", {
        description: "Qualquer pessoa com o link pode ver o Dashboard sem login.",
        action: { label: "Abrir", onClick: () => window.open(url, "_blank") },
      });
    } catch (err) {
      console.error("Erro ao gerar link público:", err);
      toast.error(
        "Não foi possível gerar o link." + (err instanceof Error ? ` (${err.message})` : ""),
      );
    }
  };

  const revogarLinkPublico = async () => {
    if (!podeGerenciarLink) return;
    try {
      await supabase.from("field_config").update({ link_publico_token: null }).eq("id", 1);
      setLinkToken(null);
      toast.success("Link público revogado.");
    } catch (err) {
      console.error("Erro ao revogar link público:", err);
      toast.error("Não foi possível revogar o link.");
    }
  };

  const botoesLink = resolverBotoesLinkProdutividade(podeGerenciarLink, linkToken);

  const loadDias = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from("field_dias")
      .select("id,data,baixada,criado_em,observacao_geral,vinculo_revisado")
      .order("data", { ascending: false })
      .order("baixada", { ascending: true });
    q = applyBaixadaFilter(q, baixadaSel);
    const [diasRes, recRes] = await Promise.all([
      q,
      supabase.from("field_recursos").select("*").order("id_recurso"),
    ]);
    if (diasRes.error) console.warn("Falha ao carregar field_dias:", diasRes.error.message);
    if (recRes.error)
      console.warn(
        "Falha ao carregar field_recursos (nomes de técnicos virarão IDs):",
        recRes.error.message,
      );
    if (diasRes.data) setDias(diasRes.data as FieldDia[]);
    else setDias([]);
    if (recRes.data) setRecursos(recRes.data as FieldRecurso[]);
    setLoading(false);
  }, [baixadaSel]);

  useEffect(() => {
    loadDias();
  }, [loadDias]);

  // Se o dia selecionado não pertence mais ao filtro atual, volta para a lista.
  useEffect(() => {
    if (!selectedDia) return;
    if (baixadaSel !== "todas" && selectedDia.baixada !== baixadaSel) {
      setSelectedDia(null);
    }
  }, [baixadaSel, selectedDia]);

  // Duplicidade é por (data, baixada) — a mesma data pode existir nas duas baixadas.
  const existeDiaNaBaixada = useCallback(
    (data: string, baixada: Baixada, ignorarId?: number) =>
      dias.some((d) => d.data === data && d.baixada === baixada && d.id !== ignorarId),
    [dias],
  );

  const recursosMap = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of recursos) m.set(Number(r.id_recurso), r.nome);
    return m;
  }, [recursos]);

  const recursosVisiveis = useMemo(() => {
    const termo = buscaRecursos.trim().toLocaleLowerCase("pt-BR");
    return recursos.filter((recurso) => {
      const id = String(recurso.id_recurso);
      const nome = recursosToSave[id] ?? recurso.nome;
      const baixadaPendente = baixadasToSave[id] ?? recurso.baixada;
      const alterado =
        (recursosToSave[id] !== undefined && recursosToSave[id].trim() !== recurso.nome) ||
        baixadaPendente !== recurso.baixada;
      const correspondeBaixada =
        baixadaSel === "todas" ||
        recurso.baixada === baixadaSel ||
        (alterado && baixadaPendente === baixadaSel);
      const correspondeBusca =
        !termo || id.includes(termo) || nome.toLocaleLowerCase("pt-BR").includes(termo);
      return correspondeBaixada && correspondeBusca;
    });
  }, [recursos, recursosToSave, baixadasToSave, baixadaSel, buscaRecursos]);

  const alteracoesPendentes = useMemo(() => {
    const alteracoesTecnicos = recursos.filter((recurso) => {
      const id = String(recurso.id_recurso);
      const nomeAlterado =
        recursosToSave[id] !== undefined && recursosToSave[id].trim() !== recurso.nome;
      const baixadaAlterada = (baixadasToSave[id] ?? recurso.baixada) !== recurso.baixada;
      return nomeAlterado || baixadaAlterada;
    }).length;
    const novoTecnicoPreenchido = Boolean(
      recursosToSave["novo_id"]?.trim() || recursosToSave["novo_nome"]?.trim(),
    );
    return alteracoesTecnicos + Number(novoTecnicoPreenchido);
  }, [recursos, recursosToSave, baixadasToSave]);

  const [editingDia, setEditingDia] = useState<FieldDia | null>(null);
  const [novaData, setNovaData] = useState<string>("");
  const [deletingDia, setDeletingDia] = useState<FieldDia | null>(null);
  const [deletingRecurso, setDeletingRecurso] = useState<FieldRecurso | null>(null);

  const openEditDia = (d: FieldDia) => {
    setNovaData(d.data);
    setEditingDia(d);
  };

  const handleSalvarData = async () => {
    if (!podeEditarProdutividade) return;
    if (!editingDia || !novaData) return;
    if (novaData === editingDia.data) {
      setEditingDia(null);
      return;
    }
    // Valida duplicidade dentro da baixada do próprio registro.
    if (existeDiaNaBaixada(novaData, editingDia.baixada, editingDia.id)) {
      toast.error(
        `Já existe um dia cadastrado com essa data na ${baixadaLabel(editingDia.baixada)}.`,
      );
      return;
    }
    const { data: conflito } = await supabase
      .from("field_dias")
      .select("id")
      .eq("data", novaData)
      .eq("baixada", editingDia.baixada)
      .neq("id", editingDia.id)
      .maybeSingle();
    if (conflito) {
      toast.error(
        `Já existe um dia cadastrado com essa data na ${baixadaLabel(editingDia.baixada)}.`,
      );
      return;
    }
    try {
      const { error } = await supabase
        .from("field_dias")
        .update({ data: novaData })
        .eq("id", editingDia.id);
      if (error) {
        if (error.code === "23505" || (error.message || "").includes("duplicate")) {
          toast.error(
            `Já existe um dia cadastrado com essa data na ${baixadaLabel(editingDia.baixada)}.`,
          );
          return;
        }
        throw new Error(error.message);
      }
      toast.success("Data atualizada!");
      setEditingDia(null);
      invalidarCacheProdutividade();
      await loadDias();
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleExcluirDia = async () => {
    if (!podeEditarProdutividade) return;
    if (!deletingDia) return;
    try {
      const { error } = await supabase.from("field_dias").delete().eq("id", deletingDia.id);
      if (error) throw new Error(error.message);
      toast.success("Dia excluído com sucesso!");
      setDeletingDia(null);
      if (selectedDia?.id === deletingDia.id) setSelectedDia(null);
      invalidarCacheProdutividade();
      await loadDias();
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleExcluirRecurso = async () => {
    if (!podeEditarProdutividade) return;
    if (!deletingRecurso) return;
    const id = String(deletingRecurso.id_recurso);
    try {
      const { error } = await supabase
        .from("field_recursos")
        .delete()
        .eq("id_recurso", deletingRecurso.id_recurso);
      if (error) throw new Error(error.message);

      setRecursosToSave((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setBaixadasToSave((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setDeletingRecurso(null);
      invalidarCacheProdutividade();
      await loadDias();
      toast.success(`Técnico ${id} excluído.`);
    } catch (err) {
      console.error("Erro ao excluir técnico:", err);
      toast.error(
        "Não foi possível excluir o técnico." + (err instanceof Error ? ` (${err.message})` : ""),
      );
    }
  };

  const handleSalvarRecursos = async () => {
    if (!podeEditarProdutividade) return;
    const recursosPorId = new Map(recursos.map((r) => [r.id_recurso, r]));
    const alteracoes = recursos.filter((r) => {
      const nome = recursosToSave[String(r.id_recurso)];
      const baixada = baixadasToSave[String(r.id_recurso)] ?? r.baixada;
      return (nome !== undefined && nome.trim() !== r.nome) || baixada !== r.baixada;
    });

    const novoIdTexto = (recursosToSave["novo_id"] ?? "").trim();
    const novoNome = (recursosToSave["novo_nome"] ?? "").trim();
    if (Boolean(novoIdTexto) !== Boolean(novoNome)) {
      toast.error("Preencha o ID e o nome do novo técnico.");
      return;
    }

    let novoRecurso: { id_recurso: number; nome: string; baixada: Baixada } | null = null;
    if (novoIdTexto && novoNome) {
      const novoId = Number(novoIdTexto);
      if (!Number.isSafeInteger(novoId) || novoId <= 0) {
        toast.error("O ID do técnico deve ser um número inteiro positivo.");
        return;
      }
      if (recursosPorId.has(novoId)) {
        toast.error("Esse ID já está cadastrado. Edite o técnico na lista existente.");
        return;
      }
      novoRecurso = { id_recurso: novoId, nome: novoNome, baixada: novoIdBaixada };
    }

    if (alteracoes.length === 0 && !novoRecurso) return;
    try {
      for (const recurso of alteracoes) {
        const { error } = await supabase
          .from("field_recursos")
          .update({
            nome: recursosToSave[String(recurso.id_recurso)]?.trim() || recurso.nome,
            baixada: baixadasToSave[String(recurso.id_recurso)] ?? recurso.baixada,
          })
          .eq("id_recurso", recurso.id_recurso);
        if (error) throw new Error(error.message);
      }
      if (novoRecurso) {
        const { error } = await supabase.from("field_recursos").insert(novoRecurso);
        if (error) throw new Error(error.message);
      }
      setRecursosToSave({});
      setBaixadasToSave({});
      setGerenciarOpen(false);
      invalidarCacheProdutividade();
      await loadDias();
      toast.success("IDs atualizados.");
    } catch (err) {
      console.error("Erro ao salvar IDs de recurso:", err);
      toast.error(
        "Não foi possível salvar os IDs." + (err instanceof Error ? ` (${err.message})` : ""),
      );
    }
  };

  if (selectedDia) {
    return (
      <>
        <div className="min-h-screen bg-slate-50 dark:bg-slate-900 p-3 md:p-6">
          <DayDetail
            dia={selectedDia}
            onBack={() => setSelectedDia(null)}
            recursosMap={recursosMap}
            onExcluir={() => setDeletingDia(selectedDia)}
            onSaved={(vinculoRevisado) => {
              setSelectedDia((atual) =>
                atual ? { ...atual, vinculo_revisado: vinculoRevisado } : atual,
              );
              invalidarCacheProdutividade();
              void loadDias();
            }}
            podeEditar={podeEditarProdutividade}
          />
        </div>

        {/* Confirmar exclusão (na view do dia) */}
        <AlertDialog
          open={podeEditarProdutividade && !!deletingDia}
          onOpenChange={(v) => !v && setDeletingDia(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir dia?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação excluirá todas as atividades, equipes e justificativas deste dia. Esta
                ação não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red-600 text-white hover:bg-red-700"
                onClick={handleExcluirDia}
              >
                <Trash2 className="mr-1 h-4 w-4" /> Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 p-3 md:p-6">
      {/* Header */}
      <div className="mb-4 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-[#002d74] via-[#003087] to-[#00AEEF] p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.6)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-14 shrink-0 items-center justify-center rounded-2xl">
              <img
                src={logoHeader}
                alt="Águas do Rio"
                className="h-14 w-auto object-contain"
                loading="eager"
              />
            </div>
            <div className="min-w-0 text-white">
              <p className="truncate text-lg font-semibold">Águas do Rio</p>
              <p className="truncate text-sm text-cyan-50/90">Produtividade de Campo</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SeletorBaixada habilitado variant="header" />
            {botoesLink.modo === "gerenciar" ? (
              <>
                <Button
                  variant="outline"
                  disabled={!botoesLink.podeExcluir}
                  onClick={() => setConfirmarExcluirLink(true)}
                  className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                  title={
                    botoesLink.podeExcluir ? "Excluir o link público atual" : "Nenhum link ativo"
                  }
                >
                  <Link2Off className="mr-1 h-4 w-4" /> Excluir link
                </Button>
                <Button
                  variant="outline"
                  disabled={!botoesLink.podeCriar}
                  onClick={gerarLinkPublico}
                  className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                  title={
                    botoesLink.podeCriar ? "Criar um novo link público" : "Já existe um link ativo"
                  }
                >
                  <Share2 className="mr-1 h-4 w-4" /> Criar Link
                </Button>
              </>
            ) : botoesLink.podeAcessar && linkToken ? (
              <Button
                asChild
                variant="outline"
                className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                title="Abrir o link público em nova aba"
              >
                <a
                  href={caminhoLinkPublicoProdutividade(linkToken)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Link2 className="mr-1 h-4 w-4" /> Acessar link
                </a>
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled
                className="border-white/30 bg-white/10 text-white hover:bg-white/20"
                title="Nenhum link disponível"
              >
                <Link2 className="mr-1 h-4 w-4" /> Nenhum link disponível
              </Button>
            )}
            <NavVoltarHome />
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "dias" | "dashboard")}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="dias">
              <CalendarDays className="mr-1 h-3.5 w-3.5" /> Dias
            </TabsTrigger>
            <TabsTrigger value="dashboard">
              <BarChart3 className="mr-1 h-3.5 w-3.5" /> Dashboard
            </TabsTrigger>
          </TabsList>
          {tab === "dias" ? (
            <div className="flex flex-wrap items-center gap-2">
              {podeEditarProdutividade && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setGerenciarOpen(true)}
                    className="border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200"
                  >
                    <Users className="mr-1 h-4 w-4" /> Gerenciar IDs
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setConfigOpen(true)}
                    className="border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200"
                  >
                    <Settings className="mr-1 h-4 w-4" /> Configurações
                  </Button>
                  <Button
                    onClick={() => setUploadOpen(true)}
                    className="bg-[#0b3a73] hover:bg-[#002d74]"
                  >
                    <Upload className="mr-1 h-4 w-4" /> Adicionar Dia
                  </Button>
                  <Button variant="outline" onClick={() => setMesOpen(true)}>
                    <Plus className="mr-1 h-4 w-4" /> Adicionar Mês
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                disabled={!dashboardActions || dashboardActions.loading}
                onClick={() => dashboardActions?.atualizar()}
              >
                {dashboardActions?.loading ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1 h-3.5 w-3.5" />
                )}
                Atualizar
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                disabled={
                  !dashboardActions || dashboardActions.loading || dashboardActions.exportando
                }
                onClick={() => dashboardActions?.exportar()}
              >
                {dashboardActions?.exportando ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="mr-1 h-3.5 w-3.5" />
                )}
                Exportar O.S. executadas
              </Button>
            </div>
          )}
        </div>

        <TabsContent value="dias">
          {loading ? (
            <div className="flex min-h-[300px] items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#1f7ad6]" />
            </div>
          ) : dias.length === 0 ? (
            <Card className="shadow-sm">
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <CalendarDays className="mb-3 h-12 w-12 text-slate-300" />
                <p className="text-sm text-slate-500">
                  {baixadaSel === 1
                    ? "Nenhum dia importado para a Baixada 1."
                    : baixadaSel === "todas"
                      ? "Nenhum dia importado para as baixadas."
                      : "Nenhum dia importado ainda."}
                </p>
                {podeEditarProdutividade && (
                  <Button
                    onClick={() => setUploadOpen(true)}
                    className="mt-4 bg-[#0b3a73] hover:bg-[#002d74]"
                  >
                    <Upload className="mr-1 h-4 w-4" /> Importar primeiro dia
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dias.map((d) => {
                const dateObj = new Date(d.data + "T12:00:00");
                const label = dateObj.toLocaleDateString("pt-BR", {
                  weekday: "long",
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                });
                return (
                  <Card
                    key={d.id}
                    className="cursor-pointer shadow-sm transition hover:shadow-md hover:border-[#1f7ad6]"
                    onClick={() => setSelectedDia(d)}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <div className="text-sm font-bold capitalize">{label}</div>
                            {baixadaSel === "todas" && (
                              <Badge
                                variant="outline"
                                className={
                                  d.baixada === 1
                                    ? "border-amber-300 bg-amber-50 text-[10px] font-semibold text-amber-700"
                                    : "border-cyan-300 bg-cyan-50 text-[10px] font-semibold text-cyan-700"
                                }
                              >
                                {baixadaShortLabel(d.baixada)}
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {d.observacao_geral || "Sem observação"}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {podeEditarProdutividade && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-slate-500 hover:text-[#0b3a73]"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditDia(d);
                                }}
                                title="Editar data"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeletingDia(d);
                                }}
                                title="Excluir dia"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="dashboard">
          <DashboardComparacao
            onActionsChange={setDashboardActions}
            periodoInicial={abrirDashboardDoHub ? "mes" : undefined}
            baixada={baixadaSel}
          />
        </TabsContent>
      </Tabs>

      <UploadModal
        open={uploadOpen && podeEditarProdutividade}
        onClose={() => setUploadOpen(false)}
        onSaved={() => {
          invalidarCacheProdutividade();
          void loadDias();
        }}
        diasExistentes={dias}
        baixadaSelecionada={baixadaSel}
      />

      <ProdutividadeAdicionarMes
        open={mesOpen && podeEditarProdutividade}
        onOpenChange={setMesOpen}
        onSaved={() => invalidarCacheProdutividade()}
      />

      <ConfiguracoesDialog
        open={configOpen && podeEditarProdutividade}
        onOpenChange={setConfigOpen}
        recursos={recursos}
        datasExistentes={dias.map((d) => d.data)}
        baixada={baixadaSel}
      />

      <Dialog
        open={gerenciarOpen && podeEditarProdutividade}
        onOpenChange={(v) => {
          if (!v) {
            setRecursosToSave({});
            setBaixadasToSave({});
            setGerenciarOpen(false);
          }
        }}
      >
        <DialogContent className="flex max-h-[85vh] w-[calc(100vw-2rem)] max-w-[560px] flex-col gap-0 overflow-hidden">
          <DialogHeader>
            <div className="flex items-center justify-between gap-3">
              <DialogTitle>Gerenciar IDs de Recurso</DialogTitle>
              <span className="whitespace-nowrap text-xs text-slate-500">
                {recursosVisiveis.length} {recursosVisiveis.length === 1 ? "técnico" : "técnicos"}
              </span>
            </div>
            <DialogDescription>
              Cada ID identifica um técnico de uma única baixada. O nome aparece nas importações e
              nos detalhes do dia.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 flex flex-nowrap items-center gap-2">
            <Input
              value={buscaRecursos}
              onChange={(e) => setBuscaRecursos(e.target.value)}
              className="h-9 min-w-0 flex-1"
              placeholder="Buscar por nome ou ID"
              aria-label="Buscar técnico por nome ou ID"
            />
            <SeletorBaixada
              variant="claro"
              className="w-40 shrink-0 [&>div]:w-full [&>div>select]:w-full"
            />
          </div>

          <div className="mt-4 grid grid-cols-[64px_minmax(0,1fr)_112px_32px] items-center gap-2 border-b border-slate-200 px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-700">
            <span>ID</span>
            <span>Nome</span>
            <span className="text-center">Baixada</span>
            <span aria-hidden="true" />
          </div>

          <div className="mt-1 min-h-0 flex-1 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-700">
            {recursosVisiveis.length === 0 && (
              <p className="px-3 py-6 text-center text-xs text-slate-400">
                Nenhum técnico encontrado.
              </p>
            )}
            {recursosVisiveis.map((r) => {
              const id = String(r.id_recurso);
              const nomePendente = recursosToSave[id] ?? r.nome;
              const baixadaPendente = baixadasToSave[id] ?? r.baixada;
              const alterado =
                (recursosToSave[id] !== undefined && nomePendente.trim() !== r.nome) ||
                baixadaPendente !== r.baixada;
              return (
                <div
                  key={r.id_recurso}
                  className={`grid grid-cols-[64px_minmax(0,1fr)_112px_32px] items-center gap-2 border-b border-slate-100 px-2 py-2 last:border-b-0 dark:border-slate-800 ${
                    alterado ? "bg-amber-50 dark:bg-amber-950/30" : ""
                  }`}
                >
                  <span className="truncate font-mono text-xs text-slate-500">{r.id_recurso}</span>
                  <Input
                    value={nomePendente}
                    onChange={(e) =>
                      setRecursosToSave((prev) => ({
                        ...prev,
                        [id]: e.target.value,
                      }))
                    }
                    className="h-8 min-w-0 text-xs"
                    placeholder="Nome do técnico"
                    aria-label={`Nome do técnico ${r.id_recurso}`}
                  />
                  <div
                    className="inline-flex justify-self-center rounded-md border border-slate-200 p-0.5 dark:border-slate-700"
                    role="group"
                    aria-label={`Baixada do técnico ${r.id_recurso}`}
                  >
                    {([1, 2] as Baixada[]).map((b) => (
                      <button
                        key={b}
                        type="button"
                        aria-pressed={baixadaPendente === b}
                        onClick={() =>
                          setBaixadasToSave((prev) => {
                            if (b === r.baixada) {
                              const next = { ...prev };
                              delete next[id];
                              return next;
                            }
                            return { ...prev, [id]: b };
                          })
                        }
                        className={`min-w-10 rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                          baixadaPendente === b
                            ? "bg-[#0b3a73] text-white"
                            : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        }`}
                      >
                        B{b}
                      </button>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40"
                    aria-label={`Excluir técnico ${r.id_recurso}`}
                    title="Excluir técnico"
                    onClick={() => setDeletingRecurso(r)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}

            <section className="space-y-2 border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/70">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Plus className="h-3.5 w-3.5" /> Adicionar técnico
              </h3>
              <div className="grid grid-cols-[64px_minmax(0,1fr)_112px] items-center gap-2">
                <Input
                  value={recursosToSave["novo_id"] ?? ""}
                  onChange={(e) =>
                    setRecursosToSave((prev) => ({ ...prev, novo_id: e.target.value }))
                  }
                  className="h-8 min-w-0 text-xs"
                  placeholder="ID"
                  aria-label="ID do novo técnico"
                />
                <Input
                  value={recursosToSave["novo_nome"] ?? ""}
                  onChange={(e) =>
                    setRecursosToSave((prev) => ({ ...prev, novo_nome: e.target.value }))
                  }
                  className="h-8 min-w-0 text-xs"
                  placeholder="Nome"
                  aria-label="Nome do novo técnico"
                />
                <div
                  className="inline-flex justify-self-center rounded-md border border-slate-200 p-0.5 dark:border-slate-700"
                  role="group"
                  aria-label="Baixada do novo técnico"
                >
                  {([1, 2] as Baixada[]).map((b) => (
                    <button
                      key={b}
                      type="button"
                      aria-pressed={novoIdBaixada === b}
                      onClick={() => setNovoIdBaixada(b)}
                      className={`min-w-10 rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                        novoIdBaixada === b
                          ? "bg-[#0b3a73] text-white"
                          : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      }`}
                    >
                      B{b}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
          <DialogFooter className="mt-4 flex-row items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="mr-auto text-xs text-slate-500">{alteracoesPendentes} alterações</span>
            <Button
              variant="outline"
              onClick={() => {
                setRecursosToSave({});
                setBaixadasToSave({});
                setGerenciarOpen(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSalvarRecursos}
              disabled={alteracoesPendentes === 0}
              className="bg-[#0b3a73] hover:bg-[#002d74]"
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={podeEditarProdutividade && !!deletingRecurso}
        onOpenChange={(open) => !open && setDeletingRecurso(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir técnico?</AlertDialogTitle>
            <AlertDialogDescription>
              O cadastro do ID {deletingRecurso?.id_recurso} — {deletingRecurso?.nome} será
              removido. As atividades históricas serão mantidas, mas poderão exibir apenas o ID.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={handleExcluirRecurso}
            >
              <Trash2 className="mr-1 h-4 w-4" /> Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Editar data do dia */}
      <Dialog
        open={podeEditarProdutividade && !!editingDia}
        onOpenChange={(v) => !v && setEditingDia(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Editar dia</DialogTitle>
            <DialogDescription>
              Altere a data deste dia. As atividades e equipes vinculadas são mantidas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">Data</label>
            <Input type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingDia(null)}>
              Cancelar
            </Button>
            <Button onClick={handleSalvarData} className="bg-[#0b3a73] hover:bg-[#002d74]">
              <Save className="mr-1 h-4 w-4" /> Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmar exclusão */}
      <AlertDialog
        open={podeEditarProdutividade && !!deletingDia}
        onOpenChange={(v) => !v && setDeletingDia(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir dia?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação excluirá todas as atividades, equipes e justificativas deste dia. Esta ação
              não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={handleExcluirDia}
            >
              <Trash2 className="mr-1 h-4 w-4" /> Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmar exclusão do link público */}
      <AlertDialog open={confirmarExcluirLink} onOpenChange={setConfirmarExcluirLink}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir link público?</AlertDialogTitle>
            <AlertDialogDescription>
              O link compartilhável atual deixará de funcionar. Você poderá criar um novo link
              depois.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                setConfirmarExcluirLink(false);
                void revogarLinkPublico();
              }}
            >
              <Link2Off className="mr-1 h-4 w-4" /> Excluir link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
