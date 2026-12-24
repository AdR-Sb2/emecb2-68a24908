import { describe, expect, it } from "vitest";
import {
  BACKLOG_ROW_ID_B1,
  BACKLOG_ROW_ID_B2,
  baixadaParaChaveUi,
  baixadaParaRowId,
  baixadasParaSelecao,
  chavesStorageBacklog,
  respPadraoBacklog,
  rowIdParaBaixada,
  rowIdsParaSelecao,
} from "./backlog-baixada";

describe("mapeamento baixada ↔ linha de backlog_dados", () => {
  it("id = 1 é a Baixada 2 e id = 2 é a Baixada 1", () => {
    expect(baixadaParaRowId(2)).toBe(1);
    expect(baixadaParaRowId(1)).toBe(2);
    expect(rowIdParaBaixada(BACKLOG_ROW_ID_B2)).toBe(2);
    expect(rowIdParaBaixada(BACKLOG_ROW_ID_B1)).toBe(1);
    expect(rowIdParaBaixada("1")).toBe(2);
    expect(rowIdParaBaixada("2")).toBe(1);
    expect(rowIdParaBaixada(3)).toBeNull();
  });

  it("seleção específica lê/grava só a sua linha; 'todas' junta as duas", () => {
    expect(rowIdsParaSelecao(2)).toEqual([1]);
    expect(rowIdsParaSelecao(1)).toEqual([2]);
    expect(rowIdsParaSelecao("todas")).toEqual([2, 1]);
    expect(baixadasParaSelecao(2)).toEqual([2]);
    expect(baixadasParaSelecao(1)).toEqual([1]);
    expect(baixadasParaSelecao("todas")).toEqual([1, 2]);
  });
});

describe("cache localStorage separado por baixada", () => {
  it("mantém as chaves atuais para a B2", () => {
    const b2 = chavesStorageBacklog(2);
    expect(b2.bucket).toBe("backlog_data_bucket_v1");
    expect(b2.plano).toBe("backlog_data_plano_v1");
    expect(b2.active).toBe("backlog_import_active_v1");
    expect(b2.views).toBe("backlog_saved_views_v1");
    expect(b2.bucketLegado).toContain("backlog_data_v1");
  });

  it("B1 usa chaves próprias e nunca reaproveita as da B2", () => {
    const b1 = chavesStorageBacklog(1);
    const b2 = chavesStorageBacklog(2);
    for (const chave of [b1.bucket, b1.plano, b1.active, b1.views, ...b1.bucketLegado]) {
      expect(Object.values(b2)).not.toContain(chave);
    }
    expect(baixadaParaChaveUi("todas")).toBe(2);
    expect(baixadaParaChaveUi(1)).toBe(1);
  });
});

describe("filtro padrão de responsabilidade", () => {
  it("acompanha o seletor de baixada", () => {
    expect(respPadraoBacklog(1)).toEqual(["Baixada 1"]);
    expect(respPadraoBacklog(2)).toEqual(["Baixada 2"]);
    expect(respPadraoBacklog("todas")).toEqual(["Baixada 1", "Baixada 2"]);
  });
});
