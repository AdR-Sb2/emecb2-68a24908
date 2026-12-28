// Classificação comum das atividades de field_atividades para os indicadores e
// para a lista de edição de equipes da Produtividade.

export const ATIVIDADES_ADMINISTRATIVAS = [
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
] as const;

/**
 * Verdadeiro quando `ordem_manutencao` representa uma O.S. real:
 * número finito, inteiro e maior que zero.
 */
export function isOrdemServico(ordem: unknown): boolean {
  const numero = typeof ordem === "number" ? ordem : Number(String(ordem ?? "").trim());
  return Number.isFinite(numero) && Number.isInteger(numero) && numero >= 100000;
}

export function isAtividadeAdministrativa(tipo: string | null | undefined): boolean {
  const tipoNormalizado = (tipo || "").trim().toLocaleUpperCase("pt-BR");
  return ATIVIDADES_ADMINISTRATIVAS.some((atividade) => atividade === tipoNormalizado);
}

export function isOrdemServicoContabilizada(
  ordem: unknown,
  tipo: string | null | undefined,
): boolean {
  if (!isOrdemServico(ordem) || isAtividadeAdministrativa(tipo)) return false;
  const tipoNormalizado = (tipo || "").trim().toLocaleUpperCase("pt-BR");
  const ordemNormalizada = String(ordem).trim();
  return !ordemNormalizada.startsWith("39") && !tipoNormalizado.startsWith("ABASTECIMENTO");
}

/**
 * Chave de deduplicação de uma atividade: pela O.S. quando ela existe,
 * senão pelo próprio id da atividade (atividades sem O.S. não se agrupam).
 */
export function contarOsConcluidasVinculadas(
  atividades: Array<{
    ordem_manutencao?: number | null;
    status?: string | null;
    tipo_atividade?: string | null;
    equipe_id?: number | null;
  }>,
  equipesIds: Iterable<number>,
): number {
  const idsEquipes = new Set([...equipesIds]);
  const concluidas = new Set<string>();

  for (const atividade of atividades) {
    if (!isOrdemServicoContabilizada(atividade.ordem_manutencao, atividade.tipo_atividade)) {
      continue;
    }
    if (!atividade.equipe_id || !idsEquipes.has(atividade.equipe_id)) continue;

    const status = (atividade.status || "").trim().toLocaleLowerCase("pt-BR");
    if (status !== "concluido" && status !== "concluído") continue;

    concluidas.add(`om:${atividade.ordem_manutencao}`);
  }

  return concluidas.size;
}

export function chaveDaAtividade(
  atividade: { id_atividade?: number | null; ordem_manutencao?: number | null },
  fallbackId: number | string,
): string {
  return isOrdemServico(atividade.ordem_manutencao)
    ? `om:${atividade.ordem_manutencao}`
    : `at:${atividade.id_atividade ?? fallbackId}`;
}
