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
        { "Ordem de Manutenção": 12345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 12345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(1);
    expect(previa.repetidasRemovidas).toBe(1);
    expect(previa.conflitos).toHaveLength(0);
    expect(previa.erros).toHaveLength(0);
  });

  it("exclui da prévia uma O.S. com datas ou tipos conflitantes e informa as linhas", () => {
    const previa = prepararMesAdicionado(
      [
        { "Ordem de Manutenção": 12345, Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 12345, Data: "02/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 23456, Data: "03/08/2026", "Tipo de Atividade": "Serviços" },
        {
          "Ordem de Manutenção": 23456,
          Data: "03/08/2026",
          "Tipo de Atividade": "Manutenção corretiva emergencial",
        },
        { "Ordem de Manutenção": 67890, Data: "04/08/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens.map((item) => item.ordem_manutencao)).toEqual([67890]);
    expect(previa.conflitos).toEqual([
      {
        ordem: 12345,
        linhas: [2, 3],
        valores: ["2026-08-01 · Serviços", "2026-08-02 · Serviços"],
      },
      {
        ordem: 23456,
        linhas: [4, 5],
        valores: ["2026-08-03 · Serviços", "2026-08-03 · Manutenção corretiva emergencial"],
      },
    ]);
  });

  it("lista linhas com dados ausentes ou pertencentes a outro mês", () => {
    const previa = prepararMesAdicionado(
      [
        { Data: "01/08/2026", "Tipo de Atividade": "Serviços" },
        { "Ordem de Manutenção": 12345, Data: "01/09/2026", "Tipo de Atividade": "Serviços" },
      ],
      "2026-08",
    );

    expect(previa.itens).toHaveLength(0);
    expect(previa.erros).toHaveLength(2);
    expect(previa.erros[0].motivo).toContain("O.S. ausente");
    expect(previa.erros[1].motivo).toContain("fora do mês");
  });
});
