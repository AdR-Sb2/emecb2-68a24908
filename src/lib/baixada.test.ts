import { describe, expect, it } from "vitest";
import { parseSuperintendenciaUsuario, superintendenciaParaSelecaoBaixada } from "./baixada";

describe("preferência de superintendência do perfil", () => {
  it.each([
    ["baixada_1", 1],
    ["baixada_2", 2],
    ["baixadas", "todas"],
  ] as const)("mapeia %s para a seleção de baixada", (value, expected) => {
    expect(superintendenciaParaSelecaoBaixada(value)).toBe(expected);
  });

  it("mantém perfis sem preferência e valores inválidos sem seleção forçada", () => {
    expect(parseSuperintendenciaUsuario(null)).toBeNull();
    expect(superintendenciaParaSelecaoBaixada("leste")).toBeNull();
  });
});
