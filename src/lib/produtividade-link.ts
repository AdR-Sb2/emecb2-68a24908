import { temPermissao } from "./permissoes";

/** Chave existente no padrão `<painel>.gerar_link_publico` (ver ficha_elevatoria e cronograma). */
export const PERMISSAO_LINK_PUBLICO_PRODUTIVIDADE = "gerar_link_publico";
export const PAINEL_PRODUTIVIDADE = "produtividade";

/** Entrada canônica do catálogo `permissions` exibida no painel de Cargos. */
export const CATALOGO_LINK_PUBLICO_PRODUTIVIDADE = {
  key: "produtividade.gerar_link_publico",
  label: "Link Público da Produtividade",
  panel_key: PAINEL_PRODUTIVIDADE,
  is_generic: false,
} as const;

export function podeGerenciarLinkProdutividade(permissoes: Map<string, Set<string>>): boolean {
  return temPermissao(permissoes, PAINEL_PRODUTIVIDADE, PERMISSAO_LINK_PUBLICO_PRODUTIVIDADE);
}

export type EstadoBotoesLinkProdutividade = {
  modo: "gerenciar" | "acessar";
  podeExcluir: boolean;
  podeCriar: boolean;
  podeAcessar: boolean;
};

/** Decide quais ações de link público aparecem para o perfil e se há link ativo. */
export function resolverBotoesLinkProdutividade(
  podeGerenciarLink: boolean,
  linkToken: string | null,
): EstadoBotoesLinkProdutividade {
  if (podeGerenciarLink) {
    return {
      modo: "gerenciar",
      podeExcluir: Boolean(linkToken),
      podeCriar: !linkToken,
      podeAcessar: false,
    };
  }
  return {
    modo: "acessar",
    podeExcluir: false,
    podeCriar: false,
    podeAcessar: Boolean(linkToken),
  };
}

export function caminhoLinkPublicoProdutividade(linkToken: string): string {
  return `/produtividade/publico/${linkToken}`;
}

export function urlLinkPublicoProdutividade(linkToken: string, origin: string): string {
  return `${origin}${caminhoLinkPublicoProdutividade(linkToken)}`;
}
