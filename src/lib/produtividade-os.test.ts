import { describe, expect, it } from "vitest";
import { isOrdemServico, isOrdemServicoContabilizada } from "./produtividade-os";

describe("O.S. em field_atividades", () => {
  it("conta número inteiro positivo como O.S.", () => {
    expect(isOrdemServico(1042789)).toBe(true);
  });
  it("ignora atividade sem O.S.", () => {
    expect(isOrdemServico(0)).toBe(false);
    expect(isOrdemServico(null)).toBe(false);
    expect(isOrdemServico(undefined)).toBe(false);
    expect(isOrdemServico("")).toBe(false);
    expect(isOrdemServico("abc")).toBe(false);
    expect(isOrdemServico(1.5)).toBe(false);
  });

  it("não considera IDs pequenos, administrativas, abastecimento ou ordens iniciadas por 39 como O.S.", () => {
    expect(isOrdemServicoContabilizada(123456, "MANUTENÇÃO CORRETIVA EMERGENCIAL")).toBe(true);
    expect(isOrdemServicoContabilizada(39123456, "MANUTENÇÃO CORRETIVA EMERGENCIAL")).toBe(false);
    expect(isOrdemServicoContabilizada(123456, "ABASTECIMENTO DE VEÍCULO")).toBe(false);
    expect(isOrdemServicoContabilizada(123456, "DDS")).toBe(false);
    expect(isOrdemServicoContabilizada(0, "MANUTENÇÃO CORRETIVA EMERGENCIAL")).toBe(false);
    expect(isOrdemServicoContabilizada(1407, "SERVIÇOS")).toBe(false);
  });
});
