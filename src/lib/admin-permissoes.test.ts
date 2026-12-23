import { describe, expect, it } from "vitest";
import { acaoSincronizarPermissao, mesclarPermissaoNoCatalogo } from "./admin-permissoes";
import { CATALOGO_LINK_PUBLICO_PRODUTIVIDADE } from "./produtividade-link";

const catalogoBase = [
  {
    id: 1,
    key: "produtividade.unificar_equipes",
    label: "Unificar equipes e integrantes",
    panel_key: "produtividade",
    is_generic: false,
  },
  {
    id: 2,
    key: "ficha_elevatoria.gerar_link_publico",
    label: "Gerar link público de apresentação",
    panel_key: "ficha_elevatoria",
    is_generic: false,
  },
];

describe("catálogo de permissões do painel de Cargos", () => {
  it("sinaliza inserção quando a permissão de link público da Produtividade ainda não está cadastrada", () => {
    expect(acaoSincronizarPermissao(catalogoBase, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE)).toBe(
      "inserir",
    );
    const mesclado = mesclarPermissaoNoCatalogo(catalogoBase, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE);
    expect(mesclado).toHaveLength(catalogoBase.length + 1);
    expect(mesclado.find((p) => p.key === CATALOGO_LINK_PUBLICO_PRODUTIVIDADE.key)).toMatchObject({
      label: "Link Público da Produtividade",
      panel_key: "produtividade",
      is_generic: false,
    });
    expect(mesclado.filter((p) => p.id > 0)).toEqual(catalogoBase);
  });

  it("normaliza o rótulo quando a permissão já existe com outro texto", () => {
    const catalogo = [
      ...catalogoBase,
      {
        id: 3,
        key: CATALOGO_LINK_PUBLICO_PRODUTIVIDADE.key,
        label: "Gerenciar link público da Produtividade",
        panel_key: "produtividade",
        is_generic: false,
      },
    ];
    expect(acaoSincronizarPermissao(catalogo, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE)).toBe(
      "atualizar_label",
    );
    const mesclado = mesclarPermissaoNoCatalogo(catalogo, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE);
    expect(mesclado.find((p) => p.id === 3)?.label).toBe("Link Público da Produtividade");
    expect(mesclado).toHaveLength(catalogo.length);
  });

  it(" não altera o catálogo quando a permissão já está no padrão canônico", () => {
    const catalogo = [...catalogoBase, { id: 3, ...CATALOGO_LINK_PUBLICO_PRODUTIVIDADE }];
    expect(acaoSincronizarPermissao(catalogo, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE)).toBe("nenhuma");
    expect(mesclarPermissaoNoCatalogo(catalogo, CATALOGO_LINK_PUBLICO_PRODUTIVIDADE)).toEqual(
      catalogo,
    );
  });
});
