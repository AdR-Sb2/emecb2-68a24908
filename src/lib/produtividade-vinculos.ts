export type AtividadeComVinculo = {
  dia_id: number;
  id_recurso: number | null;
  equipe_id?: number | null;
};

export type DiaComVinculo = {
  id: number;
  vinculo_revisado?: boolean | null;
};

export type EquipeComVinculo = {
  id: number;
  dia_id: number;
  tecnicos: number[];
};

export function atividadePertenceEquipe(
  atividade: AtividadeComVinculo,
  dia: DiaComVinculo | undefined,
  equipe: EquipeComVinculo,
): boolean {
  if (dia?.vinculo_revisado) return atividade.equipe_id === equipe.id;
  return (
    equipe.dia_id === atividade.dia_id &&
    atividade.id_recurso != null &&
    equipe.tecnicos.includes(atividade.id_recurso)
  );
}
