import type { Baixada, SelecaoBaixada } from "@/lib/baixada";

/** `backlog_dados.id = 1` guarda a Baixada 2 (dados atuais); `id = 2` a Baixada 1. */
export const BACKLOG_ROW_ID_B2 = 1;
export const BACKLOG_ROW_ID_B1 = 2;

export function baixadaParaRowId(
  baixada: Baixada,
): typeof BACKLOG_ROW_ID_B1 | typeof BACKLOG_ROW_ID_B2 {
  return baixada === 2 ? BACKLOG_ROW_ID_B2 : BACKLOG_ROW_ID_B1;
}

export function rowIdParaBaixada(id: unknown): Baixada | null {
  if (id === BACKLOG_ROW_ID_B2 || id === String(BACKLOG_ROW_ID_B2)) return 2;
  if (id === BACKLOG_ROW_ID_B1 || id === String(BACKLOG_ROW_ID_B1)) return 1;
  return null;
}

/** Linhas de `backlog_dados` que uma seleção do seletor pode ler/gravar. */
export function rowIdsParaSelecao(selecao: SelecaoBaixada): number[] {
  return selecao === "todas" ? [BACKLOG_ROW_ID_B1, BACKLOG_ROW_ID_B2] : [baixadaParaRowId(selecao)];
}

/** Baixadas incluídas na visão (ordem B1, B2; "todas" junta as duas só na tela). */
export function baixadasParaSelecao(selecao: SelecaoBaixada): Baixada[] {
  return selecao === "todas" ? [1, 2] : [selecao];
}

export type ChavesStorageBacklog = {
  bucket: string;
  plano: string;
  active: string;
  views: string;
  /** Chaves legadas de bucket (somente B2). */
  bucketLegado: string[];
};

export const BACKLOG_STORAGE_KEYS_B2 = {
  bucket: "backlog_data_bucket_v1",
  plano: "backlog_data_plano_v1",
  active: "backlog_import_active_v1",
  views: "backlog_saved_views_v1",
} as const;

/** B1 nunca lê nem grava as chaves atuais da B2. */
export function chavesStorageBacklog(baixada: Baixada): ChavesStorageBacklog {
  if (baixada === 2) {
    return {
      ...BACKLOG_STORAGE_KEYS_B2,
      bucketLegado: [BACKLOG_STORAGE_KEYS_B2.bucket, "backlog_data_v1"],
    };
  }
  return {
    bucket: `${BACKLOG_STORAGE_KEYS_B2.bucket}_b1`,
    plano: `${BACKLOG_STORAGE_KEYS_B2.plano}_b1`,
    active: `${BACKLOG_STORAGE_KEYS_B2.active}_b1`,
    views: `${BACKLOG_STORAGE_KEYS_B2.views}_b1`,
    bucketLegado: [`${BACKLOG_STORAGE_KEYS_B2.bucket}_b1`],
  };
}

/** Chave de UI (importType / views) usada quando a seleção é "todas": segue B2. */
export function baixadaParaChaveUi(selecao: SelecaoBaixada): Baixada {
  return selecao === "todas" ? 2 : selecao;
}

export function respPadraoBacklog(selecao: SelecaoBaixada): string[] {
  if (selecao === "todas") return ["Baixada 1", "Baixada 2"];
  return [selecao === 1 ? "Baixada 1" : "Baixada 2"];
}
