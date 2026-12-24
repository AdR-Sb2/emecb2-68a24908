import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation } from "@tanstack/react-router";
import {
  BAIXADA_PADRAO,
  BAIXADA_STORAGE_KEY,
  superintendenciaParaSelecaoBaixada,
  type SelecaoBaixada,
  parseSelecaoBaixada,
  rotaSuportaBaixada,
} from "@/lib/baixada";

type BaixadaContextValue = {
  /** Seleção global persistida (vale ao navegar entre abas). */
  selecionada: SelecaoBaixada;
  setSelecionada: (value: SelecaoBaixada) => void;
  /** Se a rota atual já aplica filtro por baixada. */
  habilitadaNaRota: boolean;
};

const BaixadaContext = createContext<BaixadaContextValue | null>(null);

function lerSelecaoInicial(): SelecaoBaixada {
  if (typeof window === "undefined") return BAIXADA_PADRAO;
  try {
    return parseSelecaoBaixada(window.localStorage.getItem(BAIXADA_STORAGE_KEY)) ?? BAIXADA_PADRAO;
  } catch {
    return BAIXADA_PADRAO;
  }
}

export function BaixadaProvider({
  children,
  userId,
  superintendencia,
}: {
  children: React.ReactNode;
  userId: string | null;
  superintendencia: string | null;
}) {
  const location = useLocation();
  const [selecionada, setSelecionadaState] = useState<SelecaoBaixada>(lerSelecaoInicial);
  const manualmenteSelecionada = useRef(false);
  const userIdAtual = useRef(userId);

  useLayoutEffect(() => {
    if (userIdAtual.current !== userId) {
      userIdAtual.current = userId;
      manualmenteSelecionada.current = false;
    }

    const selecaoDoPerfil = superintendenciaParaSelecaoBaixada(superintendencia);
    if (selecaoDoPerfil !== null && !manualmenteSelecionada.current) {
      setSelecionadaState(selecaoDoPerfil);
    }
  }, [userId, superintendencia]);

  const setSelecionada = useCallback((value: SelecaoBaixada) => {
    manualmenteSelecionada.current = true;
    setSelecionadaState(value);
    try {
      window.localStorage.setItem(BAIXADA_STORAGE_KEY, String(value));
    } catch {
      // storage indisponível: mantém só em memória
    }
  }, []);

  // Sincroniza entre abas/janelas sem perder a seleção local.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== BAIXADA_STORAGE_KEY) return;
      const next = parseSelecaoBaixada(e.newValue);
      if (next) {
        manualmenteSelecionada.current = true;
        setSelecionadaState(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const habilitadaNaRota = rotaSuportaBaixada(location.pathname);

  const value = useMemo(
    () => ({ selecionada, setSelecionada, habilitadaNaRota }),
    [selecionada, setSelecionada, habilitadaNaRota],
  );

  return <BaixadaContext.Provider value={value}>{children}</BaixadaContext.Provider>;
}

export function useBaixada() {
  const ctx = useContext(BaixadaContext);
  if (!ctx) throw new Error("useBaixada deve ser usado dentro de BaixadaProvider");
  return ctx;
}

/** Versão segura para uso fora do provider (ex.: render isolado) — retorna padrão. */
export function useBaixadaOpcional(): BaixadaContextValue {
  const ctx = useContext(BaixadaContext);
  const location = useLocation();
  return (
    ctx ?? {
      selecionada: BAIXADA_PADRAO,
      setSelecionada: () => {},
      habilitadaNaRota: rotaSuportaBaixada(location.pathname),
    }
  );
}
