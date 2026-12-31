import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { AlertTriangle, ChevronDown, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/lib/supabase";
import { normalizarTipo, rotuloTipo } from "@/lib/produtividade-config";
import { prepararMesAdicionado, type PreviaMesAdicionado } from "@/lib/produtividade-mes";
import type { Baixada } from "@/lib/baixada";

type ImportacaoMes = {
  id: number;
  mes: string;
  baixada: Baixada;
  arquivo: string;
  total_os: number;
  repetidas_removidas: number;
  conflitos_ignorados: number;
  linhas_com_erro: number;
  criado_em: string;
};

const MESES = [
  { valor: "2026-08", rotulo: "Agosto de 2026" },
  { valor: "2026-09", rotulo: "Setembro de 2026" },
  { valor: "2026-10", rotulo: "Outubro de 2026" },
  { valor: "2026-11", rotulo: "Novembro de 2026" },
];

function formatarMes(mes: string) {
  return MESES.find((item) => item.valor === mes.slice(0, 7))?.rotulo || mes;
}

export function ProdutividadeAdicionarMes({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [mes, setMes] = useState("");
  const [baixada, setBaixada] = useState<Baixada | "">("");
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [linhasArquivo, setLinhasArquivo] = useState<Record<string, unknown>[]>([]);
  const [previa, setPrevia] = useState<PreviaMesAdicionado | null>(null);
  const [imports, setImports] = useState<ImportacaoMes[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState<ImportacaoMes | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [confirmouOmissoes, setConfirmouOmissoes] = useState(false);
  const [idsRecursosExcluidos, setIdsRecursosExcluidos] = useState<Set<number>>(new Set());

  const totalErros = previa?.erros.length || 0;
  const totaisPorTipo = useMemo(() => {
    const totais = new Map<string, number>();
    for (const item of previa?.itens || []) {
      const categoria = rotuloTipo(normalizarTipo(item.tipo_atividade));
      totais.set(categoria, (totais.get(categoria) || 0) + 1);
    }
    return [...totais.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [previa]);
  const errosPorMotivo = useMemo(() => {
    const totais = new Map<string, number>();
    for (const item of previa?.erros || []) {
      totais.set(item.motivo, (totais.get(item.motivo) || 0) + 1);
    }
    return [...totais.entries()].sort((a, b) => b[1] - a[1]);
  }, [previa]);

  const carregarImports = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("field_produtividade_meses")
      .select(
        "id,mes,baixada,arquivo,total_os,repetidas_removidas,conflitos_ignorados,linhas_com_erro,criado_em",
      )
      .order("mes", { ascending: false })
      .order("baixada");
    if (queryError) {
      setErro(
        queryError.message.includes("field_produtividade_meses") || queryError.code === "42P01"
          ? "A estrutura do banco ainda não está disponível. Aplique a migration 00109 e tente novamente."
          : queryError.message,
      );
      return;
    }
    setImports((data || []) as ImportacaoMes[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    void carregarImports();
    void supabase
      .from("field_recursos")
      .select("id_recurso")
      .then(({ data, error: recursosError }) => {
        if (recursosError) return;
        setIdsRecursosExcluidos(
          new Set((data || []).map((item) => Number(item.id_recurso)).filter(Number.isFinite)),
        );
      });
  }, [open, carregarImports]);

  useEffect(() => {
    setPrevia(
      linhasArquivo.length > 0 && mes
        ? prepararMesAdicionado(linhasArquivo, mes, idsRecursosExcluidos)
        : null,
    );
    setConfirmouOmissoes(false);
  }, [linhasArquivo, mes, idsRecursosExcluidos]);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0];
    if (!arquivo) return;
    setErro(null);
    setNomeArquivo(arquivo.name);
    try {
      const buffer = await arquivo.arrayBuffer();
      let workbook: XLSX.WorkBook;
      try {
        workbook = XLSX.read(buffer, { type: "array" });
      } catch {
        workbook = XLSX.read(new TextDecoder("utf-8").decode(buffer), { type: "string" });
      }
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      if (rows.length === 0) {
        setLinhasArquivo([]);
        setPrevia(null);
        setErro("O arquivo está vazio ou não tem uma planilha reconhecida.");
        return;
      }
      setLinhasArquivo(rows);
      if (!mes) setErro("Selecione o mês do arquivo para gerar a prévia.");
    } catch (error) {
      setLinhasArquivo([]);
      setPrevia(null);
      setErro(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
    } finally {
      event.target.value = "";
    }
  };

  const adicionarMes = async () => {
    if (!previa || !mes || (baixada !== 1 && baixada !== 2)) return;
    if (previa.itens.length === 0) {
      toast.error("Não há O.S. válidas para adicionar neste mês.");
      return;
    }
    if (totalErros > 0 && !confirmouOmissoes) return;
    setSalvando(true);
    setErro(null);
    try {
      const { error: rpcError } = await supabase.rpc("adicionar_mes_produtividade", {
        p_mes: `${mes}-01`,
        p_baixada: baixada,
        p_arquivo: nomeArquivo,
        p_itens: previa.itens,
        p_repetidas_removidas: previa.repetidasRemovidas,
        p_conflitos_ignorados: previa.conflitos.length,
        p_linhas_com_erro: previa.erros.length,
      });
      if (rpcError) {
        if (rpcError.message.includes("MES_PRODUTIVIDADE_CONFLITA_DIARIO")) {
          throw new Error(
            `Já existem dias importados em ${formatarMes(mes)} na Baixada ${baixada}. Exclua os dias antes de adicionar este mês.`,
          );
        }
        if (rpcError.code === "23505") {
          throw new Error(
            `Este mês já foi adicionado na Baixada ${baixada}. Exclua a importação existente para importar novamente.`,
          );
        }
        throw new Error(rpcError.message);
      }
      toast.success(`${formatarMes(mes)} adicionado com ${previa.itens.length} O.S.`);
      setMes("");
      setBaixada("");
      setNomeArquivo("");
      setLinhasArquivo([]);
      setPrevia(null);
      setConfirmouOmissoes(false);
      await carregarImports();
      onSaved();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setErro(
        message.includes("adicionar_mes_produtividade")
          ? "A estrutura do banco ainda não está disponível. Aplique a migration 00109 e tente novamente."
          : message,
      );
    } finally {
      setSalvando(false);
    }
  };

  const excluirMes = async () => {
    if (!excluindo) return;
    setSalvando(true);
    try {
      const { error: rpcError } = await supabase.rpc("excluir_mes_produtividade", {
        p_id: excluindo.id,
      });
      if (rpcError) throw new Error(rpcError.message);
      toast.success(`${formatarMes(excluindo.mes)} removido. Você já pode importar novamente.`);
      setExcluindo(null);
      setConfirmarExclusao(false);
      await carregarImports();
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover o mês.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-3xl flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Adicionar Mês</DialogTitle>
            <DialogDescription>
              Importe o histórico de um mês inteiro. Técnicos e equipes não são necessários.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                Mês
                <select
                  value={mes}
                  onChange={(event) => setMes(event.target.value)}
                  className="h-9 rounded-md border border-slate-300 bg-background px-3 text-sm text-foreground"
                  required
                >
                  <option value="">Selecione o mês</option>
                  {MESES.map((item) => (
                    <option key={item.valor} value={item.valor}>
                      {item.rotulo}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                Baixada
                <select
                  value={baixada}
                  onChange={(event) =>
                    setBaixada(event.target.value ? (Number(event.target.value) as Baixada) : "")
                  }
                  className="h-9 rounded-md border border-slate-300 bg-background px-3 text-sm text-foreground"
                  required
                >
                  <option value="">Selecione a Baixada</option>
                  <option value="1">Baixada 1</option>
                  <option value="2">Baixada 2</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Arquivo CSV ou Excel
              <Input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} />
            </label>

            {erro && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {erro}
              </div>
            )}

            {previa && (
              <section className="space-y-3 rounded-md border p-3" aria-label="Prévia do mês">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Prévia: {formatarMes(mes)}</h3>
                  <span className="text-xs text-muted-foreground">{nomeArquivo}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Resumo label="O.S. para adicionar" valor={previa.itens.length} />
                  <Resumo label="Repetidas removidas" valor={previa.repetidasRemovidas} />
                  <Resumo label="O.S. divergentes" valor={previa.conflitos.length} />
                  <Resumo label="Linhas não incluídas" valor={previa.erros.length} />
                </div>
                <div>
                  <h4 className="mb-1 text-xs font-semibold">Total por tipo</h4>
                  {totaisPorTipo.length ? (
                    <ul className="grid gap-1 text-xs sm:grid-cols-2">
                      {totaisPorTipo.map(([tipo, total]) => (
                        <li key={tipo} className="flex justify-between border-b py-1">
                          <span>{tipo}</span>
                          <strong>{total}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">Nenhuma O.S. válida.</p>
                  )}
                </div>
                {(totalErros > 0 || previa.conflitos.length > 0) && (
                  <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold">
                          {previa.conflitos.length > 0
                            ? `${previa.conflitos.length} O.S. têm dados diferentes entre linhas.`
                            : "Há linhas que não serão incluídas."}
                        </p>
                        <p className="mt-0.5 text-amber-900">
                          {previa.conflitos.length > 0 &&
                            "Essas O.S. serão incluídas usando a primeira ocorrência. "}
                          {totalErros > 0 &&
                            `${totalErros.toLocaleString("pt-BR")} linha(s) não serão incluídas.`}
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {previa.conflitos.length > 0 && (
                        <details className="group rounded border border-amber-200 bg-white/70">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-semibold">
                            <span>O.S. divergentes</span>
                            <span className="flex items-center gap-2">
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 tabular-nums">
                                {previa.conflitos.length}
                              </span>
                              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                            </span>
                          </summary>
                          <ul className="space-y-1 border-t border-amber-200 px-3 py-2">
                            {previa.conflitos.map((conflito) => (
                              <li key={conflito.ordem}>
                                O.S. {conflito.ordem}, linhas {conflito.linhas.join(", ")}:{" "}
                                {conflito.valores.join(" / ")}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {previa.erros.length > 0 && (
                        <details className="group rounded border border-amber-200 bg-white/70">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-semibold">
                            <span>Linhas não incluídas</span>
                            <span className="flex items-center gap-2">
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 tabular-nums">
                                {previa.erros.length.toLocaleString("pt-BR")}
                              </span>
                              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                            </span>
                          </summary>
                          <div className="space-y-2 border-t border-amber-200 px-3 py-2">
                            <ul className="space-y-1">
                              {errosPorMotivo.map(([motivo, total]) => (
                                <li key={motivo} className="flex justify-between gap-3">
                                  <span>{motivo}</span>
                                  <strong className="shrink-0 tabular-nums">{total}</strong>
                                </li>
                              ))}
                            </ul>
                            <ul className="space-y-1 border-t border-amber-200 pt-2">
                              {previa.erros.map((item) => (
                                <li key={`${item.linha}-${item.motivo}`}>
                                  Linha {item.linha}
                                  {item.ordem ? ` (O.S. ${item.ordem})` : ""}: {item.motivo}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </details>
                      )}
                    </div>
                    {totalErros > 0 && (
                      <label className="flex cursor-pointer items-start gap-2 border-t border-amber-200 pt-3">
                        <Checkbox
                          checked={confirmouOmissoes}
                          onCheckedChange={(checked) => setConfirmouOmissoes(checked === true)}
                        />
                        <span>
                          Entendi: adicionar {previa.itens.length} O.S. e deixar{" "}
                          {previa.erros.length.toLocaleString("pt-BR")} linhas fora da importação.
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </section>
            )}

            <section className="space-y-2 border-t pt-3">
              <h3 className="text-sm font-semibold">Meses adicionados</h3>
              {imports.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum mês adicionado.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {imports.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0 text-xs">
                        <div className="font-semibold">
                          {formatarMes(item.mes)} · Baixada {item.baixada}
                        </div>
                        <div className="truncate text-muted-foreground">
                          {item.total_os} O.S. · {item.arquivo || "arquivo sem nome"}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Excluir mês adicionado"
                        aria-label={`Excluir ${formatarMes(item.mes)}, Baixada ${item.baixada}`}
                        disabled={salvando}
                        onClick={() => {
                          setExcluindo(item);
                          setConfirmarExclusao(true);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <DialogFooter className="mt-3 gap-2 sm:justify-between">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button
              type="button"
              disabled={
                !previa ||
                !previa.itens.length ||
                (baixada !== 1 && baixada !== 2) ||
                salvando ||
                (totalErros > 0 && !confirmouOmissoes)
              }
              onClick={adicionarMes}
              className="bg-[#0b3a73] hover:bg-[#002d74]"
            >
              {salvando ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-2 h-4 w-4" />
              )}
              Adicionar Mês
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmarExclusao} onOpenChange={setConfirmarExclusao}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir mês adicionado?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluindo &&
                `${formatarMes(excluindo.mes)} da Baixada ${excluindo.baixada} será removido junto com as O.S. Você poderá importar novamente.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={salvando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={salvando}
              onClick={(event) => {
                event.preventDefault();
                void excluirMes();
              }}
              className="bg-red-600 hover:bg-red-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Resumo({ label, valor }: { label: string; valor: number }) {
  return (
    <div className="rounded border bg-muted/30 p-2">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{valor.toLocaleString("pt-BR")}</div>
    </div>
  );
}
