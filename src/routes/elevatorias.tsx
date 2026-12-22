import { createFileRoute, Link, useNavigate, useLocation, Outlet } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  Building2,
  Search,
  X,
  Upload,
  Download,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  HardHat,
  Plus,
  Trash2,
  History,
  ArrowUpDown,
  Share2,
  Link2Off,
  SlidersHorizontal,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { NavVoltarHome } from "@/components/nav-voltar-home";
import { SeletorBaixada } from "@/components/seletor-baixada";
import logoHeader from "@/assets/logo-branca.png";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ListaRegistros } from "@/components/registros/ListaRegistros";
import type { PermissoesRegistros } from "@/lib/registros-permissoes";
import { cargoTemPainel, getPermissoesCargo, temPermissao, temPainel } from "@/lib/permissoes";
import type {
  Elevatoria,
  ElevatoriaEquipamento,
  ElevatoriaEletricaGeral,
  ElevatoriaCompletude,
  CompletudeNivel,
  StatusImplantacao,
  ElevatoriaImplantacao,
} from "@/lib/elevatoria-types";
import { IMPLANTACAO_STATUS_CORES, IMPLANTACAO_STATUS_OPCOES } from "@/lib/elevatoria-types";
import {
  resolverEstadoVisualListaElevatorias,
  type StatusCarregamentoElevatorias,
} from "@/lib/elevatorias-list-state";
import {
  calcularMediaCompletudeElevatorias,
  calcularPercentualCompletude,
} from "@/lib/elevatoria-completude";

export const Route = createFileRoute("/elevatorias")({
  head: () => ({
    meta: [{ title: "Eletromecânica · Ficha da Elevatória" }],
  }),
  component: ElevatoriasLayout,
});

function ElevatoriasLayout() {
  const location = useLocation();
  if (location.pathname.startsWith("/elevatorias/publico/")) {
    return <Outlet />;
  }
  return <ElevatoriasPage />;
}

type PermissoesElev = {
  podeVer: boolean;
  podeEditar: boolean;
  podeVerMestres: boolean;
  podeEditarMestres: boolean;
  podeExportar: boolean;
  podeImportar: boolean;
  podeVerRegistros: boolean;
  podeGerarLink: boolean;
  permissoesRegistros: PermissoesRegistros;
};

const COMPLETUDE_OPCOES = [
  { value: "TODAS", label: "Todas" },
  { value: "critico", label: "Crítico (< 50%)" },
  { value: "atencao", label: "Atenção (50-79%)" },
  { value: "bom", label: "Bom (≥ 80%)" },
];

const SECOES_COMPLETUDE = [
  { value: "geral", label: "Geral" },
  { value: "elevatoria", label: "Elevatória" },
  { value: "equipamento", label: "Equipamento" },
  { value: "eletrica", label: "Elétrica" },
  { value: "eletrica_geral", label: "Elétrica Geral" },
  { value: "hidraulica", label: "Hidráulica" },
  { value: "rolamentos", label: "Rolamentos & Selos" },
  { value: "area_influencia", label: "Área de Influência" },
  { value: "implantacao", label: "Implantação" },
];

function ElevatoriasPage() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading } = useAuth();
  const [elevatorias, setElevatorias] = useState<Elevatoria[]>([]);
  const [implantacoes, setImplantacoes] = useState<ElevatoriaImplantacao[]>([]);
  const [equipamentos, setEquipamentos] = useState<ElevatoriaEquipamento[]>([]);
  const [eletricaGeral, setEletricaGeral] = useState<ElevatoriaEletricaGeral[]>([]);
  const [completudes, setCompletudes] = useState<Map<string, ElevatoriaCompletude>>(new Map());
  const [filtroSecaoCompletude, setFiltroSecaoCompletude] = useState("geral");
  const [loading, setLoading] = useState(true);
  const [statusLista, setStatusLista] = useState<StatusCarregamentoElevatorias>("loading");
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filtroMunicipio, setFiltroMunicipio] = useState("TODAS");
  const [filtroCompletude, setFiltroCompletude] = useState("TODAS");
  const [filtroTipo, setFiltroTipo] = useState("TODAS");
  const [filtroImplantacao, setFiltroImplantacao] = useState("TODAS");
  const [filtroTipoConstrutivo, setFiltroTipoConstrutivo] = useState("TODAS");
  const [filtroPotenciaMotor, setFiltroPotenciaMotor] = useState("TODAS");
  const [filtroEndereco, setFiltroEndereco] = useState("TODAS");
  const [filtroKpi, setFiltroKpi] = useState("");
  const [mostrarFiltrosAvancados, setMostrarFiltrosAvancados] = useState(false);
  const [editandoTipo, setEditandoTipo] = useState<number | null>(null);
  const [editandoImplantacao, setEditandoImplantacao] = useState<number | null>(null);
  const [editandoTipoConstrutivo, setEditandoTipoConstrutivo] = useState<number | null>(null);
  // Keep the server render deterministic; browser storage is read after hydration.
  const [sortField, setSortField] = useState("nome");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";

    return () => {
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
    };
  }, []);

  useEffect(() => {
    try {
      const savedField = window.localStorage.getItem("elev_sort");
      const savedDir = window.localStorage.getItem("elev_sort_dir");
      if (savedField) setSortField(savedField);
      if (savedDir === "asc" || savedDir === "desc") setSortDir(savedDir);
    } catch {
      // Storage may be unavailable (privacy settings or restricted browser context).
    }
  }, []);
  const [registrosDialog, setRegistrosDialog] = useState<number | null>(null);
  const [pendentesRegistros, setPendentesRegistros] = useState(0);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [permissoes, setPermissoes] = useState<PermissoesElev>({
    podeVer: false,
    podeEditar: false,
    podeVerMestres: false,
    podeEditarMestres: false,
    podeExportar: false,
    podeImportar: false,
    podeVerRegistros: false,
    podeGerarLink: false,
    permissoesRegistros: { visualizar: false, criar: false, importar: false, anexarPdf: false },
  });
  const [dialogImportar, setDialogImportar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate({ to: "/login", replace: true });
      return;
    }
    if (profile?.status === "pendente") {
      navigate({ to: "/pending", replace: true });
      return;
    }
    if (profile?.status === "bloqueado") {
      navigate({ to: "/bloqueado", replace: true });
      return;
    }
  }, [user, profile, authLoading, navigate]);

  useEffect(() => {
    if (!profile?.cargo_id) return;
    const init = async () => {
      const autorizado = await cargoTemPainel(profile.cargo_id, user?.id, "ficha_elevatoria");
      if (!autorizado) {
        navigate({ to: "/", replace: true });
        return;
      }

      const perms = await getPermissoesCargo(profile.cargo_id, user?.id);
      const podeVerRegistros = temPermissao(perms, "registros", "visualizar");
      const podeGerarLink = temPermissao(perms, "ficha_elevatoria", "gerar_link_publico");
      setPermissoes({
        podeVer: temPermissao(perms, "ficha_elevatoria", "ver"),
        podeEditar: temPermissao(perms, "ficha_elevatoria", "editar"),
        podeVerMestres: temPermissao(perms, "ficha_elevatoria", "dados_mestres.ver"),
        podeEditarMestres: temPermissao(perms, "ficha_elevatoria", "dados_mestres.editar"),
        podeExportar: temPermissao(perms, "ficha_elevatoria", "exportar"),
        podeImportar: temPermissao(perms, "ficha_elevatoria", "importar"),
        podeVerRegistros,
        podeGerarLink,
        permissoesRegistros: {
          visualizar: podeVerRegistros,
          criar: temPermissao(perms, "registros", "criar"),
          importar: temPermissao(perms, "registros", "importar"),
          anexarPdf: temPermissao(perms, "registros", "anexar_pdf"),
        },
      });

      // Load share link token
      const { data: configData } = await supabase
        .from("elevatorias_config")
        .select("link_publico_token")
        .eq("id", 1)
        .maybeSingle();
      if (configData?.link_publico_token) {
        setLinkToken(configData.link_publico_token);
      }

      if (podeVerRegistros) {
        const elevRes = await supabase.from("elevatorias").select("planta");
        const plantas = (elevRes.data ?? [])
          .map((e) => (e as { planta?: string | null }).planta)
          .filter((p): p is string => Boolean(p));
        const lista = [...new Set([...plantas, "PL-RJB-SDA1003"])];
        let q = supabase
          .from("registros_atendimento")
          .select("*", { count: "exact", head: true })
          .is("elevatoria_id", null);
        if (lista.length) q = q.in("planta", lista);
        const { count } = await q;
        setPendentesRegistros(count ?? 0);
      }

      await carregarDados();
    };
    init();
  }, [profile?.cargo_id]);

  const carregarDados = async () => {
    setLoading(true);
    setStatusLista("loading");
    setErroLista(null);

    try {
      const [elevRes, impRes, equipRes, egRes] = await Promise.all([
        supabase.from("elevatorias").select("*").order("nome"),
        supabase.from("elevatoria_implantacao").select("*"),
        supabase.from("elevatoria_equipamento").select("*"),
        supabase.from("elevatoria_eletrica_geral").select("*"),
      ]);

      if (elevRes.error) {
        throw new Error(elevRes.error.message || "Falha ao consultar a tabela de elevatórias.");
      }
      if (!elevRes.data) {
        throw new Error("O servidor não retornou a lista de elevatórias.");
      }

      // Mantém os últimos dados na tela durante revalidação e publica o novo conjunto
      // somente depois de terminar também o cálculo das completudes dos KPIs.
      if (impRes.data) setImplantacoes(impRes.data);
      if (equipRes.data) setEquipamentos(equipRes.data);
      if (egRes.data) setEletricaGeral(egRes.data);

      await calcularCompletudes(elevRes.data);
      setElevatorias(elevRes.data);
      setStatusLista("success");
    } catch (err) {
      const mensagem =
        err instanceof Error ? err.message : "Não foi possível carregar a lista de elevatórias.";
      console.error("Erro ao carregar lista de elevatórias:", err);
      setErroLista(mensagem);
      setStatusLista("error");
    } finally {
      setLoading(false);
    }
  };

  const calcularCompletudes = async (elevs: Elevatoria[]) => {
    const tabs: { key: string; table: string | null; multi: boolean }[] = [
      { key: "elevatoria", table: null, multi: false },
      { key: "equipamento", table: "elevatoria_equipamento", multi: true },
      { key: "eletrica", table: "elevatoria_eletrica", multi: true },
      { key: "eletrica_geral", table: "elevatoria_eletrica_geral", multi: false },
      { key: "hidraulica", table: "elevatoria_hidraulica", multi: false },
      { key: "rolamentos", table: "elevatoria_rolamentos_selos", multi: true },
      { key: "area_influencia", table: "elevatoria_area_influencia", multi: false },
      { key: "implantacao", table: "elevatoria_implantacao", multi: false },
    ];

    const dbTabs = tabs.filter((t) => t.table !== null).map((t) => t.table!);
    const promises = dbTabs.map((t) => supabase.from(t).select("*"));
    const results = await Promise.all(promises);
    const resultsByTable = new Map<string, (typeof results)[number]>();
    dbTabs.forEach((t, i) => resultsByTable.set(t, results[i]));

    const naRes = await supabase.from("elevatoria_campo_na").select("*");
    const naMap = new Map<string, Set<string>>();
    if (naRes.data) {
      for (const r of naRes.data) {
        const key = `${r.elevatoria_id}:${r.tabela}`;
        if (!naMap.has(key)) naMap.set(key, new Set());
        naMap.get(key)!.add(r.campo);
      }
    }

    const metaFields = ["id", "elevatoria_id", "criado_em", "atualizado_em", "grupo"];
    const elevFields = [
      "nome",
      "planta",
      "tipo",
      "superintendencia",
      "endereco",
      "bairro",
      "municipio",
      "cep",
      "latitude",
      "longitude",
      "inicio_operacao",
      "caracteristicas_area",
      "grupo",
      "funcao",
    ];

    const calc = (
      total: number,
      preenchidos: number,
      naAplicaveis: number,
    ): ElevatoriaCompletude => {
      const percentual = calcularPercentualCompletude(total, preenchidos, naAplicaveis);
      const nivel: CompletudeNivel =
        percentual >= 80 ? "bom" : percentual >= 50 ? "atencao" : "critico";
      return {
        elevatoria_id: 0,
        total_campos: total,
        preenchidos,
        na_aplicaveis: naAplicaveis,
        percentual,
        nivel,
      };
    };

    const map = new Map<string, ElevatoriaCompletude>();
    for (const elev of elevs) {
      const secos: { key: string; total: number; preenchidos: number; na: number }[] = [];

      let elevTotal = 0,
        elevPreenchidos = 0;
      for (const field of elevFields) {
        elevTotal++;
        if (
          elev[field as keyof Elevatoria] !== null &&
          elev[field as keyof Elevatoria] !== "" &&
          elev[field as keyof Elevatoria] !== undefined
        ) {
          elevPreenchidos++;
        }
      }
      secos.push({ key: "elevatoria", total: elevTotal, preenchidos: elevPreenchidos, na: 0 });

      for (let i = 0; i < tabs.length; i++) {
        if (!tabs[i].table) continue;
        const tabData =
          resultsByTable
            .get(tabs[i].table!)
            ?.data?.filter((r: Record<string, unknown>) => r.elevatoria_id === elev.id) ?? [];
        if (tabData.length === 0) {
          secos.push({ key: tabs[i].key, total: 0, preenchidos: 0, na: 0 });
          continue;
        }

        const naFields = naMap.get(`${elev.id}:${tabs[i].table}`) ?? new Set();
        let total = 0,
          preenchidos = 0,
          naAplicaveis = 0;

        if (tabs[i].multi) {
          for (const row of tabData) {
            const fields = Object.keys(row as Record<string, unknown>).filter(
              (k) => !metaFields.includes(k),
            );
            for (const field of fields) {
              total++;
              if (naFields.has(field)) {
                naAplicaveis++;
              } else if (
                (row as Record<string, unknown>)[field] !== null &&
                (row as Record<string, unknown>)[field] !== "" &&
                (row as Record<string, unknown>)[field] !== undefined
              ) {
                preenchidos++;
              }
            }
          }
        } else {
          const row = tabData[0];
          const fields = Object.keys(row as Record<string, unknown>).filter(
            (k) => !metaFields.includes(k),
          );
          for (const field of fields) {
            total++;
            if (naFields.has(field)) {
              naAplicaveis++;
            } else if (
              (row as Record<string, unknown>)[field] !== null &&
              (row as Record<string, unknown>)[field] !== "" &&
              (row as Record<string, unknown>)[field] !== undefined
            ) {
              preenchidos++;
            }
          }
        }
        secos.push({ key: tabs[i].key, total, preenchidos, na: naAplicaveis });
      }

      let geralTotal = 0,
        geralPreenchidos = 0,
        geralNa = 0;
      for (const s of secos) {
        const comp = calc(s.total, s.preenchidos, s.na);
        if (s.total === 0) {
          comp.percentual = 0;
          comp.nivel = "critico";
        }
        map.set(`${elev.id}:${s.key}`, comp);
        geralTotal += s.total;
        geralPreenchidos += s.preenchidos;
        geralNa += s.na;
      }
      map.set(`${elev.id}:geral`, calc(geralTotal, geralPreenchidos, geralNa));
    }
    setCompletudes(map);
  };

  const municipios = useMemo(() => {
    const s = new Set(elevatorias.map((e) => e.municipio).filter(Boolean));
    return Array.from(s).sort();
  }, [elevatorias]);

  const tipos = useMemo(() => {
    const s = new Set(elevatorias.map((e) => e.tipo).filter(Boolean));
    return Array.from(s).sort();
  }, [elevatorias]);

  const enderecos = useMemo(() => {
    const s = new Set(elevatorias.map((e) => e.endereco).filter(Boolean));
    return Array.from(s).sort();
  }, [elevatorias]);

  const equipPorElev = useMemo(() => {
    const map = new Map<number, ElevatoriaEquipamento[]>();
    for (const eq of equipamentos) {
      const list = map.get(eq.elevatoria_id) ?? [];
      list.push(eq);
      map.set(eq.elevatoria_id, list);
    }
    return map;
  }, [equipamentos]);

  const egPorElev = useMemo(() => {
    const map = new Map<number, ElevatoriaEletricaGeral>();
    for (const eg of eletricaGeral) {
      map.set(eg.elevatoria_id, eg);
    }
    return map;
  }, [eletricaGeral]);

  const tiposConstrutivos = useMemo(() => {
    const s = new Set(equipamentos.map((e) => e.tipo_construtivo_elevatoria).filter(Boolean));
    return Array.from(s).sort() as string[];
  }, [equipamentos]);

  const potenciasMotor = useMemo(() => {
    const s = new Set(equipamentos.map((e) => e.potencia_motor_cv).filter(Boolean));
    return Array.from(s).sort() as string[];
  }, [equipamentos]);

  const kpis = useMemo(() => {
    const total = elevatorias.length;
    const completudesIndividuais = elevatorias
      .map((e) => completudes.get(`${e.id}:geral`))
      .filter((c): c is ElevatoriaCompletude => c !== undefined);
    const completudeMedia = calcularMediaCompletudeElevatorias(
      completudesIndividuais.map((c) => c.percentual),
    );
    const criticas = completudesIndividuais.filter((c) => c.nivel === "critico").length;

    let emImplantacao = 0;
    for (const e of elevatorias) {
      const imp = implantacoes.find((i) => i.elevatoria_id === e.id);
      if (imp && imp.status !== "operacional") emImplantacao++;
    }
    return { total, completudeMedia, criticas, emImplantacao };
  }, [elevatorias, completudes, implantacoes]);

  const filtered = useMemo(() => {
    let list = elevatorias;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((e) => {
        const eq = equipPorElev.get(e.id)?.[0];
        const eg = egPorElev.get(e.id);
        return (
          (e.nome ?? "").toLowerCase().includes(q) ||
          (e.planta ?? "").toLowerCase().includes(q) ||
          (e.municipio ?? "").toLowerCase().includes(q) ||
          (e.tipo ?? "").toLowerCase().includes(q) ||
          (e.endereco ?? "").toLowerCase().includes(q) ||
          (e.obs ?? "").toLowerCase().includes(q) ||
          (eg?.num_cliente ?? "").toLowerCase().includes(q) ||
          (eq?.tipo_construtivo_elevatoria ?? "").toLowerCase().includes(q) ||
          (eq?.potencia_motor_cv ?? "").toLowerCase().includes(q)
        );
      });
    }
    if (filtroMunicipio !== "TODAS") list = list.filter((e) => e.municipio === filtroMunicipio);
    if (filtroTipo !== "TODAS") list = list.filter((e) => e.tipo === filtroTipo);
    if (filtroEndereco !== "TODAS") list = list.filter((e) => e.endereco === filtroEndereco);
    if (filtroCompletude !== "TODAS")
      list = list.filter(
        (e) => completudes.get(`${e.id}:${filtroSecaoCompletude}`)?.nivel === filtroCompletude,
      );
    if (filtroImplantacao !== "TODAS") {
      if (filtroImplantacao === "operacional") {
        const idsComImplantacao = new Set(
          implantacoes.filter((i) => i.status === "operacional").map((i) => i.elevatoria_id),
        );
        list = list.filter((e) => !idsComImplantacao.has(e.id));
      } else {
        const idsFiltro = new Set(
          implantacoes.filter((i) => i.status === filtroImplantacao).map((i) => i.elevatoria_id),
        );
        list = list.filter((e) => idsFiltro.has(e.id));
      }
    }
    if (filtroTipoConstrutivo !== "TODAS") {
      list = list.filter((e) => {
        const eqs = equipPorElev.get(e.id);
        return eqs?.some((eq) => eq.tipo_construtivo_elevatoria === filtroTipoConstrutivo);
      });
    }
    if (filtroPotenciaMotor !== "TODAS") {
      list = list.filter((e) => {
        const eqs = equipPorElev.get(e.id);
        return eqs?.some((eq) => eq.potencia_motor_cv === filtroPotenciaMotor);
      });
    }
    if (filtroKpi === "criticas")
      list = list.filter((e) => completudes.get(`${e.id}:geral`)?.nivel === "critico");
    if (filtroKpi === "implantacao") {
      const idsImplantacao = new Set(
        implantacoes.filter((i) => i.status !== "operacional").map((i) => i.elevatoria_id),
      );
      list = list.filter((e) => idsImplantacao.has(e.id));
    }
    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === "completude") {
        const aVal = completudes.get(`${a.id}:${filtroSecaoCompletude}`)?.percentual ?? -1;
        const bVal = completudes.get(`${b.id}:${filtroSecaoCompletude}`)?.percentual ?? -1;
        cmp = aVal - bVal;
      } else if (sortField === "implantacao") {
        const aImp = implantacoes.find((i) => i.elevatoria_id === a.id);
        const bImp = implantacoes.find((i) => i.elevatoria_id === b.id);
        const aVal = aImp
          ? IMPLANTACAO_STATUS_OPCOES.findIndex((o) => o.value === aImp.status)
          : -1;
        const bVal = bImp
          ? IMPLANTACAO_STATUS_OPCOES.findIndex((o) => o.value === bImp.status)
          : -1;
        cmp = aVal - bVal;
      } else if (sortField === "tipo_construtivo") {
        const aEq = equipPorElev.get(a.id)?.[0]?.tipo_construtivo_elevatoria ?? "";
        const bEq = equipPorElev.get(b.id)?.[0]?.tipo_construtivo_elevatoria ?? "";
        cmp = aEq.localeCompare(bEq, "pt-BR", { numeric: true });
      } else if (sortField === "potencia_motor") {
        const aEq = equipPorElev.get(a.id)?.[0]?.potencia_motor_cv ?? "";
        const bEq = equipPorElev.get(b.id)?.[0]?.potencia_motor_cv ?? "";
        cmp = aEq.localeCompare(bEq, "pt-BR", { numeric: true });
      } else {
        const aVal = a[sortField as keyof Elevatoria];
        const bVal = b[sortField as keyof Elevatoria];
        if (aVal === null || aVal === undefined) cmp = 1;
        else if (bVal === null || bVal === undefined) cmp = -1;
        else cmp = String(aVal).localeCompare(String(bVal), "pt-BR", { numeric: true });
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [
    elevatorias,
    search,
    filtroMunicipio,
    filtroTipo,
    filtroEndereco,
    filtroCompletude,
    filtroSecaoCompletude,
    filtroImplantacao,
    filtroTipoConstrutivo,
    filtroPotenciaMotor,
    filtroKpi,
    completudes,
    implantacoes,
    equipPorElev,
    egPorElev,
    sortField,
    sortDir,
  ]);

  const filtrosAvancadosAtivos = [
    filtroEndereco !== "TODAS",
    permissoes.podeVerMestres && filtroSecaoCompletude !== "geral",
    permissoes.podeVerMestres && filtroCompletude !== "TODAS",
    permissoes.podeVerMestres && filtroTipoConstrutivo !== "TODAS",
    permissoes.podeVerMestres && filtroPotenciaMotor !== "TODAS",
  ].filter(Boolean).length;

  const filtrosAtivos = [
    search.trim() !== "",
    filtroMunicipio !== "TODAS",
    filtroTipo !== "TODAS",
    filtroImplantacao !== "TODAS",
    filtrosAvancadosAtivos > 0,
    filtroKpi !== "",
  ].filter(Boolean).length;

  const limparFiltros = () => {
    setSearch("");
    setFiltroMunicipio("TODAS");
    setFiltroTipo("TODAS");
    setFiltroEndereco("TODAS");
    setFiltroSecaoCompletude("geral");
    setFiltroCompletude("TODAS");
    setFiltroImplantacao("TODAS");
    setFiltroTipoConstrutivo("TODAS");
    setFiltroPotenciaMotor("TODAS");
    setFiltroKpi("");
  };

  const estadoVisualLista = resolverEstadoVisualListaElevatorias(
    statusLista,
    elevatorias.length,
    filtered.length,
    filtrosAtivos > 0,
  );

  const handleSort = (field: string) => {
    const newDir = sortField === field && sortDir === "asc" ? "desc" : "asc";
    setSortField(field);
    setSortDir(newDir);
    try {
      window.localStorage.setItem("elev_sort", field);
      window.localStorage.setItem("elev_sort_dir", newDir);
    } catch {
      // Sorting still works for this session when browser storage is unavailable.
    }
  };

  const excluirElevatoria = async (elev: Elevatoria) => {
    if (!confirm(`Tem certeza que deseja excluir "${elev.nome}"? Esta ação não pode ser desfeita.`))
      return;
    const { error } = await supabase.from("elevatorias").delete().eq("id", elev.id);
    if (error) {
      toast.error("Erro ao excluir: " + error.message);
      return;
    }
    setElevatorias((prev) => prev.filter((e) => e.id !== elev.id));
    toast.success("Elevatória excluída");
  };

  const abrirRegistros = (elevId: number) => {
    setRegistrosDialog(elevId);
  };

  const salvarObs = async (elev: Elevatoria, obs: string | null) => {
    setElevatorias((prev) => prev.map((e) => (e.id === elev.id ? { ...e, obs } : e)));
    const { error } = await supabase.from("elevatorias").update({ obs }).eq("id", elev.id);
    if (error) {
      toast.error("Erro ao salvar OBS");
      setElevatorias((prev) => prev.map((e) => (e.id === elev.id ? { ...e, obs: elev.obs } : e)));
    }
  };

  const salvarEndereco = async (elev: Elevatoria, endereco: string | null) => {
    setElevatorias((prev) => prev.map((e) => (e.id === elev.id ? { ...e, endereco } : e)));
    const { error } = await supabase.from("elevatorias").update({ endereco }).eq("id", elev.id);
    if (error) {
      toast.error("Erro ao salvar endereço");
      setElevatorias((prev) =>
        prev.map((e) => (e.id === elev.id ? { ...e, endereco: elev.endereco } : e)),
      );
    }
  };

  const salvarUC = async (elevId: number, valor: string | null) => {
    const eg = egPorElev.get(elevId);
    if (eg) {
      const { error } = await supabase
        .from("elevatoria_eletrica_geral")
        .update({ num_cliente: valor })
        .eq("id", eg.id);
      if (error) {
        toast.error("Erro ao salvar UC");
        setEletricaGeral((prev) =>
          prev.map((p) => (p.id === eg.id ? { ...p, num_cliente: eg.num_cliente } : p)),
        );
      }
    } else {
      const { data, error } = await supabase
        .from("elevatoria_eletrica_geral")
        .insert({ elevatoria_id: elevId, num_cliente: valor })
        .select()
        .single();
      if (error) {
        toast.error("Erro ao salvar UC");
      } else if (data) {
        setEletricaGeral((prev) => [...prev, data]);
      }
    }
  };

  const criarElevatoria = async () => {
    if (!permissoes.podeEditar) return;
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    const nome = `Nova Elevatória ${rand}`;
    const { data, error } = await supabase.from("elevatorias").insert({ nome }).select().single();
    if (error) {
      toast.error("Erro ao criar: " + error.message);
      return;
    }
    if (data) {
      toast.success("Elevatória criada");
      navigate({ to: `/elevatorias/${data.id}` });
    }
  };

  const importarPlanilha = async (file: File) => {
    try {
      setLoading(true);
      toast.info("Importando planilha...");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheetName = workbook.SheetNames.find(
        (n) =>
          n.toUpperCase().includes("RELAÇÃO DE ELEVATÓRIAS") || n.toUpperCase().includes("RELAÇÃO"),
      );
      if (!sheetName) {
        toast.error("Aba 'RELAÇÃO DE ELEVATÓRIAS' não encontrada");
        setLoading(false);
        return;
      }

      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        defval: "",
      }) as unknown[][];
      if (rows.length < 3) {
        toast.error("Planilha vazia ou formato inválido");
        setLoading(false);
        return;
      }

      const dataRows = rows.slice(2);

      const toStr = (v: unknown): string | null => {
        if (v === null || v === undefined || v === "") return null;
        return String(v).trim() || null;
      };

      const isZeroPlaceholder = (v: unknown): boolean => {
        const s = String(v ?? "").trim();
        return s === "0" || s === "0.0" || s === "0,0";
      };

      type RowData = { raw: unknown[]; nome: string; grupo: number };
      const allRows: RowData[] = [];

      for (const row of dataRows) {
        const nome = toStr(row[0]);
        if (
          !nome ||
          nome.toUpperCase().includes("TOTAL") ||
          nome.toUpperCase().includes("SUBTOTAL")
        )
          continue;
        const grupoNum = parseInt(String(row[12] || "1"), 10) || 1;
        allRows.push({ raw: row, nome, grupo: grupoNum });
      }

      if (allRows.length === 0) {
        toast.error("Nenhuma elevatória válida encontrada na planilha");
        setLoading(false);
        return;
      }

      const rowsByNome = new Map<string, RowData[]>();
      for (const r of allRows) {
        if (!rowsByNome.has(r.nome)) rowsByNome.set(r.nome, []);
        rowsByNome.get(r.nome)!.push(r);
      }

      const elevRecords: Array<Record<string, unknown>> = [];
      const equipRecords: Array<Record<string, unknown>> = [];
      const eletRecords: Array<Record<string, unknown>> = [];
      const eletGeralRecords: Array<Record<string, unknown>> = [];
      const hidrRecords: Array<Record<string, unknown>> = [];
      const areaRecords: Array<Record<string, unknown>> = [];

      const pickFirstNonEmpty = (
        rows: RowData[],
        idx: number,
        treatZeroAsEmpty = false,
      ): string | null => {
        for (const r of rows) {
          const v = toStr(r.raw[idx]);
          if (!v) continue;
          if (treatZeroAsEmpty && isZeroPlaceholder(r.raw[idx])) continue;
          return v;
        }
        return null;
      };

      const pickFirstNonEmptyNum = (rows: RowData[], idx: number): number | null => {
        for (const r of rows) {
          const v = parseFloat(String(r.raw[idx] || ""));
          if (!isNaN(v)) return v;
        }
        return null;
      };

      const pickFirstNonEmptyDate = (rows: RowData[], idx: number): string | null => {
        for (const r of rows) {
          const v = toStr(r.raw[idx]);
          if (!v || v.includes("/")) continue;
          const d = new Date(v);
          if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
        }
        return null;
      };

      for (const [nome, rows] of rowsByNome) {
        const first = rows[0];

        elevRecords.push({
          nome,
          planta: pickFirstNonEmpty(rows, 1),
          tipo: pickFirstNonEmpty(rows, 2),
          superintendencia: pickFirstNonEmpty(rows, 3),
          endereco: pickFirstNonEmpty(rows, 4, true),
          bairro: pickFirstNonEmpty(rows, 5, true),
          municipio: pickFirstNonEmpty(rows, 6),
          cep: pickFirstNonEmpty(rows, 7),
          latitude: pickFirstNonEmptyNum(rows, 8),
          longitude: pickFirstNonEmptyNum(rows, 9),
          inicio_operacao: pickFirstNonEmptyDate(rows, 10),
          caracteristicas_area: pickFirstNonEmpty(rows, 11),
          grupo: toStr(first.raw[12]),
          funcao: pickFirstNonEmpty(rows, 13),
        });

        for (const r of rows) {
          const g = r.grupo;

          equipRecords.push({
            nome,
            grupo: g,
            potencia_motor_cv: toStr(r.raw[14]),
            rpm: toStr(r.raw[15]),
            marca_motor: toStr(r.raw[16]),
            carcaca_motor: toStr(r.raw[17]),
            tag_motor: toStr(r.raw[18]),
            tensao_v: toStr(r.raw[19]),
            corrente_a: toStr(r.raw[20]),
            mancais_la: toStr(r.raw[21]),
            mancais_loa: toStr(r.raw[22]),
            modelo_bomba: toStr(r.raw[23]),
            tag_bomba: toStr(r.raw[24]),
            marca_bomba: toStr(r.raw[25]),
            diametro_rotor_pol: toStr(r.raw[26]),
            diametro_rotor_mm: toStr(r.raw[27]),
            tipo_construtivo_elevatoria: toStr(r.raw[28]),
            bomba_dreno: toStr(r.raw[29]),
            ponta_eixo_motor: toStr(r.raw[30]),
            sentido_montagem_motor: toStr(r.raw[31]),
            flange: toStr(r.raw[32]),
            forma_construtiva_bomba: toStr(r.raw[33]),
            vazao_aproximada_m3h: toStr(r.raw[34]),
            amt_aproximada: toStr(r.raw[35]),
            capacidade_tratamento: toStr(r.raw[36]),
            procedencia_mca: toStr(r.raw[37]),
          });

          eletRecords.push({
            nome,
            grupo: g,
            fusivel_pc: toStr(r.raw[52]),
            disjuntor_pc: toStr(r.raw[53]),
            regulagem_rele_termico_bimetálico: toStr(r.raw[54]),
            rele_tempo_delta_y: toStr(r.raw[55]),
            rele_eletrodo_nivel: toStr(r.raw[56]),
            monitor_corrente: toStr(r.raw[57]),
            tamanho_fusivel_nh: toStr(r.raw[58]),
            corrente_fusivel_nh: toStr(r.raw[59]),
            corrente_fusivel_dz: toStr(r.raw[60]),
            tag_painel: toStr(r.raw[61]),
            tipo_acionamento: toStr(r.raw[62]),
            fabricante_acionamento: toStr(r.raw[63]),
            modelo_acionamento: toStr(r.raw[64]),
            corrente_a_acionamento: toStr(r.raw[65]),
            tag_acionamento: toStr(r.raw[66]),
            retaguarda_liga: toStr(r.raw[69]),
            retaguarda_desliga: toStr(r.raw[70]),
            recalque_setpoint: toStr(r.raw[71]),
          });
        }

        hidrRecords.push({
          nome,
          succao: pickFirstNonEmpty(rows, 46),
          recalque: pickFirstNonEmpty(rows, 47),
          tronco: pickFirstNonEmpty(rows, 48),
          distancia_ate_elev: pickFirstNonEmpty(rows, 49),
        });

        areaRecords.push({
          nome,
          populacao_beneficiada_habitantes: pickFirstNonEmpty(rows, 50),
          domicilios: pickFirstNonEmpty(rows, 51),
        });

        eletGeralRecords.push({
          nome,
          bt_mt: pickFirstNonEmpty(rows, 39),
          trafo_kva: pickFirstNonEmpty(rows, 40),
          num_cliente: pickFirstNonEmpty(rows, 41),
          medidor: pickFirstNonEmpty(rows, 42),
          medidor_apurado: pickFirstNonEmpty(rows, 43),
          unidade_consumo: pickFirstNonEmpty(rows, 44),
          endereco_concessionaria: pickFirstNonEmpty(rows, 45),
          clp: pickFirstNonEmpty(rows, 67),
          pcp: pickFirstNonEmpty(rows, 68),
        });
      }

      const { data: insertedElevs, error: elevErr } = await supabase
        .from("elevatorias")
        .upsert(elevRecords, { onConflict: "nome", ignoreDuplicates: false })
        .select("id, nome");
      if (elevErr) {
        toast.error("Erro ao inserir elevatorias: " + elevErr.message);
        setLoading(false);
        return;
      }

      const nameToId = new Map<string, number>();
      if (insertedElevs) insertedElevs.forEach((e) => nameToId.set(e.nome, e.id));

      const upsertChild = async (
        table: string,
        records: Array<Record<string, unknown>>,
        dbFields: string[],
        conflictCols: string,
      ) => {
        const payload = records
          .filter((r) => nameToId.has(r.nome as string))
          .map((r) => {
            const elevId = nameToId.get(r.nome as string)!;
            const rec: Record<string, unknown> = { elevatoria_id: elevId };
            for (const f of dbFields) {
              if (r[f] !== undefined && r[f] !== null) rec[f] = r[f];
            }
            return rec;
          });
        if (payload.length === 0) return;
        const { error } = await supabase
          .from(table)
          .upsert(payload, { onConflict: conflictCols, ignoreDuplicates: false });
        if (error) console.error(`Erro upsert ${table}:`, error);
      };

      const equipFields = [
        "grupo",
        "potencia_motor_cv",
        "rpm",
        "marca_motor",
        "carcaca_motor",
        "tag_motor",
        "tensao_v",
        "corrente_a",
        "mancais_la",
        "mancais_loa",
        "modelo_bomba",
        "tag_bomba",
        "marca_bomba",
        "diametro_rotor_pol",
        "diametro_rotor_mm",
        "tipo_construtivo_elevatoria",
        "bomba_dreno",
        "ponta_eixo_motor",
        "sentido_montagem_motor",
        "flange",
        "forma_construtiva_bomba",
        "vazao_aproximada_m3h",
        "amt_aproximada",
        "capacidade_tratamento",
        "procedencia_mca",
      ];
      const eletFields = [
        "grupo",
        "fusivel_pc",
        "disjuntor_pc",
        "regulagem_rele_termico_bimetálico",
        "rele_tempo_delta_y",
        "rele_eletrodo_nivel",
        "monitor_corrente",
        "tamanho_fusivel_nh",
        "corrente_fusivel_nh",
        "corrente_fusivel_dz",
        "tag_painel",
        "tipo_acionamento",
        "fabricante_acionamento",
        "modelo_acionamento",
        "corrente_a_acionamento",
        "tag_acionamento",
        "retaguarda_liga",
        "retaguarda_desliga",
        "recalque_setpoint",
      ];
      const eletGeralFields = [
        "bt_mt",
        "trafo_kva",
        "num_cliente",
        "medidor",
        "medidor_apurado",
        "unidade_consumo",
        "endereco_concessionaria",
        "clp",
        "pcp",
      ];

      await Promise.all([
        upsertChild("elevatoria_equipamento", equipRecords, equipFields, "elevatoria_id,grupo"),
        upsertChild("elevatoria_eletrica", eletRecords, eletFields, "elevatoria_id,grupo"),
        upsertChild(
          "elevatoria_eletrica_geral",
          eletGeralRecords,
          eletGeralFields,
          "elevatoria_id",
        ),
        upsertChild(
          "elevatoria_hidraulica",
          hidrRecords,
          ["succao", "recalque", "tronco", "distancia_ate_elev"],
          "elevatoria_id",
        ),
        upsertChild(
          "elevatoria_area_influencia",
          areaRecords,
          ["populacao_beneficiada_habitantes", "domicilios"],
          "elevatoria_id",
        ),
      ]);

      const pendencias: string[] = [];
      const nomesPendencia = ["CHATUBA", "DA SERRA", "SÃO JORGE", "ETE LAGOINHA"];
      for (const [nome, rows] of rowsByNome) {
        if (rows.length > 1 && nomesPendencia.some((p) => nome.toUpperCase().includes(p))) {
          pendencias.push(nome);
        }
      }

      const totalGrupos = equipRecords.length;
      const totalElevs = rowsByNome.size;
      let msg = `${totalElevs} elevatória(s) importada(s) com ${totalGrupos} grupo(s) de equipamento/eletrica.`;
      if (pendencias.length > 0) {
        msg += `\n\n⚠️ Pendências para conciliação manual: ${pendencias.join(", ")} — dados básicos divergentes entre linhas (endereço/bairro/coordenadas).`;
      }
      toast.success(msg, { duration: 8000 });
      await carregarDados();
    } catch (err) {
      toast.error(
        "Erro ao processar planilha: " + (err instanceof Error ? err.message : "desconhecido"),
      );
      setLoading(false);
    }
  };

  // Gerar link público (upsert: cria a linha de config se ainda não existir)
  const gerarLinkPublico = async () => {
    const token = crypto.randomUUID();
    const { data, error } = await supabase
      .from("elevatorias_config")
      .upsert({ id: 1, link_publico_token: token }, { onConflict: "id" })
      .select("link_publico_token");
    if (error) {
      toast.error("Não foi possível gerar o link: " + error.message);
      return;
    }
    if (!data || data.length === 0) {
      toast.error(
        "O link não foi salvo no banco (nenhuma linha gravada em elevatorias_config). Verifique as permissões da tabela.",
      );
      return;
    }
    setLinkToken(token);
    const url = `${window.location.origin}/elevatorias/publico/${token}`;
    await navigator.clipboard.writeText(url);
    toast.success("Link copiado para área de transferência");
  };

  // Revogar link público
  const revogarLinkPublico = async () => {
    const { data, error } = await supabase
      .from("elevatorias_config")
      .upsert({ id: 1, link_publico_token: null }, { onConflict: "id" })
      .select("id");
    if (error) {
      toast.error("Não foi possível revogar o link: " + error.message);
      return;
    }
    if (!data || data.length === 0) {
      toast.error("Nada foi alterado no banco. Verifique as permissões da tabela.");
      return;
    }
    setLinkToken(null);
    toast.success("Link revogado");
  };

  const exportarPlanilha = async () => {
    try {
      toast.info("Gerando exportação...");
      const wb = XLSX.utils.book_new();

      const basicData = filtered.map((e) => {
        const imp = implantacoes.find((i) => i.elevatoria_id === e.id);
        const eq = equipPorElev.get(e.id)?.[0];
        const eg = egPorElev.get(e.id);
        return {
          Nome: e.nome,
          Planta: e.planta || "",
          Tipo: e.tipo || "",
          "Tipo Construtivo": eq?.tipo_construtivo_elevatoria || "",
          "Potência Motor (CV)": eq?.potencia_motor_cv || "",
          UC: eg?.num_cliente || "",
          Superintendência: e.superintendencia || "",
          Endereço: e.endereco || "",
          Bairro: e.bairro || "",
          Município: e.municipio || "",
          CEP: e.cep || "",
          Latitude: e.latitude || "",
          Longitude: e.longitude || "",
          "Início Operação": e.inicio_operacao || "",
          "Característica Área": e.caracteristicas_area || "",
          Grupo: e.grupo || "",
          Função: e.funcao || "",
          Implantação: imp
            ? IMPLANTACAO_STATUS_OPCOES.find((o) => o.value === imp.status)?.label || imp.status
            : "",
          "Completude %": completudes.get(`${e.id}:geral`)?.percentual ?? "",
        };
      });
      const ws1 = XLSX.utils.json_to_sheet(basicData);
      XLSX.utils.book_append_sheet(wb, ws1, "Elevatórias");

      XLSX.writeFile(wb, `elevatorias_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success("Exportação concluída!");
    } catch (err) {
      toast.error("Erro ao exportar: " + (err instanceof Error ? err.message : "desconhecido"));
    }
  };

  const BadgeCompletude = ({
    nivel,
    percentual,
  }: {
    nivel: CompletudeNivel;
    percentual: number;
  }) => {
    const cls =
      nivel === "bom"
        ? "bg-emerald-100 text-emerald-700 border-emerald-300"
        : nivel === "atencao"
          ? "bg-amber-100 text-amber-700 border-amber-300"
          : "bg-red-100 text-red-700 border-red-300";
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cls}`}
      >
        <span
          className={`h-2 w-2 rounded-full ${nivel === "bom" ? "bg-emerald-500" : nivel === "atencao" ? "bg-amber-500" : "bg-red-500"}`}
        />
        {percentual}%
      </span>
    );
  };

  return (
    <div translate="no" className="elevatorias-list-page notranslate min-w-0 bg-[#f5f7fb] p-2 sm:p-3 xl:p-4 dark:bg-slate-950">
      {/* Header */}
      <div className="elevatorias-list-page__header mb-3 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-r from-[#002d74] via-[#003087] to-[#00AEEF] px-3 py-2 sm:px-4 shadow-[0_12px_30px_-22px_rgba(0,0,0,0.55)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 shrink-0 items-center justify-center rounded-xl">
              <img
                src={logoHeader}
                alt="Águas do Rio"
                className="h-11 w-auto object-contain"
                loading="eager"
              />
            </div>
            <div className="min-w-0 text-white">
              <p className="truncate text-lg font-semibold">Águas do Rio</p>
              <p className="truncate text-sm text-cyan-50/90">
                Eletromecânica · Ficha da Elevatória
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SeletorBaixada habilitado={false} variant="header" />
            <NavVoltarHome />
          </div>
        </div>
      </div>

      {/* Title + actions */}
      <div className="elevatorias-list-page__title mb-3 flex shrink-0 flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0b3a73] dark:text-white sm:text-2xl">
            Ficha da Elevatória
          </h1>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2 xl:justify-end">
          {permissoes.podeEditar && (
            <button
              onClick={criarElevatoria}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0b3a73] px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1f7ad6] sm:text-sm"
            >
              <Plus className="h-4 w-4" /> Nova Elevatória
            </button>
          )}
          {permissoes.podeImportar && (
            <button
              onClick={() => setDialogImportar(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#1f7ad6] bg-white px-3 py-2 text-xs font-semibold text-[#0b3a73] shadow-sm transition hover:bg-[#eaf3fb] dark:bg-slate-800 dark:text-white sm:text-sm"
            >
              <Upload className="h-4 w-4" /> Importar
            </button>
          )}
          {permissoes.podeExportar && (
            <button
              onClick={exportarPlanilha}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:text-sm"
            >
              <Download className="h-4 w-4" /> Exportar
            </button>
          )}
          {permissoes.podeVerRegistros && (
            <button
              onClick={() => navigate({ to: "/registros" })}
              className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800 px-3 py-2 text-[13px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <History className="h-4 w-4" /> Registros
              {pendentesRegistros > 0 && (
                <span className="ml-0.5 inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
                  {pendentesRegistros}
                </span>
              )}
            </button>
          )}
          {permissoes.podeVerRegistros && (
            <button
              onClick={() => navigate({ to: "/analitico" })}
              className="inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800 px-3 py-2 text-[13px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <TrendingUp className="h-4 w-4" /> Analítico
            </button>
          )}
          {permissoes.podeGerarLink && (
            <>
              {linkToken ? (
                <button
                  onClick={revogarLinkPublico}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-600 shadow-sm transition hover:bg-red-50 dark:border-red-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-900/30 sm:text-sm"
                  title="Revogar link público"
                >
                  <Link2Off className="h-4 w-4" /> Revogar Link
                </button>
              ) : (
                <button
                  onClick={gerarLinkPublico}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#1f7ad6] bg-white px-3 py-2 text-xs font-semibold text-[#0b3a73] shadow-sm transition hover:bg-[#eaf3fb] dark:bg-slate-800 dark:text-white sm:text-sm"
                  title="Gerar link de apresentação"
                >
                  <Share2 className="h-4 w-4" /> Link
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {estadoVisualLista === "loading" ? (
        <div className="elevatorias-list-page__content space-y-3" role="status" aria-live="polite" aria-label="Carregando elevatórias">
          {/* KPI placeholders: do not display zero/old percentages before the first response. */}
          <div className="elevatorias-list-page__kpis grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Total filtradas", visible: true },
              { label: "Completude média", visible: permissoes.podeVerMestres },
              { label: "Críticas", visible: permissoes.podeVerMestres },
              { label: "Em implantação", visible: true },
            ]
              .filter((item) => item.visible)
              .map(({ label }) => (
                <div
                  key={label}
                  className="min-h-[88px] rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {label}
                  </p>
                  <div className="mt-3 h-7 w-20 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
                  <div className="mt-2 h-2.5 w-28 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
          </div>

          {/* Filter placeholders keep the page structure stable while options load. */}
          <section className="elevatorias-list-page__filters shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3 dark:border-slate-700 dark:bg-slate-900" aria-label="Filtros carregando">
            <div className="mb-3 text-sm font-semibold text-slate-500 dark:text-slate-400">
              Filtros
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {["Buscar elevatória", "Município", "Tipo", "Implantação"].map((label) => (
                <div key={label} className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {label}
                  </p>
                  <div className="flex h-10 items-center rounded-lg bg-slate-100 px-3 text-xs text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                    Carregando...
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Fixed minimum height avoids a page jump when the first response arrives. */}
          <section className="elevatorias-list-page__table-card min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-700">
              <div className="h-4 w-44 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-6 w-24 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="elevatorias-list-page__table-scroll space-y-0 p-4">
              <div className="mb-4 grid grid-cols-8 gap-4">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => (
                  <div key={item} className="h-3 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                ))}
              </div>
              {Array.from({ length: 8 }, (_, row) => (
                <div key={row} className="grid grid-cols-8 gap-4 border-t border-slate-100 py-4 dark:border-slate-800">
                  {Array.from({ length: 8 }, (_, cell) => (
                    <div
                      key={cell}
                      className={`h-3 animate-pulse rounded bg-slate-100 dark:bg-slate-800 ${cell === 0 ? "w-3/4" : "w-full"}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : estadoVisualLista === "error" ? (
        <section
          className="elevatorias-list-page__content flex items-center justify-center rounded-2xl border border-red-200 bg-white px-6 py-8 text-center shadow-sm dark:border-red-900/60 dark:bg-slate-900"
          role="alert"
        >
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300">
            <AlertTriangle className="h-6 w-6" />
          </span>
          <h2 className="text-lg font-bold text-[#0b3a73] dark:text-white">
            Não foi possível carregar as elevatórias
          </h2>
          <p className="mt-2 max-w-lg text-sm text-slate-500 dark:text-slate-400">
            {erroLista || "Ocorreu um erro ao consultar os dados. Verifique sua conexão e tente novamente."}
          </p>
          <button
            type="button"
            onClick={() => void carregarDados()}
            className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0b3a73] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1f7ad6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f7ad6] focus-visible:ring-offset-2"
          >
            <RotateCcw className="h-4 w-4" />
            Tentar novamente
          </button>
        </section>
      ) : estadoVisualLista === "empty" ? (
        <div className="elevatorias-list-page__content flex items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-600 dark:bg-slate-800">
          <Building2 className="mb-4 h-16 w-16 text-slate-300 dark:text-slate-500" />
          <h2 className="text-xl font-bold text-[#0b3a73] dark:text-white">
            Nenhuma elevatória cadastrada
          </h2>
          <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Importe a planilha com os dados das elevatórias ou cadastre a primeira manualmente.
          </p>
          <div className="mt-6 flex gap-3">
            {permissoes.podeImportar && (
              <button
                onClick={() => setDialogImportar(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1f7ad6] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1665b3]"
              >
                <Upload className="h-4 w-4" /> Importar Planilha
              </button>
            )}
            {permissoes.podeEditar && (
              <button
                onClick={criarElevatoria}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#0b3a73] transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                <Plus className="h-4 w-4" /> Cadastrar manualmente
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="elevatorias-list-page__content elevatorias-list-page__data min-w-0">
          {statusLista === "loading" && elevatorias.length > 0 && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Atualizando a lista. Exibindo os últimos dados carregados.
            </div>
          )}
          {statusLista === "error" && elevatorias.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200" role="alert">
              <span>
                Não foi possível atualizar a lista. Exibindo os últimos dados carregados.
                {erroLista ? ` ${erroLista}` : ""}
              </span>
              <button
                type="button"
                onClick={() => void carregarDados()}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold transition hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Tentar novamente
              </button>
            </div>
          )}
          {/* KPI Cards */}
          <div className="elevatorias-list-page__kpis mb-3 grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <button
              type="button"
              onClick={() => setFiltroKpi("")}
              className={`group flex min-h-[88px] items-center justify-between gap-3 rounded-xl border border-slate-200 border-l-4 border-l-blue-500 bg-white px-4 py-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:border-l-blue-400 dark:bg-slate-900 ${filtroKpi === "" ? "ring-2 ring-blue-200 dark:ring-blue-900" : ""}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  <Building2 className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Total filtradas
                  </span>
                  <span className="mt-1 block text-[11px] text-slate-400">
                    de {kpis.total} cadastradas
                  </span>
                </span>
              </div>
              <strong className="shrink-0 text-2xl font-bold tabular-nums text-[#0b3a73] dark:text-white">
                {filtered.length}
              </strong>
            </button>

            {permissoes.podeVerMestres && (
              <div className="flex min-h-[88px] items-center justify-between gap-3 rounded-xl border border-slate-200 border-l-4 border-l-emerald-500 bg-white px-4 py-3 shadow-sm dark:border-slate-700 dark:border-l-emerald-400 dark:bg-slate-900">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <TrendingUp className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Completude média
                    </span>
                    <span className="mt-1 block text-[11px] text-slate-400">média das elevatórias</span>
                  </span>
                </div>
                <strong className="shrink-0 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {kpis.completudeMedia}%
                </strong>
              </div>
            )}

            {permissoes.podeVerMestres && (
              <button
                type="button"
                onClick={() => setFiltroKpi(filtroKpi === "criticas" ? "" : "criticas")}
                className={`flex min-h-[88px] items-center justify-between gap-3 rounded-xl border border-slate-200 border-l-4 border-l-red-500 bg-white px-4 py-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:border-l-red-400 dark:bg-slate-900 ${filtroKpi === "criticas" ? "ring-2 ring-red-200 dark:ring-red-900" : ""}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    <AlertTriangle className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Críticas
                    </span>
                    <span className="mt-1 block text-[11px] text-slate-400">completude abaixo de 50%</span>
                  </span>
                </div>
                <strong className="shrink-0 text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">
                  {kpis.criticas}
                </strong>
              </button>
            )}

            <button
              type="button"
              onClick={() => setFiltroKpi(filtroKpi === "implantacao" ? "" : "implantacao")}
              className={`flex min-h-[88px] items-center justify-between gap-3 rounded-xl border border-slate-200 border-l-4 border-l-amber-500 bg-white px-4 py-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:border-l-amber-400 dark:bg-slate-900 ${filtroKpi === "implantacao" ? "ring-2 ring-amber-200 dark:ring-amber-900" : ""}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                  <HardHat className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Em implantação
                  </span>
                  <span className="mt-1 block text-[11px] text-slate-400">não operacionais</span>
                </span>
              </div>
              <strong className="shrink-0 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
                {kpis.emImplantacao}
              </strong>
            </button>
          </div>

          {/* Filters */}
          <section className="elevatorias-list-page__filters mb-3 shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[minmax(260px,1.7fr)_repeat(3,minmax(150px,1fr))_auto]">
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Buscar elevatória
                </span>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Nome, planta, município ou UC..."
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-700 shadow-sm placeholder:text-slate-400 transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      aria-label="Limpar busca"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </label>

              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Município
                </span>
                <select
                  value={filtroMunicipio}
                  onChange={(e) => setFiltroMunicipio(e.target.value)}
                  className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="TODAS">Todos os municípios</option>
                  {municipios.map((m) => (
                    <option key={m} value={m!}>{m}</option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Tipo
                </span>
                <select
                  value={filtroTipo}
                  onChange={(e) => setFiltroTipo(e.target.value)}
                  className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="TODAS">Todos os tipos</option>
                  {tipos.map((t) => (
                    <option key={t} value={t!}>{t}</option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Implantação
                </span>
                <select
                  value={filtroImplantacao}
                  onChange={(e) => setFiltroImplantacao(e.target.value)}
                  className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="TODAS">Todos os status</option>
                  <option value="operacional">Operacional</option>
                  {IMPLANTACAO_STATUS_OPCOES.filter((o) => o.value !== "operacional").map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMostrarFiltrosAvancados((aberto) => !aberto)}
                  aria-expanded={mostrarFiltrosAvancados}
                  className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition ${mostrarFiltrosAvancados || filtrosAvancadosAtivos > 0 ? "border-blue-300 bg-blue-50 text-[#0b3a73] dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200" : "border-slate-300 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"}`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Mais filtros
                  {filtrosAvancadosAtivos > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0b3a73] px-1 text-[10px] font-bold text-white">
                      {filtrosAvancadosAtivos}
                    </span>
                  )}
                  <ChevronDown className={`h-4 w-4 transition-transform ${mostrarFiltrosAvancados ? "rotate-180" : ""}`} />
                </button>
                {filtrosAtivos > 0 && (
                  <button
                    type="button"
                    onClick={limparFiltros}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-[#0b3a73] dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {mostrarFiltrosAvancados && (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-700">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Filtros avançados
                  </p>
                  <span className="text-xs text-slate-400">
                    {filtrosAvancadosAtivos > 0
                      ? `${filtrosAvancadosAtivos} filtro(s) avançado(s) ativo(s)`
                      : "Use estes campos quando precisar refinar a busca"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <label className="flex min-w-0 flex-col gap-1.5 xl:col-span-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Endereço
                    </span>
                    <select
                      value={filtroEndereco}
                      onChange={(e) => setFiltroEndereco(e.target.value)}
                      className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="TODAS">Todos os endereços</option>
                      {enderecos.map((en) => (
                        <option key={en} value={en!}>{en}</option>
                      ))}
                    </select>
                  </label>

                  {permissoes.podeVerMestres && (
                    <>
                      <label className="flex min-w-0 flex-col gap-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Seção da completude
                        </span>
                        <select
                          value={filtroSecaoCompletude}
                          onChange={(e) => setFiltroSecaoCompletude(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {SECOES_COMPLETUDE.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                      </label>

                      <label className="flex min-w-0 flex-col gap-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Faixa de completude
                        </span>
                        <select
                          value={filtroCompletude}
                          onChange={(e) => setFiltroCompletude(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {COMPLETUDE_OPCOES.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                      </label>

                      <label className="flex min-w-0 flex-col gap-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Tipo construtivo
                        </span>
                        <select
                          value={filtroTipoConstrutivo}
                          onChange={(e) => setFiltroTipoConstrutivo(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <option value="TODAS">Todos os tipos construtivos</option>
                          {tiposConstrutivos.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </label>

                      <label className="flex min-w-0 flex-col gap-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Potência do motor
                        </span>
                        <select
                          value={filtroPotenciaMotor}
                          onChange={(e) => setFiltroPotenciaMotor(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 shadow-sm transition focus:border-[#1f7ad6] focus:outline-none focus:ring-2 focus:ring-[#1f7ad6]/15 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <option value="TODAS">Todas as potências</option>
                          {potenciasMotor.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Table */}
          <section className="elevatorias-list-page__table-card min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-700">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-[#0b3a73] dark:bg-blue-950/50 dark:text-blue-300">
                  <Building2 className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[#0b3a73] dark:text-white">
                    Elevatórias cadastradas
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {filtered.length} resultado{filtered.length === 1 ? "" : "s"} · {elevatorias.length} no total
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {filtered.length} registros
              </span>
            </div>
            <div className="elevatorias-list-page__table-scroll min-w-0 max-w-full overflow-auto overscroll-contain">
              <table className="w-full min-w-[1240px] 2xl:min-w-[1380px] table-auto text-left text-xs xl:text-[13px]">
                <thead className="bg-[#eaf3fb] text-[12px] text-[#0b3a73] dark:bg-slate-700 dark:text-slate-200">
                  <tr>
                    {(["nome", "planta", "tipo", "municipio"] as const).map((f) => (
                      <th
                        key={f}
                        className="whitespace-nowrap px-3 py-2.5 font-semibold cursor-pointer hover:text-[#1f7ad6]"
                        onClick={() => handleSort(f)}
                      >
                        <span className="inline-flex items-center gap-1">
                          {f === "nome"
                            ? "Nome"
                            : f === "planta"
                              ? "Planta"
                              : f === "tipo"
                                ? "Tipo"
                                : "Município"}
                          {sortField === f && <ArrowUpDown className="h-3 w-3" />}
                        </span>
                      </th>
                    ))}
                    <th
                      className="whitespace-nowrap px-3 py-2.5 font-semibold cursor-pointer hover:text-[#1f7ad6]"
                      onClick={() => handleSort("endereco")}
                    >
                      <span className="inline-flex items-center gap-1">
                        Endereço
                        {sortField === "endereco" && <ArrowUpDown className="h-3 w-3" />}
                      </span>
                    </th>
                    {permissoes.podeVerMestres && (
                      <>
                        <th
                          className="whitespace-nowrap px-3 py-2.5 font-semibold cursor-pointer hover:text-[#1f7ad6]"
                          onClick={() => handleSort("tipo_construtivo")}
                        >
                          <span className="inline-flex items-center gap-1">
                            Tipo Construtivo
                            {sortField === "tipo_construtivo" && (
                              <ArrowUpDown className="h-3 w-3" />
                            )}
                          </span>
                        </th>
                        <th
                          className="whitespace-nowrap px-3 py-2.5 font-semibold cursor-pointer hover:text-[#1f7ad6]"
                          onClick={() => handleSort("potencia_motor")}
                        >
                          <span className="inline-flex items-center gap-1">
                            Potência Motor
                            {sortField === "potencia_motor" && <ArrowUpDown className="h-3 w-3" />}
                          </span>
                        </th>
                        <th
                          className="whitespace-nowrap px-3 py-2.5 font-semibold cursor-pointer hover:text-[#1f7ad6]"
                          onClick={() => handleSort("completude")}
                        >
                          <span className="inline-flex items-center gap-1">
                            Completude{" "}
                            {sortField === "completude" && <ArrowUpDown className="h-3 w-3" />}
                          </span>
                        </th>
                      </>
                    )}
                    <th
                      className="whitespace-nowrap px-3 py-2.5 font-semibold cursor-pointer hover:text-[#1f7ad6]"
                      onClick={() => handleSort("implantacao")}
                    >
                      <span className="inline-flex items-center gap-1">
                        Implantação{" "}
                        {sortField === "implantacao" && <ArrowUpDown className="h-3 w-3" />}
                      </span>
                    </th>
                    {permissoes.podeVerMestres && (
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">UC</th>
                    )}
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">OBS</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((elev, idx) => {
                    const comp = completudes.get(`${elev.id}:${filtroSecaoCompletude}`);
                    const imp = implantacoes.find((i) => i.elevatoria_id === elev.id);
                    return (
                      <tr
                        key={elev.id}
                        className="border-b border-slate-100 transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/50"
                      >
                        <td className="whitespace-nowrap px-3 py-2 font-medium text-[#0b3a73] dark:text-white">
                          <Link
                            to="/elevatorias/$id"
                            params={{ id: String(elev.id) }}
                            className="hover:text-[#1f7ad6] hover:underline"
                          >
                            {elev.nome}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[12px] text-slate-600 dark:text-slate-300">
                          {elev.planta || "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          {permissoes.podeEditar && editandoTipo === elev.id ? (
                            <select
                              value={elev.tipo || ""}
                              onChange={async (e) => {
                                const newTipo = e.target.value || null;
                                setElevatorias((prev) =>
                                  prev.map((el) =>
                                    el.id === elev.id ? { ...el, tipo: newTipo } : el,
                                  ),
                                );
                                setEditandoTipo(null);
                                const { error } = await supabase
                                  .from("elevatorias")
                                  .update({ tipo: newTipo })
                                  .eq("id", elev.id);
                                if (error) {
                                  toast.error("Erro ao salvar tipo");
                                  setElevatorias((prev) =>
                                    prev.map((el) =>
                                      el.id === elev.id ? { ...el, tipo: elev.tipo } : el,
                                    ),
                                  );
                                }
                              }}
                              onBlur={() => setEditandoTipo(null)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 focus:border-[#1f7ad6] focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                              autoFocus
                            >
                              <option value="">—</option>
                              <option value="EAT">EAT</option>
                              <option value="EEE">EEE</option>
                              <option value="RES">RES</option>
                              <option value="Booster">Booster</option>
                              <option value="Container">Container</option>
                              <option value="Condomínio">Condomínio</option>
                            </select>
                          ) : permissoes.podeEditar ? (
                            <span
                              onClick={() => setEditandoTipo(elev.id)}
                              className="cursor-pointer rounded px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-700"
                            >
                              <Badge variant="outline" className="text-[11px]">
                                {elev.tipo || "—"}
                              </Badge>
                            </span>
                          ) : (
                            <Badge variant="outline" className="text-[11px]">
                              {elev.tipo || "—"}
                            </Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-600 dark:text-slate-300">
                          {elev.municipio || "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 max-w-[180px]">
                          {permissoes.podeEditar ? (
                            <input
                              value={elev.endereco || ""}
                              onChange={(e) => {
                                const novoEnd = e.target.value;
                                setElevatorias((prev) =>
                                  prev.map((el) =>
                                    el.id === elev.id ? { ...el, endereco: novoEnd || null } : el,
                                  ),
                                );
                              }}
                              onBlur={(e) => salvarEndereco(elev, e.target.value || null)}
                              placeholder="Clique para editar..."
                              className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] text-slate-600 placeholder-slate-300 hover:border-slate-200 focus:border-[#1f7ad6] focus:bg-white focus:outline-none dark:text-slate-300 dark:placeholder-slate-500"
                            />
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {elev.endereco || "—"}
                            </span>
                          )}
                        </td>
                        {permissoes.podeVerMestres && (
                          <>
                            <td className="whitespace-nowrap px-3 py-2">
                              {permissoes.podeEditarMestres &&
                              editandoTipoConstrutivo === elev.id ? (
                                <select
                                  value={
                                    equipPorElev.get(elev.id)?.[0]?.tipo_construtivo_elevatoria ||
                                    ""
                                  }
                                  onChange={async (e) => {
                                    const newVal = e.target.value || null;
                                    setEditandoTipoConstrutivo(null);
                                    const eq = equipPorElev.get(elev.id)?.[0];
                                    if (eq) {
                                      const { error } = await supabase
                                        .from("elevatoria_equipamento")
                                        .update({ tipo_construtivo_elevatoria: newVal })
                                        .eq("id", eq.id);
                                      if (error) {
                                        toast.error("Erro ao salvar tipo construtivo");
                                      } else {
                                        setEquipamentos((prev) =>
                                          prev.map((p) =>
                                            p.id === eq.id
                                              ? { ...p, tipo_construtivo_elevatoria: newVal }
                                              : p,
                                          ),
                                        );
                                      }
                                    } else {
                                      const { data, error } = await supabase
                                        .from("elevatoria_equipamento")
                                        .insert({
                                          elevatoria_id: elev.id,
                                          grupo: 1,
                                          tipo_construtivo_elevatoria: newVal,
                                        })
                                        .select()
                                        .single();
                                      if (error) {
                                        toast.error("Erro ao salvar tipo construtivo");
                                      } else if (data) {
                                        setEquipamentos((prev) => [...prev, data]);
                                      }
                                    }
                                  }}
                                  onBlur={() => setEditandoTipoConstrutivo(null)}
                                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 focus:border-[#1f7ad6] focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                  autoFocus
                                >
                                  <option value="">—</option>
                                  <option value="ABRIGADA">Abrigada</option>
                                  <option value="SUBMERSA">Submersa</option>
                                  <option value="TUBULÃO">Tubulão</option>
                                  <option value="CASINHA">Casinha</option>
                                  <option value="CONTAINER">Container</option>
                                </select>
                              ) : permissoes.podeEditarMestres ? (
                                <span
                                  onClick={() => setEditandoTipoConstrutivo(elev.id)}
                                  className="cursor-pointer rounded px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-700"
                                >
                                  <Badge variant="outline" className="text-[11px]">
                                    {equipPorElev.get(elev.id)?.[0]?.tipo_construtivo_elevatoria ||
                                      "—"}
                                  </Badge>
                                </span>
                              ) : (
                                <Badge variant="outline" className="text-[11px]">
                                  {equipPorElev.get(elev.id)?.[0]?.tipo_construtivo_elevatoria ||
                                    "—"}
                                </Badge>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-slate-600 dark:text-slate-300">
                              {equipPorElev.get(elev.id)?.[0]?.potencia_motor_cv || "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              {comp ? (
                                <BadgeCompletude nivel={comp.nivel} percentual={comp.percentual} />
                              ) : (
                                "—"
                              )}
                            </td>
                          </>
                        )}
                        <td className="whitespace-nowrap px-3 py-2">
                          {permissoes.podeEditarMestres && editandoImplantacao === elev.id ? (
                            <select
                              value={imp?.status || ""}
                              onChange={async (e) => {
                                const newStatus = e.target.value as StatusImplantacao;
                                if (!newStatus) return;
                                setEditandoImplantacao(null);
                                setImplantacoes((prev) => {
                                  const idx = prev.findIndex((i) => i.elevatoria_id === elev.id);
                                  if (idx >= 0) {
                                    const updated = [...prev];
                                    updated[idx] = { ...updated[idx], status: newStatus };
                                    return updated;
                                  }
                                  return [
                                    ...prev,
                                    {
                                      elevatoria_id: elev.id,
                                      status: newStatus,
                                      tipo: null,
                                      segmento: null,
                                      fase_atual: null,
                                      observacoes_inconformidades: null,
                                    } as ElevatoriaImplantacao,
                                  ];
                                });
                                const { error } = await supabase
                                  .from("elevatoria_implantacao")
                                  .upsert(
                                    { elevatoria_id: elev.id, status: newStatus },
                                    { onConflict: "elevatoria_id", ignoreDuplicates: false },
                                  );
                                if (error) {
                                  toast.error("Erro ao salvar implantação");
                                  const { data } = await supabase
                                    .from("elevatoria_implantacao")
                                    .select("*");
                                  if (data) setImplantacoes(data);
                                }
                              }}
                              onBlur={() => setEditandoImplantacao(null)}
                              className="rounded border px-2 py-1 text-[11px] font-semibold focus:outline-none"
                              autoFocus
                            >
                              <option value="">—</option>
                              {IMPLANTACAO_STATUS_OPCOES.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : permissoes.podeEditarMestres ? (
                            <span
                              onClick={() => setEditandoImplantacao(elev.id)}
                              className="cursor-pointer rounded px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-700"
                            >
                              {imp ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${IMPLANTACAO_STATUS_CORES[imp.status] || ""}`}
                                >
                                  {IMPLANTACAO_STATUS_OPCOES.find((o) => o.value === imp.status)
                                    ?.label || imp.status}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </span>
                          ) : imp ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${IMPLANTACAO_STATUS_CORES[imp.status] || ""}`}
                            >
                              {IMPLANTACAO_STATUS_OPCOES.find((o) => o.value === imp.status)
                                ?.label || imp.status}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        {permissoes.podeVerMestres && (
                          <td className="whitespace-nowrap px-3 py-2 max-w-[120px]">
                            {permissoes.podeEditarMestres ? (
                              <input
                                value={egPorElev.get(elev.id)?.num_cliente || ""}
                                onChange={(e) => {
                                  const newVal = e.target.value;
                                  setEletricaGeral((prev) => {
                                    const eg = prev.find((p) => p.elevatoria_id === elev.id);
                                    if (eg) {
                                      return prev.map((p) =>
                                        p.elevatoria_id === elev.id
                                          ? { ...p, num_cliente: newVal || null }
                                          : p,
                                      );
                                    }
                                    return prev;
                                  });
                                }}
                                onBlur={(e) => salvarUC(elev.id, e.target.value || null)}
                                placeholder="Clique para editar..."
                                className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] text-slate-600 placeholder-slate-300 hover:border-slate-200 focus:border-[#1f7ad6] focus:bg-white focus:outline-none dark:text-slate-300 dark:placeholder-slate-500"
                              />
                            ) : (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {egPorElev.get(elev.id)?.num_cliente || "—"}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="whitespace-nowrap px-3 py-2 max-w-[150px]">
                          {permissoes.podeEditar ? (
                            <input
                              value={elev.obs || ""}
                              onChange={(e) => {
                                const newObs = e.target.value;
                                setElevatorias((prev) =>
                                  prev.map((el) =>
                                    el.id === elev.id ? { ...el, obs: newObs || null } : el,
                                  ),
                                );
                              }}
                              onBlur={(e) => salvarObs(elev, e.target.value || null)}
                              placeholder="Clique para editar..."
                              className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] text-slate-600 placeholder-slate-300 hover:border-slate-200 focus:border-[#1f7ad6] focus:bg-white focus:outline-none dark:text-slate-300 dark:placeholder-slate-500"
                            />
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {elev.obs || "—"}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <Link
                              to="/elevatorias/$id"
                              params={{ id: String(elev.id) }}
                              className="rounded-md bg-[#eaf3fb] px-2.5 py-1 text-[11px] font-semibold text-[#1f7ad6] transition hover:bg-[#d4e6f7] dark:bg-slate-700 dark:text-[#38bdf8] dark:hover:bg-slate-600"
                            >
                              Abrir ficha
                            </Link>
                            <button
                              onClick={() => abrirRegistros(elev.id)}
                              className="rounded-md bg-[#eaf3fb] px-2 py-1 text-[11px] font-semibold text-[#1f7ad6] transition hover:bg-[#d4e6f7] dark:bg-slate-700 dark:text-[#38bdf8] dark:hover:bg-slate-600"
                              title="Registros"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                            {permissoes.podeEditar && (
                              <button
                                onClick={() => excluirElevatoria(elev)}
                                className="rounded-md px-2 py-1 text-[11px] font-semibold text-red-500 transition hover:bg-red-50 dark:hover:bg-red-900/30"
                                title="Excluir"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {estadoVisualLista === "filtered-empty" && (
                    <tr>
                      <td
                        colSpan={permissoes.podeVerMestres ? 12 : 8}
                        className="px-3 py-12 text-center"
                      >
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Search className="h-7 w-7 text-slate-300 dark:text-slate-600" />
                          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                            Nenhum resultado para os filtros aplicados
                          </p>
                          <p className="text-xs text-slate-400">
                            Altere os critérios ou limpe os filtros para visualizar as elevatórias.
                          </p>
                          <button
                            type="button"
                            onClick={limparFiltros}
                            className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#0b3a73] transition hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200 dark:hover:bg-blue-900/50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Limpar filtros
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Registros Dialog */}
      <Dialog
        open={registrosDialog !== null}
        onOpenChange={(o) => {
          if (!o) setRegistrosDialog(null);
        }}
      >
        <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73] dark:text-white flex items-center gap-2">
              <History className="h-4 w-4" /> Registros da Elevatória
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            {registrosDialog !== null && (
              <ListaRegistros
                elevatoriaId={registrosDialog}
                permissoes={permissoes.permissoesRegistros}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Import Dialog */}
      <Dialog open={dialogImportar} onOpenChange={setDialogImportar}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0b3a73] dark:text-white">
              <Upload className="mr-1 inline h-4 w-4" /> Importar Planilha de Elevatórias
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 text-sm text-slate-600 dark:text-slate-300">
            <p className="mb-3">
              Formatos aceitos: <code>.xlsx</code> (planilha Excel).
            </p>
            <p className="mb-3">
              A planilha deve conter as abas "RELAÇÃO DE ELEVATÓRIAS" e opcionalmente "ELEVATÓRIAS
              BXD2".
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setDialogImportar(false);
                await importarPlanilha(file);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="block w-full text-sm text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-[#eaf3fb] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-[#1f7ad6] hover:file:bg-[#d4e6f7]"
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default ElevatoriasPage;
