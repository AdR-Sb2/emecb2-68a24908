import { describe, expect, it } from "vitest";
import { diaBloqueadoPorMesAdicionado, prepararMesAdicionado } from "./produtividade-mes";

describe("diaBloqueadoPorMesAdicionado", () => {
  it("mantém liberada a importação diária quando não existe mês adicionado", () => {
    expect(diaBloqueadoPorMesAdicionado(null, "2026-08-03", 1)).toBe(false);
  });

  it("bloqueia somente o mesmo mês e a mesma Baixada", () => {
    const mesAdicionado = { mes: "2026-08-01", baixada: 1 };
    expect(diaBloqueadoPorMesAdicionado(mesAdicionado, "2026-08-03", 1)).toBe(true);
    expect(diaBloqueadoPorMesAdicionado(mesAdicionado, "2026-08-03", 2)).toBe(false);
    expect(diaBloqueadoPorMesAdicionado(mesAdicionado, "2026-09-03", 1)).toBe(false);
  });
});

describe("prepararMesAdicionado", () => {
  it("remove O.S. repetidas com a mesma data e tipo", () => {
    const previa = prepararMesAdicionado(
      [
        { "Ordem de Manutenção": 90012345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 90012345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(1);
    expect(previa.repetidasRemovidas).toBe(1);
    expect(previa.conflitos).toHaveLength(0);
    expect(previa.erros).toHaveLength(0);
  });

  it("mantém uma ocorrência da O.S. com dados conflitantes e informa as linhas", () => {
    const previa = prepararMesAdicionado(
      [
        { "Ordem de Manutenção": 90012345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 90012345, Data: "02/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 90023456, Data: "03/08/2026", "Tipo de Atividade": "Serviços" },
        {
          "Ordem de Manutenção": 90023456,
          Data: "03/08/2026",
          "Tipo de Atividade": "Manutenção corretiva emergencial",
        },
        { "Ordem de Manutenção": 90067890, Data: "04/08/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens.map((item) => item.ordem_manutencao)).toEqual([
      90012345, 90023456, 90067890,
    ]);
    expect(previa.repetidasRemovidas).toBe(2);
    expect(previa.conflitos).toEqual([
      {
        ordem: 90012345,
        linhas: [2, 3],
        valores: ["2026-08-01 · Serviços", "2026-08-02 · Serviços"],
      },
      {
        ordem: 90023456,
        linhas: [4, 5],
        valores: ["2026-08-03 · Serviços", "2026-08-03 · Manutenção corretiva emergencial"],
      },
    ]);
  });

  it("trata diferenças de acento, caixa e espaços no tipo como repetição", () => {
    const previa = prepararMesAdicionado(
      [
        { "Ordem de Manutenção": 90012345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 90012345, Data: "01/08/2026", "Tipo de Atividade": " SERVICOS " },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(1);
    expect(previa.repetidasRemovidas).toBe(1);
    expect(previa.conflitos).toHaveLength(0);
  });

  it("não contabiliza ordens 39, administrativas ou abastecimento", () => {
    const previa = prepararMesAdicionado(
      [
        { "Ordem de Manutenção": 39123456, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 90012345, Data: "02/08/2026", "Tipo de Atividade": "DDS" },
        {
          "Ordem de Manutenção": 90067890,
          Data: "03/08/2026",
          "Tipo de Atividade": "ABASTECIMENTO DE VEÍCULO",
        },
        { "Ordem de Manutenção": 90011111, Data: "04/08/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens.map((item) => item.ordem_manutencao)).toEqual([90011111]);
    expect(previa.erros).toHaveLength(3);
  });

  it("não transforma nome de usuário ou texto misto em número de O.S.", () => {
    const previa = prepararMesAdicionado(
      [
        {
          "Ordem de Manutenção": "Leonardo Gomes 1407",
          Data: "22/08/2026",
          "Tipo de Atividade": "SERVIÇOS",
          Status: "concluído",
        },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(0);
    expect(previa.erros).toHaveLength(1);
    expect(previa.erros[0].motivo).toContain("O.S. ausente ou inválida");
  });

  it("exclui o ID do Leonardo quando ele é recurso conhecido", () => {
    const previa = prepararMesAdicionado(
      [
        {
          "Ordem de Manutenção": 2468,
          Data: "22/08/2026",
          "Tipo de Atividade": "SERVIÇOS",
          Status: "concluído",
        },
      ],
      "2026-08",
      [2468],
    );

    expect(previa.itens).toHaveLength(0);
    expect(previa.erros).toHaveLength(1);
    expect(previa.erros[0].motivo).toContain("usuário/recurso");
  });

  it("não aceita um ID pequeno isolado como número de O.S.", () => {
    const previa = prepararMesAdicionado(
      [
        {
          "Ordem de Manutenção": 1407,
          Data: "22/08/2026",
          "Tipo de Atividade": "SERVIÇOS",
          Status: "concluído",
        },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(0);
    expect(previa.erros).toHaveLength(1);
  });

  it("contabiliza O.S. vinculadas independentemente do texto de status", () => {
    const previa = prepararMesAdicionado(
      [
        {
          "Ordem de Manutenção": 900243943,
          Data: "01/08/2026",
          "Tipo de Atividade": "SERVIÇOS",
          Status: "pendente",
        },
        {
          "Ordem de Manutenção": 900243944,
          Data: "02/08/2026",
          "Tipo de Atividade": "SERVIÇOS",
          Status: "concluído",
        },
      ],
      "2026-08",
    );

    expect(previa.itens.map((item) => item.ordem_manutencao)).toEqual([900243943, 900243944]);
    expect(previa.erros).toHaveLength(0);
  });

  it("lista linhas com dados ausentes ou pertencentes a outro mês", () => {
    const previa = prepararMesAdicionado(
      [
        { Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 90012345, Data: "01/09/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(0);
    expect(previa.erros).toHaveLength(2);
    expect(previa.erros[0].motivo).toContain("O.S. ausente");
    expect(previa.erros[1].motivo).toContain("fora do mês");
  });
});
