import { isOrdemServicoContabilizada } from "./produtividade-os";

export type OsMesAdicionado = {
  ordem_manutencao: number;
  data_execucao: string;
  status: string;
  tipo_atividade: string;
  texto_breve: string;
  planta: string;
};

export type ErroLinhaMes = { linha: number; ordem?: number; motivo: string };
export type ConflitoOsMes = { ordem: number; linhas: number[]; valores: string[] };

export type PreviaMesAdicionado = {
  itens: OsMesAdicionado[];
  repetidasRemovidas: number;
  conflitos: ConflitoOsMes[];
  erros: ErroLinhaMes[];
};

export function diaBloqueadoPorMesAdicionado(
  mesAdicionado: { mes: string; baixada: number } | null,
  dataDia: string,
  baixadaDia: number,
): boolean {
  return Boolean(
    mesAdicionado &&
    mesAdicionado.mes.slice(0, 7) === dataDia.slice(0, 7) &&
    mesAdicionado.baixada === baixadaDia,
  );
}

function normalizarCabecalho(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function campo(row: Record<string, unknown>, aliases: string[]): unknown {
  const normalizados = new Map(
    Object.entries(row).map(([chave, valor]) => [normalizarCabecalho(chave), valor]),
  );
  for (const alias of aliases) {
    const valor = normalizados.get(normalizarCabecalho(alias));
    if (valor !== undefined && valor !== null && String(valor).trim() !== "") return valor;
  }
  return "";
}

function dataIso(valor: unknown): string | null {
  if (valor instanceof Date && Number.isFinite(valor.getTime())) {
    return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, "0")}-${String(valor.getDate()).padStart(2, "0")}`;
  }
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 0 && valor < 100000) {
    const data = new Date(Math.round((valor - 25569) * 86400 * 1000));
    return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, "0")}-${String(data.getUTCDate()).padStart(2, "0")}`;
  }
  const texto = String(valor ?? "").trim();
  const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const br = texto.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/);
  const parts = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : br
      ? [Number(br[3]), Number(br[2]), Number(br[1])]
      : null;
  if (!parts) return null;
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    year > 2100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function ordemValida(valor: unknown): number | null {
  if (typeof valor === "number") {
    return Number.isSafeInteger(valor) && valor > 0 ? valor : null;
  }
  const texto = String(valor ?? "").trim();
  if (!/^\d+$/.test(texto)) return null;
  const ordem = Number(texto);
  return Number.isSafeInteger(ordem) && ordem > 0 ? ordem : null;
}

export function statusAtividadeExecutada(status: unknown): boolean {
  if (status == null || String(status).trim() === "") return true;
  const normalizado = String(status)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR")
    .trim();
  return [
    "CONCLUIDO",
    "ENCERRADA",
    "ENCERRADA TECNICA",
    "FINALIZADA",
    "EXECUTADA",
    "REALIZADA",
  ].includes(normalizado);
}

function chaveConteudo(item: OsMesAdicionado): string {
  const tipoNormalizado = item.tipo_atividade
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleUpperCase("pt-BR");
  return `${item.data_execucao}|${tipoNormalizado}`;
}

export function prepararMesAdicionado(
  rows: Record<string, unknown>[],
  mes: string,
  idsRecursosExcluidos: Iterable<number> = [],
): PreviaMesAdicionado {
  const erros: ErroLinhaMes[] = [];
  const recursosExcluidos = new Set(
    [...idsRecursosExcluidos].map((id) => Number(id)).filter((id) => Number.isSafeInteger(id)),
  );
  const agrupados = new Map<number, Array<{ item: OsMesAdicionado; linha: number }>>();

  rows.forEach((row, index) => {
    const linha = index + 2;
    const ordem = ordemValida(
      campo(row, ["Ordem de Manutenção", "Ordem de manutencao", "ordem_manutencao", "O.S.", "OS"]),
    );
    const data = dataIso(
      campo(row, ["Data de Execução", "Data Execucao", "Data", "data_execucao"]),
    );
    const tipo = String(
      campo(row, ["Tipo de Atividade", "Tipo de Serviço", "Tipo de Servico", "tipo_atividade"]),
    ).trim();
    const status = String(
      campo(row, [
        "Status da Atividade",
        "Status",
        "status",
        "Status do Sistema",
        "Status Sistema",
      ]),
    ).trim();
    const motivos: string[] = [];
    if (ordem === null) motivos.push("O.S. ausente ou inválida");
    if (!data) motivos.push("data de execução ausente ou inválida");
    else if (data.slice(0, 7) !== mes) motivos.push(`data fora do mês selecionado (${mes})`);
    if (!tipo) motivos.push("tipo de serviço ausente");
    // Status não decide se a O.S. existe. A contagem usa exclusivamente a
    // Ordem de Manutenção vinculada no arquivo mensal.
    if (ordem !== null && recursosExcluidos.has(ordem)) {
      motivos.push("número corresponde ao ID de um usuário/recurso, não a uma O.S.");
    }
    if (ordem !== null && !isOrdemServicoContabilizada(ordem, tipo)) {
      motivos.push("linha não é uma O.S. contabilizada");
    }
    if (motivos.length > 0) {
      erros.push({ linha, ...(ordem !== null ? { ordem } : {}), motivo: motivos.join("; ") });
      return;
    }

    const item: OsMesAdicionado = {
      ordem_manutencao: ordem!,
      data_execucao: data!,
      status,
      tipo_atividade: tipo,
      texto_breve: String(campo(row, ["Texto Breve", "TEXTO BREVE", "texto_breve"])).trim(),
      planta: String(campo(row, ["Planta", "PLANTA", "planta"])).trim(),
    };
    const grupo = agrupados.get(item.ordem_manutencao) || [];
    grupo.push({ item, linha });
    agrupados.set(item.ordem_manutencao, grupo);
  });

  const itens: OsMesAdicionado[] = [];
  const conflitos: ConflitoOsMes[] = [];
  let repetidasRemovidas = 0;
  for (const [ordem, grupo] of agrupados) {
    const chaves = new Set(grupo.map(({ item }) => chaveConteudo(item)));
    if (chaves.size > 1) {
      conflitos.push({
        ordem,
        linhas: grupo.map(({ linha }) => linha),
        valores: [
          ...new Set(grupo.map(({ item }) => `${item.data_execucao} · ${item.tipo_atividade}`)),
        ],
      });
    }
    itens.push(grupo[0].item);
    repetidasRemovidas += grupo.length - 1;
  }

  return { itens, repetidasRemovidas, conflitos, erros };
}
