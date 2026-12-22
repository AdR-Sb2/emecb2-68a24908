import { describe, expect, it } from "vitest";
import {
  cobreJanela,
  janelasFaltantes,
  mesclarIntervalos,
  type Cobertura,
} from "./produtividade-cache-intervalos";

function entryComIntervalos(intervalos: Cobertura["intervalos"]): Cobertura {
  return { intervalos };
}

describe("cobertura do cache de produtividade", () => {
  it("mescla intervalos sobrepostos e adjacentes", () => {
    expect(
      mesclarIntervalos(
        [
          { inicio: "2026-12-01", fim: "2026-12-31" },
          { inicio: "2026-09-26", fim: "2026-11-30" },
        ],
        { inicio: "2026-11-01", fim: "2026-12-10" },
      ),
    ).toEqual([{ inicio: "2026-09-26", fim: "2026-12-31" }]);
  });

  it("mantém intervalos separados quando há buraco", () => {
    expect(
      mesclarIntervalos([{ inicio: "2026-12-01", fim: "2026-12-31" }], {
        inicio: "2026-10-01",
        fim: "2026-10-15",
      }),
    ).toEqual([
      { inicio: "2026-10-01", fim: "2026-10-15" },
      { inicio: "2026-12-01", fim: "2026-12-31" },
    ]);
  });

  it("identifica cobertura completa e parcial", () => {
    const entry = entryComIntervalos([{ inicio: "2026-12-01", fim: "2026-12-31" }]);
    expect(cobreJanela(entry, "2026-12-01", "2026-12-31")).toBe(true);
    expect(cobreJanela(entry, "2026-12-16", "2026-12-22")).toBe(true);
    expect(cobreJanela(entry, "2026-09-26", "2026-12-31")).toBe(false);
  });

  it("calcula exatamente o histórico faltante sem sobrepor o já carregado", () => {
    const entry = entryComIntervalos([{ inicio: "2026-12-01", fim: "2026-12-31" }]);
    expect(janelasFaltantes(entry, "2026-09-26", "2026-12-31")).toEqual([
      { inicio: "2026-09-26", fim: "2026-11-30" },
    ]);
    expect(
      janelasFaltantes(
        entryComIntervalos([
          { inicio: "2026-10-01", fim: "2026-10-15" },
          { inicio: "2026-12-01", fim: "2026-12-31" },
        ]),
        "2026-09-26",
        "2026-12-31",
      ),
    ).toEqual([
      { inicio: "2026-09-26", fim: "2026-09-30" },
      { inicio: "2026-10-16", fim: "2026-11-30" },
    ]);
    expect(janelasFaltantes(entry, "2026-12-05", "2026-12-20")).toEqual([]);
  });
});
