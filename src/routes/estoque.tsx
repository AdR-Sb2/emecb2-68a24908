import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Package,
  ShoppingCart,
  Plus,
  Minus,
  AlertTriangle,
  TrendingUp,
  Search,
  X,
  Download,
  Loader2,
  Upload,
  Filter,
  Star,
  Clock,
  Building2,
  ArrowUpDown,
  FileSpreadsheet,
  RefreshCw,
  Eye,
  Edit3,
  CheckCircle2,
  Truck,
  AlertCircle,
  Box,
  BarChart3,
  List,
  Settings,
  ArrowUp,
  ArrowDown,
  Tag,
  Wrench,
} from "lucide-react";
import { NavVoltarHome } from "@/components/nav-voltar-home";
import { SeletorBaixada } from "@/components/seletor-baixada";
import logoHeader from "@/assets/logo-branca.png";
const LazyEquipamentosTab = lazy(() => import("@/components/estoque/equipamentos-tab"));
const LazyEstoqueSapTab = lazy(() => import("@/components/estoque/estoque-sap-tab"));
import { supabase } from "@/lib/supabase";
import { DataRcCell } from "@/components/estoque/data-rc-cell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { diasEntre, hojeISO, formatarDataPura, validarDataRc } from "@/lib/datas-puras";
import { preservarDataRcImportada } from "@/lib/estoque-datas-rc";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Material,
  Movimentacao,
  Compra,
  Categoria,
  StatusCompra,
  TipoMovimentacao,
  OrigemMovimentacao,
  STATUS_COMPRA_CORES,
  getStatusEstoque,
  getStatusCor,
  getCategoriaNome,
  StatusEstoque,
} from "@/lib/estoque-types";
import {
  cargoTemPainel,
  clearPermissoesCache,
  getPermissoesCargo,
  temPermissao,
} from "@/lib/permissoes";
import type { PermissoesEstoque } from "@/lib/estoque-permissoes";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  LabelList,
  LineChart,
  Line,
  CartesianGrid,
  Legend,
} from "recharts";

export const Route = createFileRoute("/estoque")({
  head: () => ({
    meta: [
      { title: "Eletromecânica · Estoque e Compras" },
      {
        name: "description",
        content:
          "Almoxarifado EMEC Baixada 2: estoque SAP, compras e acompanhamento de requisições.",
      },
      { property: "og:title", content: "EMEC Baixada 2 · Estoque e Compras" },
      {
        property: "og:description",
        content: "Controle de materiais, compras e requisições da Eletromecânica Baixada 2.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EstoquePage,
});

const ROUTE_COLORS = ["#0b3a73", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6"];

const slugifyChave = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const toBoolean = (v: string | undefined) =>
  ["true", "sim", "s", "yes", "1", "x"].includes((v || "").toLowerCase());

function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const linhas = src.split("\n").filter((l) => l.trim() !== "");
  if (linhas.length === 0) return { headers: [], rows: [] };
  const parseLinha = (linha: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let emAspas = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (emAspas) {
        if (ch === '"') {
          if (linha[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            emAspas = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        emAspas = true;
      } else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = parseLinha(linhas[0]).map((h) => h.trim());
  const rows = linhas.slice(1).map((linha) => {
    const vals = parseLinha(linha);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (vals[i] ?? "").trim();
    });
    return obj;
  });
  return { headers, rows };
}

const normalizarLinha = (
  headers: string[],
  row: Record<string, string>,
  aliases: Record<string, string>,
): Record<string, string> => {
  const d: Record<string, string> = {};
  headers.forEach((h) => {
    const chave = aliases[slugifyChave(h)] ?? slugifyChave(h);
    if (!(chave in d)) d[chave] = row[h] ?? "";
  });
  return d;
};

const ALIASES_IMPORT_MATERIAIS: Record<string, string> = {
  cod_sap: "cod_sap",
  codigo_sap: "cod_sap",
  codigo_material: "cod_sap",
  codigo: "cod_sap",
  sap: "cod_sap",
  descricao: "descricao",
  descricao_material: "descricao",
  nome: "descricao",
  material: "descricao",
  unidade_medida: "unidade_medida",
  unidade: "unidade_medida",
  um: "unidade_medida",
  categoria: "categoria",
  categoria_id: "categoria_id",
  fabricante: "fabricante",
  marca: "fabricante",
  local_armazenagem: "local_armazenagem",
  local: "local_armazenagem",
  armazenagem: "local_armazenagem",
  estoque_minimo: "estoque_minimo",
  minimo: "estoque_minimo",
  estoque_min: "estoque_minimo",
  material_critico: "material_critico",
  critico: "material_critico",
  vinculo_elevatoria: "vinculo_elevatoria",
  elevatoria: "vinculo_elevatoria",
  vinculo: "vinculo_elevatoria",
  saldo_atual: "saldo_atual",
  saldo: "saldo_atual",
  custo_unitario: "custo_unitario",
  custo: "custo_unitario",
  ativo: "ativo",
};

const ALIASES_IMPORT_COMPRAS: Record<string, string> = {
  requisicao: "requisicao",
  requisicao_compra: "requisicao",
  numero_requisicao: "requisicao",
  nr_requisicao: "requisicao",
  item_rc: "item_rc",
  item: "item_rc",
  numero_item: "item_rc",
  nr_item: "item_rc",
  cod_sap: "cod_sap",
  codigo_sap: "cod_sap",
  codigo_material: "cod_sap",
  codigo: "cod_sap",
  sap: "cod_sap",
  descricao_material: "descricao_material",
  descricao_do_material: "descricao_material",
  descricao: "descricao_material",
  material: "descricao_material",
  qtde_rc: "qtde_rc",
  quantidade_rc: "qtde_rc",
  quantidade: "qtde_rc",
  qtd: "qtde_rc",
  qtde: "qtde_rc",
  comprador_cotacao: "comprador_cotacao",
  comprador: "comprador_cotacao",
  pedido: "pedido",
  numero_pedido: "pedido",
  nr_pedido: "pedido",
  fornecedor: "fornecedor",
  deposito_rc: "deposito_rc",
  deposito: "deposito_rc",
  armazem: "deposito_rc",
  status_geral: "status_geral",
  status: "status_geral",
  situacao: "status_geral",
  dt_criacao_rc: "dt_criacao_rc",
  data_criacao_rc: "dt_criacao_rc",
  data_criacao: "dt_criacao_rc",
  criacao_rc: "dt_criacao_rc",
  dt_aprovacao_rc: "dt_aprovacao_rc",
  data_aprovacao_rc: "dt_aprovacao_rc",
  aprovacao_rc: "dt_aprovacao_rc",
  dt_criacao_pedido: "dt_criacao_pedido",
  data_criacao_pedido: "dt_criacao_pedido",
  criacao_pedido: "dt_criacao_pedido",
  dt_remessa_pedido: "dt_remessa_pedido",
  data_remessa_pedido: "dt_remessa_pedido",
  remessa_pedido: "dt_remessa_pedido",
  previsao_entrega: "dt_remessa_pedido",
  data_confirmada: "data_confirmada",
  data_confirmacao: "data_confirmada",
  dt_prevista_entrega: "dt_prevista_entrega",
  data_prevista_entrega: "dt_prevista_entrega",
  emissao_nf: "emissao_nf",
  emissao_nota_fiscal: "emissao_nf",
  nota_fiscal: "emissao_nf",
  dt_pagamento: "dt_pagamento",
  data_pagamento: "dt_pagamento",
  pagamento: "dt_pagamento",
  chegou: "chegou",
  recebido: "chegou",
  data_chegou: "data_chegou",
  data_recebimento: "data_chegou",
  foi_retirado: "foi_retirado",
  retirado: "foi_retirado",
  data_retirado: "data_retirado",
  data_retirada: "data_retirado",
  cobrado_via_email: "cobrado_via_email",
  cobrado_email: "cobrado_via_email",
  cobranca_email: "cobrado_via_email",
  observacao: "observacao",
  obs: "observacao",
  rc_em_fila: "rc_em_fila",
  em_fila: "rc_em_fila",
  fila: "rc_em_fila",
  afeta_saldo: "afeta_saldo",
  afeta_estoque: "afeta_saldo",
};

function EstoquePage() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading } = useAuth();
  const [aba, setAba] = useState<
    "estoque" | "compras" | "registros" | "equipamentos" | "estoque_sap"
  >("estoque");
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [movimentacoes, setMovimentacoes] = useState<Movimentacao[]>([]);
  const [compras, setCompras] = useState<Compra[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState<string>("TODAS");
  const [filtroStatus, setFiltroStatus] = useState<StatusEstoque | "TODAS">("TODAS");
  const [filtroCritico, setFiltroCritico] = useState(false);
  const [filtroSaldoNegativo, setFiltroSaldoNegativo] = useState(false);
  const [filtroElevatoria, setFiltroElevatoria] = useState("");
  const [filtroKpi, setFiltroKpi] = useState("");
  const [metricaDestino, setMetricaDestino] = useState<"movimentacoes" | "quantidade">(
    "movimentacoes",
  );
  const [filtroCategoriaDestino, setFiltroCategoriaDestino] = useState<string>("TODAS");
  const [sortKey, setSortKey] = useState<string>("cod_sap");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [materialSelecionado, setMaterialSelecionado] = useState<Material | null>(null);
  const [dialogMov, setDialogMov] = useState<"entrada" | "saida" | "ajuste" | null>(null);
  const [dialogHistorico, setDialogHistorico] = useState(false);
  const [dialogCompra, setDialogCompra] = useState(false);
  const [dialogDataRetirada, setDialogDataRetirada] = useState<number | null>(null);
  const [dataRetiradaInput, setDataRetiradaInput] = useState("");
  const [dialogDataChegada, setDialogDataChegada] = useState<number | null>(null);
  const [dataChegadaInput, setDataChegadaInput] = useState("");
  const [criacaoChegadaInput, setCriacaoChegadaInput] = useState("");
  const [editarCriacaoChegada, setEditarCriacaoChegada] = useState(false);
  const [salvandoChegada, setSalvandoChegada] = useState(false);
  const [chegadaValorUnitario, setChegadaValorUnitario] = useState<string>("");
  const [chegadaQtdeRecebida, setChegadaQtdeRecebida] = useState<string>("");
  const [filtroStatusCompra, setFiltroStatusCompra] = useState<string>("TODOS");
  const [filtroCompradorCompra, setFiltroCompradorCompra] = useState<string>("TODOS");
  const [filtroChegou, setFiltroChegou] = useState<"TODOS" | "sim" | "nao">("TODOS");
  const [filtroRetirado, setFiltroRetirado] = useState<"TODOS" | "sim" | "nao">("TODOS");
  const [filtroFila, setFiltroFila] = useState<"TODOS" | "sim" | "nao">("TODOS");
  const [filtroBuscaCompra, setFiltroBuscaCompra] = useState("");
  const [filtroAguardandoRetirada, setFiltroAguardandoRetirada] = useState(false);
  const [editandoCompraId, setEditandoCompraId] = useState<number | null>(null);
  const [editandoCampo, setEditandoCampo] = useState<string | null>(null);
  const [editandoValorCompra, setEditandoValorCompra] = useState("");
  const [dialogImportar, setDialogImportar] = useState(false);
  const [dialogImportarCompras, setDialogImportarCompras] = useState(false);
  const [dialogRcEmFila, setDialogRcEmFila] = useState(false);
  const [dialogDetalheCompra, setDialogDetalheCompra] = useState<Compra | null>(null);
  const [showAddFila, setShowAddFila] = useState(false);
  const [filaDescricao, setFilaDescricao] = useState("");
  const [filaQtde, setFilaQtde] = useState(1);
  const [filaDeposito, setFilaDeposito] = useState("DP98");
  const [filaSolicitante, setFilaSolicitante] = useState("");
  const [filaPrevisao, setFilaPrevisao] = useState("");
  const [filaObs, setFilaObs] = useState("");
  const [filaCodSap, setFilaCodSap] = useState("");
  const [filaStatusConfirmId, setFilaStatusConfirmId] = useState<number | null>(null);
  const [filaRcNumero, setFilaRcNumero] = useState("");
  const [filaRcItem, setFilaRcItem] = useState("");
  const [filaSortKey, setFilaSortKey] = useState<"descricao" | "data" | "status">("data");
  const [filaSortDir, setFilaSortDir] = useState<"asc" | "desc">("desc");
  const [filaEditQtd, setFilaEditQtd] = useState<number | null>(null);
  const [dialogSaldoNegativo, setDialogSaldoNegativo] = useState(false);
  const [dialogSolicitarRc, setDialogSolicitarRc] = useState(false);
  const [solicitarRcMaterial, setSolicitarRcMaterial] = useState<Material | null>(null);
  const [solicitarRcQtd, setSolicitarRcQtd] = useState(1);
  const fileInputRefCompras = useRef<HTMLInputElement>(null);
  const [dialogCategorias, setDialogCategorias] = useState(false);
  const [dialogMaterial, setDialogMaterial] = useState(false);
  const [editandoMinimo, setEditandoMinimo] = useState<string | null>(null);
  const [editandoValor, setEditandoValor] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dialogRevisar, setDialogRevisar] = useState(false);
  const [revisarData, setRevisarData] = useState<
    {
      baseCode: string;
      itens: Material[];
      escolhido: string;
      novaDescricao: string;
      novoSaldo: number;
    }[]
  >([]);
  const [savingRevisar, setSavingRevisar] = useState<Record<string, boolean>>({});

  const [permissoes, setPermissoes] = useState<PermissoesEstoque>({
    acessarModulo: false,
    registrarEntrada: false,
    registrarSaida: false,
    registrarAjuste: false,
    solicitarCompra: false,
    gerenciarCompras: false,
    editarConfigMaterial: false,
    exportar: false,
    importar: false,
    cadastrarMaterial: false,
    gerenciarCategorias: false,
    gerenciarFila: false,
    sapVer: false,
    sapImportar: false,
    sapConfigurar: false,
  });
  const [permissoesLoading, setPermissoesLoading] = useState(true);
  const [acessoVerificado, setAcessoVerificado] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user || profile?.status !== "ativo") {
      navigate({ to: "/login", replace: true });
      return;
    }
    if (!profile?.cargo_id) {
      navigate({ to: "/", replace: true });
      return;
    }
    (async () => {
      const autorizado = await cargoTemPainel(profile.cargo_id, user?.id, "estoque");
      if (!autorizado) {
        navigate({ to: "/", replace: true });
        return;
      }
      setAcessoVerificado(true);
    })();
  }, [authLoading, user, profile, navigate]);

  useEffect(() => {
    if (!acessoVerificado || !profile?.cargo_id) return;
    setPermissoesLoading(true);
    (async () => {
      const perms = await getPermissoesCargo(profile.cargo_id, user?.id);
      setPermissoes({
        acessarModulo: perms.has("estoque"),
        registrarEntrada: temPermissao(perms, "estoque", "registrar_entrada"),
        registrarSaida: temPermissao(perms, "estoque", "registrar_saida"),
        registrarAjuste: temPermissao(perms, "estoque", "registrar_ajuste"),
        solicitarCompra: temPermissao(perms, "estoque", "solicitar_compra"),
        gerenciarCompras: temPermissao(perms, "estoque", "gerenciar_compras"),
        editarConfigMaterial: temPermissao(perms, "estoque", "editar_config_material"),
        exportar: temPermissao(perms, "estoque", "exportar"),
        importar: temPermissao(perms, "estoque", "importar"),
        cadastrarMaterial: temPermissao(perms, "estoque", "cadastrar_material"),
        gerenciarCategorias: temPermissao(perms, "estoque", "gerenciar_categorias"),
        gerenciarFila: temPermissao(perms, "estoque", "gerenciar_fila"),
        sapVer: temPermissao(perms, "estoque", "sap_ver"),
        sapImportar: temPermissao(perms, "estoque", "sap_importar"),
        sapConfigurar: temPermissao(perms, "estoque", "sap_configurar"),
      });
      setPermissoesLoading(false);
    })();
  }, [acessoVerificado, profile?.cargo_id]);

  useEffect(() => {
    if (!acessoVerificado) return;
    if (!permissoes.sapVer && aba === "estoque_sap") setAba("estoque");
    if (!permissoes.solicitarCompra && aba === "compras") {
      setAba("estoque");
    }
  }, [acessoVerificado, permissoes.sapVer, permissoes.solicitarCompra, aba]);

  // --- Carregar dados ---
  const carregarDados = async () => {
    setLoading(true);
    try {
      const [matRes, catRes, movRes, compRes] = await Promise.all([
        supabase.from("materiais").select("*, categorias(id, nome, ativo)").order("cod_sap"),
        supabase.from("categorias").select("*").order("nome"),
        supabase.from("movimentacoes").select("*").order("data", { ascending: false }).limit(5000),
        supabase.from("compras").select("*").order("dt_criacao_rc", { ascending: false }),
      ]);
      if (matRes.error) console.error("Erro ao carregar materiais:", matRes.error.message);
      if (catRes.error) console.error("Erro ao carregar categorias:", catRes.error.message);
      if (movRes.error) console.error("Erro ao carregar movimentações:", movRes.error.message);
      if (compRes.error) {
        console.error("Erro ao carregar compras:", compRes.error.message);
        toast.error("Erro ao carregar compras: " + compRes.error.message);
      }
      if (matRes.data) setMateriais(matRes.data as Material[]);
      if (catRes.data) setCategorias(catRes.data as Categoria[]);
      if (movRes.data) setMovimentacoes(movRes.data as Movimentacao[]);
      if (compRes.data) setCompras(compRes.data as Compra[]);
    } catch (err) {
      console.error("Erro ao carregar estoque", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!acessoVerificado) return;
    carregarDados();
  }, [acessoVerificado]);

  // --- Computed ---
  const materiaisComStatus = useMemo(
    () =>
      materiais.map((m) => ({
        ...m,
        _status: getStatusEstoque(m.saldo_atual, m.estoque_minimo),
      })),
    [materiais],
  );

  const materiaisComSaldoNegativo = useMemo(
    () => materiais.filter((m) => m.saldo_atual < 0),
    [materiais],
  );

  useEffect(() => {
    if (materiaisComSaldoNegativo.length > 0 && !loading && acessoVerificado) {
      setDialogSaldoNegativo(true);
    }
  }, [materiaisComSaldoNegativo, acessoVerificado, loading]);

  const materiaisFiltrados = useMemo(() => {
    let list = materiaisComStatus;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (m) => m.cod_sap.toLowerCase().includes(q) || m.descricao.toLowerCase().includes(q),
      );
    }
    if (filtroCategoria !== "TODAS")
      list = list.filter((m) => String(m.categoria_id) === filtroCategoria);
    if (filtroStatus !== "TODAS") list = list.filter((m) => m._status === filtroStatus);
    if (filtroCritico) list = list.filter((m) => m.material_critico);
    if (filtroSaldoNegativo) list = list.filter((m) => m.saldo_atual < 0);
    if (filtroElevatoria) list = list.filter((m) => m.vinculo_elevatoria === filtroElevatoria);
    if (filtroKpi === "sem_estoque") list = list.filter((m) => m._status === "sem_estoque");
    if (filtroKpi === "baixo") list = list.filter((m) => m._status === "baixo");
    if (filtroKpi === "atencao") list = list.filter((m) => m._status === "atencao");
    if (filtroKpi === "critico_marcado") list = list.filter((m) => m.material_critico);
    if (filtroKpi === "parados") {
      const tresMesesAtras = new Date();
      tresMesesAtras.setMonth(tresMesesAtras.getMonth() - 3);
      list = list.filter((m) => {
        const movs = movimentacoes.filter((mv) => mv.cod_sap === m.cod_sap);
        return movs.length === 0 || new Date(movs[0].data) < tresMesesAtras;
      });
    }
    list.sort((a, b) => {
      const av = a[sortKey as keyof typeof a] ?? "";
      const bv = b[sortKey as keyof typeof b] ?? "";
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [
    materiaisComStatus,
    search,
    filtroCategoria,
    filtroStatus,
    filtroCritico,
    filtroSaldoNegativo,
    filtroElevatoria,
    filtroKpi,
    sortKey,
    sortDir,
    movimentacoes,
  ]);

  const kpis = useMemo(() => {
    const semEstoque = materiaisComStatus.filter((m) => m._status === "sem_estoque");
    const baixo = materiaisComStatus.filter((m) => m._status === "baixo");
    const atencao = materiaisComStatus.filter((m) => m._status === "atencao");
    const total = materiais.length;
    const valorTotal = materiais.reduce((s, m) => s + m.saldo_atual * m.custo_unitario, 0);
    const tresMesesAtras = new Date();
    tresMesesAtras.setMonth(tresMesesAtras.getMonth() - 3);
    const parados = materiais.filter((m) => {
      const movs = movimentacoes.filter((mv) => mv.cod_sap === m.cod_sap);
      return movs.length === 0 || new Date(movs[0].data) < tresMesesAtras;
    });
    return { semEstoque, baixo, atencao, total, valorTotal, parados };
  }, [materiaisComStatus, materiais, movimentacoes]);

  const truncar = (s: string, max: number) => (s.length > max ? s.slice(0, max) + "…" : s);

  const topConsumidos = useMemo(() => {
    const consumo = new Map<string, number>();
    const now = new Date();
    const mesPassado = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    movimentacoes
      .filter((m) => m.tipo === "SAIDA" && m.data && new Date(m.data) >= mesPassado)
      .forEach((m) => {
        consumo.set(m.cod_sap, (consumo.get(m.cod_sap) || 0) + m.quantidade);
      });
    return Array.from(consumo.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cod_sap, qtd]) => {
        const mat = materiais.find((m) => m.cod_sap === cod_sap);
        return {
          cod_sap,
          descricao: truncar(mat?.descricao || cod_sap, 30),
          qtd,
          descricaoCompleta: mat?.descricao || cod_sap,
        };
      });
  }, [movimentacoes, materiais]);

  const topDestinos = useMemo(() => {
    const now = new Date();
    const mesPassado = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    let movs = movimentacoes.filter(
      (m) =>
        m.tipo === "SAIDA" &&
        m.destino &&
        m.destino.toUpperCase() !== "AJUSTE" &&
        m.data &&
        new Date(m.data) >= mesPassado,
    );
    if (filtroCategoriaDestino !== "TODAS") {
      const codsCategoria = new Set(
        materiais
          .filter((mat) => String(mat.categoria_id) === filtroCategoriaDestino)
          .map((mat) => mat.cod_sap),
      );
      movs = movs.filter((m) => codsCategoria.has(m.cod_sap));
    }
    if (metricaDestino === "movimentacoes") {
      const destinos = new Map<string, number>();
      movs.forEach((m) => {
        destinos.set(m.destino, (destinos.get(m.destino) || 0) + 1);
      });
      return Array.from(destinos.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([destino, qtd]) => ({
          destino: truncar(destino, 25),
          qtd,
          destinoCompleto: destino,
        }));
    } else {
      const grupos = new Map<string, { nome: string; unidade: string; qtd: number }>();
      movs.forEach((m) => {
        const mat = materiais.find((mat) => mat.cod_sap === m.cod_sap);
        const un = mat?.unidade_medida || "";
        const key = `${m.destino}||${un}`;
        const g = grupos.get(key);
        if (g) {
          g.qtd += m.quantidade;
        } else {
          grupos.set(key, { nome: m.destino, unidade: un, qtd: m.quantidade });
        }
      });
      return Array.from(grupos.entries())
        .sort((a, b) => b[1].qtd - a[1].qtd)
        .slice(0, 5)
        .map(([, v]) => ({
          destino: truncar(v.unidade ? `${v.nome} (${v.unidade})` : v.nome, 30),
          qtd: v.qtd,
          destinoCompleto: `${v.nome} (${v.unidade})`,
        }));
    }
  }, [movimentacoes, materiais, metricaDestino, filtroCategoriaDestino]);

  const ajustesMes = useMemo(() => {
    const now = new Date();
    const mesPassado = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    return movimentacoes.filter(
      (m) => m.tipo === "AJUSTE" && m.data && new Date(m.data) >= mesPassado,
    );
  }, [movimentacoes]);

  const ajustesPorMotivo = useMemo(() => {
    const motivos = new Map<string, number>();
    ajustesMes.forEach((m) => {
      const key = m.motivo_ajuste || "Sem motivo";
      motivos.set(key, (motivos.get(key) || 0) + 1);
    });
    return Array.from(motivos.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([motivo, qtd]) => ({ motivo: truncar(motivo, 40), qtd, motivoCompleto: motivo }));
  }, [ajustesMes]);

  // --- Compras computed ---
  const comprasComAtraso = useMemo(
    () =>
      compras.filter((c) => {
        if (c.foi_retirado) return false;
        if (!c.dt_remessa_pedido) return false;
        return new Date(c.dt_remessa_pedido) < new Date();
      }),
    [compras],
  );

  const itensCriticosSemPedido = useMemo(() => {
    const criticos = materiaisComStatus.filter(
      (m) => m._status === "sem_estoque" || m._status === "baixo",
    );
    const pedidosAbertos = new Set(compras.filter((c) => !c.foi_retirado).map((c) => c.cod_sap));
    return criticos.filter((m) => !pedidosAbertos.has(m.cod_sap));
  }, [materiaisComStatus, compras]);

  const comprasPorStatus = useMemo(() => {
    const map: Record<string, Compra[]> = {};
    compras.forEach((c) => {
      const s = c.status_geral || "Sem status";
      if (!map[s]) map[s] = [];
      map[s].push(c);
    });
    return map;
  }, [compras]);

  const compradoresCompra = useMemo(
    () => Array.from(new Set(compras.map((c) => c.comprador_cotacao).filter(Boolean))).sort(),
    [compras],
  );

  const comprasFiltradas = useMemo(() => {
    return compras.filter((c) => {
      const statusDisplay = c.status_geral || "Sem status";
      if (filtroStatusCompra !== "TODOS" && statusDisplay !== filtroStatusCompra) return false;
      if (filtroCompradorCompra !== "TODOS" && c.comprador_cotacao !== filtroCompradorCompra)
        return false;
      if (filtroChegou === "sim" && !c.chegou) return false;
      if (filtroChegou === "nao" && c.chegou) return false;
      if (filtroRetirado === "sim" && !c.foi_retirado) return false;
      if (filtroRetirado === "nao" && c.foi_retirado) return false;
      if (filtroFila === "sim" && !c.rc_em_fila) return false;
      if (filtroFila === "nao" && c.rc_em_fila) return false;
      if (filtroAguardandoRetirada && (!c.chegou || c.foi_retirado)) return false;
      if (filtroBuscaCompra) {
        const q = filtroBuscaCompra.toLowerCase();
        const match =
          (c.descricao_material?.toLowerCase() || "").includes(q) ||
          (c.cod_sap?.toLowerCase() || "").includes(q) ||
          (c.fornecedor?.toLowerCase() || "").includes(q) ||
          (c.pedido?.toLowerCase() || "").includes(q) ||
          (c.solicitante?.toLowerCase() || "").includes(q) ||
          (c.requisicao?.toString() || "").includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    compras,
    filtroStatusCompra,
    filtroCompradorCompra,
    filtroChegou,
    filtroRetirado,
    filtroFila,
    filtroAguardandoRetirada,
    filtroBuscaCompra,
  ]);

  const [exportandoCompras, setExportandoCompras] = useState(false);
  const exportarComprasXlsx = async () => {
    const linhas = comprasFiltradas;
    if (!linhas.length) {
      toast.warning("Nenhuma compra para exportar com os filtros atuais.");
      return;
    }
    setExportandoCompras(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Compras");
      const dt = (v: string | null | undefined) => {
        if (!v) return null;
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
        return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
      };
      const dias = diasEntre;
      const cols = [
        { header: "Requisição", key: "req", tipo: "txt" },
        { header: "Pedido", key: "ped", tipo: "txt" },
        { header: "Item", key: "item", tipo: "txt" },
        { header: "Cód. SAP", key: "sap", tipo: "txt" },
        { header: "Descrição", key: "desc", tipo: "txt" },
        { header: "Qtde", key: "qtd", tipo: "num" },
        { header: "Status Geral", key: "status", tipo: "txt" },
        { header: "Fornecedor", key: "forn", tipo: "txt" },
        { header: "Chegou?", key: "chegou", tipo: "txt" },
        { header: "Retirado?", key: "ret", tipo: "txt" },
        { header: "Data de Chegada", key: "dchegada", tipo: "data" },
        { header: "Vlr Unit.", key: "vu", tipo: "moeda" },
        { header: "Vlr Total", key: "vt", tipo: "moeda" },
        { header: "Data prevista", key: "dprev", tipo: "data" },
        { header: "Dias aberto", key: "daberto", tipo: "num" },
        { header: "Dias p/ retirar", key: "dretirar", tipo: "num" },
        { header: "Solicitante", key: "solic", tipo: "txt" },
        { header: "Data criação RC", key: "dcria", tipo: "data" },
      ];
      ws.columns = cols.map((c) => ({ header: c.header, key: c.key }));
      for (const c of linhas) {
        const ateHoje = c.chegou && c.data_chegou ? c.data_chegou : hojeISO();
        ws.addRow({
          req: c.requisicao != null ? String(c.requisicao) : "",
          ped: c.pedido ?? "",
          item: c.item_rc != null ? String(c.item_rc) : "",
          sap: c.cod_sap ?? "",
          desc: c.descricao_material ?? "",
          qtd: c.qtde_rc != null ? Number(c.qtde_rc) : null,
          status: c.status_geral || "Sem status",
          forn: c.fornecedor ?? "",
          chegou: c.chegou ? "Sim" : "Não",
          ret: c.foi_retirado ? "Sim" : "Não",
          dchegada: dt(c.data_chegou),
          vu: c.valor_unitario != null ? Number(c.valor_unitario) : null,
          vt: c.valor_total != null ? Number(c.valor_total) : null,
          dprev: dt(c.data_prevista),
          daberto: dias(c.dt_criacao_rc, ateHoje),
          dretirar: c.chegou && c.foi_retirado ? dias(c.data_chegou, c.data_retirado) : null,
          solic: c.solicitante ?? "",
          dcria: dt(c.dt_criacao_rc),
        });
      }
      cols.forEach((c, i) => {
        const col = ws.getColumn(i + 1);
        if (c.tipo === "txt") col.numFmt = "@";
        if (c.tipo === "data") col.numFmt = "dd/mm/yyyy";
        if (c.tipo === "moeda") col.numFmt = '"R$" #,##0.00';
        let w = c.header.length;
        col.eachCell({ includeEmpty: false }, (cell) => {
          const v = cell.value;
          const len = v instanceof Date ? 10 : String(v ?? "").length;
          if (len > w) w = len;
        });
        col.width = Math.min(Math.max(w + 2, 8), 50);
      });
      const head = ws.getRow(1);
      head.font = { bold: true, color: { argb: "FF1E293B" } };
      head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
      ws.eachRow((row) =>
        row.eachCell((cell) => {
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
        }),
      );
      ws.views = [{ state: "frozen", ySplit: 1 }];
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const hoje = new Date();
      const nome = `compras_${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`${linhas.length} compras exportadas.`);
    } catch (e) {
      console.error(e);
      toast.error("Não foi possível exportar as compras.");
    } finally {
      setExportandoCompras(false);
    }
  };

  const itensNaRc = (compra: Compra) =>
    compra.requisicao == null
      ? 1
      : compras.filter((c) => c.requisicao === compra.requisicao).length;

  const salvarDataRc = async (
    compra: Compra,
    data: string | null,
    aplicarRc: boolean,
  ): Promise<boolean> => {
    if (!permissoes.gerenciarCompras || !user) return false;
    const pertence = (c: Compra) =>
      aplicarRc && compra.requisicao != null
        ? c.requisicao === compra.requisicao
        : c.id === compra.id;
    const alvos = compras.filter(pertence);
    if (data) {
      for (const c of alvos) {
        const erro = validarDataRc(data, c.chegou ? c.data_chegou : null);
        if (erro) {
          toast.error(erro);
          return false;
        }
      }
    }
    const patch = {
      dt_criacao_rc: data,
      data_criacao_origem: data ? ("manual" as const) : null,
      data_criacao_editada_por: data ? user.id : null,
      data_criacao_editada_por_nome: data ? (profile?.nome_completo ?? null) : null,
      data_criacao_editada_em: data ? new Date().toISOString() : null,
    };
    const anteriores = new Map(alvos.map((c) => [c.id, c]));
    setCompras((prev) => prev.map((c) => (pertence(c) ? { ...c, ...patch } : c)));
    setDialogDetalheCompra((prev) => (prev && pertence(prev) ? { ...prev, ...patch } : prev));
    const query = supabase.from("compras").update(patch);
    const { error } = await (aplicarRc && compra.requisicao != null
      ? query.eq("requisicao", compra.requisicao)
      : query.eq("id", compra.id));
    if (error) {
      setCompras((prev) => prev.map((c) => anteriores.get(c.id) ?? c));
      setDialogDetalheCompra((prev) => (prev ? (anteriores.get(prev.id) ?? prev) : prev));
      toast.error(
        error.code === "PGRST204" || error.code === "42703"
          ? "Os campos de edição de data ainda precisam ser ativados na base de Compras."
          : "Não foi possível salvar a data da RC: " + error.message,
      );
      return false;
    }
    toast.success(data ? "Data da RC atualizada!" : "Data da RC removida!");
    return true;
  };

  const erroChegada = criacaoChegadaInput
    ? validarDataRc(criacaoChegadaInput, dataChegadaInput)
    : null;
  const tempoChegada = diasEntre(criacaoChegadaInput, dataChegadaInput);

  const handleToggleChegou = async (id: number, current: boolean) => {
    if (!current) {
      setDialogDataChegada(id);
      setDataChegadaInput(hojeISO());
      const compra = compras.find((c) => c.id === id);
      setCriacaoChegadaInput(compra?.dt_criacao_rc?.slice(0, 10) ?? "");
      setEditarCriacaoChegada(!compra?.dt_criacao_rc);
      setChegadaQtdeRecebida(String(compra?.qtde_rc || 1));
      setChegadaValorUnitario("");
      return;
    }
    const { error } = await supabase
      .from("compras")
      .update({ chegou: false, data_chegou: null, valor_unitario: null, valor_total: null })
      .eq("id", id);
    if (error) {
      toast.error("Erro: " + error.message);
      return;
    }
    setCompras((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, chegou: false, data_chegou: null, valor_unitario: null, valor_total: null }
          : c,
      ),
    );
  };

  const confirmarChegada = async () => {
    if (!dialogDataChegada || salvandoChegada || !permissoes.gerenciarCompras || !user) return;
    const compra = compras.find((c) => c.id === dialogDataChegada);
    if (!compra) return;
    if (erroChegada || !dataChegadaInput) {
      toast.error(erroChegada || "Informe a data de chegada.");
      return;
    }
    const qtdeRecebida = parseFloat(chegadaQtdeRecebida) || compra?.qtde_rc || 1;
    const valorUnitario = parseFloat(chegadaValorUnitario) || 0;
    const valorTotal = valorUnitario * qtdeRecebida;

    const alterouCriacao = (compra.dt_criacao_rc?.slice(0, 10) ?? "") !== criacaoChegadaInput;
    const patch: Partial<Compra> = {
      chegou: true,
      data_chegou: dataChegadaInput,
      valor_unitario: valorUnitario || null,
      valor_total: valorTotal || null,
      ...(alterouCriacao
        ? {
            dt_criacao_rc: criacaoChegadaInput || null,
            data_criacao_origem: criacaoChegadaInput ? ("manual" as const) : null,
            data_criacao_editada_por: criacaoChegadaInput ? user.id : null,
            data_criacao_editada_por_nome: criacaoChegadaInput
              ? (profile?.nome_completo ?? null)
              : null,
            data_criacao_editada_em: criacaoChegadaInput ? new Date().toISOString() : null,
          }
        : {}),
    };
    setSalvandoChegada(true);
    const { error } = await supabase.from("compras").update(patch).eq("id", dialogDataChegada);
    setSalvandoChegada(false);
    if (error) {
      toast.error("Erro: " + error.message);
      return;
    }
    toast.success("Chegada registrada!");
    setCompras((prev) =>
      prev.map((c) =>
        c.id === dialogDataChegada
          ? {
              ...c,
              ...patch,
            }
          : c,
      ),
    );
    setDialogDataChegada(null);
    setChegadaValorUnitario("");
    setChegadaQtdeRecebida("");
  };

  const handleToggleFoiRetirado = async (id: number, current: boolean, afeta_saldo: boolean) => {
    if (!current) {
      setDialogDataRetirada(id);
      setDataRetiradaInput(new Date().toISOString().split("T")[0]);
      return;
    }
    const { error } = await supabase
      .from("compras")
      .update({ foi_retirado: false, data_retirado: null })
      .eq("id", id);
    if (error) {
      toast.error("Erro: " + error.message);
      return;
    }
    setCompras((prev) =>
      prev.map((c) => (c.id === id ? { ...c, foi_retirado: false, data_retirado: null } : c)),
    );
  };

  const confirmarRetirada = async () => {
    if (!dialogDataRetirada) return;
    const { error } = await supabase
      .from("compras")
      .update({
        foi_retirado: true,
        data_retirado: dataRetiradaInput || null,
      })
      .eq("id", dialogDataRetirada);
    if (error) {
      toast.error("Erro: " + error.message);
      return;
    }
    const reg = compras.find((c) => c.id === dialogDataRetirada);
    if (reg?.afeta_saldo) {
      toast.success("Compra marcada como retirada! Entrada automática no estoque registrada.");
    } else {
      toast.success("Compra marcada como retirada (histórico, sem efeito no estoque).");
    }
    setCompras((prev) =>
      prev.map((c) =>
        c.id === dialogDataRetirada
          ? { ...c, foi_retirado: true, data_retirado: dataRetiradaInput || null }
          : c,
      ),
    );
    setDialogDataRetirada(null);
  };

  const elevatoriaOptions = useMemo(
    () => Array.from(new Set(materiais.map((m) => m.vinculo_elevatoria).filter(Boolean))).sort(),
    [materiais],
  );

  // --- Ações ---
  const handleNovaCompra = async (data: Partial<Compra>) => {
    const { error } = await supabase.from("compras").insert({
      ...data,
      criado_por: user?.email || "",
    });
    if (error) {
      toast.error("Erro ao criar pedido: " + error.message);
      return;
    }
    await carregarDados();
    toast.success("Pedido de compra criado!");
    setDialogCompra(false);
  };

  const STATUS_FILA_STAGES = ["Pendente", "Em Andamento", "RC Criada"] as const;
  type StatusFila = (typeof STATUS_FILA_STAGES)[number];

  const handleStatusFila = async (id: number, status_fila: StatusFila) => {
    if (status_fila === "RC Criada") {
      setFilaStatusConfirmId(id);
      setFilaRcNumero("");
      setFilaRcItem("");
      return;
    }
    const { error } = await supabase.from("compras").update({ status_fila }).eq("id", id);
    if (error) {
      toast.error("Erro ao atualizar fila: " + error.message);
      return;
    }
    await carregarDados();
    toast.success(`Status alterado para "${status_fila}"`);
  };

  const avancarStatusFila = async (id: number, currentStatus: StatusFila) => {
    const currentIndex = STATUS_FILA_STAGES.indexOf(currentStatus);
    if (currentIndex < STATUS_FILA_STAGES.length - 1) {
      const nextStatus = STATUS_FILA_STAGES[currentIndex + 1];
      if (nextStatus === "RC Criada") {
        setFilaStatusConfirmId(id);
        setFilaRcNumero("");
        setFilaRcItem("");
        return;
      }
      await handleStatusFila(id, nextStatus);
    }
  };

  const voltarStatusFila = async (id: number, currentStatus: StatusFila) => {
    const currentIndex = STATUS_FILA_STAGES.indexOf(currentStatus);
    if (currentIndex > 0) {
      const prevStatus = STATUS_FILA_STAGES[currentIndex - 1];
      await handleStatusFila(id, prevStatus);
    }
  };

  const handleConfirmarRcCriada = async (id: number) => {
    if (!filaRcNumero.trim() || !filaRcItem.trim()) {
      toast.error("Preencha o Nº da Requisição e o Item para confirmar.");
      return;
    }
    const requisicao = Number(filaRcNumero);
    const item_rc = Number(filaRcItem);
    if (isNaN(requisicao) || isNaN(item_rc)) {
      toast.error("Nº da Requisição e Item devem ser números.");
      return;
    }
    const { error } = await supabase
      .from("compras")
      .update({
        status_fila: "RC Criada",
        rc_em_fila: false,
        requisicao,
        item_rc,
        status_geral: "PC - Em Aprovação",
      })
      .eq("id", id);
    if (error) {
      toast.error("Erro ao confirmar RC: " + error.message);
      return;
    }
    await carregarDados();
    setFilaStatusConfirmId(null);
    setFilaRcNumero("");
    setFilaRcItem("");
    toast.success("RC Criada! Pedido movido para PC - Em Aprovação.");
  };

  const handleAdicionarFila = async (data: {
    descricao: string;
    qtde: number;
    deposito: string;
    solicitante: string;
    previsao_uso: string;
    observacao: string;
    cod_sap?: string;
  }) => {
    const { error } = await supabase.from("compras").insert({
      requisicao: null,
      item_rc: null,
      cod_sap: data.cod_sap || null,
      descricao_material: data.descricao,
      qtde_rc: data.qtde,
      deposito_rc: data.deposito,
      solicitante: data.solicitante || profile?.nome_completo || user?.email || "",
      previsao_uso: data.previsao_uso,
      observacao: data.observacao,
      rc_em_fila: true,
      status_fila: "Pendente",
      afeta_saldo: true,
      criado_por: user?.email || "",
    });
    if (error) {
      toast.error("Erro ao adicionar à fila: " + error.message);
      return;
    }
    await carregarDados();
    toast.success("Adicionado à fila de RCs!");
    setDialogRcEmFila(false);
  };

  const handleCancelarFila = async (id: number) => {
    if (!confirm("Tem certeza que deseja cancelar esta RC da fila?")) return;
    const { error } = await supabase.from("compras").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao cancelar RC: " + error.message);
      return;
    }
    await carregarDados();
    toast.success("RC removida da fila e da lista de requisições.");
  };

  const handleExcluirCompra = async (id: number) => {
    if (!confirm("Tem certeza que deseja excluir esta RC permanentemente?")) return;
    const { error } = await supabase.from("compras").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir RC: " + error.message);
      return;
    }
    await carregarDados();
    toast.success("RC excluída permanentemente.");
  };

  const handleAlterarQtdeFila = async (id: number, novaQtde: number) => {
    if (novaQtde <= 0) {
      toast.error("Quantidade deve ser maior que zero.");
      return;
    }
    const { error } = await supabase.from("compras").update({ qtde_rc: novaQtde }).eq("id", id);
    if (error) {
      toast.error("Erro ao alterar quantidade: " + error.message);
      return;
    }
    await carregarDados();
    setFilaEditQtd(null);
    toast.success("Quantidade atualizada!");
  };

  const handleCompraStatus = async (id: number, status_geral: StatusCompra) => {
    const update: Partial<Compra> = { status_geral };
    const { error } = await supabase.from("compras").update(update).eq("id", id);
    if (error) {
      toast.error("Erro: " + error.message);
      return;
    }
    setCompras((prev) => prev.map((c) => (c.id === id ? { ...c, status_geral } : c)));
    toast.success("Status atualizado!");
  };

  const handleUpdateCompra = async (id: number, data: Partial<Compra>) => {
    const { error } = await supabase.from("compras").update(data).eq("id", id);
    if (error) {
      toast.error("Erro: " + error.message);
      return;
    }
    setCompras((prev) => prev.map((c) => (c.id === id ? { ...c, ...data } : c)));
    toast.success("Atualizado!");
    setEditandoCompraId(null);
    setEditandoCampo(null);
  };

  const handleAtualizarCategoria = async (cod_sap: string, categoria_id: number) => {
    const { error } = await supabase
      .from("materiais")
      .update({ categoria_id })
      .eq("cod_sap", cod_sap);
    if (error) {
      toast.error("Erro ao alterar categoria: " + error.message);
      return;
    }
    await carregarDados();
  };

  const categoriasAtivas = useMemo(() => categorias.filter((c) => c.ativo), [categorias]);

  const resolverCategoriaId = (valor: string): number | null => {
    const v = valor.trim().toLowerCase();
    if (!v) return categorias.find((c) => c.nome === "Outros")?.id ?? null;
    const porId = categorias.find((c) => String(c.id) === v);
    if (porId) return porId.id;
    const porNome = categorias.find((c) => c.nome.toLowerCase() === v);
    if (porNome) return porNome.id;
    const slugMap: Record<string, string> = {
      eletrico: "Elétrico",
      mecanico: "Mecânico",
      hidraulico: "Hidráulico",
      epi: "EPI",
      consumivel: "Consumível",
      outros: "Outros",
    };
    const nome = slugMap[v];
    if (nome) return categorias.find((c) => c.nome === nome)?.id ?? null;
    return categorias.find((c) => c.nome === "Outros")?.id ?? null;
  };

  const handleImportarCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { headers, rows } = parseCSV(text);
    if (rows.length === 0) {
      toast.error("Nenhuma linha com dados encontrada no CSV.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    let importados = 0;
    let ignorados = 0;
    for (const linha of rows) {
      const d = normalizarLinha(headers, linha, ALIASES_IMPORT_MATERIAIS);
      if (!d.cod_sap || !d.descricao) {
        ignorados++;
        continue;
      }
      const categoriaId = resolverCategoriaId(d.categoria || d.categoria_id || "");
      if (!categoriaId) {
        ignorados++;
        continue;
      }
      const { error } = await supabase.from("materiais").upsert(
        {
          cod_sap: d.cod_sap,
          descricao: d.descricao,
          unidade_medida: d.unidade_medida || "UN",
          categoria_id: categoriaId,
          fabricante: d.fabricante || "",
          local_armazenagem: d.local_armazenagem || "",
          estoque_minimo: Number(d.estoque_minimo) || 0,
          material_critico: toBoolean(d.material_critico),
          vinculo_elevatoria: d.vinculo_elevatoria || "",
          ativo: d.ativo !== "false",
          saldo_atual: Number(d.saldo_atual) || 0,
        },
        { onConflict: "cod_sap" },
      );
      if (!error) importados++;
      else ignorados++;
    }
    toast.success(
      `${importados} materiais importados/atualizados com sucesso!` +
        (ignorados > 0
          ? ` ${ignorados} linha(s) ignorada(s) (sem código SAP/descrição válidos).`
          : ""),
    );
    await carregarDados();
    setDialogImportar(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImportarComprasCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { headers, rows } = parseCSV(text);
    if (rows.length === 0) {
      toast.error("Nenhuma linha com dados encontrada no CSV.");
      if (fileInputRefCompras.current) fileInputRefCompras.current.value = "";
      return;
    }
    let importados = 0;
    let ignorados = 0;
    let datasPreservadas = 0;
    // Leitura fresca e paginada: proteção não depende do estado antigo da tela.
    const existentes = new Map<string, Compra>();
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await supabase
        .from("compras")
        .select("*")
        .order("id")
        .range(inicio, inicio + 999);
      if (error) {
        toast.error("Não foi possível conferir datas manuais. Importação cancelada.");
        return;
      }
      for (const c of (data ?? []) as Compra[]) existentes.set(`${c.requisicao}:${c.item_rc}`, c);
      if (!data || data.length < 1000) break;
    }
    for (const linha of rows) {
      const d = normalizarLinha(headers, linha, ALIASES_IMPORT_COMPRAS);
      const requisicao = Number(d.requisicao) || null;
      const item_rc = Number(d.item_rc) || null;
      if (!requisicao || !item_rc) {
        ignorados++;
        continue;
      }
      const row: Record<string, unknown> = { requisicao, item_rc };
      const str = (key: string) => {
        const v = d[key];
        if (v !== undefined && v !== null && String(v).trim() !== "") row[key] = v;
      };
      const num = (key: string) => {
        const v = Number(d[key]);
        if (d[key] !== undefined && d[key] !== null && String(d[key]).trim() !== "" && !isNaN(v))
          row[key] = v;
      };
      const bool = (key: string) => {
        const v = d[key];
        if (v !== undefined && v !== null && String(v).trim() !== "") row[key] = toBoolean(v);
      };

      str("cod_sap");
      str("descricao_material");
      num("qtde_rc");
      str("comprador_cotacao");
      str("pedido");
      str("fornecedor");
      str("deposito_rc");
      str("status_geral");
      str("dt_criacao_rc");
      str("dt_aprovacao_rc");
      str("dt_criacao_pedido");
      str("dt_remessa_pedido");
      str("data_confirmada");
      if (!row.data_confirmada && d.dt_prevista_entrega)
        row.data_confirmada = d.dt_prevista_entrega;
      str("emissao_nf");
      str("dt_pagamento");
      bool("chegou");
      str("data_chegou");
      bool("foi_retirado");
      str("data_retirado");
      bool("cobrado_via_email");
      str("observacao");
      bool("rc_em_fila");
      bool("afeta_saldo");

      const preservada = preservarDataRcImportada(row, existentes.get(`${requisicao}:${item_rc}`));

      const { error } = await supabase.from("compras").upsert(row, {
        onConflict: "requisicao,item_rc",
      });
      if (!error) {
        importados++;
        if (preservada) datasPreservadas++;
      } else ignorados++;
    }
    toast.success(
      `${importados} pedidos importados/atualizados com sucesso!` +
        ` ${datasPreservadas} datas manuais preservadas.` +
        (ignorados > 0 ? ` ${ignorados} linha(s) ignorada(s) (sem requisição/item válidos).` : ""),
    );
    await carregarDados();
    setDialogImportarCompras(false);
    if (fileInputRefCompras.current) fileInputRefCompras.current.value = "";
  };

  const exportarCSV = () => {
    const headers = [
      "cod_sap",
      "descricao",
      "unidade_medida",
      "categoria",
      "fabricante",
      "local_armazenagem",
      "estoque_minimo",
      "material_critico",
      "vinculo_elevatoria",
      "saldo_atual",
      "custo_unitario",
    ];
    const rows = materiais.map((m) => {
      const row: Record<string, string | number | boolean> = {
        cod_sap: m.cod_sap,
        descricao: m.descricao,
        unidade_medida: m.unidade_medida,
        categoria: getCategoriaNome(m),
        fabricante: m.fabricante,
        local_armazenagem: m.local_armazenagem,
        estoque_minimo: m.estoque_minimo,
        material_critico: m.material_critico,
        vinculo_elevatoria: m.vinculo_elevatoria,
        saldo_atual: m.saldo_atual,
        custo_unitario: m.custo_unitario,
      };
      return headers.map((h) => `"${String(row[h] ?? "").replace(/"/g, '""')}"`).join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `materiais-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const baixarModeloCompras = () => {
    const headers = [
      "requisicao",
      "item_rc",
      "cod_sap",
      "descricao_material",
      "qtde_rc",
      "comprador_cotacao",
      "pedido",
      "fornecedor",
      "deposito_rc",
      "status_geral",
      "dt_criacao_rc",
      "dt_aprovacao_rc",
      "dt_criacao_pedido",
      "dt_remessa_pedido",
      "data_confirmada",
      "emissao_nf",
      "dt_pagamento",
      "chegou",
      "data_chegou",
      "foi_retirado",
      "data_retirado",
      "cobrado_via_email",
      "observacao",
      "rc_em_fila",
      "afeta_saldo",
    ];
    const exemplo = [
      "123456",
      "1",
      "4000123",
      "Exemplo: PARAFUSO M8X30",
      "10",
      "",
      "PED-0001",
      "Fornecedor Exemplo",
      "DP98",
      "PC - Em Aprovação",
      "2026-08-05",
      "",
      "2026-08-06",
      "2026-08-10",
      "2026-08-10",
      "",
      "",
      "false",
      "",
      "false",
      "",
      "false",
      "",
      "false",
      "true",
    ];
    const linhas = headers
      .map((h, i) => `"${String(exemplo[i] ?? "").replace(/"/g, '""')}"`)
      .join(",");
    const csv = [headers.join(","), linhas].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-compras.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  // --- Ações inline ---
  const toggleCritico = async (m: Material) => {
    const novo = !m.material_critico;
    const { error } = await supabase
      .from("materiais")
      .update({ material_critico: novo })
      .eq("cod_sap", m.cod_sap);
    if (error) {
      toast.error("Erro ao alternar crítico: " + error.message);
      return;
    }
    setMateriais((prev) =>
      prev.map((mat) => (mat.cod_sap === m.cod_sap ? { ...mat, material_critico: novo } : mat)),
    );
  };

  const salvarMinimo = async (cod_sap: string, valor: number) => {
    const { error } = await supabase
      .from("materiais")
      .update({ estoque_minimo: valor })
      .eq("cod_sap", cod_sap);
    if (error) {
      toast.error("Erro ao salvar mínimo: " + error.message);
      return;
    }
    setMateriais((prev) =>
      prev.map((mat) => (mat.cod_sap === cod_sap ? { ...mat, estoque_minimo: valor } : mat)),
    );
    toast.success("Mínimo atualizado!");
  };

  const iniciarEdicaoMinimo = (cod_sap: string, valorAtual: number) => {
    setEditandoMinimo(cod_sap);
    setEditandoValor(String(valorAtual));
  };

  // --- Material autocomplete ---
  const AutoCompleteMaterial = ({
    value,
    onChange,
    onSelect,
    placeholder = "Buscar material...",
    inputRef,
  }: {
    value: Material | null;
    onChange: (m: Material | null) => void;
    onSelect?: () => void;
    placeholder?: string;
    inputRef?: React.RefObject<HTMLInputElement | null>;
  }) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");

    const normalize = (s: string) =>
      s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

    const resolveCodigo = () => {
      const q = normalize(query.trim());
      if (!q || value) return;
      const exato = materiais.find((m) => normalize(m.cod_sap) === q);
      if (exato) {
        onChange(exato);
        setOpen(false);
      }
    };

    const filtered = query
      ? materiais.filter(
          (m) =>
            normalize(m.cod_sap).includes(normalize(query)) ||
            normalize(m.descricao).includes(normalize(query)),
        )
      : [];

    const MAX = 8;
    const shown = filtered.slice(0, MAX);
    const remaining = filtered.length - MAX;

    const displayText = value ? `${value.cod_sap} - ${value.descricao}` : "";

    return (
      <div className="relative">
        <input
          ref={inputRef}
          value={open ? query : displayText}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (value) onChange(null);
          }}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              resolveCodigo();
            }
          }}
          onBlur={() => resolveCodigo()}
          placeholder={placeholder}
          className="min-h-11 w-full rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
        />
        {open && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => {
                setOpen(false);
                if (!value) setQuery("");
              }}
            />
            <div className="absolute z-40 mt-1 max-h-64 w-full overflow-auto rounded-md border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
              {!query && (
                <div className="px-2 py-3 text-center text-sm text-slate-400">
                  Digite para buscar...
                </div>
              )}
              {query && shown.length === 0 && (
                <div className="px-2 py-3 text-center text-sm text-slate-400">
                  Nenhum material encontrado
                </div>
              )}
              {shown.map((m) => (
                <button
                  key={m.cod_sap}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(m);
                    setOpen(false);
                    setQuery(`${m.cod_sap} - ${m.descricao}`);
                    onSelect?.();
                  }}
                  className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${value?.cod_sap === m.cod_sap ? "bg-blue-50" : ""}`}
                >
                  <span className="font-mono text-[#1f7ad6] dark:text-blue-400">{m.cod_sap}</span>
                  <span className="truncate text-slate-600 dark:text-slate-300">{m.descricao}</span>
                  <span className="ml-auto shrink-0 text-xs text-slate-400 dark:text-slate-500">
                    {m.saldo_atual} {m.unidade_medida}
                  </span>
                </button>
              ))}
              {remaining > 0 && (
                <div className="border-t border-slate-100 px-2 py-1.5 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
                  +{remaining} resultado{remaining > 1 ? "s" : ""}, refine sua busca
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  // --- Renderizações ---
  const Semaforo = ({ saldo, minimo }: { saldo: number; minimo: number }) => {
    const s = getStatusEstoque(saldo, minimo);
    if (s === "sem_estoque")
      return (
        <span className="inline-flex items-center gap-1 text-red-700 font-bold">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Sem Estoque
        </span>
      );
    if (s === "baixo")
      return (
        <span className="inline-flex items-center gap-1 text-orange-600 font-bold">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Baixo Estoque
        </span>
      );
    if (s === "atencao")
      return (
        <span className="inline-flex items-center gap-1 text-amber-600 font-bold">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Atenção
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Normal
      </span>
    );
  };

  // --- Formulários em Dialog ---
  const FormEntrada = () => {
    const [selected, setSelected] = useState<Material | null>(null);
    const [qtd, setQtd] = useState(1);
    const [resp, setResp] = useState("");
    const [obs, setObs] = useState("");
    const [data, setData] = useState(() => new Date().toISOString().split("T")[0]);
    const [saving, setSaving] = useState(false);
    const qtdRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
      if (dialogMov === "entrada" && materialSelecionado) {
        setSelected(materialSelecionado);
        setQtd(1);
      }
    }, [materialSelecionado, dialogMov]);

    const sugestoesResponsavelEntrada = useMemo(
      () =>
        [
          ...new Set(
            movimentacoes
              .filter((m) => m.tipo === "ENTRADA" && m.responsavel)
              .map((m) => m.responsavel),
          ),
        ].sort(),
      [movimentacoes],
    );

    const valido = selected !== null && qtd > 0 && resp.trim().length > 0;

    const handleSalvar = async () => {
      if (!valido || !selected || saving) return;
      setSaving(true);
      const { error } = await supabase.from("movimentacoes").insert({
        cod_sap: selected.cod_sap,
        tipo: "ENTRADA",
        quantidade: qtd,
        data: new Date(data).toISOString(),
        responsavel: resp.trim(),
        observacao: obs.trim(),
        criado_por: user?.email || "",
      });
      if (error) {
        toast.error("Erro ao registrar entrada: " + error.message);
        setSaving(false);
        return;
      }
      await carregarDados();
      toast.success(
        `Entrada registrada! Novo saldo: ${selected.saldo_atual + qtd} ${selected.unidade_medida}`,
      );
      setDialogMov(null);
    };

    return (
      <div className="grid gap-3 py-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Material *
          </span>
          <AutoCompleteMaterial
            value={selected}
            onChange={(m) => {
              setSelected(m);
              if (m) setTimeout(() => qtdRef.current?.focus(), 0);
            }}
            inputRef={inputRef}
          />
          {selected && (
            <span className="text-[10px] text-slate-400">
              Saldo atual: {selected.saldo_atual} {selected.unidade_medida}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Data *</span>
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Quantidade *
          </span>
          <input
            ref={qtdRef}
            type="number"
            min={1}
            value={qtd}
            onChange={(e) => setQtd(Number(e.target.value) || 0)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Quem recebeu *
          </span>
          <input
            value={resp}
            onChange={(e) => setResp(e.target.value)}
            list="sugestoes-responsavel-entrada"
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
          <datalist id="sugestoes-responsavel-entrada">
            {sugestoesResponsavelEntrada.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Observação
          </span>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            className="min-h-20 rounded-md border border-slate-300 px-2 py-1.5 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <button
          onClick={handleSalvar}
          disabled={!valido || saving}
          className="rounded-md bg-emerald-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Registrar Entrada"}
        </button>
      </div>
    );
  };

  const FormSaida = () => {
    const [selected, setSelected] = useState<Material | null>(null);
    const [qtd, setQtd] = useState(1);
    const [destino, setDestino] = useState("");
    const [solicitante, setSolicitante] = useState("");
    const [resp, setResp] = useState("");
    const [obs, setObs] = useState("");
    const [data, setData] = useState(() => new Date().toISOString().split("T")[0]);
    const [saving, setSaving] = useState(false);
    const qtdRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
      if (dialogMov === "saida" && materialSelecionado) {
        setSelected(materialSelecionado);
        setQtd(1);
        setDestino("");
        setSolicitante("");
        setResp("");
        setObs("");
      }
    }, [materialSelecionado, dialogMov]);

    const sugestoesDestino = useMemo(
      () =>
        [
          ...new Set(
            movimentacoes.filter((m) => m.tipo === "SAIDA" && m.destino).map((m) => m.destino),
          ),
        ].sort(),
      [movimentacoes],
    );

    const sugestoesSolicitante = useMemo(
      () =>
        [
          ...new Set(
            movimentacoes
              .filter((m) => m.tipo === "SAIDA" && m.solicitante)
              .map((m) => m.solicitante),
          ),
        ].sort(),
      [movimentacoes],
    );

    const sugestoesResponsavelSaida = useMemo(
      () =>
        [
          ...new Set(
            movimentacoes
              .filter((m) => m.tipo === "SAIDA" && m.responsavel)
              .map((m) => m.responsavel),
          ),
        ].sort(),
      [movimentacoes],
    );

    const saldoInsuficiente = selected !== null && qtd > selected.saldo_atual;
    const valido =
      selected !== null &&
      qtd > 0 &&
      destino.trim().length > 0 &&
      solicitante.trim().length > 0 &&
      resp.trim().length > 0 &&
      !saldoInsuficiente;

    const handleSalvar = async () => {
      if (!valido || !selected || saving) return;
      setSaving(true);
      const { error } = await supabase.from("movimentacoes").insert({
        cod_sap: selected.cod_sap,
        tipo: "SAIDA",
        quantidade: qtd,
        data: new Date(data).toISOString(),
        destino: destino.trim(),
        solicitante: solicitante.trim(),
        responsavel: resp.trim(),
        observacao: obs.trim(),
        criado_por: user?.email || "",
      });
      if (error) {
        toast.error("Erro ao registrar saída: " + error.message);
        setSaving(false);
        return;
      }
      await carregarDados();
      toast.success(
        `Saída registrada! Novo saldo: ${selected.saldo_atual - qtd} ${selected.unidade_medida}`,
      );
      setDialogMov(null);
    };

    return (
      <div className="grid gap-3 py-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Material *
          </span>
          <AutoCompleteMaterial
            value={selected}
            onChange={(m) => {
              setSelected(m);
              if (m) setTimeout(() => qtdRef.current?.focus(), 0);
            }}
            inputRef={inputRef}
          />
          {selected && (
            <span className="text-[10px] text-slate-400">
              Saldo disponível: {selected.saldo_atual} {selected.unidade_medida} | Mínimo:{" "}
              {selected.estoque_minimo}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Data *</span>
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Quantidade *
          </span>
          <input
            ref={qtdRef}
            type="number"
            min={1}
            max={selected?.saldo_atual || 1}
            value={qtd}
            onChange={(e) => setQtd(Number(e.target.value) || 0)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
          {saldoInsuficiente && (
            <span className="text-[11px] font-semibold text-red-600">
              Saldo insuficiente: disponível {selected!.saldo_atual}, solicitado {qtd}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Destino (elevatória/local) *
          </span>
          <input
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            list="sugestoes-destino"
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            placeholder="Ex: PL-RJB-EAT1005"
          />
          <datalist id="sugestoes-destino">
            {sugestoesDestino.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Solicitante *
          </span>
          <input
            value={solicitante}
            onChange={(e) => setSolicitante(e.target.value)}
            list="sugestoes-solicitante"
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
          <datalist id="sugestoes-solicitante">
            {sugestoesSolicitante.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Responsável pela saída *
          </span>
          <input
            value={resp}
            onChange={(e) => setResp(e.target.value)}
            list="sugestoes-responsavel-saida"
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
          <datalist id="sugestoes-responsavel-saida">
            {sugestoesResponsavelSaida.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Observação
          </span>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            className="min-h-20 rounded-md border border-slate-300 px-2 py-1.5 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <button
          onClick={handleSalvar}
          disabled={!valido || saving}
          className="rounded-md bg-red-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Registrar Saída"}
        </button>
      </div>
    );
  };

  const MOTIVOS_AJUSTE = [
    "Retirada não registrada (contagem física divergente)",
    "Erro de contagem anterior",
    "Material danificado/descartado",
    "Outro",
  ] as const;

  const carregarDuplicados = () => {
    const suffixPattern = /^(.+)_([A-Z])$/;
    const sufMap = new Map<string, Material[]>();
    for (const m of materiais) {
      const match = m.cod_sap.match(suffixPattern);
      if (match) {
        const base = match[1];
        if (!sufMap.has(base)) sufMap.set(base, []);
        sufMap.get(base)!.push(m);
      }
    }
    const grupos: typeof revisarData = [];
    for (const [baseCode, variants] of sufMap) {
      const baseMat = materiais.find((m) => m.cod_sap === baseCode);
      const itens = baseMat ? [baseMat, ...variants] : [...variants];
      const escolhido = itens[0].cod_sap;
      const descLimpa = itens[0].descricao.replace(/^\[REVISAR\]\s*/i, "");
      grupos.push({
        baseCode,
        itens,
        escolhido,
        novaDescricao: descLimpa,
        novoSaldo: itens[0].saldo_atual,
      });
    }
    setRevisarData(grupos);
  };

  const salvarRevisao = async (grupo: (typeof revisarData)[number], salvarTodos = false) => {
    const { baseCode, itens, escolhido, novaDescricao, novoSaldo } = grupo;
    const winnerCod = escolhido;
    const loserCods = itens.filter((m) => m.cod_sap !== winnerCod).map((m) => m.cod_sap);
    const chave = baseCode + "_" + (salvarTodos ? "all" : "single");

    setSavingRevisar((prev) => ({ ...prev, [chave]: true }));
    try {
      // 1. Mover movimentacoes e compras dos perdedores para o vencedor
      for (const loser of loserCods) {
        const { error: errMov } = await supabase
          .from("movimentacoes")
          .update({ cod_sap: winnerCod })
          .eq("cod_sap", loser);
        if (errMov) throw new Error(`Erro ao mover movimentações de ${loser}: ${errMov.message}`);

        const { error: errComp } = await supabase
          .from("compras")
          .update({ cod_sap: winnerCod })
          .eq("cod_sap", loser);
        if (errComp) console.warn(`Aviso ao atualizar compras de ${loser}:`, errComp.message);

        const { error: errDel } = await supabase.from("materiais").delete().eq("cod_sap", loser);
        if (errDel) throw new Error(`Erro ao deletar ${loser}: ${errDel.message}`);
      }

      // 2. Se o vencedor tem sufixo, mover registros da base (se ainda existe)
      const suffixMatch = winnerCod.match(/^(.+)_([A-Z])$/);
      const finalCod = suffixMatch ? suffixMatch[1] : winnerCod;

      if (suffixMatch && !loserCods.includes(baseCode)) {
        const { error: errMov } = await supabase
          .from("movimentacoes")
          .update({ cod_sap: winnerCod })
          .eq("cod_sap", baseCode);
        if (errMov)
          throw new Error(`Erro ao mover movimentações de ${baseCode}: ${errMov.message}`);

        const { error: errComp } = await supabase
          .from("compras")
          .update({ cod_sap: winnerCod })
          .eq("cod_sap", baseCode);
        if (errComp) console.warn(`Aviso ao atualizar compras de ${baseCode}:`, errComp.message);

        const { error: errDel } = await supabase.from("materiais").delete().eq("cod_sap", baseCode);
        if (errDel) throw new Error(`Erro ao deletar ${baseCode}: ${errDel.message}`);
      }

      // 3. Atualizar descricao e saldo do vencedor
      const { error: errUpd } = await supabase
        .from("materiais")
        .update({
          descricao: novaDescricao,
          saldo_atual: novoSaldo,
          atualizado_em: new Date().toISOString(),
        })
        .eq("cod_sap", winnerCod);
      if (errUpd) throw new Error(`Erro ao atualizar ${winnerCod}: ${errUpd.message}`);

      // 4. Se vencedor tinha sufixo, renomear para o codigo base
      if (suffixMatch) {
        const winnerData = itens.find((m) => m.cod_sap === winnerCod)!;

        const { error: errIns } = await supabase.from("materiais").insert({
          cod_sap: finalCod,
          descricao: novaDescricao,
          unidade_medida: winnerData.unidade_medida,
          categoria_id: winnerData.categoria_id,
          fabricante: winnerData.fabricante || "",
          local_armazenagem: winnerData.local_armazenagem || "",
          estoque_minimo: winnerData.estoque_minimo,
          material_critico: winnerData.material_critico,
          vinculo_elevatoria: winnerData.vinculo_elevatoria || "",
          ativo: winnerData.ativo,
          saldo_atual: novoSaldo,
          custo_unitario: winnerData.custo_unitario || 0,
        });
        if (errIns) throw new Error(`Erro ao criar ${finalCod}: ${errIns.message}`);

        const { error: errMov2 } = await supabase
          .from("movimentacoes")
          .update({ cod_sap: finalCod })
          .eq("cod_sap", winnerCod);
        if (errMov2)
          throw new Error(`Erro ao mover movimentações de ${winnerCod}: ${errMov2.message}`);

        const { error: errComp2 } = await supabase
          .from("compras")
          .update({ cod_sap: finalCod })
          .eq("cod_sap", winnerCod);
        if (errComp2) console.warn(`Aviso ao atualizar compras de ${winnerCod}:`, errComp2.message);

        const { error: errDel2 } = await supabase
          .from("materiais")
          .delete()
          .eq("cod_sap", winnerCod);
        if (errDel2) throw new Error(`Erro ao deletar ${winnerCod}: ${errDel2.message}`);
      }

      toast.success(`Código ${finalCod} revisado com sucesso!`);
      if (!salvarTodos) {
        await carregarDados();
        carregarDuplicados();
      }
    } catch (err: unknown) {
      const mensagem = err instanceof Error ? err.message : "Erro ao salvar revisão";
      toast.error(mensagem);
    } finally {
      setSavingRevisar((prev) => ({ ...prev, [chave]: false }));
    }
  };

  const FormAjuste = () => {
    const [selected, setSelected] = useState<Material | null>(null);
    const [qtdNova, setQtdNova] = useState(0);
    const [motivoOpcao, setMotivoOpcao] = useState("");
    const [motivoOutro, setMotivoOutro] = useState("");
    const [data, setData] = useState(() => new Date().toISOString().split("T")[0]);
    const [saving, setSaving] = useState(false);
    const qtdRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const motivoFinal = motivoOpcao === "Outro" ? motivoOutro.trim() : motivoOpcao;
    const valido =
      selected !== null &&
      qtdNova >= 0 &&
      motivoOpcao.length > 0 &&
      (motivoOpcao !== "Outro" || motivoOutro.trim().length > 0);
    const diff = selected !== null ? qtdNova - selected.saldo_atual : 0;

    const handleSalvar = async () => {
      if (!valido || !selected || saving) return;
      setSaving(true);
      const { error } = await supabase.from("movimentacoes").insert({
        cod_sap: selected.cod_sap,
        tipo: "AJUSTE",
        quantidade: qtdNova,
        data: new Date(data).toISOString(),
        motivo_ajuste: motivoFinal,
        criado_por: user?.email || "",
      });
      if (error) {
        toast.error("Erro ao registrar ajuste: " + error.message);
        setSaving(false);
        return;
      }
      await carregarDados();
      toast.success(
        `Saldo ajustado de ${selected.saldo_atual} para ${qtdNova} ${selected.unidade_medida} (diferença: ${diff > 0 ? "+" : ""}${diff})`,
      );
      setDialogMov(null);
    };

    return (
      <div className="grid gap-3 py-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Material *
          </span>
          <AutoCompleteMaterial
            value={selected}
            onChange={(m) => {
              setSelected(m);
              if (m) {
                setQtdNova(m.saldo_atual);
                setTimeout(() => qtdRef.current?.focus(), 0);
              }
            }}
            inputRef={inputRef}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Data *</span>
          <input
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        {selected && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">Saldo atual no sistema:</span>
              <span className="text-lg font-bold">
                {selected.saldo_atual} {selected.unidade_medida}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              {selected.descricao}
            </div>
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Novo saldo (físico real) *
          </span>
          <input
            ref={qtdRef}
            type="number"
            min={0}
            value={qtdNova}
            onChange={(e) => setQtdNova(Number(e.target.value) || 0)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
          {selected && (
            <span
              className={`text-[11px] ${diff !== 0 ? "font-semibold text-amber-600" : "text-slate-400 dark:text-slate-500"}`}
            >
              {diff === 0
                ? "Sem alteração"
                : `Diferença: ${diff > 0 ? "+" : ""}${diff} ${selected.unidade_medida} (${diff > 0 ? "aumento" : "redução"})`}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Motivo do ajuste *
          </span>
          <select
            value={motivoOpcao}
            onChange={(e) => setMotivoOpcao(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 bg-white px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="">Selecione o motivo...</option>
            {MOTIVOS_AJUSTE.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          {motivoOpcao === "Outro" && (
            <input
              value={motivoOutro}
              onChange={(e) => setMotivoOutro(e.target.value)}
              placeholder="Descreva o motivo..."
              className="mt-1 min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          )}
        </label>
        <button
          onClick={handleSalvar}
          disabled={!valido || saving}
          className="rounded-md bg-amber-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Registrar Ajuste"}
        </button>
      </div>
    );
  };

  const FormNovaCompra = () => {
    const [selected, setSelected] = useState<Material | null>(null);
    const [qtd, setQtd] = useState(1);
    const [deposito, setDeposito] = useState("DP98");
    const [previsaoUso, setPrevisaoUso] = useState("");
    const [solicitante, setSolicitante] = useState("");
    const [obs, setObs] = useState("");
    const qtdRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const mat = selected;

    const sugestao = useMemo(() => {
      if (!selected) return 0;
      const saidas = movimentacoes.filter(
        (m) => m.cod_sap === selected.cod_sap && m.tipo === "SAIDA",
      );
      if (saidas.length < 2) return 0;
      const total = saidas.reduce((s, m) => s + m.quantidade, 0);
      const meses = Math.max(
        1,
        Math.ceil(
          (Date.now() - new Date(saidas[saidas.length - 1].data).getTime()) / 30 / 86400000,
        ),
      );
      return Math.ceil(total / meses);
    }, [selected, movimentacoes]);

    return (
      <div className="grid gap-3 py-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Material *
          </span>
          <AutoCompleteMaterial
            value={selected}
            onChange={(m) => {
              setSelected(m);
              if (m) setTimeout(() => qtdRef.current?.focus(), 0);
            }}
            inputRef={inputRef}
          />
          {mat && (
            <div className="flex flex-wrap gap-2 text-[10px] text-slate-400">
              <span>
                Saldo: {mat.saldo_atual} {mat.unidade_medida}
              </span>
              <span>Mínimo: {mat.estoque_minimo}</span>
              {mat.material_critico && <span className="text-red-500 font-semibold">Crítico</span>}
              {sugestao > 0 && (
                <span className="text-blue-500 font-semibold">Consumo médio: {sugestao}/mês</span>
              )}
            </div>
          )}
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Quantidade solicitada{" "}
              {sugestao > 0 && (
                <span className="text-blue-500 font-normal">(sugestão: {sugestao})</span>
              )}
            </span>
            <input
              ref={qtdRef}
              type="number"
              min={1}
              value={qtd}
              onChange={(e) => setQtd(Number(e.target.value) || 0)}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Depósito destino
            </span>
            <select
              value={deposito}
              onChange={(e) => setDeposito(e.target.value)}
              className="min-h-11 rounded-md border border-slate-300 bg-white px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="DP98">DP98</option>
              <option value="DP96">DP96</option>
            </select>
          </label>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Solicitante
            </span>
            <input
              value={solicitante}
              onChange={(e) => setSolicitante(e.target.value)}
              placeholder={profile?.nome_completo || user?.email || ""}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Previsão de uso
            </span>
            <input
              value={previsaoUso}
              onChange={(e) => setPrevisaoUso(e.target.value)}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Observação
          </span>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            className="min-h-20 rounded-md border border-slate-300 px-2 py-1.5 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <button
          onClick={() =>
            selected &&
            qtd > 0 &&
            handleNovaCompra({
              cod_sap: selected.cod_sap,
              descricao_material: selected.descricao,
              qtde_rc: qtd,
              deposito_rc: deposito,
              previsao_uso: previsaoUso,
              solicitante: solicitante || profile?.nome_completo || user?.email || "",
              observacao: obs,
              rc_em_fila: true,
              afeta_saldo: true,
            })
          }
          disabled={!selected || qtd <= 0}
          className="rounded-md bg-[#0b3a73] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#1f7ad6] disabled:opacity-50"
        >
          Solicitar Compra
        </button>
      </div>
    );
  };

  const FormNovoMaterial = () => {
    const [codSap, setCodSap] = useState("");
    const [descricao, setDescricao] = useState("");
    const [unidade, setUnidade] = useState("UN");
    const [categoriaId, setCategoriaId] = useState(() =>
      String(
        categoriasAtivas.find((c) => c.nome === "Outros")?.id ?? categoriasAtivas[0]?.id ?? "",
      ),
    );
    const [fabricante, setFabricante] = useState("");
    const [local, setLocal] = useState("");
    const [minimo, setMinimo] = useState(0);
    const [critico, setCritico] = useState(false);
    const [elevatoria, setElevatoria] = useState("");
    const [saldo, setSaldo] = useState(0);
    const [saving, setSaving] = useState(false);

    const valido = codSap.trim() && descricao.trim() && categoriaId;

    const handleSalvar = async () => {
      if (!valido) return;
      setSaving(true);
      const { error } = await supabase.from("materiais").upsert(
        {
          cod_sap: codSap.trim(),
          descricao: descricao.trim(),
          unidade_medida: unidade.trim() || "UN",
          categoria_id: Number(categoriaId),
          fabricante: fabricante.trim(),
          local_armazenagem: local.trim(),
          estoque_minimo: minimo,
          material_critico: critico,
          vinculo_elevatoria: elevatoria.trim(),
          saldo_atual: saldo,
          ativo: true,
        },
        { onConflict: "cod_sap" },
      );
      setSaving(false);
      if (error) {
        toast.error("Erro ao salvar material: " + error.message);
        return;
      }
      await supabase
        .from("compras")
        .update({ descricao_material: descricao.trim() })
        .eq("cod_sap", codSap.trim())
        .eq("rc_em_fila", true);
      await carregarDados();
      toast.success("Material cadastrado!");
      setDialogMaterial(false);
    };

    return (
      <div className="grid gap-3 py-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Código SAP *
          </span>
          <input
            value={codSap}
            onChange={(e) => setCodSap(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            placeholder="Ex: 12345678"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Descrição *
          </span>
          <input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Unidade
            </span>
            <input
              value={unidade}
              onChange={(e) => setUnidade(e.target.value)}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Categoria *
            </span>
            <select
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
              className="min-h-11 rounded-md border border-slate-300 bg-white px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              {categoriasAtivas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Fabricante
            </span>
            <input
              value={fabricante}
              onChange={(e) => setFabricante(e.target.value)}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Local de armazenagem
            </span>
            <input
              value={local}
              onChange={(e) => setLocal(e.target.value)}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Estoque mínimo
            </span>
            <input
              type="number"
              min={0}
              value={minimo}
              onChange={(e) => setMinimo(Number(e.target.value))}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Saldo inicial
            </span>
            <input
              type="number"
              min={0}
              value={saldo}
              onChange={(e) => setSaldo(Number(e.target.value))}
              className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Elevatória vinculada
          </span>
          <input
            value={elevatoria}
            onChange={(e) => setElevatoria(e.target.value)}
            className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
          <input type="checkbox" checked={critico} onChange={(e) => setCritico(e.target.checked)} />
          <Star className="h-3.5 w-3.5 text-amber-500" /> Material crítico
        </label>
        <button
          onClick={handleSalvar}
          disabled={!valido || saving}
          className="rounded-md bg-[#0b3a73] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#1f7ad6] disabled:opacity-50"
        >
          {saving ? "Salvando..." : "Cadastrar Material"}
        </button>
      </div>
    );
  };

  const GerenciarCategorias = () => {
    const [novaNome, setNovaNome] = useState("");
    const [editandoId, setEditandoId] = useState<number | null>(null);
    const [editandoNome, setEditandoNome] = useState("");
    const [saving, setSaving] = useState(false);

    const handleCriar = async () => {
      const nome = novaNome.trim();
      if (!nome) return;
      setSaving(true);
      const { error } = await supabase.from("categorias").insert({ nome });
      setSaving(false);
      if (error) {
        toast.error("Erro ao criar categoria: " + error.message);
        return;
      }
      setNovaNome("");
      await carregarDados();
      toast.success("Categoria criada!");
    };

    const handleSalvarEdicao = async (id: number) => {
      const nome = editandoNome.trim();
      if (!nome) return;
      setSaving(true);
      const { error } = await supabase.from("categorias").update({ nome }).eq("id", id);
      setSaving(false);
      if (error) {
        toast.error("Erro ao atualizar: " + error.message);
        return;
      }
      setEditandoId(null);
      await carregarDados();
      toast.success("Categoria atualizada!");
    };

    const handleToggleAtivo = async (cat: Categoria) => {
      const { error } = await supabase
        .from("categorias")
        .update({ ativo: !cat.ativo })
        .eq("id", cat.id);
      if (error) {
        toast.error("Erro: " + error.message);
        return;
      }
      await carregarDados();
      toast.success(cat.ativo ? "Categoria desativada" : "Categoria reativada");
    };

    return (
      <div className="py-2">
        <div className="mb-4 flex gap-2">
          <input
            value={novaNome}
            onChange={(e) => setNovaNome(e.target.value)}
            placeholder="Nome da nova categoria..."
            className="min-h-10 flex-1 rounded-md border border-slate-300 px-3 text-sm shadow-sm dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
            onKeyDown={(e) => e.key === "Enter" && handleCriar()}
          />
          <button
            onClick={handleCriar}
            disabled={!novaNome.trim() || saving}
            className="rounded-md bg-[#0b3a73] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1f7ad6] disabled:opacity-50"
          >
            <Plus className="mr-1 inline h-4 w-4" /> Criar
          </button>
        </div>
        <div className="max-h-80 space-y-2 overflow-auto">
          {categorias.length === 0 && (
            <p className="py-4 text-center text-sm text-slate-400">Nenhuma categoria cadastrada.</p>
          )}
          {categorias.map((cat) => (
            <div
              key={cat.id}
              className={`flex items-center justify-between rounded-lg border px-3 py-2.5 ${
                cat.ativo
                  ? "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
                  : "border-slate-100 bg-slate-50 opacity-60 dark:border-slate-700 dark:bg-slate-800"
              }`}
            >
              {editandoId === cat.id ? (
                <div className="flex flex-1 items-center gap-2">
                  <input
                    value={editandoNome}
                    onChange={(e) => setEditandoNome(e.target.value)}
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSalvarEdicao(cat.id);
                      if (e.key === "Escape") setEditandoId(null);
                    }}
                  />
                  <button
                    onClick={() => handleSalvarEdicao(cat.id)}
                    className="rounded bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-700"
                  >
                    Salvar
                  </button>
                  <button
                    onClick={() => setEditandoId(null)}
                    className="rounded bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-[#0b3a73]" />
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                      {cat.nome}
                    </span>
                    {!cat.ativo && (
                      <Badge variant="outline" className="text-[10px] text-slate-400">
                        Inativa
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditandoId(cat.id);
                        setEditandoNome(cat.nome);
                      }}
                      className="rounded bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => handleToggleAtivo(cat)}
                      className={`rounded px-2 py-1 text-[11px] font-bold ${
                        cat.ativo
                          ? "bg-red-50 text-red-600 hover:bg-red-100"
                          : "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                      }`}
                    >
                      {cat.ativo ? "Desativar" : "Reativar"}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const AbaRegistros = ({
    movimentacoes: movs,
    materiais: mats,
    categorias: cats,
  }: {
    movimentacoes: Movimentacao[];
    materiais: Material[];
    categorias: Categoria[];
  }) => {
    const [filtroTipo, setFiltroTipo] = useState<TipoMovimentacao | "TODAS">("TODAS");
    const [filtroOrigem, setFiltroOrigem] = useState<OrigemMovimentacao | "TODAS">("TODAS");
    const [filtroCategoriaGrafico, setFiltroCategoriaGrafico] = useState<string>("TODAS");
    const [dataInicio, setDataInicio] = useState("");
    const [dataFim, setDataFim] = useState("");
    const [search, setSearch] = useState("");
    const [destinoFilter, setDestinoFilter] = useState("");
    const [page, setPage] = useState(0);
    const pageSize = 50;

    const codsNaCategoria = useMemo(() => {
      if (filtroCategoriaGrafico === "TODAS") return null;
      return new Set(
        mats.filter((m) => String(m.categoria_id) === filtroCategoriaGrafico).map((m) => m.cod_sap),
      );
    }, [mats, filtroCategoriaGrafico]);

    const movsGrafico = useMemo(() => {
      let list = movs.filter((m) => m.afeta_saldo !== false);
      if (codsNaCategoria) list = list.filter((m) => codsNaCategoria.has(m.cod_sap));
      return list;
    }, [movs, codsNaCategoria]);

    const mesLabel = (d: Date) =>
      d.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });

    const ultimos12Meses = useMemo(() => {
      const meses: { key: string; label: string; inicio: Date; fim: Date }[] = [];
      const now = new Date();
      for (let i = 11; i >= 0; i--) {
        const inicio = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const fim = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);
        const key = `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, "0")}`;
        meses.push({ key, label: mesLabel(inicio), inicio, fim });
      }
      return meses;
    }, []);

    const dadosBarras = useMemo(() => {
      return ultimos12Meses.map((mes) => {
        const noMes = movsGrafico.filter((m) => {
          if (!m.data) return false;
          const d = new Date(m.data);
          return d >= mes.inicio && d <= mes.fim;
        });
        const entradas = noMes
          .filter((m) => m.tipo === "ENTRADA")
          .reduce((s, m) => s + m.quantidade, 0);
        const saidas = noMes
          .filter((m) => m.tipo === "SAIDA")
          .reduce((s, m) => s + m.quantidade, 0);
        return { mes: mes.label, entradas, saidas };
      });
    }, [movsGrafico, ultimos12Meses]);

    const dadosSaldoLinha = useMemo(() => {
      const cods = codsNaCategoria ?? new Set(mats.map((m) => m.cod_sap));
      const matsFiltrados = mats.filter((m) => cods.has(m.cod_sap));
      const saldos = new Map(matsFiltrados.map((m) => [m.cod_sap, m.saldo_atual]));

      const movsRelevantes = movsGrafico
        .filter((m) => m.data && cods.has(m.cod_sap))
        .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

      const pontos: { mes: string; saldo: number }[] = [];

      for (let i = ultimos12Meses.length - 1; i >= 0; i--) {
        const mes = ultimos12Meses[i];
        const total = Array.from(saldos.values()).reduce((s, v) => s + v, 0);
        pontos.unshift({ mes: mes.label, saldo: Math.round(total * 100) / 100 });

        const noMes = movsRelevantes.filter((m) => {
          const d = new Date(m.data);
          return d >= mes.inicio && d <= mes.fim;
        });

        for (const mov of noMes) {
          const atual = saldos.get(mov.cod_sap) ?? 0;
          if (mov.tipo === "ENTRADA") saldos.set(mov.cod_sap, atual - mov.quantidade);
          else if (mov.tipo === "SAIDA") saldos.set(mov.cod_sap, atual + mov.quantidade);
          else if (mov.tipo === "AJUSTE") {
            const anteriores = movsGrafico
              .filter(
                (m) =>
                  m.cod_sap === mov.cod_sap &&
                  m.data &&
                  new Date(m.data) < new Date(mov.data) &&
                  m.afeta_saldo !== false,
              )
              .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
            let saldoAntes = 0;
            for (const ant of anteriores) {
              if (ant.tipo === "ENTRADA") saldoAntes += ant.quantidade;
              else if (ant.tipo === "SAIDA") saldoAntes -= ant.quantidade;
              else if (ant.tipo === "AJUSTE") {
                saldoAntes = ant.quantidade;
                break;
              }
            }
            saldos.set(mov.cod_sap, saldoAntes);
          }
        }
      }

      return pontos;
    }, [movsGrafico, mats, codsNaCategoria, ultimos12Meses]);

    const comparativoMes = useMemo(() => {
      const now = new Date();
      const inicioAtual = new Date(now.getFullYear(), now.getMonth(), 1);
      const inicioAnterior = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const fimAnterior = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

      const noPeriodo = (inicio: Date, fim: Date) =>
        movsGrafico.filter((m) => {
          if (!m.data) return false;
          const d = new Date(m.data);
          return d >= inicio && d <= fim;
        });

      const atual = noPeriodo(inicioAtual, now);
      const anterior = noPeriodo(inicioAnterior, fimAnterior);

      const sumTipo = (list: Movimentacao[], tipo: TipoMovimentacao) =>
        list.filter((m) => m.tipo === tipo).length;

      const entradasAtual = sumTipo(atual, "ENTRADA");
      const saidasAtual = sumTipo(atual, "SAIDA");
      const entradasAnterior = sumTipo(anterior, "ENTRADA");
      const saidasAnterior = sumTipo(anterior, "SAIDA");

      const variacao = (atual: number, anterior: number) =>
        anterior === 0 ? (atual > 0 ? 100 : 0) : Math.round(((atual - anterior) / anterior) * 100);

      return {
        entradasAtual,
        saidasAtual,
        varEntradas: variacao(entradasAtual, entradasAnterior),
        varSaidas: variacao(saidasAtual, saidasAnterior),
      };
    }, [movsGrafico]);

    const filtered = useMemo(() => {
      let list = [...movs];
      if (filtroTipo !== "TODAS") list = list.filter((m) => m.tipo === filtroTipo);
      if (filtroOrigem !== "TODAS") list = list.filter((m) => m.origem === filtroOrigem);
      if (dataInicio) list = list.filter((m) => new Date(m.data) >= new Date(dataInicio));
      if (dataFim) {
        const fim = new Date(dataFim);
        fim.setDate(fim.getDate() + 1);
        list = list.filter((m) => new Date(m.data) < fim);
      }
      if (search) {
        const q = search.toLowerCase();
        list = list.filter(
          (m) =>
            m.cod_sap.toLowerCase().includes(q) ||
            mats
              .find((mat) => mat.cod_sap === m.cod_sap)
              ?.descricao.toLowerCase()
              .includes(q),
        );
      }
      if (destinoFilter) {
        const q = destinoFilter.toLowerCase();
        list = list.filter((m) => m.destino.toLowerCase().includes(q));
      }
      list.sort((a, b) => {
        const ta = a.data ? new Date(a.data).getTime() : 0;
        const tb = b.data ? new Date(b.data).getTime() : 0;
        return tb - ta;
      });
      return list;
    }, [movs, filtroTipo, filtroOrigem, dataInicio, dataFim, search, destinoFilter, mats]);

    const totalPages = Math.ceil(filtered.length / pageSize);
    const paginated = filtered.slice(page * pageSize, (page + 1) * pageSize);

    useEffect(() => setPage(0), [filtroTipo, filtroOrigem, search, destinoFilter]);

    const destinos = useMemo(() => {
      const set = new Set<string>();
      movs.forEach((m) => {
        if (m.destino) set.add(m.destino);
      });
      return [...set].sort();
    }, [movs]);

    return (
      <div>
        {/* Dashboard */}
        <div className="mb-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0b3a73] dark:text-white">
              <BarChart3 className="mr-1 inline h-4 w-4" /> Resumo de Movimentações
            </h2>
            <select
              value={filtroCategoriaGrafico}
              onChange={(e) => setFiltroCategoriaGrafico(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="TODAS">Todas categorias</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardContent className="flex items-center justify-around py-4">
                <div className="text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
                    Entradas (mês atual)
                  </p>
                  <p className="mt-1 text-2xl font-bold text-emerald-700">
                    {comparativoMes.entradasAtual}
                  </p>
                  <p
                    className={`mt-0.5 flex items-center justify-center gap-0.5 text-[12px] font-semibold ${
                      comparativoMes.varEntradas >= 0 ? "text-emerald-600" : "text-red-500"
                    }`}
                  >
                    {comparativoMes.varEntradas >= 0 ? (
                      <ArrowUp className="h-3 w-3" />
                    ) : (
                      <ArrowDown className="h-3 w-3" />
                    )}
                    {Math.abs(comparativoMes.varEntradas)}% vs mês anterior
                  </p>
                </div>
                <div className="h-12 w-px bg-slate-200" />
                <div className="text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-red-600">
                    Saídas (mês atual)
                  </p>
                  <p className="mt-1 text-2xl font-bold text-red-700">
                    {comparativoMes.saidasAtual}
                  </p>
                  <p
                    className={`mt-0.5 flex items-center justify-center gap-0.5 text-[12px] font-semibold ${
                      comparativoMes.varSaidas <= 0 ? "text-emerald-600" : "text-red-500"
                    }`}
                  >
                    {comparativoMes.varSaidas >= 0 ? (
                      <ArrowUp className="h-3 w-3" />
                    ) : (
                      <ArrowDown className="h-3 w-3" />
                    )}
                    {Math.abs(comparativoMes.varSaidas)}% vs mês anterior
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-semibold text-slate-600">
                  Saldo total acumulado
                </CardTitle>
              </CardHeader>
              <CardContent className="pb-3">
                <div className="h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={dadosSaldoLinha}
                      margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} width={40} />
                      <Tooltip formatter={(v: number) => [`${v} un.`, "Saldo"]} />
                      <Line
                        type="monotone"
                        dataKey="saldo"
                        stroke="#0b3a73"
                        strokeWidth={2}
                        dot={{ r: 3, fill: "#0b3a73" }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs font-semibold text-slate-600">
                Entradas x Saídas por mês (últimos 12 meses)
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-4">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dadosBarras} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="mes" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={40} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="entradas"
                      name="Entradas"
                      stackId="a"
                      fill="#10b981"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="saidas"
                      name="Saídas"
                      stackId="a"
                      fill="#ef4444"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filtros */}
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <select
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value as TipoMovimentacao | "TODAS")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="TODAS">Todos os tipos</option>
            <option value="ENTRADA">Entrada</option>
            <option value="SAIDA">Saída</option>
            <option value="AJUSTE">Ajuste</option>
          </select>
          <select
            value={filtroOrigem}
            onChange={(e) => setFiltroOrigem(e.target.value as OrigemMovimentacao | "TODAS")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="TODAS">Todas origens</option>
            <option value="SISTEMA">Sistema</option>
            <option value="HISTORICO_PLANILHA">Histórico</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar código ou descrição..."
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm placeholder:text-slate-400 sm:w-48 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          />
          <select
            value={destinoFilter}
            onChange={(e) => setDestinoFilter(e.target.value)}
            className="max-w-40 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="">Todos destinos</option>
            {destinos.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            title="Data inicial"
          />
          <span className="text-[11px] text-slate-400">até</span>
          <input
            type="date"
            value={dataFim}
            onChange={(e) => setDataFim(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            title="Data final"
          />
          <span className="ml-auto text-[12px] text-slate-400">
            {filtered.length} registro{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Cards mobile */}
        <div className="mb-3 space-y-2 md:hidden">
          {paginated.length === 0 && (
            <div className="py-8 text-center text-slate-400">Nenhum registro encontrado.</div>
          )}
          {paginated.map((m) => {
            const mat = mats.find((mat) => mat.cod_sap === m.cod_sap);
            return (
              <div
                key={m.id}
                className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <div className="mb-1 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-[#0b3a73] dark:text-blue-400">
                      {m.cod_sap}
                    </div>
                    <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                      {mat?.descricao || m.cod_sap}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      m.tipo === "ENTRADA"
                        ? "bg-emerald-100 text-emerald-700"
                        : m.tipo === "SAIDA"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {m.tipo === "ENTRADA" ? "Entrada" : m.tipo === "SAIDA" ? "Saída" : "Ajuste"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px] text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-slate-400">Data: </span>
                    {m.data ? new Date(m.data).toLocaleDateString("pt-BR") : "—"}
                  </div>
                  <div className="text-right font-semibold">
                    <span
                      className={
                        m.tipo === "ENTRADA"
                          ? "text-emerald-600"
                          : m.tipo === "SAIDA"
                            ? "text-red-600"
                            : "text-amber-600"
                      }
                    >
                      {m.tipo === "AJUSTE"
                        ? m.quantidade
                        : m.tipo === "ENTRADA"
                          ? `+${m.quantidade}`
                          : `-${m.quantidade}`}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-slate-400">Destino: </span>
                    {m.destino || "—"}
                  </div>
                  <div className="truncate">
                    <span className="text-slate-400">Resp.: </span>
                    {m.solicitante || m.responsavel || "—"}
                  </div>
                </div>
                {m.observacao && (
                  <div className="mt-1 truncate text-[12px] text-slate-400 dark:text-slate-500">
                    {m.observacao}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Tabela */}
        <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block dark:border-slate-700 dark:bg-slate-800">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                <th className="px-3 py-2">Data</th>
                <th className="px-3 py-2">Cód. SAP</th>
                <th className="px-3 py-2">Descrição</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Qtd</th>
                <th className="px-3 py-2">Destino</th>
                <th className="px-3 py-2">Solicitante/Resp.</th>
                <th className="px-3 py-2">Origem</th>
                <th className="px-3 py-2">Observação</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-slate-400">
                    Nenhum registro encontrado.
                  </td>
                </tr>
              )}
              {paginated.map((m) => {
                const mat = mats.find((mat) => mat.cod_sap === m.cod_sap);
                return (
                  <tr
                    key={m.id}
                    className="border-b border-slate-100 transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-750"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-slate-500 dark:text-slate-400">
                      {m.data ? (
                        new Date(m.data).toLocaleDateString("pt-BR")
                      ) : (
                        <span className="italic text-slate-400">Não informada</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#0b3a73] dark:text-blue-400">
                      {m.cod_sap}
                    </td>
                    <td className="max-w-56 truncate px-3 py-2 text-slate-700 dark:text-slate-200">
                      {mat?.descricao || m.cod_sap}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          m.tipo === "ENTRADA"
                            ? "bg-emerald-100 text-emerald-700"
                            : m.tipo === "SAIDA"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {m.tipo === "ENTRADA" ? "Entrada" : m.tipo === "SAIDA" ? "Saída" : "Ajuste"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">
                      <span
                        className={
                          m.tipo === "ENTRADA"
                            ? "text-emerald-600"
                            : m.tipo === "SAIDA"
                              ? "text-red-600"
                              : "text-amber-600"
                        }
                      >
                        {m.tipo === "AJUSTE"
                          ? m.quantidade
                          : m.tipo === "ENTRADA"
                            ? `+${m.quantidade}`
                            : `-${m.quantidade}`}
                      </span>
                    </td>
                    <td className="max-w-28 truncate px-3 py-2 text-slate-600 dark:text-slate-300">
                      {m.destino || "—"}
                    </td>
                    <td className="max-w-28 truncate px-3 py-2 text-slate-600 dark:text-slate-300">
                      {m.solicitante || m.responsavel || "—"}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          m.origem === "SISTEMA"
                            ? "bg-blue-100 text-blue-700"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {m.origem === "SISTEMA" ? "Sistema" : "Histórico"}
                      </span>
                    </td>
                    <td className="max-w-40 truncate px-3 py-2 text-slate-400 dark:text-slate-500">
                      {m.observacao || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div className="mt-3 flex items-center justify-between text-[13px] text-slate-500 dark:text-slate-400">
            <span>
              Página {page + 1} de {totalPages}
            </span>
            <div className="flex gap-1">
              <button
                onClick={() => setPage(Math.max(0, page - 1))}
                disabled={page === 0}
                className="rounded-md border border-slate-300 bg-white px-3 py-1 text-[13px] font-semibold transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Anterior
              </button>
              <button
                onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                disabled={page >= totalPages - 1}
                className="rounded-md border border-slate-300 bg-white px-3 py-1 text-[13px] font-semibold transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Próximo
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const HistoricoMaterial = ({ material }: { material: Material }) => {
    const movs = movimentacoes
      .filter((m) => m.cod_sap === material.cod_sap)
      .sort((a, b) => {
        const ta = a.data ? new Date(a.data).getTime() : 0;
        const tb = b.data ? new Date(b.data).getTime() : 0;
        return tb - ta;
      });

    const tipoIcon = (tipo: TipoMovimentacao) => {
      if (tipo === "ENTRADA") return { bg: "bg-emerald-500", symbol: "+", label: "Entrada" };
      if (tipo === "SAIDA") return { bg: "bg-red-500", symbol: "−", label: "Saída" };
      return { bg: "bg-orange-500", symbol: "~", label: "Ajuste" };
    };

    return (
      <div className="text-sm">
        {/* Topo */}
        <div className="mb-6 flex items-center justify-between rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
          <div>
            <span className="font-mono text-lg font-bold text-[#0b3a73] dark:text-white">
              {material.cod_sap}
            </span>
            <p className="mt-0.5 text-slate-700 dark:text-slate-200">{material.descricao}</p>
          </div>
          <div className="text-right">
            <div
              className="text-2xl font-bold"
              style={{
                color: material.saldo_atual <= material.estoque_minimo ? "#ef4444" : "#10b981",
              }}
            >
              {material.saldo_atual}
            </div>
            <div className="text-[11px] text-slate-400">{material.unidade_medida}</div>
          </div>
        </div>

        {/* Dados Cadastrais */}
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#0b3a73] dark:text-white">
            Dados Cadastrais
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Categoria
              </p>
              <p className="font-medium text-slate-800 dark:text-slate-100">
                {getCategoriaNome(material)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Estoque mínimo
              </p>
              <p className="font-medium text-slate-800 dark:text-slate-100">
                {material.estoque_minimo} {material.unidade_medida}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-400">Fabricante</p>
              <p className="text-slate-700 dark:text-slate-200">{material.fabricante || "—"}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-400">Local de armazenagem</p>
              <p className="text-slate-700 dark:text-slate-200">
                {material.local_armazenagem || "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Elevatória vinculada
              </p>
              <p className="text-slate-700 dark:text-slate-200">
                {material.vinculo_elevatoria || "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Status crítico
              </p>
              <p className="flex items-center gap-1 font-medium text-slate-800 dark:text-slate-100">
                {material.material_critico ? (
                  <>
                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" /> Crítico
                  </>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">Não</span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Histórico de Movimentações */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-[#0b3a73] dark:text-white">
            Histórico de Movimentações
          </h3>
          <div className="max-h-80 space-y-3 overflow-auto">
            {movs.length === 0 && (
              <p className="py-6 text-center text-slate-400">Nenhuma movimentação registrada.</p>
            )}
            {movs.map((m) => {
              const icon = tipoIcon(m.tipo);
              return (
                <div
                  key={m.id}
                  className="flex gap-3 rounded-lg border border-slate-100 bg-slate-50/50 p-3 dark:border-slate-700 dark:bg-slate-800/50"
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${icon.bg}`}
                  >
                    {icon.symbol}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span
                        className={`text-base font-bold ${
                          m.tipo === "ENTRADA"
                            ? "text-emerald-600"
                            : m.tipo === "SAIDA"
                              ? "text-red-600"
                              : "text-orange-600"
                        }`}
                      >
                        {m.tipo === "AJUSTE"
                          ? m.quantidade
                          : m.tipo === "ENTRADA"
                            ? `+${m.quantidade}`
                            : `−${m.quantidade}`}{" "}
                        <span className="text-[11px] font-normal text-slate-400">
                          {material.unidade_medida}
                        </span>
                      </span>
                      <span className="text-[12px] text-slate-500 dark:text-slate-400">
                        {m.data ? (
                          new Date(m.data).toLocaleDateString("pt-BR")
                        ) : (
                          <em className="text-slate-400">sem data</em>
                        )}
                      </span>
                    </div>
                    {(m.responsavel || m.solicitante) && (
                      <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-200">
                        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                          Responsável:{" "}
                        </span>
                        {m.responsavel || m.solicitante}
                      </p>
                    )}
                    {m.destino && (
                      <p className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-300">
                        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                          Origem:{" "}
                        </span>
                        {m.destino}
                      </p>
                    )}
                    {m.observacao && (
                      <p className="mt-1 text-[12px] italic text-slate-500 dark:text-slate-400">
                        {m.observacao}
                      </p>
                    )}
                    <span
                      className={`mt-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                        m.origem === "SISTEMA"
                          ? "bg-blue-100 text-blue-600"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {m.origem === "SISTEMA" ? "Sistema" : "Histórico"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  function LabelValor({ label, valor }: { label: string; valor?: string | null }) {
    return (
      <div>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          {label}
        </span>
        <p className="text-slate-700">{valor || "—"}</p>
      </div>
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
              <p className="truncate text-sm text-cyan-50/90">Eletromecânica · Almoxarifado</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SeletorBaixada habilitado={false} variant="header" />
            <NavVoltarHome />
          </div>
        </div>
      </div>

      {/* Toggle e ações */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="flex gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={() => setAba("estoque")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-semibold transition ${
              aba === "estoque"
                ? "bg-[#0b3a73] text-white shadow"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            <Package className="h-4 w-4" /> Estoque
          </button>
          <button
            onClick={() => setAba("compras")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-semibold transition ${
              aba === "compras"
                ? "bg-[#0b3a73] text-white shadow"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            } ${!permissoes.solicitarCompra ? "hidden" : ""}`}
          >
            <ShoppingCart className="h-4 w-4" /> Compras
          </button>
          <button
            onClick={() => setAba("registros")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-semibold transition ${
              aba === "registros"
                ? "bg-[#0b3a73] text-white shadow"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            <List className="h-4 w-4" /> Registros
          </button>
          <button
            onClick={() => setAba("equipamentos")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-semibold transition ${
              aba === "equipamentos"
                ? "bg-[#0b3a73] text-white shadow"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            <Wrench className="h-4 w-4" /> Equipamentos
          </button>
          {permissoes.sapVer && (
            <button
              onClick={() => setAba("estoque_sap")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-semibold transition ${
                aba === "estoque_sap"
                  ? "bg-[#0b3a73] text-white shadow"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" /> Estoque SAP
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {aba === "estoque" && (
            <>
              {permissoes.registrarEntrada && (
                <button
                  onClick={() => {
                    setMaterialSelecionado(null);
                    setDialogMov("entrada");
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700 shadow"
                >
                  <Plus className="h-4 w-4" /> Entrada
                </button>
              )}
              {permissoes.registrarSaida && (
                <button
                  onClick={() => {
                    setMaterialSelecionado(null);
                    setDialogMov("saida");
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-red-700 shadow"
                >
                  <Minus className="h-4 w-4" /> Saída
                </button>
              )}
              {permissoes.registrarAjuste && (
                <button
                  onClick={() => {
                    setMaterialSelecionado(null);
                    setDialogMov("ajuste");
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-amber-700 shadow"
                >
                  <Edit3 className="h-4 w-4" /> Ajuste
                </button>
              )}
              {permissoes.exportar && (
                <button
                  onClick={exportarCSV}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-4 w-4" /> Exportar
                </button>
              )}
              {permissoes.importar && (
                <button
                  onClick={() => setDialogImportar(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Upload className="h-4 w-4" /> Importar
                </button>
              )}
              {permissoes.cadastrarMaterial && (
                <button
                  onClick={() => setDialogMaterial(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Plus className="h-4 w-4" /> Novo Material
                </button>
              )}
              {permissoes.registrarAjuste && (
                <button
                  onClick={() => {
                    carregarDuplicados();
                    setDialogRevisar(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-purple-300 bg-white px-3 py-2 text-[13px] font-semibold text-purple-700 hover:bg-purple-50 shadow-sm dark:border-purple-600 dark:bg-slate-800 dark:text-purple-200 dark:hover:bg-slate-700"
                >
                  <AlertCircle className="h-4 w-4" /> Revisar
                </button>
              )}
              {permissoes.gerenciarCategorias && (
                <button
                  onClick={() => setDialogCategorias(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Settings className="h-4 w-4" /> Gerenciar Categorias
                </button>
              )}
            </>
          )}
          {aba === "compras" && permissoes.solicitarCompra && (
            <button
              onClick={() => setDialogCompra(true)}
              className="inline-flex items-center gap-1 rounded-md bg-[#0b3a73] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#1f7ad6] shadow"
            >
              <Plus className="h-4 w-4" /> Novo Pedido
            </button>
          )}
          {aba === "compras" && (
            <button
              onClick={() => setDialogImportarCompras(true)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-4 w-4" /> Atualizar Pedidos
            </button>
          )}
          {aba === "compras" && (
            <button
              onClick={exportarComprasXlsx}
              disabled={exportandoCompras}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {exportandoCompras ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {exportandoCompras ? "Exportando..." : "Exportar"}
            </button>
          )}
          {aba !== "estoque_sap" && (
            <button
              onClick={carregarDados}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              title="Atualizar dados do estoque"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {loading || !acessoVerificado || permissoesLoading ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <RefreshCw className="mr-2 h-5 w-5 animate-spin" /> Carregando...
        </div>
      ) : aba === "estoque" ? (
        <>
          {/* KPIs */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
            <div
              onClick={() => setFiltroKpi(filtroKpi === "sem_estoque" ? "" : "sem_estoque")}
              className={`cursor-pointer rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                filtroKpi === "sem_estoque"
                  ? "border-red-400 bg-red-100 ring-2 ring-red-300"
                  : "border-red-200 bg-red-50"
              }`}
            >
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-red-700">
                <AlertTriangle className="h-3 w-3" /> Crítico (Sem Estoque)
              </div>
              <div className="mt-1 text-3xl font-bold text-red-700">{kpis.semEstoque.length}</div>
              <div className="text-[11px] text-red-500">ruptura total, saldo = 0</div>
            </div>
            <div
              onClick={() => setFiltroKpi(filtroKpi === "baixo" ? "" : "baixo")}
              className={`cursor-pointer rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                filtroKpi === "baixo"
                  ? "border-orange-400 bg-orange-100 ring-2 ring-orange-300"
                  : "border-orange-200 bg-orange-50"
              }`}
            >
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-orange-600">
                <AlertTriangle className="h-3 w-3" /> Baixo Estoque
              </div>
              <div className="mt-1 text-3xl font-bold text-orange-600">{kpis.baixo.length}</div>
              <div className="text-[11px] text-orange-500">abaixo do mínimo, mas &gt; 0</div>
            </div>
            <div
              onClick={() => setFiltroKpi(filtroKpi === "atencao" ? "" : "atencao")}
              className={`cursor-pointer rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                filtroKpi === "atencao"
                  ? "border-amber-400 bg-amber-100 ring-2 ring-amber-300"
                  : "border-amber-200 bg-amber-50"
              }`}
            >
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-amber-600">
                <AlertCircle className="h-3 w-3" /> Atenção
              </div>
              <div className="mt-1 text-3xl font-bold text-amber-600">{kpis.atencao.length}</div>
              <div className="text-[11px] text-amber-500">próximos do mínimo</div>
            </div>
            <div
              onClick={() => setFiltroKpi("")}
              className={`cursor-pointer rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                !filtroKpi
                  ? "border-blue-400 bg-blue-50 ring-2 ring-blue-300"
                  : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
              }`}
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Box className="mr-1 inline h-3 w-3" /> Total Itens
              </div>
              <div className="mt-1 text-3xl font-bold text-[#0b3a73] dark:text-white">
                {kpis.total}
              </div>
              <div className="text-[11px] text-slate-400">materiais cadastrados</div>
            </div>
            <div
              onClick={() => setFiltroKpi(filtroKpi === "parados" ? "" : "parados")}
              className={`cursor-pointer rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                filtroKpi === "parados"
                  ? "border-slate-400 bg-slate-100 ring-2 ring-slate-300"
                  : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
              }`}
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <BarChart3 className="mr-1 inline h-3 w-3" /> Parados
              </div>
              <div className="mt-1 text-3xl font-bold text-slate-600 dark:text-slate-300">
                {kpis.parados.length}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">
                sem mov. há 3+ meses
              </div>
            </div>
            <div
              onClick={() => setFiltroKpi(filtroKpi === "critico_marcado" ? "" : "critico_marcado")}
              className={`cursor-pointer rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                filtroKpi === "critico_marcado"
                  ? "border-amber-400 bg-amber-100 ring-2 ring-amber-300"
                  : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
              }`}
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Star className="mr-1 inline h-3 w-3" /> Críticos marcados
              </div>
              <div className="mt-1 text-3xl font-bold text-amber-500">
                {materiais.filter((m) => m.material_critico).length}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">com flag manual</div>
            </div>
          </div>

          {/* Gráficos */}
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-[#0b3a73] dark:text-white">
                  Top 5 Mais Consumidos (mês)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={topConsumidos}
                      layout="vertical"
                      margin={{ left: 20, right: 20 }}
                      barCategoryGap={8}
                    >
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="descricao"
                        tick={{ fontSize: 10, width: 150 }}
                        width={150}
                      />
                      <Tooltip
                        formatter={(value: number) => `${value} un`}
                        labelFormatter={(
                          _l: string,
                          payload: { payload?: { descricaoCompleta?: string } }[],
                        ) => payload?.[0]?.payload?.descricaoCompleta || _l}
                      />
                      <Bar dataKey="qtd" fill="#0b3a73" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-[#0b3a73] dark:text-white">
                  Ranking de Destinos (mês)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <select
                    value={metricaDestino}
                    onChange={(e) =>
                      setMetricaDestino(e.target.value as "movimentacoes" | "quantidade")
                    }
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[12px] shadow-sm"
                  >
                    <option value="movimentacoes">Movimentações</option>
                    <option value="quantidade">Quantidade</option>
                  </select>
                  <select
                    value={filtroCategoriaDestino}
                    onChange={(e) => setFiltroCategoriaDestino(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[12px] shadow-sm"
                  >
                    <option value="TODAS">Todas categorias</option>
                    {categorias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-slate-400">
                    {metricaDestino === "movimentacoes"
                      ? "contagem de saídas"
                      : "soma de quantidades"}
                  </span>
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={topDestinos}
                      layout="vertical"
                      margin={{ left: 20, right: 20 }}
                      barCategoryGap={8}
                    >
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="destino"
                        tick={{ fontSize: 10 }}
                        width={160}
                      />
                      <Tooltip
                        formatter={(value: number) =>
                          metricaDestino === "movimentacoes"
                            ? `${value} movimentações`
                            : `${value} unidades`
                        }
                        labelFormatter={(
                          _l: string,
                          payload: { payload?: { destinoCompleto?: string } }[],
                        ) => payload?.[0]?.payload?.destinoCompleto || _l}
                      />
                      <Bar
                        dataKey="qtd"
                        fill={metricaDestino === "movimentacoes" ? "#1f7ad6" : "#f59e0b"}
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Ajustes do Mês */}
          <div className="mb-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-[#0b3a73] dark:text-white">
                  <Edit3 className="mr-1 inline h-4 w-4" /> Ajustes do Mês
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="mb-4 text-3xl font-bold text-amber-600">{ajustesMes.length}</div>
                {ajustesPorMotivo.length === 0 ? (
                  <p className="text-sm text-slate-400">Nenhum ajuste no período.</p>
                ) : (
                  <div className="space-y-2">
                    {ajustesPorMotivo.map((item) => (
                      <div key={item.motivo} className="flex items-center justify-between text-sm">
                        <span
                          className="truncate text-slate-600 dark:text-slate-300"
                          title={item.motivoCompleto}
                        >
                          {item.motivo}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {item.qtd}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Filtros */}
          <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por código ou descrição..."
                  className="min-h-11 w-full rounded-md border border-slate-300 pl-8 pr-8 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <select
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
                className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[14px] shadow-sm sm:w-auto dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="TODAS">Todas categorias</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value as StatusEstoque | "TODAS")}
                className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[14px] shadow-sm sm:w-auto dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="TODAS">Todos status</option>
                <option value="sem_estoque">Sem Estoque</option>
                <option value="baixo">Baixo Estoque</option>
                <option value="atencao">Atenção</option>
                <option value="normal">Normal</option>
              </select>
              {elevatoriaOptions.length > 0 && (
                <select
                  value={filtroElevatoria}
                  onChange={(e) => setFiltroElevatoria(e.target.value)}
                  className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[14px] shadow-sm sm:w-auto dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="">Todas elevatórias</option>
                  {elevatoriaOptions.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </select>
              )}
              <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filtroCritico}
                  onChange={(e) => setFiltroCritico(e.target.checked)}
                />
                <Star className="h-3.5 w-3.5 text-amber-500" /> Só críticos
              </label>
              {filtroSaldoNegativo && (
                <button
                  onClick={() => setFiltroSaldoNegativo(false)}
                  className="flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-1 text-[12px] font-semibold text-red-700 hover:bg-red-100"
                >
                  <AlertTriangle className="h-3 w-3" /> Saldo negativo ativo ✕
                </button>
              )}
            </div>
          </div>

          {/* Cards mobile */}
          <div className="mb-3 space-y-2 md:hidden">
            {materiaisFiltrados.map((m) => (
              <div
                key={m.cod_sap}
                className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <div className="mb-1 flex items-start justify-between gap-2">
                  <button
                    onClick={() => {
                      setMaterialSelecionado(m);
                      setDialogHistorico(true);
                    }}
                    className="min-w-0 text-left"
                  >
                    <div className="font-mono text-[12px] font-bold text-[#1f7ad6] dark:text-blue-400">
                      {m.cod_sap}
                    </div>
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                      {m.descricao}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Semaforo saldo={m.saldo_atual} minimo={m.estoque_minimo} />
                    {permissoes.editarConfigMaterial ? (
                      <button onClick={() => toggleCritico(m)} className="cursor-pointer">
                        {m.material_critico ? (
                          <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                        ) : (
                          <Star className="h-4 w-4 text-slate-300" />
                        )}
                      </button>
                    ) : m.material_critico ? (
                      <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                    ) : null}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px] text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-slate-400">Saldo: </span>
                    <span
                      className={`font-bold ${m.saldo_atual === 0 ? "text-red-700" : m.saldo_atual <= m.estoque_minimo ? "text-orange-600" : "text-emerald-600"}`}
                    >
                      {m.saldo_atual} {m.unidade_medida}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Mínimo: </span>
                    {m.estoque_minimo}
                  </div>
                  <div className="truncate">
                    <span className="text-slate-400">Categoria: </span>
                    {getCategoriaNome(m)}
                  </div>
                  <div className="truncate">
                    <span className="text-slate-400">Local: </span>
                    {m.local_armazenagem || "—"}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {permissoes.registrarEntrada && (
                    <button
                      onClick={() => {
                        setMaterialSelecionado(m);
                        setDialogMov("entrada");
                      }}
                      className="inline-flex min-h-9 items-center gap-1 rounded bg-emerald-100 px-2.5 py-1.5 text-[12px] font-bold text-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" /> Entrada
                    </button>
                  )}
                  {permissoes.registrarSaida && (
                    <button
                      onClick={() => {
                        setMaterialSelecionado(m);
                        setDialogMov("saida");
                      }}
                      className="inline-flex min-h-9 items-center gap-1 rounded bg-red-100 px-2.5 py-1.5 text-[12px] font-bold text-red-700"
                    >
                      <Minus className="h-3.5 w-3.5" /> Saída
                    </button>
                  )}
                  {permissoes.solicitarCompra && (
                    <button
                      onClick={() => {
                        setSolicitarRcMaterial(m);
                        setSolicitarRcQtd(1);
                        setDialogSolicitarRc(true);
                      }}
                      className="inline-flex min-h-9 items-center gap-1 rounded bg-orange-100 px-2.5 py-1.5 text-[12px] font-bold text-orange-700"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" /> RC
                    </button>
                  )}
                </div>
              </div>
            ))}
            {materiaisFiltrados.length === 0 && (
              <div className="py-8 text-center text-slate-400">Nenhum material encontrado.</div>
            )}
          </div>

          {/* Tabela */}
          <div className="hidden rounded-xl border border-slate-200 bg-white shadow-sm md:block dark:border-slate-700 dark:bg-slate-800">
            <div className="max-h-[600px] overflow-auto">
              <table className="min-w-[900px] w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-[#eaf3fb] text-[12px] text-[#0b3a73] z-10 dark:bg-slate-800 dark:text-slate-200">
                  <tr>
                    {[
                      ["cod_sap", "Código SAP"],
                      ["descricao", "Descrição"],
                      ["categoria", "Categoria"],
                      ["saldo_atual", "Saldo"],
                      ["estoque_minimo", "Mínimo"],
                      ["fabricante", "Fabricante"],
                      ["local_armazenagem", "Local"],
                      ["vinculo_elevatoria", "Elevatória"],
                    ].map(([k, label]) => (
                      <th
                        key={k}
                        className="cursor-pointer whitespace-nowrap px-2 py-2 font-semibold hover:underline"
                        onClick={() => toggleSort(k)}
                      >
                        {label} {sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : ""}
                      </th>
                    ))}
                    <th className="px-2 py-2 font-semibold">Status</th>
                    <th className="px-2 py-2 font-semibold">Crítico</th>
                    <th className="px-2 py-2 font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {materiaisFiltrados.map((m) => (
                    <tr
                      key={m.cod_sap}
                      className="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-750"
                    >
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[12px] text-[#1f7ad6] font-bold dark:text-blue-400">
                        {m.cod_sap}
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          onClick={() => {
                            setMaterialSelecionado(m);
                            setDialogHistorico(true);
                          }}
                          className="hover:underline text-left"
                        >
                          {m.descricao}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {permissoes.editarConfigMaterial ? (
                          <select
                            value={m.categoria_id || ""}
                            onChange={(e) =>
                              handleAtualizarCategoria(m.cod_sap, Number(e.target.value))
                            }
                            className="rounded border border-slate-300 px-1 py-0.5 text-[11px]"
                          >
                            {categoriasAtivas.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.nome}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            {getCategoriaNome(m)}
                          </Badge>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap px-2 py-1.5 font-bold text-base ${m.saldo_atual === 0 ? "text-red-700" : m.saldo_atual <= m.estoque_minimo ? "text-orange-600" : m.saldo_atual <= m.estoque_minimo * 1.2 ? "text-amber-600" : "text-emerald-600"}`}
                      >
                        {m.saldo_atual}{" "}
                        <span className="text-[10px] font-normal text-slate-400">
                          {m.unidade_medida}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {permissoes.editarConfigMaterial && editandoMinimo === m.cod_sap ? (
                          <input
                            type="number"
                            value={editandoValor}
                            onChange={(e) => setEditandoValor(e.target.value)}
                            onBlur={() => {
                              const v = parseFloat(editandoValor);
                              if (!isNaN(v) && v >= 0) {
                                salvarMinimo(m.cod_sap, v);
                              }
                              setEditandoMinimo(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                              if (e.key === "Escape") setEditandoMinimo(null);
                            }}
                            className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-[13px] text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            autoFocus
                          />
                        ) : permissoes.editarConfigMaterial ? (
                          <button
                            onClick={() => iniciarEdicaoMinimo(m.cod_sap, m.estoque_minimo)}
                            className="cursor-pointer rounded px-1 py-0.5 text-slate-600 hover:bg-slate-100 hover:text-[#0b3a73] dark:text-slate-300 dark:hover:bg-slate-700"
                            title="Clique para editar"
                          >
                            {m.estoque_minimo}
                          </button>
                        ) : (
                          <span className="text-slate-600 dark:text-slate-300">
                            {m.estoque_minimo}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                        {m.fabricante}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                        {m.local_armazenagem}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                        {m.vinculo_elevatoria}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <Semaforo saldo={m.saldo_atual} minimo={m.estoque_minimo} />
                      </td>
                      <td className="px-2 py-1.5">
                        {permissoes.editarConfigMaterial ? (
                          <button
                            onClick={() => toggleCritico(m)}
                            className="cursor-pointer"
                            title={m.material_critico ? "Remover crítico" : "Marcar como crítico"}
                          >
                            {m.material_critico ? (
                              <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                            ) : (
                              <Star className="h-4 w-4 text-slate-300 hover:text-amber-400" />
                            )}
                          </button>
                        ) : m.material_critico ? (
                          <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                        ) : (
                          <Star className="h-4 w-4 text-slate-300" />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          {permissoes.registrarEntrada && (
                            <button
                              onClick={() => {
                                setMaterialSelecionado(m);
                                setDialogMov("entrada");
                              }}
                              className="rounded bg-emerald-100 px-1.5 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-200 cursor-pointer"
                              title="Entrada"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          )}
                          {permissoes.registrarSaida && (
                            <button
                              onClick={() => {
                                setMaterialSelecionado(m);
                                setDialogMov("saida");
                              }}
                              className="rounded bg-red-100 px-1.5 py-1 text-[10px] font-bold text-red-700 hover:bg-red-200 cursor-pointer"
                              title="Saída"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setMaterialSelecionado(m);
                              setDialogHistorico(true);
                            }}
                            className="rounded bg-blue-100 px-1.5 py-1 text-[10px] font-bold text-blue-700 hover:bg-blue-200 cursor-pointer"
                            title="Histórico"
                          >
                            <Eye className="h-3 w-3" />
                          </button>
                          {permissoes.solicitarCompra && (
                            <button
                              onClick={() => {
                                setSolicitarRcMaterial(m);
                                setSolicitarRcQtd(1);
                                setDialogSolicitarRc(true);
                              }}
                              className="rounded bg-orange-100 px-1.5 py-1 text-[10px] font-bold text-orange-700 hover:bg-orange-200 cursor-pointer"
                              title="Solicitar RC"
                            >
                              <ShoppingCart className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {materiaisFiltrados.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-400">
                        Nenhum material encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : aba === "equipamentos" ? (
        <Suspense fallback={null}>
          <LazyEquipamentosTab />
        </Suspense>
      ) : aba === "estoque_sap" && permissoes.sapVer ? (
        <Suspense
          fallback={
            <div className="flex justify-center py-12">
              <RefreshCw className="h-5 w-5 animate-spin text-slate-400" />
            </div>
          }
        >
          <LazyEstoqueSapTab />
        </Suspense>
      ) : aba === "compras" ? (
        /* ---------- ABA COMPRAS ---------- */
        <>
          {/* KPIs Compras */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              onClick={() => setDialogRcEmFila(true)}
              className="rounded-xl border border-blue-200 bg-blue-50 p-4 shadow-sm text-left hover:bg-blue-100 transition-all"
            >
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-blue-600">
                <ShoppingCart className="h-3 w-3" /> RC em Fila
              </div>
              <div className="mt-1 text-3xl font-bold text-blue-600">
                {compras.filter((c) => c.rc_em_fila).length}
              </div>
              <div className="text-[11px] text-blue-500">solicitações pendentes</div>
            </button>
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm">
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-red-600">
                <AlertTriangle className="h-3 w-3" /> Críticos sem pedido
              </div>
              <div className="mt-1 text-3xl font-bold text-red-600">
                {itensCriticosSemPedido.length}
              </div>
              <div className="text-[11px] text-red-500">itens críticos sem compra</div>
            </div>
            <button
              onClick={() => setFiltroAguardandoRetirada((v) => !v)}
              className={`rounded-xl border p-4 shadow-sm text-left transition-all ${filtroAguardandoRetirada ? "border-amber-400 bg-amber-100 ring-2 ring-amber-300" : "border-amber-200 bg-amber-50 hover:bg-amber-100"}`}
            >
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-amber-600">
                <Package className="h-3 w-3" /> Aguardando retirada
              </div>
              <div className="mt-1 text-3xl font-bold text-amber-600">
                {compras.filter((c) => c.chegou && !c.foi_retirado).length}
              </div>
              <div className="text-[11px] text-amber-500">chegou, não retirado</div>
            </button>
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 shadow-sm">
              <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-orange-600">
                <Clock className="h-3 w-3" /> Atrasados
              </div>
              <div className="mt-1 text-3xl font-bold text-orange-600">
                {comprasComAtraso.length}
              </div>
              <div className="text-[11px] text-orange-500">remessa vencida</div>
            </div>
          </div>

          {/* Filtros */}
          <div className="mb-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:flex-wrap sm:items-center dark:border-slate-700 dark:bg-slate-800">
            <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filtroBuscaCompra}
                onChange={(e) => setFiltroBuscaCompra(e.target.value)}
                placeholder="Pesquisar por descrição, SAP, fornecedor..."
                className="w-full rounded-lg border border-slate-300 pl-8 pr-2 py-1.5 text-[12px] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              />
            </div>
            <select
              value={filtroStatusCompra}
              onChange={(e) => setFiltroStatusCompra(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-[12px] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="TODOS">Todos os status</option>
              {Object.keys(comprasPorStatus)
                .sort()
                .map((s) => (
                  <option key={s} value={s}>
                    {s} ({comprasPorStatus[s].length})
                  </option>
                ))}
            </select>
            <select
              value={filtroCompradorCompra}
              onChange={(e) => setFiltroCompradorCompra(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-[12px] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="TODOS">Todos os compradores</option>
              {compradoresCompra.map((c) => (
                <option key={c} value={c!}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={filtroChegou}
              onChange={(e) => setFiltroChegou(e.target.value as typeof filtroChegou)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-[12px] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="TODOS">Chegou: Todos</option>
              <option value="sim">Chegou: Sim</option>
              <option value="nao">Chegou: Não</option>
            </select>
            <select
              value={filtroRetirado}
              onChange={(e) => setFiltroRetirado(e.target.value as typeof filtroRetirado)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-[12px] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="TODOS">Retirado: Todos</option>
              <option value="sim">Retirado: Sim</option>
              <option value="nao">Retirado: Não</option>
            </select>
            <select
              value={filtroFila}
              onChange={(e) => setFiltroFila(e.target.value as typeof filtroFila)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-[12px] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="TODOS">Fila: Todos</option>
              <option value="sim">Em fila: Sim</option>
              <option value="nao">Em fila: Não</option>
            </select>
            <span className="self-center text-[11px] text-slate-400">
              {comprasFiltradas.length} de {compras.length} registros
            </span>
          </div>

          {/* Tabela de Compras */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  <th className="px-2 py-2 w-8"></th>
                  <th className="px-2 py-2">Requisição</th>
                  <th className="px-2 py-2">Pedido</th>
                  <th className="px-2 py-2">Item</th>
                  <th className="px-2 py-2">Cód. SAP</th>
                  <th className="px-2 py-2">Descrição</th>
                  <th className="px-2 py-2 text-right">Qtde</th>
                  <th className="px-2 py-2">Status Geral</th>
                  <th className="px-2 py-2">Fornecedor</th>
                  <th className="px-2 py-2 text-center">Chegou?</th>
                  <th className="px-2 py-2 text-center">Retirado?</th>
                  <th className="px-2 py-2 text-center">Data de Chegada</th>
                  <th className="px-2 py-2 text-right">Vlr Unit.</th>
                  <th className="px-2 py-2 text-right">Vlr Total</th>
                  <th className="px-2 py-2 text-center">Data prevista</th>
                  <th className="px-2 py-2 text-right">Dias aberto</th>
                  <th className="px-2 py-2 text-right">Dias p/ retirar</th>
                  <th className="px-2 py-2 w-8"></th>
                </tr>
              </thead>
              <tbody>
                {comprasFiltradas.map((c) => {
                  const diasAberto = diasEntre(
                    c.dt_criacao_rc,
                    c.chegou && c.data_chegou ? c.data_chegou : hojeISO(),
                  );

                  const diasParaRetirar =
                    c.chegou && c.data_chegou && c.foi_retirado && c.data_retirado
                      ? diasEntre(c.data_chegou, c.data_retirado)
                      : null;
                  const editando = editandoCompraId === c.id;
                  return (
                    <tr
                      key={c.id}
                      className="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-750"
                    >
                      <td className="px-2 py-1.5">
                        <button
                          onClick={() => setDialogDetalheCompra(c)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                          title="Ver detalhes"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[#1f7ad6] dark:text-blue-400">
                        {c.requisicao || "—"}
                      </td>
                      <td className="px-2 py-1.5">
                        {editando && editandoCampo === "pedido" ? (
                          <input
                            type="text"
                            value={editandoValorCompra}
                            onChange={(e) => setEditandoValorCompra(e.target.value)}
                            onBlur={() =>
                              handleUpdateCompra(c.id, { pedido: editandoValorCompra || null })
                            }
                            onKeyDown={(e) =>
                              e.key === "Enter" &&
                              handleUpdateCompra(c.id, { pedido: editandoValorCompra || null })
                            }
                            className="w-full min-w-[100px] rounded border border-blue-300 px-1 py-0.5 text-[12px]"
                            autoFocus
                          />
                        ) : (
                          <span
                            className="cursor-pointer text-blue-600 hover:underline"
                            onClick={(e) => {
                              if (e.ctrlKey || e.metaKey) return;
                              setEditandoCompraId(c.id);
                              setEditandoCampo("pedido");
                              setEditandoValorCompra(c.pedido || "");
                            }}
                          >
                            {c.pedido || "—"}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">{c.item_rc || "—"}</td>
                      <td className="px-2 py-1.5 font-mono font-bold">{c.cod_sap || "—"}</td>
                      <td
                        className="max-w-[200px] truncate px-2 py-1.5 text-slate-600 dark:text-slate-300"
                        title={c.descricao_material || ""}
                      >
                        {c.descricao_material || "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right font-bold">{c.qtde_rc ?? "—"}</td>
                      <td className="px-2 py-1.5">
                        <select
                          value={c.status_geral || ""}
                          onChange={(e) => handleCompraStatus(c.id, e.target.value as StatusCompra)}
                          className={`max-w-[140px] rounded border px-1 py-0.5 text-[10px] font-semibold ${(c.status_geral && STATUS_COMPRA_CORES[c.status_geral]) || "bg-slate-100 text-slate-600"} cursor-pointer`}
                        >
                          <option value="">Sem status</option>
                          {Object.keys(STATUS_COMPRA_CORES)
                            .sort()
                            .map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td
                        className="max-w-[150px] truncate px-2 py-1.5 text-slate-500 dark:text-slate-400"
                        title={c.fornecedor || ""}
                      >
                        {c.fornecedor || "—"}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        {permissoes.gerenciarCompras ? (
                          <input
                            type="checkbox"
                            checked={c.chegou}
                            onChange={() => handleToggleChegou(c.id, c.chegou)}
                            className="cursor-pointer"
                          />
                        ) : (
                          <span>{c.chegou ? "✓" : "—"}</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        {permissoes.gerenciarCompras ? (
                          <input
                            type="checkbox"
                            checked={c.foi_retirado}
                            onChange={() =>
                              handleToggleFoiRetirado(c.id, c.foi_retirado, c.afeta_saldo)
                            }
                            className="cursor-pointer"
                          />
                        ) : (
                          <span>{c.foi_retirado ? "✓" : "—"}</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-center">{c.data_chegou || "—"}</td>
                      <td className="px-2 py-1.5 text-right text-slate-600 dark:text-slate-300">
                        {c.valor_unitario !== null && c.valor_unitario !== undefined
                          ? `R$ ${Number(c.valor_unitario).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right text-slate-600 dark:text-slate-300 font-semibold">
                        {c.valor_total !== null && c.valor_total !== undefined
                          ? `R$ ${Number(c.valor_total).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : "—"}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        {editando && editandoCampo === "data_prevista" ? (
                          <input
                            type="date"
                            value={editandoValorCompra}
                            onChange={(e) => setEditandoValorCompra(e.target.value)}
                            onBlur={() =>
                              handleUpdateCompra(c.id, {
                                data_prevista: editandoValorCompra || null,
                              })
                            }
                            onKeyDown={(e) =>
                              e.key === "Enter" &&
                              handleUpdateCompra(c.id, {
                                data_prevista: editandoValorCompra || null,
                              })
                            }
                            className="w-full rounded border border-blue-300 px-1 py-0.5 text-[12px]"
                            autoFocus
                          />
                        ) : (
                          <span
                            className="cursor-pointer text-slate-600 hover:underline"
                            onClick={(e) => {
                              if (e.ctrlKey || e.metaKey) return;
                              setEditandoCompraId(c.id);
                              setEditandoCampo("data_prevista");
                              setEditandoValorCompra(c.data_prevista || "");
                            }}
                          >
                            {c.data_prevista || "—"}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <div className="flex flex-col items-end gap-0.5">
                          <DataRcCell
                            compra={c}
                            itensNaRc={itensNaRc(c)}
                            podeEditar={permissoes.gerenciarCompras}
                            onSalvar={salvarDataRc}
                          />
                          {diasAberto !== null ? (
                            <span
                              className={
                                diasAberto > 30
                                  ? "font-bold text-red-600"
                                  : diasAberto > 15
                                    ? "text-orange-500"
                                    : "text-slate-500"
                              }
                            >
                              {diasAberto}d
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        {diasParaRetirar !== null ? (
                          <span>{diasParaRetirar}d</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          onClick={() => handleExcluirCompra(c.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-100 hover:text-red-600 cursor-pointer"
                          title="Excluir RC"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {comprasFiltradas.length === 0 && (
                  <tr>
                    <td colSpan={17} className="py-8 text-center text-slate-400">
                      Nenhuma compra encontrada com os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* ---------- ABA REGISTROS ---------- */
        <AbaRegistros movimentacoes={movimentacoes} materiais={materiais} categorias={categorias} />
      )}

      {/* Dialogs */}
      <Dialog
        open={dialogMov === "entrada"}
        onOpenChange={(open) => {
          if (!open) setDialogMov(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-emerald-700">
              <Plus className="mr-1 inline h-4 w-4" /> Registrar Entrada
            </DialogTitle>
          </DialogHeader>
          <FormEntrada />
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogMov === "saida"}
        onOpenChange={(open) => {
          if (!open) setDialogMov(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-700">
              <Minus className="mr-1 inline h-4 w-4" /> Registrar Saída
            </DialogTitle>
          </DialogHeader>
          <FormSaida />
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogMov === "ajuste"}
        onOpenChange={(open) => {
          if (!open) setDialogMov(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-amber-700">
              <Edit3 className="mr-1 inline h-4 w-4" /> Ajuste de Estoque
            </DialogTitle>
          </DialogHeader>
          <FormAjuste />
        </DialogContent>
      </Dialog>

      <Dialog open={dialogHistorico} onOpenChange={setDialogHistorico}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <Eye className="mr-1 inline h-4 w-4" /> Histórico do Material
            </DialogTitle>
          </DialogHeader>
          {materialSelecionado && <HistoricoMaterial material={materialSelecionado} />}
        </DialogContent>
      </Dialog>

      {/* Dialog Detalhe da Compra */}
      <Dialog
        open={!!dialogDetalheCompra}
        onOpenChange={(o) => {
          if (!o) setDialogDetalheCompra(null);
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-blue-700">
              <Eye className="mr-1 inline h-4 w-4" /> Detalhes da Compra
            </DialogTitle>
          </DialogHeader>
          {dialogDetalheCompra && (
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
              <LabelValor label="Requisição" valor={dialogDetalheCompra.requisicao?.toString()} />
              <LabelValor label="Item RC" valor={dialogDetalheCompra.item_rc?.toString()} />
              <LabelValor label="Pedido" valor={dialogDetalheCompra.pedido} />
              <LabelValor label="Cód. SAP" valor={dialogDetalheCompra.cod_sap} />
              <div className="col-span-2">
                <LabelValor label="Descrição" valor={dialogDetalheCompra.descricao_material} />
              </div>
              <LabelValor label="Quantidade" valor={dialogDetalheCompra.qtde_rc?.toString()} />
              <LabelValor label="Depósito" valor={dialogDetalheCompra.deposito_rc} />
              <LabelValor label="Status" valor={dialogDetalheCompra.status_geral} />
              <LabelValor label="Fornecedor" valor={dialogDetalheCompra.fornecedor} />
              <LabelValor label="Comprador" valor={dialogDetalheCompra.comprador_cotacao} />
              <LabelValor label="Solicitante" valor={dialogDetalheCompra.solicitante} />
              <LabelValor label="Previsão de uso" valor={dialogDetalheCompra.previsao_uso} />
              <div className="grid gap-1">
                <span className="text-xs text-muted-foreground">Dt. criação RC</span>
                <DataRcCell
                  compra={dialogDetalheCompra}
                  itensNaRc={itensNaRc(dialogDetalheCompra)}
                  podeEditar={permissoes.gerenciarCompras}
                  onSalvar={salvarDataRc}
                />
              </div>
              <LabelValor label="Dt. aprovação RC" valor={dialogDetalheCompra.dt_aprovacao_rc} />
              <LabelValor
                label="Dt. criação pedido"
                valor={dialogDetalheCompra.dt_criacao_pedido}
              />
              <LabelValor label="Dt. remessa" valor={dialogDetalheCompra.dt_remessa_pedido} />
              <LabelValor label="Data confirmada" valor={dialogDetalheCompra.data_confirmada} />
              <LabelValor label="Data prevista" valor={dialogDetalheCompra.data_prevista} />
              <LabelValor label="Emissão NF" valor={dialogDetalheCompra.emissao_nf} />
              <LabelValor label="Dt. pagamento" valor={dialogDetalheCompra.dt_pagamento} />
              <LabelValor label="Chegou" valor={dialogDetalheCompra.chegou ? "Sim" : "Não"} />
              <LabelValor label="Data chegou" valor={dialogDetalheCompra.data_chegou} />
              <LabelValor
                label="Retirado"
                valor={dialogDetalheCompra.foi_retirado ? "Sim" : "Não"}
              />
              <LabelValor label="Data retirado" valor={dialogDetalheCompra.data_retirado} />
              <LabelValor
                label="Fila"
                valor={
                  dialogDetalheCompra.rc_em_fila
                    ? `Sim (${dialogDetalheCompra.status_fila || "Pendente"})`
                    : "Não"
                }
              />
              <LabelValor label="Criado por" valor={dialogDetalheCompra.criado_por} />
              <div className="col-span-2">
                <LabelValor label="Observação" valor={dialogDetalheCompra.observacao} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogCompra} onOpenChange={setDialogCompra}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <ShoppingCart className="mr-1 inline h-4 w-4" /> Nova Solicitação de Compra
            </DialogTitle>
          </DialogHeader>
          <FormNovaCompra />
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogDataRetirada !== null}
        onOpenChange={(o) => {
          if (!o) setDialogDataRetirada(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <CheckCircle2 className="mr-1 inline h-4 w-4" /> Confirmar Retirada
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-2 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Data da retirada
              </span>
              <input
                type="date"
                value={dataRetiradaInput}
                onChange={(e) => setDataRetiradaInput(e.target.value)}
                className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              />
            </label>
            {(() => {
              const reg = compras.find((c) => c.id === dialogDataRetirada);
              if (reg?.afeta_saldo) {
                return (
                  <p className="rounded-md bg-emerald-50 p-2 text-[12px] text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400">
                    Esta compra afeta o estoque. Uma entrada automática será registrada ao
                    confirmar.
                  </p>
                );
              }
              return (
                <p className="rounded-md bg-slate-50 p-2 text-[12px] text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                  Esta é uma compra importada (histórico). Nenhuma entrada no estoque será gerada.
                </p>
              );
            })()}
            <button
              onClick={confirmarRetirada}
              className="rounded-md bg-[#0b3a73] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#1f7ad6]"
            >
              Confirmar Retirada
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogDataChegada !== null}
        onOpenChange={(o) => {
          if (!o) {
            setDialogDataChegada(null);
            setChegadaValorUnitario("");
            setChegadaQtdeRecebida("");
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <CheckCircle2 className="mr-1 inline h-4 w-4" /> Confirmar Chegada
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-2 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Data da chegada
              </span>
              <input
                type="date"
                value={dataChegadaInput}
                onChange={(e) => setDataChegadaInput(e.target.value)}
                className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Valor Unitário (R$) <span className="text-red-500">*</span>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={chegadaValorUnitario}
                onChange={(e) => setChegadaValorUnitario(e.target.value)}
                placeholder="0,00"
                required
                className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Qtde Recebida
              </span>
              <input
                type="number"
                min="1"
                value={chegadaQtdeRecebida}
                onChange={(e) => setChegadaQtdeRecebida(e.target.value)}
                className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              />
            </label>
            <div className="grid gap-1">
              <label className="text-xs font-semibold text-foreground" htmlFor="criacao-rc-chegada">
                Data de criação da RC
              </label>
              {editarCriacaoChegada ? (
                <Input
                  id="criacao-rc-chegada"
                  type="date"
                  max={hojeISO()}
                  value={criacaoChegadaInput}
                  onChange={(e) => setCriacaoChegadaInput(e.target.value)}
                />
              ) : (
                <div className="flex items-center gap-2">
                  <span>{formatarDataPura(criacaoChegadaInput)}</span>
                  <Button variant="ghost" size="sm" onClick={() => setEditarCriacaoChegada(true)}>
                    Alterar
                  </Button>
                </div>
              )}
              {erroChegada ? (
                <p className="text-xs text-destructive">{erroChegada}</p>
              ) : tempoChegada !== null ? (
                <p className="text-xs text-muted-foreground">
                  Tempo até a chegada: {tempoChegada} dias
                </p>
              ) : null}
            </div>
            <Button
              onClick={confirmarChegada}
              disabled={
                salvandoChegada ||
                !chegadaValorUnitario.trim() ||
                !dataChegadaInput ||
                !!erroChegada
              }
            >
              Confirmar Chegada
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogImportar} onOpenChange={setDialogImportar}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <Upload className="mr-1 inline h-4 w-4" /> Importar Materiais (CSV)
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 text-sm text-slate-600 dark:text-slate-300">
            <p className="mb-2">
              Formato esperado:{" "}
              <code className="rounded bg-slate-100 px-1 text-xs dark:bg-slate-700 dark:text-slate-200">
                cod_sap, descricao, unidade_medida, categoria, fabricante, local_armazenagem,
                estoque_minimo, material_critico, vinculo_elevatoria, saldo_atual
              </code>
            </p>
            <p className="mb-4 text-xs text-slate-400">
              O campo <code>categoria</code> aceita o nome da categoria (ex: Elétrico) ou ID.
              Materiais com mesmo <code>cod_sap</code> serão atualizados.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleImportarCSV}
              className="block w-full text-sm file:mr-2 file:rounded file:border-0 file:bg-[#0b3a73] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#1f7ad6]"
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogCategorias} onOpenChange={setDialogCategorias}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <Tag className="mr-1 inline h-4 w-4" /> Gerenciar Categorias
            </DialogTitle>
          </DialogHeader>
          <GerenciarCategorias />
        </DialogContent>
      </Dialog>

      <Dialog open={dialogMaterial} onOpenChange={setDialogMaterial}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <Package className="mr-1 inline h-4 w-4" /> Cadastrar Material
            </DialogTitle>
          </DialogHeader>
          <FormNovoMaterial />
        </DialogContent>
      </Dialog>

      {/* Dialog RC em Fila */}
      <Dialog
        open={dialogRcEmFila}
        onOpenChange={(open) => {
          setDialogRcEmFila(open);
          if (!open) {
            setShowAddFila(false);
            setFilaStatusConfirmId(null);
          }
        }}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-blue-700">
              <ShoppingCart className="mr-1 inline h-4 w-4" /> RCs em Fila
            </DialogTitle>
          </DialogHeader>

          {/* Botão Adicionar Fila */}
          {permissoes.solicitarCompra && !showAddFila && (
            <button
              onClick={() => {
                setShowAddFila(true);
                setFilaDescricao("");
                setFilaQtde(1);
                setFilaDeposito("DP98");
                setFilaSolicitante("");
                setFilaPrevisao("");
                setFilaObs("");
                setFilaCodSap("");
              }}
              className="mb-3 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Adicionar fila
            </button>
          )}

          {/* Indicador visual de progresso */}
          {(() => {
            const filaItems = compras.filter((c) => c.rc_em_fila);
            const pendentes = filaItems.filter(
              (c) => (c.status_fila || "Pendente") === "Pendente",
            ).length;
            const emAndamento = filaItems.filter((c) => c.status_fila === "Em Andamento").length;
            const rcCriada = filaItems.filter((c) => c.status_fila === "RC Criada").length;
            return (
              <div className="mb-3 flex flex-wrap gap-2 text-xs">
                {pendentes > 0 && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                    {pendentes} Pendente{pendentes !== 1 ? "s" : ""}
                  </span>
                )}
                {emAndamento > 0 && (
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                    {emAndamento} Em Andamento
                  </span>
                )}
                {rcCriada > 0 && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                    {rcCriada} RC Criada{rcCriada !== 1 ? "s" : ""}
                  </span>
                )}
                {pendentes === 0 && emAndamento === 0 && rcCriada === 0 && (
                  <span className="text-slate-400">Nenhum item na fila</span>
                )}
              </div>
            );
          })()}

          {/* Formulário Adicionar Fila */}
          {showAddFila && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/20">
              <h4 className="mb-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                Nova solicitação na fila
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Cód. SAP (opcional)
                  <input
                    value={filaCodSap}
                    onChange={(e) => setFilaCodSap(e.target.value)}
                    placeholder="Deixe em branco se for novo"
                    className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Descrição do material *
                  <input
                    value={filaDescricao}
                    onChange={(e) => setFilaDescricao(e.target.value)}
                    className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Quantidade *
                  <input
                    type="number"
                    min={1}
                    value={filaQtde}
                    onChange={(e) => setFilaQtde(Number(e.target.value) || 0)}
                    className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Depósito
                  <select
                    value={filaDeposito}
                    onChange={(e) => setFilaDeposito(e.target.value)}
                    className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="DP98">DP98</option>
                    <option value="DP96">DP96</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Solicitante
                  <input
                    value={filaSolicitante}
                    onChange={(e) => setFilaSolicitante(e.target.value)}
                    placeholder={profile?.nome_completo || user?.email || ""}
                    className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Previsão de uso
                  <input
                    value={filaPrevisao}
                    onChange={(e) => setFilaPrevisao(e.target.value)}
                    className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </label>
              </div>
              <label className="mt-3 flex flex-col gap-1 text-xs font-semibold text-slate-600">
                Observação
                <textarea
                  value={filaObs}
                  onChange={(e) => setFilaObs(e.target.value)}
                  className="min-h-16 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                />
              </label>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() =>
                    handleAdicionarFila({
                      descricao: filaDescricao,
                      qtde: filaQtde,
                      deposito: filaDeposito,
                      solicitante: filaSolicitante,
                      previsao_uso: filaPrevisao,
                      observacao: filaObs,
                      cod_sap: filaCodSap || undefined,
                    })
                  }
                  disabled={!filaDescricao.trim() || filaQtde <= 0}
                  className="rounded-md bg-emerald-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="mr-1 inline h-4 w-4" /> Adicionar
                </button>
                <button
                  onClick={() => setShowAddFila(false)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Sort controls */}
          {compras.filter((c) => c.rc_em_fila).length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Ordenar:</span>
              {[
                { key: "descricao", label: "Alfabética" },
                { key: "data", label: "Data" },
                { key: "status", label: "Status" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => {
                    if (filaSortKey === opt.key) {
                      setFilaSortDir((d) => (d === "asc" ? "desc" : "asc"));
                    } else {
                      setFilaSortKey(opt.key as typeof filaSortKey);
                      setFilaSortDir("asc");
                    }
                  }}
                  className={`rounded-md border px-2 py-1 font-medium transition-colors cursor-pointer ${
                    filaSortKey === opt.key
                      ? "border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400"
                      : "border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                >
                  {opt.label} {filaSortKey === opt.key && (filaSortDir === "asc" ? "↑" : "↓")}
                </button>
              ))}
            </div>
          )}

          {/* Lista da fila */}
          <div className="grid gap-2 text-sm">
            {compras.filter((c) => c.rc_em_fila).length === 0 ? (
              <p className="text-slate-400">Nenhuma RC em fila no momento.</p>
            ) : (
              compras
                .filter((c) => c.rc_em_fila)
                .sort((a, b) => {
                  const dir = filaSortDir === "asc" ? 1 : -1;
                  if (filaSortKey === "descricao") {
                    const av = (a.descricao_material || "").toLowerCase();
                    const bv = (b.descricao_material || "").toLowerCase();
                    return av.localeCompare(bv) * dir;
                  }
                  if (filaSortKey === "status") {
                    const av = a.status_fila || "Pendente";
                    const bv = b.status_fila || "Pendente";
                    return av.localeCompare(bv) * dir;
                  }
                  return (
                    ((b.dt_criacao_rc || "") > (a.dt_criacao_rc || "") ? 1 : -1) *
                    (dir === 1 ? 1 : -1)
                  );
                })
                .map((c) => {
                  const STATUS_FILA_STAGES = ["Pendente", "Em Andamento", "RC Criada"] as const;
                  type StatusFila = (typeof STATUS_FILA_STAGES)[number];
                  const currentStatus = (c.status_fila || "Pendente") as StatusFila;
                  const STATUS_FILA_CORES: Record<StatusFila, string> = {
                    Pendente: "bg-amber-100 text-amber-700 border-amber-200",
                    "Em Andamento": "bg-blue-100 text-blue-700 border-blue-200",
                    "RC Criada": "bg-emerald-100 text-emerald-700 border-emerald-200",
                  };
                  const handleBadgeClick = (e: React.MouseEvent) => {
                    if (!permissoes.gerenciarFila) return;
                    e.preventDefault();
                    if (e.button === 2) {
                      // Botão direito = voltar
                      voltarStatusFila(c.id, currentStatus);
                    } else {
                      // Botão esquerdo = avançar
                      avancarStatusFila(c.id, currentStatus);
                    }
                  };
                  const handleContextMenu = (e: React.MouseEvent) => {
                    e.preventDefault();
                  };
                  return (
                    <div key={c.id}>
                      <div className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700 dark:bg-slate-800">
                        <span className="font-mono text-sm font-bold text-blue-600">
                          {c.requisicao || "—"}
                        </span>
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          Item {c.item_rc}
                        </span>
                        <span className="flex-1 truncate text-slate-600 dark:text-slate-300">
                          {c.descricao_material || "—"}
                        </span>
                        {filaEditQtd === c.id ? (
                          <span className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              defaultValue={c.qtde_rc ?? 1}
                              autoFocus
                              className="w-20 rounded-md border border-blue-300 px-2 py-1 text-[13px] shadow-sm dark:border-blue-600 dark:bg-slate-700 dark:text-slate-200"
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  handleAlterarQtdeFila(
                                    c.id,
                                    Number((e.target as HTMLInputElement).value),
                                  );
                                }
                                if (e.key === "Escape") setFilaEditQtd(null);
                              }}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val > 0 && val !== c.qtde_rc) {
                                  handleAlterarQtdeFila(c.id, val);
                                } else {
                                  setFilaEditQtd(null);
                                }
                              }}
                            />
                          </span>
                        ) : (
                          <span className="font-bold">{c.qtde_rc ?? "—"}</span>
                        )}
                        {permissoes.solicitarCompra && filaEditQtd !== c.id && (
                          <button
                            onClick={() => setFilaEditQtd(c.id)}
                            className="rounded p-0.5 text-slate-400 hover:text-blue-600 cursor-pointer"
                            title="Alterar quantidade"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <DataRcCell
                          compra={c}
                          itensNaRc={itensNaRc(c)}
                          podeEditar={permissoes.gerenciarCompras}
                          onSalvar={salvarDataRc}
                        />
                        {permissoes.gerenciarFila ? (
                          <span
                            onClick={handleBadgeClick}
                            onContextMenu={handleContextMenu}
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer select-none transition-colors ${STATUS_FILA_CORES[currentStatus]}`}
                            title="Clique esquerdo: avançar | Clique direito: voltar"
                          >
                            {currentStatus}
                          </span>
                        ) : (
                          <span
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${STATUS_FILA_CORES[currentStatus]}`}
                          >
                            {currentStatus}
                          </span>
                        )}
                        {permissoes.solicitarCompra && (
                          <button
                            onClick={() => handleCancelarFila(c.id)}
                            className="rounded p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Cancelar RC"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {/* Confirmação de RC Criada */}
                      {filaStatusConfirmId === c.id && (
                        <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/20">
                          <p className="mb-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                            Confirmar RC Criada
                          </p>
                          <div className="flex flex-wrap items-end gap-2">
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                              Nº da Requisição *
                              <input
                                value={filaRcNumero}
                                onChange={(e) => setFilaRcNumero(e.target.value)}
                                placeholder="Ex: 123456"
                                className="min-h-9 w-32 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                              />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                              Item *
                              <input
                                value={filaRcItem}
                                onChange={(e) => setFilaRcItem(e.target.value)}
                                placeholder="Ex: 1"
                                className="min-h-9 w-24 rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                              />
                            </label>
                            <button
                              onClick={() => handleConfirmarRcCriada(c.id)}
                              disabled={!filaRcNumero.trim() || !filaRcItem.trim()}
                              className="rounded-md bg-emerald-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              onClick={() => {
                                setFilaStatusConfirmId(null);
                                handleStatusFila(c.id, "Pendente");
                              }}
                              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog Importar Compras */}
      <Dialog open={dialogImportarCompras} onOpenChange={setDialogImportarCompras}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73]">
              <Upload className="mr-1 inline h-4 w-4" /> Atualizar Pedidos (CSV)
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 text-sm text-slate-600">
            <p className="mb-2">
              Importe um arquivo CSV com os dados atualizados dos pedidos. O formato esperado é
              similar ao "Export" da planilha COMPRAS.
            </p>
            <p className="mb-4 text-xs text-slate-400">
              Colunas principais: <code>requisicao</code>, <code>item_rc</code>, <code>pedido</code>
              , <code>status_geral</code>, <code>dt_remessa_pedido</code>,{" "}
              <code>data_confirmada</code>, <code>fornecedor</code>, etc. Registros com mesma{" "}
              <code>requisicao</code> + <code>item_rc</code> serão atualizados.
            </p>
            <button
              onClick={baixarModeloCompras}
              className="mb-3 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-4 w-4" /> Baixar modelo do CSV
            </button>
            <input
              ref={fileInputRefCompras}
              type="file"
              accept=".csv"
              onChange={handleImportarComprasCSV}
              className="block w-full text-sm file:mr-2 file:rounded file:border-0 file:bg-[#0b3a73] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#1f7ad6]"
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog Saldo Negativo */}
      <Dialog open={dialogSaldoNegativo} onOpenChange={setDialogSaldoNegativo}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-red-700">
              <AlertTriangle className="mr-1 inline h-4 w-4" /> Furo de Estoque Detectado
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              Existem{" "}
              <strong className="text-red-600">{materiaisComSaldoNegativo.length} materiais</strong>{" "}
              com saldo negativo no estoque. Isso indica possíveis divergências entre o saldo
              registrado e o físico.
            </p>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-red-100 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/20">
              {materiaisComSaldoNegativo.map((m) => (
                <div key={m.cod_sap} className="flex items-center justify-between text-[13px]">
                  <span className="font-mono text-red-700">{m.cod_sap}</span>
                  <span className="flex-1 truncate px-2 text-slate-600 dark:text-slate-300">
                    {m.descricao}
                  </span>
                  <span className="font-bold text-red-600">{m.saldo_atual}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setDialogSaldoNegativo(false);
                  setFiltroSaldoNegativo(true);
                  setAba("estoque");
                }}
                className="flex-1 rounded-md bg-red-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-red-700"
              >
                VERIFICAR AGORA
              </button>
              <button
                onClick={() => setDialogSaldoNegativo(false)}
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Fechar
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog Solicitar RC */}
      <Dialog open={dialogSolicitarRc} onOpenChange={setDialogSolicitarRc}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-semibold">
              <ShoppingCart className="h-4 w-4 text-orange-500" /> Solicitar RC
            </DialogTitle>
          </DialogHeader>
          {solicitarRcMaterial && (
            <div className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-[13px] font-bold text-slate-800 dark:text-slate-100">
                    {solicitarRcMaterial.cod_sap}
                  </div>
                  <div className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-300">
                    {solicitarRcMaterial.descricao}
                  </div>
                </div>
                {solicitarRcMaterial.saldo_atual < solicitarRcMaterial.estoque_minimo ? (
                  <Badge variant="destructive" className="shrink-0 whitespace-nowrap">
                    Saldo: {solicitarRcMaterial.saldo_atual} {solicitarRcMaterial.unidade_medida}
                  </Badge>
                ) : (
                  <span className="shrink-0 whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300">
                    Saldo: {solicitarRcMaterial.saldo_atual} {solicitarRcMaterial.unidade_medida}
                  </span>
                )}
              </div>
              <div className="text-[12px] text-slate-400 dark:text-slate-500">
                Mínimo: {solicitarRcMaterial.estoque_minimo} {solicitarRcMaterial.unidade_medida}
              </div>
              {(() => {
                const historico = compras
                  .filter((c) => c.cod_sap === solicitarRcMaterial.cod_sap)
                  .sort((a, b) =>
                    String(b.dt_criacao_rc || b.criado_em || "").localeCompare(
                      String(a.dt_criacao_rc || a.criado_em || ""),
                    ),
                  );
                const emFila = historico.filter((c) => c.rc_em_fila);
                return (
                  <div className="space-y-2.5">
                    <Separator />
                    {emFila.length > 0 && (
                      <div className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Este código já está em RC EM FILA ({emFila.length}{" "}
                        {emFila.length === 1 ? "item" : "itens"}).
                      </div>
                    )}
                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                        Histórico de compras
                      </div>
                      {historico.length === 0 ? (
                        <div className="text-[12px] text-slate-400">
                          Nenhuma compra registrada para este código.
                        </div>
                      ) : (
                        <ul className="max-h-40 divide-y divide-slate-100 overflow-auto rounded-md border border-slate-200 dark:divide-slate-700/50 dark:border-slate-700">
                          {historico.map((c) => (
                            <li
                              key={c.id}
                              className="flex items-start justify-between gap-2 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                                  {c.descricao_material || "—"}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                                  {c.requisicao
                                    ? `Req ${c.requisicao}.${c.item_rc ?? ""}`
                                    : "Sem requisição"}{" "}
                                  · Qtd {c.qtde_rc ?? "—"}
                                  {c.status_geral ? ` · ${c.status_geral}` : ""}
                                </div>
                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                  {c.dt_criacao_rc
                                    ? `RC criada em ${c.dt_criacao_rc}`
                                    : "RC sem data de criação"}
                                  {c.rc_em_fila && c.criado_em
                                    ? ` · Adicionado à fila em ${c.criado_em}`
                                    : ""}
                                </div>
                              </div>
                              <Badge
                                className={
                                  c.rc_em_fila
                                    ? "shrink-0 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                                    : "shrink-0 bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                                }
                              >
                                {c.rc_em_fila ? "Em fila" : "Fora da fila"}
                              </Badge>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                );
              })()}
              <Separator />
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Quantidade
                </span>
                <input
                  type="number"
                  min={1}
                  value={solicitarRcQtd}
                  onChange={(e) => setSolicitarRcQtd(Number(e.target.value) || 0)}
                  className="min-h-11 rounded-md border border-slate-300 px-2 text-[14px] shadow-sm focus:border-orange-500 focus:ring-2 focus:ring-orange-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  autoFocus
                />
                {(() => {
                  const deficit =
                    solicitarRcMaterial.estoque_minimo - solicitarRcMaterial.saldo_atual;
                  if (solicitarRcQtd > 0 && solicitarRcQtd < deficit) {
                    return (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        Mínimo recomendado: {deficit} para atingir o estoque mínimo.
                      </span>
                    );
                  }
                  return null;
                })()}
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => {
                    if (solicitarRcQtd <= 0) return;
                    handleNovaCompra({
                      cod_sap: solicitarRcMaterial.cod_sap,
                      descricao_material: solicitarRcMaterial.descricao,
                      qtde_rc: solicitarRcQtd,
                      deposito_rc: "DP98",
                      solicitante: profile?.nome_completo || user?.email || "",
                      rc_em_fila: true,
                      afeta_saldo: true,
                    });
                    setDialogSolicitarRc(false);
                  }}
                  disabled={solicitarRcQtd <= 0}
                  className="flex-1 rounded-md bg-orange-500 px-3 py-2.5 text-[13px] font-semibold text-white shadow-sm hover:bg-orange-600 disabled:opacity-50"
                >
                  Adicionar à Fila
                </button>
                <button
                  onClick={() => setDialogSolicitarRc(false)}
                  className="flex-1 rounded-md border border-input bg-transparent px-3 py-2.5 text-[13px] font-semibold text-foreground hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog Revisar Códigos Duplicados */}
      <Dialog open={dialogRevisar} onOpenChange={setDialogRevisar}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-purple-700">
              <AlertCircle className="mr-1 inline h-4 w-4" /> Revisar Códigos Duplicados
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {revisarData.length === 0 ? (
              <p className="text-slate-400">Nenhum código duplicado encontrado.</p>
            ) : (
              <>
                <p className="mb-3 text-slate-500">
                  {revisarData.length} grupo(s) com códigos duplicados. Selecione qual variante está
                  correta e ajuste a descrição/saldo.
                </p>
                <div className="space-y-4">
                  {revisarData.map((grupo) => {
                    const chave = grupo.baseCode + "_single";
                    const salvando = savingRevisar[chave] || savingRevisar[grupo.baseCode + "_all"];
                    return (
                      <div
                        key={grupo.baseCode}
                        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <span className="font-mono text-sm font-bold text-slate-700 dark:text-slate-200">
                            {grupo.baseCode}
                            {grupo.itens.length > 2 ? ` (${grupo.itens.length} variações)` : ""}
                          </span>
                          <button
                            onClick={() => salvarRevisao(grupo)}
                            disabled={salvando}
                            className="rounded-md bg-purple-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-purple-700 disabled:opacity-50 cursor-pointer"
                          >
                            {salvando ? "Salvando..." : "Salvar"}
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">
                              Nome Correto
                            </label>
                            <select
                              value={grupo.escolhido}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRevisarData((prev) =>
                                  prev.map((g) =>
                                    g.baseCode === grupo.baseCode
                                      ? {
                                          ...g,
                                          escolhido: val,
                                          novaDescricao: (
                                            g.itens.find((i) => i.cod_sap === val)?.descricao || ""
                                          ).replace(/^\[REVISAR\]\s*/i, ""),
                                          novoSaldo:
                                            g.itens.find((i) => i.cod_sap === val)?.saldo_atual ||
                                            0,
                                        }
                                      : g,
                                  ),
                                );
                              }}
                              className="min-h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              {grupo.itens.map((item) => (
                                <option key={item.cod_sap} value={item.cod_sap}>
                                  {item.cod_sap} — {item.descricao.replace(/^\[REVISAR\]\s*/i, "")}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">
                              Descrição final
                            </label>
                            <input
                              value={grupo.novaDescricao}
                              onChange={(e) => {
                                setRevisarData((prev) =>
                                  prev.map((g) =>
                                    g.baseCode === grupo.baseCode
                                      ? { ...g, novaDescricao: e.target.value }
                                      : g,
                                  ),
                                );
                              }}
                              className="min-h-9 w-full rounded-md border border-slate-300 px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            />
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div>
                            <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                              Saldos disponíveis
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {grupo.itens.map((item) => (
                                <span
                                  key={item.cod_sap}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono dark:border-slate-600 dark:bg-slate-700"
                                >
                                  {item.cod_sap}: {item.saldo_atual}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">
                              Novo saldo
                            </label>
                            <input
                              type="number"
                              value={grupo.novoSaldo}
                              onChange={(e) => {
                                setRevisarData((prev) =>
                                  prev.map((g) =>
                                    g.baseCode === grupo.baseCode
                                      ? { ...g, novoSaldo: Number(e.target.value) || 0 }
                                      : g,
                                  ),
                                );
                              }}
                              className="min-h-9 w-full rounded-md border border-slate-300 px-2 text-[13px] shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white pb-2 pt-4 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    onClick={() => {
                      (async () => {
                        setSavingRevisar((prev) => ({ ...prev, all: true }));
                        try {
                          for (const grupo of revisarData) {
                            await salvarRevisao(grupo, true);
                          }
                          await carregarDados();
                          carregarDuplicados();
                          toast.success("Todos os códigos foram revisados!");
                          setDialogRevisar(false);
                        } catch {
                          // erro já tratado no salvarRevisao
                        } finally {
                          setSavingRevisar((prev) => ({ ...prev, all: false }));
                        }
                      })();
                    }}
                    disabled={savingRevisar["all"]}
                    className="rounded-md bg-purple-700 px-5 py-2 text-[13px] font-semibold text-white hover:bg-purple-800 disabled:opacity-50 cursor-pointer"
                  >
                    {savingRevisar["all"]
                      ? "Salvando todos..."
                      : `Salvar Todos (${revisarData.length})`}
                  </button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
