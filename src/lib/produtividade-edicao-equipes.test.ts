import { describe, expect, it } from "vitest";
import { construirOperacoesEdicaoDia, chaveNotasColetor } from "./produtividade-edicao-equipes";

describe("operações de edição de equipes da produtividade", () => {
  it("cria equipe temporária e permite mover O.S. para ela no mesmo lote", () => {
    const resultado = construirOperacoesEdicaoDia(
      [{ id: 8, nome_equipe: "Equipe 1", tecnicos: [21] }],
      [
        { id: 8, nome_equipe: "Equipe 1", tecnicos: [21] },
        { id: -1, nome_equipe: "Equipe 2", tecnicos: [22] },
      ],
      { 9001: -1 },
      new Map([[9001, [71, 72]]]),
      {},
      false,
    );

    expect(resultado.operacoes.equipes).toContainEqual({
      acao: "criar",
      temp_id: -1,
      nome: "Equipe 2",
      tecnicos: [22],
    });
    expect(resultado.operacoes.mover_os).toEqual([{ atividade_ids: [71, 72], para_temp_id: "-1" }]);
    expect(resultado.alteracoes).toBe(2);
  });

  it("permite distribuir O.S. do mesmo coletor para equipes diferentes", () => {
    const equipes = [
      { id: 8, nome_equipe: "Equipe A", tecnicos: [21] },
      { id: 9, nome_equipe: "Equipe B", tecnicos: [21] },
    ];
    const resultado = construirOperacoesEdicaoDia(
      equipes,
      equipes,
      { 9001: 8, 9002: 9 },
      new Map([
        [9001, [71]],
        [9002, [72]],
      ]),
      {},
      false,
    );

    expect(resultado.operacoes.mover_os).toEqual([
      { atividade_ids: [71], para_equipe_id: 8 },
      { atividade_ids: [72], para_equipe_id: 9 },
    ]);
    expect(resultado.alteracoes).toBe(2);
  });

  it("registra rename, inclusão, exclusão e escolha para acompanhar notas", () => {
    const notasAcompanham = { [chaveNotasColetor(8, 21)]: true };
    const resultado = construirOperacoesEdicaoDia(
      [
        { id: 8, nome_equipe: "Equipe antiga", tecnicos: [21, 22] },
        { id: 9, nome_equipe: "Equipe vazia", tecnicos: [] },
      ],
      [{ id: 8, nome_equipe: "Equipe nova", tecnicos: [23] }],
      {},
      new Map(),
      notasAcompanham,
      false,
      { [chaveNotasColetor(8, 21)]: 10 },
    );

    expect(resultado.operacoes.equipes).toEqual([
      { acao: "renomear", id: 8, nome: "Equipe nova" },
      {
        acao: "coletores",
        id: 8,
        remover: [21],
        notas: "acompanhar",
        destino_notas_id: 10,
      },
      { acao: "coletores", id: 8, remover: [22], notas: "manter" },
      { acao: "coletores", id: 8, adicionar: [23] },
      { acao: "excluir", id: 9 },
    ]);
    expect(resultado.alteracoes).toBe(5);
  });

  it("não cria operações nem contador para um rascunho sem alterações", () => {
    const equipes = [{ id: 8, nome_equipe: "Equipe 1", tecnicos: [21] }];
    const resultado = construirOperacoesEdicaoDia(equipes, equipes, {}, new Map(), {}, false);

    expect(resultado.alteracoes).toBe(0);
    expect(resultado.operacoes.equipes).toEqual([]);
    expect(resultado.operacoes.mover_os).toEqual([]);
  });
});
