import { ChevronDown } from "lucide-react";
import {
  BAIXADA_PADRAO,
  OPCOES_BAIXADA,
  type SelecaoBaixada,
  parseSelecaoBaixada,
} from "@/lib/baixada";
import { useBaixadaOpcional } from "@/lib/baixada-context";

type Props = {
  /** Quando false, mostra Baixada 2 fixo e desabilitado (sem alterar a seleção global). */
  habilitado?: boolean;
  /** Classes extras no container. */
  className?: string;
  /** Variante visual: "header" (fundo azul) ou "claro". */
  variant?: "header" | "claro";
};

/**
 * Seletor único de baixada. Mantém a seleção global (contexto + localStorage).
 * Em abas não habilitadas, exibe "Baixada 2" desabilitado e NÃO altera a seleção salva.
 */
export function SeletorBaixada({ habilitado, className = "", variant = "header" }: Props) {
  const { selecionada, setSelecionada, habilitadaNaRota } = useBaixadaOpcional();
  const ativo = habilitado ?? habilitadaNaRota;
  const valorExibido: SelecaoBaixada = ativo ? selecionada : BAIXADA_PADRAO;

  const base =
    variant === "header"
      ? "border-white/30 bg-white/10 text-white hover:bg-white/20 focus:ring-white/40"
      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus:ring-[#1f7ad6]/30 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";

  const disabledCls = !ativo ? "cursor-not-allowed opacity-80" : "cursor-pointer";

  return (
    <label
      className={`inline-flex flex-col gap-0.5 ${className}`}
      title={
        !ativo ? "Separação por baixada ainda não disponível nesta aba" : "Filtrar por baixada"
      }
    >
      <span
        className={`text-[10px] font-semibold uppercase tracking-wide ${
          variant === "header" ? "text-cyan-100/90" : "text-slate-500"
        }`}
      >
        Baixada
      </span>
      <div className="relative">
        <select
          aria-label="Selecionar baixada"
          value={String(valorExibido)}
          disabled={!ativo}
          onChange={(e) => {
            const next = parseSelecaoBaixada(e.target.value);
            if (next) setSelecionada(next);
          }}
          className={`h-9 min-w-[132px] appearance-none rounded-md border px-2.5 pr-8 text-sm font-medium outline-none ring-0 transition focus:ring-2 ${base} ${disabledCls}`}
        >
          {OPCOES_BAIXADA.map((op) => (
            <option key={String(op.value)} value={String(op.value)} className="text-slate-800">
              {op.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className={`pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 ${
            variant === "header" ? "text-cyan-100" : "text-slate-500"
          }`}
        />
      </div>
      {!ativo && (
        <span
          className={`max-w-[180px] text-[10px] leading-tight ${
            variant === "header" ? "text-cyan-100/75" : "text-slate-400"
          }`}
        >
          Separação por baixada ainda não disponível nesta aba
        </span>
      )}
    </label>
  );
}
