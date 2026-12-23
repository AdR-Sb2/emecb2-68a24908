import { describe, expect, it } from "vitest";
import {
  caminhoLinkPublicoProdutividade,
  podeGerenciarLinkProdutividade,
  resolverBotoesLinkProdutividade,
  urlLinkPublicoProdutividade,
} from "./produtividade-link";

describe("permissão de link público da Produtividade", () => {
  it("concede gestão do link a quem tem produtividade.gerar_link_publico", () => {
    const perms = new Map([["produtividade", new Set(["produtividade.gerar_link_publico"])]]);
    expect(podeGerenciarLinkProdutividade(perms)).toBe(true);
  });

  it("nega gestão do link a perfis sem a chave (ex.: técnico/visualizador)", () => {
    expect(
      podeGerenciarLinkProdutividade(
        new Map([["produtividade", new Set(["produtividade.unificar_equipes"])]]),
      ),
    ).toBe(false);
    expect(podeGerenciarLinkProdutividade(new Map())).toBe(false);
  });
});

describe("resolverBotoesLinkProdutividade", () => {
  it("perfil com permissão e link ativo: separa excluir e criar, bloqueando criação", () => {
    expect(resolverBotoesLinkProdutividade(true, "token-ativo")).toEqual({
      modo: "gerenciar",
      podeExcluir: true,
      podeCriar: false,
      podeAcessar: false,
    });
  });

  it("perfil com permissão sem link ativo: permite criar e bloqueia exclusão", () => {
    expect(resolverBotoesLinkProdutividade(true, null)).toEqual({
      modo: "gerenciar",
      podeExcluir: false,
      podeCriar: true,
      podeAcessar: false,
    });
  });

  it("perfil sem permissão com link ativo: permite apenas acessar o link público", () => {
    expect(resolverBotoesLinkProdutividade(false, "token-ativo")).toEqual({
      modo: "acessar",
      podeExcluir: false,
      podeCriar: false,
      podeAcessar: true,
    });
    expect(caminhoLinkPublicoProdutividade("token-ativo")).toBe(
      "/produtividade/publico/token-ativo",
    );
    expect(urlLinkPublicoProdutividade("token-ativo", "https://exemplo.com")).toBe(
      "https://exemplo.com/produtividade/publico/token-ativo",
    );
  });

  it("perfil sem permissão e sem link ativo: não permite criar nem acessar", () => {
    expect(resolverBotoesLinkProdutividade(false, null)).toEqual({
      modo: "acessar",
      podeExcluir: false,
      podeCriar: false,
      podeAcessar: false,
    });
  });
});
