import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Shield,
  ArrowLeft,
  Loader2,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Search,
  UserCheck,
  UserX,
  Trash2,
  Plus,
  Save,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { cargoTemPainel, clearPermissoesCache } from "../lib/permissoes";
import { acaoSincronizarPermissao, mesclarPermissaoNoCatalogo } from "../lib/admin-permissoes";
import { CATALOGO_LINK_PUBLICO_PRODUTIVIDADE } from "../lib/produtividade-link";
import {
  OPCOES_SUPERINTENDENCIA_USUARIO,
  parseSuperintendenciaUsuario,
  type SuperintendenciaUsuario,
} from "../lib/baixada";
import { supabase, supabaseConfigSummary } from "../lib/supabase";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
});

type ProfileRow = {
  id: string;
  nome_completo: string;
  email: string;
  cargo_id: number | null;
  superintendencia: SuperintendenciaUsuario | null;
  status: "pendente" | "ativo" | "bloqueado";
  criado_em: string | null;
  ultimo_acesso: string | null;
};

type CargoRow = {
  id: number;
  nome: string;
  descricao: string;
};

type PainelRow = {
  id: number;
  chave: string;
  nome_exibicao: string;
  descricao: string;
  icone: string;
};

type Tab = "usuarios" | "cargos" | "paineis";
type UserSortColumn = "nome_completo" | "status" | "criado_em";

type PermissaoRow = {
  id: number;
  key: string;
  label: string;
  panel_key: string;
  is_generic: boolean;
};

function AdminPage() {
  const navigate = useNavigate();
  const { user, profile, loading, signOut, refreshProfile } = useAuth();
  const [tab, setTab] = useState<Tab>("usuarios");
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [cargos, setCargos] = useState<CargoRow[]>([]);
  const [paineis, setPaineis] = useState<PainelRow[]>([]);
  const [cargoPaineis, setCargoPaineis] = useState<Record<number, number[]>>({});
  const [permissoes, setPermissoes] = useState<PermissaoRow[]>([]);
  const [cargoPermissoes, setCargoPermissoes] = useState<Record<number, number[]>>({});
  const [loadingData, setLoadingData] = useState(true);

  // Filtros
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("TODOS");
  const [filterCargo, setFilterCargo] = useState<string>("TODOS");
  const [selectedProfiles, setSelectedProfiles] = useState<Set<string>>(new Set());
  const [batchCargoId, setBatchCargoId] = useState("");
  const [userSort, setUserSort] = useState<{
    column: UserSortColumn;
    direction: "asc" | "desc";
  }>({ column: "criado_em", direction: "desc" });

  // Edição de cargos
  const [editingCargo, setEditingCargo] = useState<CargoRow | null>(null);
  const [newCargoNome, setNewCargoNome] = useState("");
  const [newCargoDesc, setNewCargoDesc] = useState("");
  const [newCargoPaineis, setNewCargoPaineis] = useState<number[]>([]);
  const [newCargoPermissoes, setNewCargoPermissoes] = useState<number[]>([]);
  const [expandedPainelPerms, setExpandedPainelPerms] = useState<Set<number>>(new Set());
  const [showNewCargo, setShowNewCargo] = useState(false);
  const [cargoModeloId, setCargoModeloId] = useState("");
  const [permissionSearch, setPermissionSearch] = useState("");
  const [painelSearch, setPainelSearch] = useState("");

  useEffect(() => {
    if (loading) return;
    if (!supabaseConfigSummary.isConfigured) {
      navigate({ to: "/login", replace: true });
      return;
    }
    if (!user) {
      navigate({ to: "/login", replace: true });
      return;
    }
    if (profile?.status !== "ativo") {
      navigate({ to: "/", replace: true });
      return;
    }
    checkAdminAccess();
  }, [user, profile, loading, navigate]);

  const checkAdminAccess = async () => {
    if (!supabaseConfigSummary.isConfigured || !profile?.cargo_id) {
      navigate({ to: "/", replace: true });
      return;
    }
    const autorizado = await cargoTemPainel(profile.cargo_id, user?.id, "admin");
    if (!autorizado) navigate({ to: "/", replace: true });
    else loadData();
  };

  const loadData = async () => {
    if (!supabaseConfigSummary.isConfigured) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    const [profilesRes, cargosRes, paineisRes, cpRes, permsRes, cppRes] = await Promise.all([
      supabase.from("profiles").select("*").order("criado_em", { ascending: false }),
      supabase.from("cargos").select("*").order("nome"),
      supabase.from("paineis").select("*").order("nome_exibicao"),
      supabase.from("cargo_paineis").select("*"),
      supabase.from("permissions").select("*").order("panel_key, id"),
      supabase.from("cargo_panel_permissions").select("*"),
    ]);
    if (profilesRes.data) setProfiles(profilesRes.data);
    if (cargosRes.data) setCargos(cargosRes.data);
    if (paineisRes.data) setPaineis(paineisRes.data);
    if (cpRes.data) {
      const map: Record<number, number[]> = {};
      for (const row of cpRes.data) {
        if (!map[row.cargo_id]) map[row.cargo_id] = [];
        map[row.cargo_id].push(row.painel_id);
      }
      setCargoPaineis(map);
    }
    let catalogoPermissoes: PermissaoRow[] = permsRes.data ?? [];
    if (
      acaoSincronizarPermissao(catalogoPermissoes, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE) !==
      "nenhuma"
    ) {
      // Garante que a permissão de link público da Produtividade esteja no catálogo
      // e apareça/editável na tela de Cargos (sem alterar concessões existentes).
      const { data, error } = await supabase
        .from("permissions")
        .upsert(CATALOGO_LINK_PUBLICO_PRODUTIVIDADE, { onConflict: "key" })
        .select("*")
        .single();
      if (!error && data) {
        catalogoPermissoes = catalogoPermissoes.some((p) => p.key === data.key)
          ? catalogoPermissoes.map((p) => (p.key === data.key ? data : p))
          : [...catalogoPermissoes, data];
      }
    }
    catalogoPermissoes = mesclarPermissaoNoCatalogo(
      catalogoPermissoes,
      CATALOGO_LINK_PUBLICO_PRODUTIVIDADE,
    );
    setPermissoes(catalogoPermissoes);
    if (cppRes.data) {
      const map: Record<number, number[]> = {};
      for (const row of cppRes.data) {
        if (!map[row.cargo_id]) map[row.cargo_id] = [];
        map[row.cargo_id].push(row.permission_id);
      }
      setCargoPermissoes(map);
    }
    setLoadingData(false);
  };

  // ---- Ações ----

  const approveUser = async (id: string, cargoId: number) => {
    const { error } = await supabase
      .from("profiles")
      .update({ status: "ativo", cargo_id: cargoId })
      .eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Usuário aprovado!");
      setProfiles((prev) =>
        prev.map((profileRow) =>
          profileRow.id === id ? { ...profileRow, status: "ativo", cargo_id: cargoId } : profileRow,
        ),
      );
    }
  };

  const toggleBlock = async (id: string, current: string) => {
    const newStatus = current === "bloqueado" ? "ativo" : "bloqueado";
    const { error } = await supabase.from("profiles").update({ status: newStatus }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success(newStatus === "bloqueado" ? "Usuário bloqueado!" : "Usuário desbloqueado!");
      setProfiles((prev) =>
        prev.map((profileRow) =>
          profileRow.id === id ? { ...profileRow, status: newStatus } : profileRow,
        ),
      );
    }
  };

  const updateCargo = async (id: string, cargoId: number | null) => {
    const { error } = await supabase.from("profiles").update({ cargo_id: cargoId }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      setProfiles((prev) =>
        prev.map((profileRow) =>
          profileRow.id === id ? { ...profileRow, cargo_id: cargoId } : profileRow,
        ),
      );
      toast.success("Cargo atualizado.");
    }
  };

  const updateSuperintendencia = async (
    id: string,
    superintendencia: SuperintendenciaUsuario | null,
  ) => {
    const { error } = await supabase.from("profiles").update({ superintendencia }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Superintendência atualizada.");
      setProfiles((prev) =>
        prev.map((profileRow) =>
          profileRow.id === id ? { ...profileRow, superintendencia } : profileRow,
        ),
      );
      if (id === user?.id) await refreshProfile();
    }
  };

  const applyBulkProfileUpdate = async (
    patch: Partial<Pick<ProfileRow, "status" | "cargo_id">>,
    confirmation: string,
    successMessage: string,
  ) => {
    const ids = Array.from(selectedProfiles);
    if (!ids.length || !confirm(confirmation)) return;
    const { error } = await supabase.from("profiles").update(patch).in("id", ids);
    if (error) {
      toast.error(error.message);
      return;
    }
    setProfiles((prev) =>
      prev.map((profileRow) =>
        selectedProfiles.has(profileRow.id) ? { ...profileRow, ...patch } : profileRow,
      ),
    );
    setSelectedProfiles(new Set());
    setBatchCargoId("");
    toast.success(successMessage);
  };

  const deleteUser = async (id: string) => {
    if (!confirm("Tem certeza? Essa ação não pode ser desfeita.")) return;
    const { error } = await supabase.rpc("delete_user", { user_id: id });
    if (error) toast.error(error.message);
    else {
      toast.success("Usuário excluído!");
      loadData();
    }
  };

  const saveCargo = async () => {
    if (!newCargoNome.trim()) {
      toast.error("Nome do cargo é obrigatório.");
      return;
    }
    if (editingCargo) {
      const { error } = await supabase
        .from("cargos")
        .update({ nome: newCargoNome.trim(), descricao: newCargoDesc.trim() })
        .eq("id", editingCargo.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      await supabase.from("cargo_paineis").delete().eq("cargo_id", editingCargo.id);
      if (newCargoPaineis.length) {
        await supabase
          .from("cargo_paineis")
          .insert(newCargoPaineis.map((p) => ({ cargo_id: editingCargo.id, painel_id: p })));
      }
      const delPerms = await supabase
        .from("cargo_panel_permissions")
        .delete()
        .eq("cargo_id", editingCargo.id);
      if (delPerms.error) {
        toast.error(delPerms.error.message);
        return;
      }
      if (newCargoPermissoes.length) {
        const insPerms = await supabase
          .from("cargo_panel_permissions")
          .insert(newCargoPermissoes.map((p) => ({ cargo_id: editingCargo.id, permission_id: p })));
        if (insPerms.error) {
          toast.error(insPerms.error.message);
          return;
        }
      }
      clearPermissoesCache();
      toast.success("Cargo atualizado!");
    } else {
      const { data, error } = await supabase
        .from("cargos")
        .insert({ nome: newCargoNome.trim(), descricao: newCargoDesc.trim() })
        .select("id")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Erro ao criar");
        return;
      }
      if (newCargoPaineis.length) {
        await supabase
          .from("cargo_paineis")
          .insert(newCargoPaineis.map((p) => ({ cargo_id: data.id, painel_id: p })));
      }
      if (newCargoPermissoes.length) {
        const insPerms = await supabase
          .from("cargo_panel_permissions")
          .insert(newCargoPermissoes.map((p) => ({ cargo_id: data.id, permission_id: p })));
        if (insPerms.error) {
          toast.error(insPerms.error.message);
          return;
        }
      }
      clearPermissoesCache();
      toast.success("Cargo criado!");
    }
    setEditingCargo(null);
    setShowNewCargo(false);
    setNewCargoNome("");
    setNewCargoDesc("");
    setNewCargoPaineis([]);
    setNewCargoPermissoes([]);
    setExpandedPainelPerms(new Set());
    setCargoModeloId("");
    setPermissionSearch("");
    loadData();
  };

  const deleteCargo = async (cargo: CargoRow) => {
    const usuariosVinculados = profiles.filter((p) => p.cargo_id === cargo.id).length;
    if (usuariosVinculados > 0) {
      toast.error(
        `Não é possível excluir: este cargo está vinculado a ${usuariosVinculados} usuário${usuariosVinculados === 1 ? "" : "s"}. Reatribua-os antes de excluir.`,
      );
      return;
    }
    if (!confirm(`Excluir cargo "${cargo.nome}"?`)) return;
    const { error } = await supabase.from("cargos").delete().eq("id", cargo.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Cargo excluído!");
      loadData();
    }
  };

  const abrirNovoCargo = () => {
    setShowNewCargo(true);
    setEditingCargo(null);
    setCargoModeloId("");
    setNewCargoNome("");
    setNewCargoDesc("");
    setNewCargoPaineis([]);
    setNewCargoPermissoes([]);
    setExpandedPainelPerms(new Set());
    setPermissionSearch("");
  };

  const abrirEdicaoCargo = (cargo: CargoRow) => {
    setEditingCargo(cargo);
    setCargoModeloId("");
    setNewCargoNome(cargo.nome);
    setNewCargoDesc(cargo.descricao);
    setNewCargoPaineis(cargoPaineis[cargo.id] || []);
    setNewCargoPermissoes(cargoPermissoes[cargo.id] || []);
    setExpandedPainelPerms(new Set());
    setPermissionSearch("");
    setShowNewCargo(true);
  };

  const duplicarCargo = (cargoId: string) => {
    setCargoModeloId(cargoId);
    if (!cargoId) {
      setNewCargoNome("");
      setNewCargoDesc("");
      setNewCargoPaineis([]);
      setNewCargoPermissoes([]);
      return;
    }
    const modelo = cargos.find((cargo) => String(cargo.id) === cargoId);
    if (!modelo) return;
    setNewCargoNome(`Cópia de ${modelo.nome}`);
    setNewCargoDesc(modelo.descricao);
    setNewCargoPaineis(cargoPaineis[modelo.id] || []);
    setNewCargoPermissoes(cargoPermissoes[modelo.id] || []);
    setExpandedPainelPerms(new Set());
  };

  const togglePainelCargo = (painelId: number) => {
    setNewCargoPaineis((prev) =>
      prev.includes(painelId) ? prev.filter((p) => p !== painelId) : [...prev, painelId],
    );
  };

  const togglePermissaoCargo = (permId: number) => {
    setNewCargoPermissoes((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId],
    );
  };

  const togglePermissaoVirtual = async (painelChave: string, label: string) => {
    const key = `${painelChave}.${label.toLowerCase()}`;
    const { data, error } = await supabase
      .from("permissions")
      .upsert({ key, label, panel_key: painelChave, is_generic: true }, { onConflict: "key" })
      .select("id")
      .single();
    if (error || !data) {
      toast.error("Erro ao criar permissão: " + (error?.message || ""));
      return;
    }
    setPermissoes((prev) => [
      ...prev,
      { id: data.id, key, label, panel_key: painelChave, is_generic: true },
    ]);
    setNewCargoPermissoes((prev) => [...prev, data.id]);
    toast.success(`Permissão "${label}" criada!`);
  };

  const toggleExpandPainelPerms = (painelId: number) => {
    setExpandedPainelPerms((prev) => {
      const next = new Set(prev);
      if (next.has(painelId)) next.delete(painelId);
      else next.add(painelId);
      return next;
    });
  };

  const permissoesPorPainel = useMemo(() => {
    const map: Record<string, PermissaoRow[]> = {};
    for (const p of permissoes) {
      if (!map[p.panel_key]) map[p.panel_key] = [];
      map[p.panel_key].push(p);
    }
    return map;
  }, [permissoes]);

  const getPermsOuGenericas = (painelChave: string): PermissaoRow[] => {
    const dbPerms = permissoesPorPainel[painelChave];
    if (dbPerms && dbPerms.length > 0) return dbPerms;
    // Fallback: retorna permissões genéricas virtuais (não persistem no BD)
    const genericas: PermissaoRow[] = [
      { id: -1, key: `${painelChave}.ver`, label: "Ver", panel_key: painelChave, is_generic: true },
      {
        id: -2,
        key: `${painelChave}.editar`,
        label: "Editar",
        panel_key: painelChave,
        is_generic: true,
      },
      {
        id: -3,
        key: `${painelChave}.excluir`,
        label: "Excluir",
        panel_key: painelChave,
        is_generic: true,
      },
      {
        id: -4,
        key: `${painelChave}.exportar`,
        label: "Exportar",
        panel_key: painelChave,
        is_generic: true,
      },
    ];
    return genericas;
  };

  const selectAllPermissoesPainel = (painelChave: string, add: boolean) => {
    const perms = permissoesPorPainel[painelChave] || [];
    setNewCargoPermissoes((prev) => {
      const ids = new Set(prev);
      for (const p of perms) {
        if (add) ids.add(p.id);
        else ids.delete(p.id);
      }
      return Array.from(ids);
    });
  };

  const selectAllPermissoesCargo = (add: boolean) => {
    setNewCargoPaineis(add ? paineis.map((painel) => painel.id) : []);
    setNewCargoPermissoes(
      add ? permissoes.filter((permission) => permission.id > 0).map((p) => p.id) : [],
    );
  };

  const filteredProfiles = useMemo(
    () =>
      profiles.filter((p) => {
        if (filterStatus !== "TODOS" && p.status !== filterStatus) return false;
        if (filterCargo !== "TODOS" && p.cargo_id !== Number(filterCargo)) return false;
        if (
          search &&
          !p.nome_completo.toLowerCase().includes(search.toLowerCase()) &&
          !p.email.toLowerCase().includes(search.toLowerCase())
        )
          return false;
        return true;
      }),
    [profiles, filterStatus, filterCargo, search],
  );

  const sortedProfiles = useMemo(() => {
    const sorted = [...filteredProfiles];
    sorted.sort((a, b) => {
      const comparison =
        userSort.column === "criado_em"
          ? (a.criado_em ?? "").localeCompare(b.criado_em ?? "")
          : a[userSort.column].localeCompare(b[userSort.column], "pt-BR");
      return userSort.direction === "asc" ? comparison : -comparison;
    });
    return sorted;
  }, [filteredProfiles, userSort]);

  const ordenarUsuariosPor = (column: UserSortColumn) => {
    setUserSort((current) => ({
      column,
      direction: current.column === column && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const selecionarUsuariosVisiveis = (selecionar: boolean) => {
    setSelectedProfiles((prev) => {
      const next = new Set(prev);
      for (const profileRow of filteredProfiles) {
        if (selecionar) next.add(profileRow.id);
        else next.delete(profileRow.id);
      }
      return next;
    });
  };

  if (loading) return null;

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#0f172a] dark:text-[#f8fafc]">
      <div className="mx-auto max-w-6xl p-4 md:p-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-slate-400 hover:text-slate-900 dark:text-[#94a3b8] dark:hover:text-[#f8fafc]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <Shield className="h-6 w-6 text-[#0ea5e9]" />
            <h1 className="text-xl font-bold">Painel Administrativo</h1>
          </div>
          <button
            onClick={signOut}
            className="text-sm text-slate-400 hover:text-slate-900 dark:text-[#94a3b8] dark:hover:text-[#f8fafc] cursor-pointer bg-transparent border-none"
          >
            Sair
          </button>
        </div>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === "usuarios" || value === "cargos" || value === "paineis") setTab(value);
          }}
        >
          <TabsList className="mb-4 grid w-full grid-cols-3">
            <TabsTrigger value="usuarios">Usuários</TabsTrigger>
            <TabsTrigger value="cargos">Cargos</TabsTrigger>
            <TabsTrigger value="paineis">Painéis</TabsTrigger>
          </TabsList>

          {loadingData ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-slate-500 dark:text-[#94a3b8]">
              <Loader2 className="h-8 w-8 animate-spin text-[#0ea5e9]" />
              <span>Carregando dados administrativos...</span>
            </div>
          ) : (
            <TabsContent value={tab} className="mt-0">
              {tab === "usuarios" ? (
                <>
                  {/* Filtros */}
                  <div className="mb-4 flex flex-col flex-wrap gap-3 sm:flex-row sm:items-center">
                    <div className="relative min-w-full flex-1 sm:min-w-[200px]">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#64748b]" />
                      <input
                        type="text"
                        placeholder="Buscar por nome ou e-mail..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 dark:border-[#334155] dark:bg-[#1e293b] dark:text-[#f8fafc]"
                      />
                    </div>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 dark:border-[#334155] dark:bg-[#1e293b] dark:text-[#f8fafc] sm:w-auto"
                    >
                      <option value="TODOS">Todos status</option>
                      <option value="pendente">Pendente</option>
                      <option value="ativo">Ativo</option>
                      <option value="bloqueado">Bloqueado</option>
                    </select>
                    <select
                      value={filterCargo}
                      onChange={(e) => setFilterCargo(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 dark:border-[#334155] dark:bg-[#1e293b] dark:text-[#f8fafc] sm:w-auto"
                    >
                      <option value="TODOS">Todos cargos</option>
                      {cargos.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedProfiles.size > 0 && (
                    <div className="mb-4 flex flex-col gap-3 rounded-lg border border-[#0ea5e9]/30 bg-[#0ea5e9]/5 p-3 sm:flex-row sm:items-center">
                      <span className="text-sm font-medium">
                        {selectedProfiles.size} usuário{selectedProfiles.size === 1 ? "" : "s"}{" "}
                        selecionado{selectedProfiles.size === 1 ? "" : "s"}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                        <button
                          onClick={() => {
                            const semCargo = profiles.some(
                              (profileRow) =>
                                selectedProfiles.has(profileRow.id) && !profileRow.cargo_id,
                            );
                            if (semCargo) {
                              toast.error(
                                "Atribua um cargo a todos os selecionados antes de aprová-los.",
                              );
                              return;
                            }
                            void applyBulkProfileUpdate(
                              { status: "ativo" },
                              `Aprovar ${selectedProfiles.size} usuário(s) selecionado(s)?`,
                              "Usuários aprovados.",
                            );
                          }}
                          className="rounded bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Aprovar selecionados
                        </button>
                        <button
                          onClick={() =>
                            void applyBulkProfileUpdate(
                              { status: "bloqueado" },
                              `Bloquear ${selectedProfiles.size} usuário(s) selecionado(s)?`,
                              "Usuários bloqueados.",
                            )
                          }
                          className="rounded bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Bloquear selecionados
                        </button>
                        <select
                          value={batchCargoId}
                          onChange={(e) => setBatchCargoId(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                          aria-label="Cargo para aplicar aos usuários selecionados"
                        >
                          <option value="__select__">Trocar cargo para...</option>
                          <option value="">Sem cargo</option>
                          {cargos.map((cargo) => (
                            <option key={cargo.id} value={cargo.id}>
                              {cargo.nome}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={batchCargoId === "__select__"}
                          onClick={() =>
                            void applyBulkProfileUpdate(
                              { cargo_id: batchCargoId ? Number(batchCargoId) : null },
                              `Alterar o cargo de ${selectedProfiles.size} usuário(s) selecionado(s) para ${
                                cargos.find((cargo) => String(cargo.id) === batchCargoId)?.nome ??
                                "Sem cargo"
                              }?`,
                              "Cargos dos usuários atualizados.",
                            )
                          }
                          className="rounded border border-slate-300 px-3 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#334155]"
                        >
                          Aplicar cargo
                        </button>
                        <button
                          onClick={() => setSelectedProfiles(new Set())}
                          className="px-2 py-2 text-xs text-slate-500 hover:text-slate-900 dark:text-[#94a3b8] dark:hover:text-[#f8fafc]"
                        >
                          Limpar seleção
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tabela */}
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#334155]">
                    <Table className="text-left">
                      <TableHeader className="bg-slate-100 text-slate-500 dark:bg-[#1e293b] dark:text-[#94a3b8]">
                        <TableRow>
                          <TableHead className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label="Selecionar todos os usuários visíveis"
                              checked={
                                filteredProfiles.length > 0 &&
                                filteredProfiles.every((profileRow) =>
                                  selectedProfiles.has(profileRow.id),
                                )
                              }
                              ref={(element) => {
                                if (element) {
                                  const selectedCount = filteredProfiles.filter((profileRow) =>
                                    selectedProfiles.has(profileRow.id),
                                  ).length;
                                  element.indeterminate =
                                    selectedCount > 0 && selectedCount < filteredProfiles.length;
                                }
                              }}
                              onChange={(e) => selecionarUsuariosVisiveis(e.target.checked)}
                              className="h-4 w-4 accent-[#0ea5e9]"
                            />
                          </TableHead>
                          <TableHead className="px-4 py-3 font-semibold">
                            <button
                              onClick={() => ordenarUsuariosPor("nome_completo")}
                              className="inline-flex items-center gap-1"
                            >
                              Nome
                              {userSort.column === "nome_completo" ? (
                                userSort.direction === "asc" ? (
                                  <ArrowUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowDown className="h-3.5 w-3.5" />
                                )
                              ) : (
                                <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                              )}
                            </button>
                          </TableHead>
                          <TableHead className="px-4 py-3 font-semibold">E-mail</TableHead>
                          <TableHead className="px-4 py-3 font-semibold">Cargo</TableHead>
                          <TableHead className="px-4 py-3 font-semibold">
                            Superintendência
                          </TableHead>
                          <TableHead className="px-4 py-3 font-semibold">
                            <button
                              onClick={() => ordenarUsuariosPor("status")}
                              className="inline-flex items-center gap-1"
                            >
                              Status
                              {userSort.column === "status" ? (
                                userSort.direction === "asc" ? (
                                  <ArrowUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowDown className="h-3.5 w-3.5" />
                                )
                              ) : (
                                <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                              )}
                            </button>
                          </TableHead>
                          <TableHead className="px-4 py-3 font-semibold">
                            <button
                              onClick={() => ordenarUsuariosPor("criado_em")}
                              className="inline-flex items-center gap-1"
                            >
                              Cadastro
                              {userSort.column === "criado_em" ? (
                                userSort.direction === "asc" ? (
                                  <ArrowUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowDown className="h-3.5 w-3.5" />
                                )
                              ) : (
                                <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                              )}
                            </button>
                          </TableHead>
                          <TableHead className="px-4 py-3 font-semibold">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-slate-200 dark:divide-[#334155]">
                        {sortedProfiles.map((p) => (
                          <TableRow
                            key={p.id}
                            className="hover:bg-slate-50 dark:hover:bg-[#1e293b]/50"
                          >
                            <TableCell className="px-4 py-3">
                              <input
                                type="checkbox"
                                aria-label={`Selecionar ${p.nome_completo}`}
                                checked={selectedProfiles.has(p.id)}
                                onChange={(e) =>
                                  setSelectedProfiles((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(p.id);
                                    else next.delete(p.id);
                                    return next;
                                  })
                                }
                                className="h-4 w-4 accent-[#0ea5e9]"
                              />
                            </TableCell>
                            <TableCell className="px-4 py-3">{p.nome_completo}</TableCell>
                            <TableCell className="px-4 py-3 text-slate-500 dark:text-[#94a3b8]">
                              {p.email}
                            </TableCell>
                            <TableCell className="px-4 py-3">
                              <select
                                value={p.cargo_id ?? ""}
                                onChange={(e) =>
                                  updateCargo(p.id, e.target.value ? Number(e.target.value) : null)
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                              >
                                <option value="">Sem cargo</option>
                                {cargos.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.nome}
                                  </option>
                                ))}
                              </select>
                              {p.cargo_id == null && (
                                <Badge
                                  variant="outline"
                                  className="ml-2 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                                >
                                  Sem cargo · sem acesso
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="px-4 py-3">
                              <select
                                value={p.superintendencia ?? ""}
                                onChange={(e) => {
                                  const value = e.currentTarget.value;
                                  const parsed = parseSuperintendenciaUsuario(value);
                                  if (value && !parsed) {
                                    toast.error("Superintendência inválida.");
                                    return;
                                  }
                                  void updateSuperintendencia(p.id, parsed);
                                }}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                              >
                                <option value="">Sem superintendência</option>
                                {OPCOES_SUPERINTENDENCIA_USUARIO.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                              {p.superintendencia == null && (
                                <Badge
                                  variant="outline"
                                  className="ml-2 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                                >
                                  Não definida
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="px-4 py-3">
                              <Badge
                                variant="outline"
                                className={`inline-block px-2 py-0.5 text-[11px] font-semibold ${
                                  p.status === "ativo"
                                    ? "bg-[#10b981]/20 text-[#10b981]"
                                    : p.status === "pendente"
                                      ? "bg-[#f59e0b]/20 text-[#f59e0b]"
                                      : "bg-[#ef4444]/20 text-[#ef4444]"
                                }`}
                              >
                                {p.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="px-4 py-3 text-xs text-slate-400 dark:text-[#64748b]">
                              {p.criado_em
                                ? new Date(p.criado_em).toLocaleDateString("pt-BR")
                                : "—"}
                            </TableCell>
                            <TableCell className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                {p.status === "pendente" && (
                                  <button
                                    onClick={() => {
                                      const cid = p.cargo_id;
                                      if (!cid) {
                                        toast.error("Selecione um cargo antes de aprovar.");
                                        return;
                                      }
                                      approveUser(p.id, cid);
                                    }}
                                    className="rounded bg-[#10b981]/20 px-2 py-1 text-xs font-medium text-[#10b981] hover:bg-[#10b981]/30 cursor-pointer"
                                    title="Aprovar"
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  onClick={() => toggleBlock(p.id, p.status)}
                                  className={`rounded px-2 py-1 text-xs font-medium cursor-pointer ${
                                    p.status === "bloqueado"
                                      ? "bg-[#10b981]/20 text-[#10b981] hover:bg-[#10b981]/30"
                                      : "bg-[#ef4444]/20 text-[#ef4444] hover:bg-[#ef4444]/30"
                                  }`}
                                  title={p.status === "bloqueado" ? "Desbloquear" : "Bloquear"}
                                >
                                  {p.status === "bloqueado" ? (
                                    <UserCheck className="h-3.5 w-3.5" />
                                  ) : (
                                    <UserX className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  onClick={() => deleteUser(p.id)}
                                  className="rounded bg-red-500/10 px-2 py-1 text-xs font-medium text-red-400 hover:bg-red-500/20 cursor-pointer"
                                  title="Excluir"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                        {sortedProfiles.length === 0 && (
                          <TableRow>
                            <TableCell
                              colSpan={8}
                              className="px-4 py-12 text-center text-sm text-slate-500 dark:text-[#94a3b8]"
                            >
                              <div className="font-medium text-slate-700 dark:text-[#cbd5e1]">
                                {profiles.length === 0
                                  ? "Nenhum usuário cadastrado."
                                  : "Nenhum usuário corresponde aos filtros."}
                              </div>
                              {profiles.length > 0 && (
                                <button
                                  onClick={() => {
                                    setSearch("");
                                    setFilterStatus("TODOS");
                                    setFilterCargo("TODOS");
                                  }}
                                  className="mt-2 text-xs font-medium text-[#0284c7] hover:underline dark:text-[#38bdf8]"
                                >
                                  Limpar filtros
                                </button>
                              )}
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              ) : tab === "cargos" ? (
                <>
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-lg font-bold">Cargos</h2>
                    <button
                      onClick={abrirNovoCargo}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0ea5e9] px-3 py-2 text-sm font-medium text-white hover:bg-[#0284c7] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> Novo cargo
                    </button>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-[#334155]">
                    <Table className="w-full table-fixed">
                      <TableHeader className="bg-slate-100 dark:bg-[#1e293b]">
                        <TableRow>
                          <TableHead className="w-[45%]">Cargo</TableHead>
                          <TableHead className="w-[18%] text-center">Usuários</TableHead>
                          <TableHead className="w-[20%] text-center">Permissões</TableHead>
                          <TableHead className="w-[17%] text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cargos.map((cargo) => {
                          const countUsers = profiles.filter(
                            (profileRow) => profileRow.cargo_id === cargo.id,
                          ).length;
                          const assignedPerms = cargoPermissoes[cargo.id] || [];
                          const permissionCount = permissoes.filter(
                            (permission) =>
                              permission.id > 0 && assignedPerms.includes(permission.id),
                          ).length;
                          return (
                            <TableRow key={cargo.id}>
                              <TableCell className="whitespace-normal">
                                <button
                                  onClick={() => abrirEdicaoCargo(cargo)}
                                  className="text-left font-medium text-[#0284c7] hover:underline dark:text-[#38bdf8]"
                                >
                                  {cargo.nome}
                                </button>
                                <div className="break-words text-xs text-slate-500 dark:text-[#94a3b8]">
                                  {cargo.descricao || "Sem descrição"}
                                </div>
                              </TableCell>
                              <TableCell className="text-center">
                                <Badge variant="outline" className="whitespace-nowrap">
                                  {countUsers} usuário{countUsers === 1 ? "" : "s"}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-center">
                                <Badge variant="outline" className="whitespace-nowrap">
                                  {permissionCount}/{permissoes.length}
                                </Badge>
                              </TableCell>
                              <TableCell className="whitespace-normal">
                                <div className="flex flex-wrap justify-end gap-1">
                                  <button
                                    onClick={() => abrirEdicaoCargo(cargo)}
                                    className="rounded bg-[#0ea5e9]/20 px-2 py-1 text-xs font-medium text-[#0ea5e9] hover:bg-[#0ea5e9]/30"
                                  >
                                    Detalhes
                                  </button>
                                  <button
                                    onClick={() => void deleteCargo(cargo)}
                                    className="rounded bg-red-500/10 px-2 py-1 text-xs font-medium text-red-400 hover:bg-red-500/20"
                                  >
                                    Excluir
                                  </button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                        {cargos.length === 0 && (
                          <TableRow>
                            <TableCell
                              colSpan={4}
                              className="py-10 text-center text-sm text-slate-500 dark:text-[#94a3b8]"
                            >
                              Nenhum cargo cadastrado.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Modal Criar/Editar Cargo */}
                  <Dialog
                    open={showNewCargo || Boolean(editingCargo)}
                    onOpenChange={(open) => {
                      if (!open) {
                        setShowNewCargo(false);
                        setEditingCargo(null);
                      }
                    }}
                  >
                    {showNewCargo || editingCargo ? (
                      <DialogContent className="flex h-[94vh] max-h-[94vh] w-[98vw] max-w-none flex-col gap-0 overflow-hidden border-slate-200 bg-white p-0 dark:border-[#334155] dark:bg-[#1e293b] sm:w-[98vw]">
                        <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 dark:border-[#334155] dark:bg-[#1e293b] sm:px-6">
                          <div className="flex items-start justify-between gap-4 pr-8">
                            <DialogHeader className="min-w-0 space-y-1 text-left">
                              <DialogTitle className="break-words text-slate-900 dark:text-[#f8fafc]">
                                {editingCargo
                                  ? newCargoNome.trim() || "Editar cargo"
                                  : newCargoNome.trim() || "Novo cargo"}
                              </DialogTitle>
                              <p className="line-clamp-2 break-words text-xs text-slate-500 dark:text-[#94a3b8]">
                                {newCargoDesc.trim() || "Sem descrição"}
                              </p>
                              {editingCargo && (
                                <p className="text-xs font-medium text-slate-600 dark:text-[#cbd5e1]">
                                  {profiles.filter((p) => p.cargo_id === editingCargo.id).length}{" "}
                                  usuário(s) com este cargo
                                </p>
                              )}
                            </DialogHeader>
                            <div className="flex shrink-0 flex-wrap justify-end gap-2">
                              <button
                                onClick={() => {
                                  setShowNewCargo(false);
                                  setEditingCargo(null);
                                }}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:border-[#475569] dark:text-[#cbd5e1] dark:hover:bg-[#334155]"
                              >
                                Fechar
                              </button>
                              <button
                                onClick={saveCargo}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0ea5e9] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0284c7]"
                              >
                                <Save className="h-4 w-4" /> Salvar
                              </button>
                            </div>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-medium text-slate-500 dark:text-[#94a3b8]">
                              {newCargoPermissoes.length}/{permissoes.length} permissões
                              selecionadas
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                onClick={() => selectAllPermissoesCargo(true)}
                                className="rounded border border-[#0ea5e9]/40 px-2.5 py-1.5 text-xs font-semibold text-[#0284c7] hover:bg-[#0ea5e9]/10 dark:text-[#38bdf8]"
                              >
                                Marcar todas do cargo
                              </button>
                              <button
                                onClick={() => selectAllPermissoesCargo(false)}
                                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-[#475569] dark:text-[#cbd5e1] dark:hover:bg-[#334155]"
                              >
                                Desmarcar tudo
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-6">
                          <div className="flex flex-col gap-3">
                            {!editingCargo && (
                              <div>
                                <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-[#94a3b8]">
                                  Duplicar permissões de um cargo existente
                                </label>
                                <select
                                  value={cargoModeloId}
                                  onChange={(e) => duplicarCargo(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                                >
                                  <option value="">Começar do zero</option>
                                  {cargos.map((cargo) => (
                                    <option key={cargo.id} value={cargo.id}>
                                      {cargo.nome}
                                    </option>
                                  ))}
                                </select>
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94a3b8]">
                                  Copia painéis e permissões; o nome e a descrição podem ser
                                  ajustados.
                                </p>
                              </div>
                            )}
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-[#94a3b8]">
                                Nome
                              </label>
                              <input
                                type="text"
                                value={newCargoNome}
                                onChange={(e) => setNewCargoNome(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 text-[14px] dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-[#94a3b8]">
                                Descrição
                              </label>
                              <input
                                type="text"
                                value={newCargoDesc}
                                onChange={(e) => setNewCargoDesc(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 text-[14px] dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="relative mb-3">
                                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#64748b]" />
                                <input
                                  type="search"
                                  value={permissionSearch}
                                  onChange={(e) => setPermissionSearch(e.target.value)}
                                  placeholder="Buscar permissão por nome ou chave..."
                                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 dark:border-[#334155] dark:bg-[#0f172a] dark:text-[#f8fafc]"
                                />
                              </div>
                              <div className="grid min-w-0 grid-cols-1 gap-2 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                                {paineis.map((p) => {
                                  const painelPerms = getPermsOuGenericas(p.chave);
                                  const query = permissionSearch.trim().toLocaleLowerCase();
                                  const painelMatch = `${p.nome_exibicao} ${p.chave}`
                                    .toLocaleLowerCase()
                                    .includes(query);
                                  const filteredPerms = painelPerms.filter((permission) =>
                                    `${permission.label} ${permission.key}`
                                      .toLocaleLowerCase()
                                      .includes(query),
                                  );
                                  const visiblePerms =
                                    !query || painelMatch ? painelPerms : filteredPerms;
                                  const expanded =
                                    expandedPainelPerms.has(p.id) ||
                                    Boolean(query && (painelMatch || filteredPerms.length));
                                  const hasCatalogPerms = Boolean(
                                    permissoesPorPainel[p.chave]?.length,
                                  );
                                  const selectedCount = painelPerms.filter(
                                    (permission) =>
                                      permission.id > 0 &&
                                      newCargoPermissoes.includes(permission.id),
                                  ).length;
                                  const completion =
                                    painelPerms.length > 0
                                      ? Math.round((selectedCount / painelPerms.length) * 100)
                                      : 0;
                                  const progressColor =
                                    completion === 100
                                      ? "bg-emerald-500"
                                      : completion > 0
                                        ? "bg-amber-500"
                                        : "bg-slate-300 dark:bg-[#475569]";
                                  return (
                                    <section
                                      key={p.id}
                                      className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-[#334155] dark:bg-[#0f172a]"
                                    >
                                      <div className="flex min-w-0 items-center gap-2 p-3">
                                        <button
                                          onClick={() => toggleExpandPainelPerms(p.id)}
                                          aria-expanded={expanded}
                                          className="min-w-0 flex-1 text-left"
                                        >
                                          <span className="flex min-w-0 items-center justify-between gap-1">
                                            <span className="break-words text-xs font-semibold text-slate-800 dark:text-[#e2e8f0]">
                                              {p.nome_exibicao}
                                            </span>
                                            <span className="shrink-0 text-[10px] tabular-nums text-slate-500 dark:text-[#94a3b8]">
                                              {selectedCount}/{painelPerms.length}
                                            </span>
                                          </span>
                                          <span
                                            role="progressbar"
                                            aria-label={`Permissões selecionadas em ${p.nome_exibicao}`}
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-valuenow={completion}
                                            className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-[#334155]"
                                          >
                                            <span
                                              className={`block h-full rounded-full transition-[width] ${progressColor}`}
                                              style={{ width: `${completion}%` }}
                                            />
                                          </span>
                                        </button>
                                        <input
                                          type="checkbox"
                                          checked={newCargoPaineis.includes(p.id)}
                                          onChange={() => togglePainelCargo(p.id)}
                                          aria-label={`Habilitar painel ${p.nome_exibicao}`}
                                          className="h-4 w-4 shrink-0 accent-[#0ea5e9]"
                                        />
                                      </div>
                                      <div className="flex min-w-0 flex-wrap gap-1.5 px-3 pb-3">
                                        {painelPerms.slice(0, 3).map((permission) => {
                                          const selected =
                                            permission.id > 0 &&
                                            newCargoPermissoes.includes(permission.id);
                                          return (
                                            <span
                                              key={`preview-${permission.key}`}
                                              title={`${selected ? "Selecionada" : "Não selecionada"}: ${permission.label}`}
                                              className={`max-w-full rounded border px-1.5 py-0.5 text-[10px] leading-tight whitespace-normal break-words ${
                                                selected
                                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                                  : "border-slate-300 text-slate-500 dark:border-[#475569] dark:text-[#94a3b8]"
                                              }`}
                                            >
                                              {selected ? "✓" : "○"} {permission.label}
                                            </span>
                                          );
                                        })}
                                        {painelPerms.length > 3 && (
                                          <span className="self-center text-[10px] text-slate-500 dark:text-[#94a3b8]">
                                            +{painelPerms.length - 3}
                                          </span>
                                        )}
                                      </div>
                                      {expanded && newCargoPaineis.includes(p.id) && (
                                        <div className="min-w-0 border-t border-slate-200 p-2 dark:border-[#334155]">
                                          {hasCatalogPerms && (
                                            <div className="mb-2 flex flex-wrap items-center gap-1">
                                              <button
                                                onClick={() =>
                                                  selectAllPermissoesPainel(p.chave, true)
                                                }
                                                className="rounded border border-[#0ea5e9]/40 px-2 py-1 text-[10px] font-semibold text-[#0284c7] hover:bg-[#0ea5e9]/10 dark:text-[#38bdf8]"
                                              >
                                                Marcar todas
                                              </button>
                                              <button
                                                onClick={() =>
                                                  selectAllPermissoesPainel(p.chave, false)
                                                }
                                                className="rounded border border-slate-300 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 dark:border-[#475569] dark:text-[#cbd5e1] dark:hover:bg-[#334155]"
                                              >
                                                Desmarcar
                                              </button>
                                            </div>
                                          )}
                                          {visiblePerms.length > 0 ? (
                                            <div className="flex min-w-0 flex-wrap gap-1.5">
                                              {visiblePerms.map((perm) => {
                                                const isVirtual = perm.id < 0;
                                                return (
                                                  <label
                                                    key={perm.key}
                                                    className="flex min-w-0 max-w-full cursor-pointer items-start gap-1"
                                                  >
                                                    <input
                                                      type="checkbox"
                                                      checked={
                                                        isVirtual
                                                          ? false
                                                          : newCargoPermissoes.includes(perm.id)
                                                      }
                                                      onChange={() => {
                                                        if (isVirtual) {
                                                          togglePermissaoVirtual(
                                                            perm.panel_key,
                                                            perm.label,
                                                          );
                                                        } else {
                                                          togglePermissaoCargo(perm.id);
                                                        }
                                                      }}
                                                      className="mt-1 h-3.5 w-3.5 shrink-0 accent-[#0ea5e9]"
                                                    />
                                                    <Badge
                                                      variant="outline"
                                                      className={`max-w-full whitespace-normal break-words px-1.5 py-0.5 text-[10px] ${
                                                        perm.is_generic
                                                          ? "border-[#6366f1]/30 bg-[#6366f1]/10 text-[#a5b4fc]"
                                                          : "border-[#0ea5e9]/30 bg-[#0ea5e9]/10 text-[#38bdf8]"
                                                      }`}
                                                    >
                                                      {perm.label}
                                                    </Badge>
                                                  </label>
                                                );
                                              })}
                                            </div>
                                          ) : (
                                            <p className="text-[11px] text-slate-500 dark:text-[#94a3b8]">
                                              Nenhuma permissão corresponde à busca.
                                            </p>
                                          )}
                                          {!hasCatalogPerms && visiblePerms.length > 0 && (
                                            <p className="mt-2 text-[10px] text-slate-400 italic dark:text-[#64748b]">
                                              Permissões genéricas serão criadas ao marcá-las.
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </section>
                                  );
                                })}
                              </div>
                              {permissionSearch.trim() &&
                                paineis.every((painel) => {
                                  const query = permissionSearch.trim().toLocaleLowerCase();
                                  return (
                                    !`${painel.nome_exibicao} ${painel.chave}`
                                      .toLocaleLowerCase()
                                      .includes(query) &&
                                    !getPermsOuGenericas(painel.chave).some((permission) =>
                                      `${permission.label} ${permission.key}`
                                        .toLocaleLowerCase()
                                        .includes(query),
                                    )
                                  );
                                }) && (
                                  <p className="py-3 text-center text-xs text-slate-500 dark:text-[#94a3b8]">
                                    Nenhum painel ou permissão encontrado.
                                  </p>
                                )}
                            </div>
                          </div>
                        </div>
                      </DialogContent>
                    ) : null}
                  </Dialog>
                </>
              ) : (
                /* Painéis tab */
                <>
                  <h2 className="mb-4 text-lg font-bold text-slate-900 dark:text-[#f8fafc]">
                    Painéis do Sistema
                  </h2>
                  <div className="relative mb-4 max-w-xl">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#64748b]" />
                    <input
                      type="search"
                      value={painelSearch}
                      onChange={(e) => setPainelSearch(e.target.value)}
                      placeholder="Buscar painel ou permissão..."
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm text-slate-900 outline-none ring-[#0ea5e9] focus:ring-2 dark:border-[#334155] dark:bg-[#1e293b] dark:text-[#f8fafc]"
                    />
                  </div>
                  <div className="grid gap-3">
                    {paineis
                      .filter((p) => {
                        const query = painelSearch.trim().toLocaleLowerCase();
                        if (!query) return true;
                        const panelPerms = permissoesPorPainel[p.chave] || [];
                        return (
                          `${p.nome_exibicao} ${p.chave} ${p.descricao}`
                            .toLocaleLowerCase()
                            .includes(query) ||
                          panelPerms.some((perm) =>
                            `${perm.label} ${perm.key}`.toLocaleLowerCase().includes(query),
                          )
                        );
                      })
                      .map((p) => {
                        const panelPerms = permissoesPorPainel[p.chave] || [];
                        const panelPermIds = new Set(panelPerms.map((permission) => permission.id));
                        const cargoCount = cargos.filter((cargo) =>
                          (cargoPermissoes[cargo.id] || []).some((permissionId) =>
                            panelPermIds.has(permissionId),
                          ),
                        ).length;
                        return (
                          <Card
                            key={p.id}
                            className="rounded-lg border border-slate-200 bg-white dark:border-[#334155] dark:bg-[#1e293b] p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h3 className="font-semibold text-slate-900 dark:text-[#f8fafc]">
                                  {p.nome_exibicao}
                                </h3>
                                <p className="text-xs text-slate-400 dark:text-[#64748b]">
                                  Chave: <code className="text-[#0ea5e9]">{p.chave}</code>
                                </p>
                                <p className="text-sm text-slate-500 dark:text-[#94a3b8]">
                                  {p.descricao}
                                </p>
                              </div>
                              <Badge
                                variant="outline"
                                className="rounded-full border-transparent bg-[#0ea5e9]/10 px-2 py-0.5 text-[11px] text-[#0ea5e9]"
                              >
                                {p.icone}
                              </Badge>
                            </div>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-[#334155]">
                              <p className="text-[11px] font-semibold text-slate-500 dark:text-[#94a3b8]">
                                Permissões cadastradas ({panelPerms.length})
                              </p>
                              <Badge
                                variant="outline"
                                className="border-slate-300 text-[11px] text-slate-600 dark:border-[#475569] dark:text-[#cbd5e1]"
                              >
                                Usado por {cargoCount} cargo{cargoCount === 1 ? "" : "s"}
                              </Badge>
                            </div>
                            {panelPerms.length > 0 && (
                              <div className="mt-2">
                                <p className="mb-1 text-[11px] font-semibold text-slate-400 dark:text-[#64748b]">
                                  Genérica = permissão geral · Específica = ação detalhada
                                </p>
                                <div className="flex flex-wrap gap-1">
                                  {panelPerms.map((perm) => (
                                    <Badge
                                      variant="outline"
                                      key={perm.id}
                                      className={`rounded-full px-2 py-0.5 text-[10px] ${
                                        perm.is_generic
                                          ? "border-[#6366f1]/30 bg-[#6366f1]/10 text-[#a5b4fc]"
                                          : "border-[#0ea5e9]/30 bg-[#0ea5e9]/10 text-[#38bdf8]"
                                      }`}
                                      title={
                                        perm.is_generic
                                          ? "Permissão genérica"
                                          : "Permissão específica"
                                      }
                                    >
                                      <span className="mr-1 font-semibold">
                                        {perm.is_generic ? "Genérica:" : "Específica:"}
                                      </span>
                                      {perm.label}
                                    </Badge>
                                  ))}
                                </div>
                              </div>
                            )}
                          </Card>
                        );
                      })}
                    {paineis.length === 0 && (
                      <Card className="p-8 text-center text-sm text-slate-500 dark:text-[#94a3b8]">
                        Nenhum painel cadastrado.
                      </Card>
                    )}
                    {paineis.length > 0 &&
                      painelSearch.trim() &&
                      paineis.every((p) => {
                        const query = painelSearch.trim().toLocaleLowerCase();
                        return (
                          !`${p.nome_exibicao} ${p.chave} ${p.descricao}`
                            .toLocaleLowerCase()
                            .includes(query) &&
                          !(permissoesPorPainel[p.chave] || []).some((perm) =>
                            `${perm.label} ${perm.key}`.toLocaleLowerCase().includes(query),
                          )
                        );
                      }) && (
                        <Card className="p-8 text-center text-sm text-slate-500 dark:text-[#94a3b8]">
                          Nenhum painel ou permissão corresponde à busca.
                        </Card>
                      )}
                  </div>
                </>
              )}
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  );
}
