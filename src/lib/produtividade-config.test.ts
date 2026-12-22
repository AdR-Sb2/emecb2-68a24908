import { describe, expect, it } from "vitest";
import {
  CONFIG_PADRAO,
  faltasLimiteCorretivas,
  faltasMetaMensal,
  limiteCorretivasPeriodo,
  metaProporcional,
} from "./produtividade-config";

describe("configuração de produtividade por baixada", () => {
  const datas = ["2026-03-01"];

  it("soma metas e limites das duas baixadas na seleção conjunta", () => {
    const config = {
      ...CONFIG_PADRAO,
      metasMensais: { "1:2026-03": 310, "2:2026-03": 620 },
      maxCorretivasMes: { 1: 31, 2: 62 },
    };

    expect(metaProporcional(config, datas, "todas")).toBe(30);
    expect(metaProporcional(config, datas, 2)).toBe(20);
    expect(limiteCorretivasPeriodo(config, datas, "todas")).toBe(3);
    expect(limiteCorretivasPeriodo(config, datas, 2)).toBe(2);
  });

  it("identifica quais baixadas estão sem meta ou limite configurado", () => {
    expect(faltasMetaMensal(CONFIG_PADRAO, datas, "todas").map((f) => f.baixada)).toEqual([1, 2]);
    expect(faltasLimiteCorretivas(CONFIG_PADRAO, "todas")).toEqual([1, 2]);
  });
});
