import { describe, expect, it } from "vitest";
import { atividadePertenceEquipe } from "./produtividade-vinculos";

const equipe = { id: 12, dia_id: 3, tecnicos: [101, 102] };

describe("vínculo de atividade à equipe", () => {
  it("usa equipe_id em dias revisados, sem inferir pelo técnico", () => {
    expect(
      atividadePertenceEquipe(
        { dia_id: 3, id_recurso: 101, equipe_id: 22 },
        { id: 3, vinculo_revisado: true },
        equipe,
      ),
    ).toBe(false);
    expect(
      atividadePertenceEquipe(
        { dia_id: 3, id_recurso: 999, equipe_id: 12 },
        { id: 3, vinculo_revisado: true },
        equipe,
      ),
    ).toBe(true);
  });

  it("mantém a inferência legada para dias não revisados", () => {
    expect(
      atividadePertenceEquipe(
        { dia_id: 3, id_recurso: 101, equipe_id: null },
        { id: 3, vinculo_revisado: false },
        equipe,
      ),
    ).toBe(true);
    expect(
      atividadePertenceEquipe(
        { dia_id: 3, id_recurso: 101, equipe_id: null },
        { id: 3 },
        { ...equipe, dia_id: 4 },
      ),
    ).toBe(false);
  });
});
