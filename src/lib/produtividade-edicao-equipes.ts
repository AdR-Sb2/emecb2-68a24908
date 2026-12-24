export type EquipeEditavel = {
  id: number;
  nome_equipe: string;
  tecnicos: number[];
};

export type MovimentoOS = {
  om: number;
  atividadeIds: number[];
  destino: number | null;
};

export type OperacaoEquipe =
  | { acao: "criar"; temp_id: number; nome: string; tecnicos: number[] }
  | { acao: "renomear"; id: number; nome: string }
  | { acao: "excluir"; id: number }
  | {
      acao: "coletores";
      id: number;
      adicionar?: number[];
      remover?: number[];
      notas?: "manter" | "acompanhar";
      destino_notas_id?: number;
    };

export type OperacoesEdicaoDia = {
  equipes: OperacaoEquipe[];
  mover_os: Array<{
    atividade_ids: number[];
    para_equipe_id?: number | null;
    para_temp_id?: string;
  }>;
  marcar_revisado: boolean;
};

function chaveColetor(equipeId: number, recursoId: number): string {
  return `${equipeId}:${recursoId}`;
}

export function construirOperacoesEdicaoDia(
  originais: EquipeEditavel[],
  rascunho: EquipeEditavel[],
  destinoPorOm: Record<number, number | null>,
  atividadesPorOm: Map<number, number[]>,
  notasAcompanham: Record<string, boolean>,
  marcarRevisado: boolean,
  destinoNotasPorColetor: Record<string, number | null> = {},
): { operacoes: OperacoesEdicaoDia; alteracoes: number } {
  const equipesOps: OperacaoEquipe[] = [];
  let alteracoes = 0;
  const rascunhoPorId = new Map(rascunho.map((equipe) => [equipe.id, equipe]));

  for (const equipe of rascunho) {
    if (equipe.id < 0) {
      equipesOps.push({
        acao: "criar",
        temp_id: equipe.id,
        nome: equipe.nome_equipe.trim(),
        tecnicos: equipe.tecnicos,
      });
      alteracoes++;
      continue;
    }

    const original = originais.find((item) => item.id === equipe.id);
    if (!original) continue;

    if (original.nome_equipe.trim() !== equipe.nome_equipe.trim()) {
      equipesOps.push({
        acao: "renomear",
        id: equipe.id,
        nome: equipe.nome_equipe.trim(),
      });
      alteracoes++;
    }

    const removidos = original.tecnicos.filter((id) => !equipe.tecnicos.includes(id));
    const adicionados = equipe.tecnicos.filter((id) => !original.tecnicos.includes(id));
    const removidosPorComportamento = new Map<
      string,
      { notas: "manter" | "acompanhar"; destino?: number; recursos: number[] }
    >();
    for (const recursoId of removidos) {
      const chave = chaveColetor(equipe.id, recursoId);
      const notas = notasAcompanham[chave] ? "acompanhar" : "manter";
      const destino = notas === "acompanhar" ? destinoNotasPorColetor[chave] : undefined;
      const groupKey = `${notas}:${destino ?? ""}`;
      const grupo = removidosPorComportamento.get(groupKey) || {
        notas,
        ...(destino != null ? { destino } : {}),
        recursos: [],
      };
      grupo.recursos.push(recursoId);
      removidosPorComportamento.set(groupKey, grupo);
      alteracoes++;
    }
    for (const grupo of removidosPorComportamento.values()) {
      equipesOps.push({
        acao: "coletores",
        id: equipe.id,
        remover: grupo.recursos,
        notas: grupo.notas,
        ...(grupo.destino != null ? { destino_notas_id: grupo.destino } : {}),
      });
    }
    if (adicionados.length > 0) {
      equipesOps.push({ acao: "coletores", id: equipe.id, adicionar: adicionados });
      alteracoes += adicionados.length;
    }
  }

  for (const equipe of originais) {
    if (!rascunhoPorId.has(equipe.id)) {
      equipesOps.push({ acao: "excluir", id: equipe.id });
      alteracoes++;
    }
  }

  const destinos = new Map<number | null, number[]>();
  for (const [om, destino] of Object.entries(destinoPorOm)) {
    const ids = atividadesPorOm.get(Number(om)) || [];
    if (ids.length === 0) continue;
    destinos.set(destino, [...(destinos.get(destino) || []), ...ids]);
    alteracoes++;
  }
  const moverOs = [...destinos].map(([destino, atividade_ids]) => {
    if (destino != null && destino < 0) {
      return { atividade_ids, para_temp_id: String(destino) };
    }
    return { atividade_ids, para_equipe_id: destino };
  });

  if (marcarRevisado) alteracoes++;
  return {
    operacoes: {
      equipes: equipesOps,
      mover_os: moverOs,
      marcar_revisado: marcarRevisado,
    },
    alteracoes,
  };
}

export function chaveNotasColetor(equipeId: number, recursoId: number): string {
  return chaveColetor(equipeId, recursoId);
}
