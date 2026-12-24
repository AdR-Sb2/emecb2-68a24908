-- ============================================================
-- Migration 00107: O.S. vinculada à equipe + edição do dia (Produtividade)
-- ============================================================
-- IMPORTANTE: esta migration NÃO é aplicada automaticamente.
-- Cole no SQL Editor do Supabase e execute (após backup, fora de importações).
--
-- Objetivo:
--   - Gravar em cada O.S. a equipe do dia (field_atividades.equipe_id) e o
--     coletor de origem (coletor_origem_id_recurso), sem sobrescrever quem
--     executou (id_recurso).
--   - Importação: notas dos coletores de uma equipe vão para ela; mesma O.S.
--     nos dois coletores conta uma vez na equipe; coletor em mais de uma
--     equipe exige escolha das notas; coletor sem equipe aparece em
--     "Sem equipe" sem perder notas.
--   - Dias antigos: backfill só de casos inequívocos; casos ambíguos listados
--     em field_vinculos_ambiguos; field_dias.vinculo_revisado = false mantém
--     os totais legados até revisão explícita (nada muda sem você ver).
--   - Edição do dia: renomear/criar/excluir equipe (só sem O.S.), trocar
--     coletores ("notas ficam" ou "acompanham"), mover várias O.S. entre
--     equipes mantendo o executor, tudo ou nada via aplicar_edicao_dia(),
--     com auditoria de quem, quando, antes e depois.
--   - Permissão "Editar produtividade" (produtividade.editar) por cargo,
--     concedida inicialmente a todos os cargos que já têm o painel
--     produtividade (preserva quem importa/edita IDs e metas hoje), exigida na
--     UI e bloqueada também no banco; link público segue somente leitura.
--   - SQL Editor (sem JWT) continua podendo administrar IDs, capacidades e
--     metas; anon e authenticated sem a permissão são bloqueados.
--
-- Contrato de aplicar_edicao_dia(p_dia_id, p_lote_id, p_operacoes JSONB):
--   {
--     "equipes": [
--       { "acao": "criar", "temp_id": -1, "nome": "EMEC 3", "tecnicos": [1234] },
--       { "acao": "renomear", "id": 10, "nome": "EMEC 1" },
--       { "acao": "excluir", "id": 11 },
--       { "acao": "coletores", "id": 10,
--         "adicionar": [1234], "remover": [555], "notas": "manter" },
--       { "acao": "coletores", "id": 12, "remover": [555], "notas": "acompanhar" }
--     ],
--     "mover_os": [
--       { "atividade_ids": [101, 102], "para_equipe_id": 10 }
--     ],
--     "resolver_vinculos": [
--       { "id_recurso": 1555, "para_equipe_id": 10, "ordens_manutencao": [123456] }
--     ],
--     "marcar_revisado": true,
--     "confirmar_pendencias": false
--   }
--   "notas" default = "manter": as notas já vinculadas ficam na equipe.
--   "acompanhar": as notas do coletor na equipe de origem vão para a ÚNICA
--     equipe dele no mesmo lote (inclui equipes criadas no mesmo salvar).
--     Sem notas na origem, pula sem erro. Se houver notas e não houver destino
--     único, a RPC falha (check_violation) e a UI deve reenviar com
--     "notas": "manter" + "mover_os" explicitando a equipe escolhida.
--   "temp_id" permite referenciar equipes criadas no mesmo lote.
--   Retorna { alteracoes, lote_id, vinculo_revisado }.
-- ============================================================

-- 1) Vínculo persistido por atividade/O.S. -----------------------------------
ALTER TABLE public.field_atividades
  ADD COLUMN IF NOT EXISTS equipe_id BIGINT
    REFERENCES public.field_equipes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS coletor_origem_id_recurso INT;

CREATE INDEX IF NOT EXISTS idx_field_atividades_equipe
  ON public.field_atividades (equipe_id);
CREATE INDEX IF NOT EXISTS idx_field_atividades_dia_om
  ON public.field_atividades (dia_id, ordem_manutencao);

-- 2) Controle de transição por dia -------------------------------------------
-- false = dias antigos (mantém cálculo legado até revisão); true = usa equipe_id.
ALTER TABLE public.field_dias
  ADD COLUMN IF NOT EXISTS vinculo_revisado BOOLEAN NOT NULL DEFAULT false;

-- 3) Helper de permissão no banco ---------------------------------------------
-- Mesma assinatura de 00100. Sem JWT (SQL Editor / conexão direta como dono)
-- retorna true para não bloquear administração; anon e authenticated seguem
-- exigindo a permissão no cargo. Definido antes das policies que o chamam.
CREATE OR REPLACE FUNCTION public.usuario_tem_permissao(chave TEXT)
RETURNS BOOLEAN AS $$
DECLARE ok BOOLEAN;
BEGIN
  IF auth.role() = 'service_role'
     OR (auth.role() IS NULL AND auth.uid() IS NULL) THEN
    RETURN true;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.profiles pr
    JOIN public.cargo_panel_permissions cpp ON cpp.cargo_id = pr.cargo_id
    JOIN public.permissions p ON p.id = cpp.permission_id
    WHERE pr.id = auth.uid() AND p.key = chave
  ) INTO ok;
  RETURN COALESCE(ok, false);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, pg_temp;

-- 4) Casos ambíguos de dias antigos (listagem para revisão) ------------------
CREATE TABLE IF NOT EXISTS public.field_vinculos_ambiguos (
  dia_id BIGINT NOT NULL REFERENCES public.field_dias(id) ON DELETE CASCADE,
  id_recurso INT NOT NULL,
  equipes_candidatas JSONB NOT NULL DEFAULT '[]'::jsonb,
  qtd_os INT NOT NULL DEFAULT 0,
  resolvido BOOLEAN NOT NULL DEFAULT false,
  resolvido_por UUID REFERENCES public.profiles(id),
  resolvido_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (dia_id, id_recurso)
);
-- Tabelas novas herdam grants amplos no Supabase: revoga tudo e libera só
-- SELECT para authenticated com RLS; escrita fica só para o dono/service_role.
ALTER TABLE public.field_vinculos_ambiguos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.field_vinculos_ambiguos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.field_vinculos_ambiguos TO authenticated;
DROP POLICY IF EXISTS "field_vinculos_ambiguos_select" ON public.field_vinculos_ambiguos;
CREATE POLICY "field_vinculos_ambiguos_select" ON public.field_vinculos_ambiguos
  FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

-- 5) Auditoria das edições do dia (quem / quando / antes / depois) ------------
CREATE TABLE IF NOT EXISTS public.field_edicoes_dia_auditoria (
  id BIGSERIAL PRIMARY KEY,
  lote_id UUID NOT NULL,
  dia_id BIGINT NOT NULL REFERENCES public.field_dias(id) ON DELETE CASCADE,
  usuario_id UUID REFERENCES public.profiles(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  tabela TEXT NOT NULL,
  registro_id BIGINT,
  campo TEXT NOT NULL,
  valor_anterior JSONB,
  valor_novo JSONB
);
CREATE INDEX IF NOT EXISTS idx_field_edicoes_dia_auditoria_dia
  ON public.field_edicoes_dia_auditoria (dia_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_field_edicoes_dia_auditoria_lote
  ON public.field_edicoes_dia_auditoria (lote_id);
ALTER TABLE public.field_edicoes_dia_auditoria ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.field_edicoes_dia_auditoria FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.field_edicoes_dia_auditoria TO authenticated;
DROP POLICY IF EXISTS "field_edicoes_dia_auditoria_select" ON public.field_edicoes_dia_auditoria;
CREATE POLICY "field_edicoes_dia_auditoria_select" ON public.field_edicoes_dia_auditoria
  FOR SELECT TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

-- 6) Backfill somente de casos inequívocos -----------------------------------
UPDATE public.field_atividades
SET coletor_origem_id_recurso = COALESCE(coletor_origem_id_recurso, id_recurso)
WHERE coletor_origem_id_recurso IS NULL;

UPDATE public.field_atividades a
SET equipe_id = eq.id
FROM public.field_equipes eq
WHERE a.equipe_id IS NULL
  AND a.id_recurso IS NOT NULL
  AND a.dia_id = eq.dia_id
  AND eq.tecnicos @> to_jsonb(a.id_recurso)
  AND NOT EXISTS (
    SELECT 1 FROM public.field_equipes eq2
    WHERE eq2.dia_id = a.dia_id
      AND eq2.id <> eq.id
      AND eq2.tecnicos @> to_jsonb(a.id_recurso)
  );

INSERT INTO public.field_vinculos_ambiguos (dia_id, id_recurso, equipes_candidatas, qtd_os)
SELECT a.dia_id, a.id_recurso,
       jsonb_agg(DISTINCT jsonb_build_object('id', eq.id, 'nome', eq.nome_equipe)),
       COUNT(DISTINCT a.ordem_manutencao)
FROM public.field_atividades a
JOIN public.field_equipes eq
  ON eq.dia_id = a.dia_id AND eq.tecnicos @> to_jsonb(a.id_recurso)
WHERE a.id_recurso IS NOT NULL
  AND (SELECT COUNT(*) FROM public.field_equipes eq2
       WHERE eq2.dia_id = a.dia_id
         AND eq2.tecnicos @> to_jsonb(a.id_recurso)) > 1
GROUP BY a.dia_id, a.id_recurso
ON CONFLICT (dia_id, id_recurso) DO UPDATE
  SET equipes_candidatas = EXCLUDED.equipes_candidatas,
      qtd_os = EXCLUDED.qtd_os;

-- 7) Permissão "Editar produtividade" (canoniza produtividade.editar) ---------
INSERT INTO public.permissions (key, label, panel_key, is_generic)
VALUES ('produtividade.editar', 'Editar produtividade', 'produtividade', false)
ON CONFLICT (key) DO UPDATE
  SET label = EXCLUDED.label, is_generic = false, panel_key = EXCLUDED.panel_key;

-- Concede a todos os cargos que HOJE acessam o painel produtividade, para não
-- quebrar quem importa, edita IDs ou metas. Depois o admin pode ajustar por cargo.
INSERT INTO public.cargo_panel_permissions (cargo_id, permission_id)
SELECT DISTINCT cp.cargo_id, p.id
FROM public.cargo_paineis cp
JOIN public.paineis pn ON pn.id = cp.painel_id
CROSS JOIN public.permissions p
WHERE pn.chave = 'produtividade'
  AND p.key = 'produtividade.editar'
  AND NOT EXISTS (
    SELECT 1 FROM public.cargo_panel_permissions cpp
    WHERE cpp.cargo_id = cp.cargo_id AND cpp.permission_id = p.id
  );

-- Segurança: garante Administrador e Supervisor mesmo sem vínculo ao painel.
INSERT INTO public.cargo_panel_permissions (cargo_id, permission_id)
SELECT c.id, p.id
FROM public.cargos c CROSS JOIN public.permissions p
WHERE c.nome IN ('Administrador', 'Supervisor')
  AND p.key = 'produtividade.editar'
  AND NOT EXISTS (
    SELECT 1 FROM public.cargo_panel_permissions cpp
    WHERE cpp.cargo_id = c.id AND cpp.permission_id = p.id
  );

-- 8) Bloqueio de escrita no banco sem a permissão -----------------------------
-- Políticas TO authenticated: o SQL Editor (dono) e service_role não passam por
-- RLS, então continuam operando normalmente.
DROP POLICY IF EXISTS "field_dias_insert" ON public.field_dias;
CREATE POLICY "field_dias_insert" ON public.field_dias FOR INSERT TO authenticated
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_dias_update" ON public.field_dias;
CREATE POLICY "field_dias_update" ON public.field_dias FOR UPDATE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'))
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_dias_delete" ON public.field_dias;
CREATE POLICY "field_dias_delete" ON public.field_dias FOR DELETE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

DROP POLICY IF EXISTS "field_equipes_insert" ON public.field_equipes;
CREATE POLICY "field_equipes_insert" ON public.field_equipes FOR INSERT TO authenticated
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_equipes_update" ON public.field_equipes;
CREATE POLICY "field_equipes_update" ON public.field_equipes FOR UPDATE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_equipes_delete" ON public.field_equipes;
CREATE POLICY "field_equipes_delete" ON public.field_equipes FOR DELETE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

DROP POLICY IF EXISTS "field_atividades_insert" ON public.field_atividades;
CREATE POLICY "field_atividades_insert" ON public.field_atividades FOR INSERT TO authenticated
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_atividades_update" ON public.field_atividades;
CREATE POLICY "field_atividades_update" ON public.field_atividades FOR UPDATE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'))
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_atividades_delete" ON public.field_atividades;
CREATE POLICY "field_atividades_delete" ON public.field_atividades FOR DELETE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

DROP POLICY IF EXISTS "field_justificativas_insert" ON public.field_justificativas;
CREATE POLICY "field_justificativas_insert" ON public.field_justificativas FOR INSERT TO authenticated
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_justificativas_update" ON public.field_justificativas;
CREATE POLICY "field_justificativas_update" ON public.field_justificativas FOR UPDATE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_justificativas_delete" ON public.field_justificativas;
CREATE POLICY "field_justificativas_delete" ON public.field_justificativas FOR DELETE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

DROP POLICY IF EXISTS "field_equipes_padrao_insert" ON public.field_equipes_padrao;
CREATE POLICY "field_equipes_padrao_insert" ON public.field_equipes_padrao FOR INSERT TO authenticated
  WITH CHECK (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_equipes_padrao_update" ON public.field_equipes_padrao;
CREATE POLICY "field_equipes_padrao_update" ON public.field_equipes_padrao FOR UPDATE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));
DROP POLICY IF EXISTS "field_equipes_padrao_delete" ON public.field_equipes_padrao;
CREATE POLICY "field_equipes_padrao_delete" ON public.field_equipes_padrao FOR DELETE TO authenticated
  USING (public.usuario_tem_permissao('produtividade.editar'));

CREATE OR REPLACE FUNCTION public.validar_edicao_produtividade()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.usuario_tem_permissao('produtividade.editar') THEN
    RAISE EXCEPTION 'Sem permissão para editar a Produtividade (produtividade.editar).'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Complementa as políticas RLS e cobre também tabelas sem RLS
-- (field_recursos em 00094, metas em 00095).
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'field_recursos', 'field_capacidade_dia', 'field_capacidade_padrao',
    'field_metas_mensais', 'field_metas_individuais'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_validar_edicao_produtividade ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER trg_validar_edicao_produtividade BEFORE INSERT OR UPDATE OR DELETE '
      || 'ON public.%I FOR EACH ROW EXECUTE FUNCTION public.validar_edicao_produtividade()', t);
  END LOOP;
END $$;

-- 9) Excluir equipe somente sem O.S. vinculada -------------------------------
CREATE OR REPLACE FUNCTION public.validar_exclusao_equipe_field()
RETURNS TRIGGER AS $$
BEGIN
  -- Durante cascade de field_dias, o dia-pai já foi removido: permite.
  IF EXISTS (SELECT 1 FROM public.field_dias WHERE id = OLD.dia_id)
     AND EXISTS (SELECT 1 FROM public.field_atividades WHERE equipe_id = OLD.id) THEN
    RAISE EXCEPTION 'Equipe não pode ser excluída enquanto houver O.S. vinculadas.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_validar_exclusao_equipe_field ON public.field_equipes;
CREATE TRIGGER trg_validar_exclusao_equipe_field BEFORE DELETE ON public.field_equipes
  FOR EACH ROW EXECUTE FUNCTION public.validar_exclusao_equipe_field();

-- 10) Auditoria + aplicação atômica da edição do dia -------------------------
-- Helper sem EXECUTE para anon/authenticated/service_role: só o dono (e a RPC
-- aplicar_edicao_dia, SECURITY DEFINER) pode gravar na auditoria.
CREATE OR REPLACE FUNCTION public.registrar_auditoria_edicao_dia(
  p_lote_id UUID,
  p_dia_id BIGINT,
  p_tabela TEXT,
  p_registro_id BIGINT,
  p_campo TEXT,
  p_antes JSONB,
  p_depois JSONB
) RETURNS VOID AS $$
BEGIN
  INSERT INTO public.field_edicoes_dia_auditoria
    (lote_id, dia_id, usuario_id, tabela, registro_id, campo, valor_anterior, valor_novo)
  VALUES
    (p_lote_id, p_dia_id, auth.uid(), p_tabela, p_registro_id, p_campo, p_antes, p_depois);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.registrar_auditoria_edicao_dia(UUID, BIGINT, TEXT, BIGINT, TEXT, JSONB, JSONB)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.aplicar_edicao_dia(
  p_dia_id BIGINT,
  p_lote_id UUID,
  p_operacoes JSONB
) RETURNS JSONB AS $$
DECLARE
  op JSONB;
  v_temp TEXT;
  v_id BIGINT;
  v_alvo BIGINT;
  v_destinos BIGINT[];
  v_nome TEXT;
  v_nome_antes TEXT;
  v_antes JSONB;
  v_tecnicos JSONB;
  v_mapa_temp JSONB := '{}'::jsonb;
  v_pendentes JSONB := '[]'::jsonb;
  v_rec INT;
  v_registro RECORD;
  v_revisado BOOLEAN;
  v_pend INT;
  v_alteracoes INT;
  v_equipes JSONB;
  v_mover JSONB;
  v_resolver JSONB;
BEGIN
  IF NOT public.usuario_tem_permissao('produtividade.editar') THEN
    RAISE EXCEPTION 'Sem permissão para editar a Produtividade (produtividade.editar).'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.field_dias WHERE id = p_dia_id) THEN
    RAISE EXCEPTION 'Dia % não encontrado.', p_dia_id USING ERRCODE = 'no_data_found';
  END IF;
  IF p_lote_id IS NULL THEN
    RAISE EXCEPTION 'Lote obrigatório.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  p_operacoes := COALESCE(p_operacoes, '{}'::jsonb);
  IF jsonb_typeof(p_operacoes) <> 'object' THEN
    RAISE EXCEPTION 'p_operacoes deve ser um objeto JSON.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_equipes := CASE WHEN jsonb_typeof(p_operacoes->'equipes') = 'array'
                    THEN p_operacoes->'equipes' ELSE '[]'::jsonb END;
  v_mover := CASE WHEN jsonb_typeof(p_operacoes->'mover_os') = 'array'
                  THEN p_operacoes->'mover_os' ELSE '[]'::jsonb END;
  v_resolver := CASE WHEN jsonb_typeof(p_operacoes->'resolver_vinculos') = 'array'
                     THEN p_operacoes->'resolver_vinculos' ELSE '[]'::jsonb END;

  -- 10.1) Criar equipes (registra temp_id -> id real para uso no mesmo lote)
  FOR op IN SELECT * FROM jsonb_array_elements(v_equipes) LOOP
    IF op->>'acao' = 'criar' THEN
      v_nome := NULLIF(BTRIM(op->>'nome'), '');
      IF v_nome IS NULL THEN
        RAISE EXCEPTION 'Nome de equipe obrigatório.' USING ERRCODE = 'check_violation';
      END IF;
      v_tecnicos := CASE WHEN jsonb_typeof(op->'tecnicos') = 'array'
                         THEN op->'tecnicos' ELSE '[]'::jsonb END;
      INSERT INTO public.field_equipes (dia_id, nome_equipe, tecnicos)
        VALUES (p_dia_id, v_nome, v_tecnicos)
        RETURNING id INTO v_id;
      v_temp := op->>'temp_id';
      IF v_temp IS NOT NULL THEN
        v_mapa_temp := v_mapa_temp || jsonb_build_object(v_temp, v_id);
      END IF;
      PERFORM public.registrar_auditoria_edicao_dia(
        p_lote_id, p_dia_id, 'field_equipes', v_id, 'criar', NULL,
        jsonb_build_object('nome_equipe', v_nome, 'tecnicos', v_tecnicos));
    END IF;
  END LOOP;

  -- 10.2) Passada A: renomear, excluir e alterar a composição das equipes.
  --       "acompanhar" é reservado para a passada B (depois de todos os add/remove).
  FOR op IN SELECT * FROM jsonb_array_elements(v_equipes) LOOP
    v_id := NULL;
    IF op ? 'id' AND op->>'id' IS NOT NULL THEN
      v_id := (op->>'id')::BIGINT;
    ELSIF op ? 'temp_id' THEN
      v_id := (v_mapa_temp->>(op->>'temp_id'))::BIGINT;
    END IF;
    IF v_id IS NULL THEN CONTINUE; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.field_equipes WHERE id = v_id AND dia_id = p_dia_id) THEN
      RAISE EXCEPTION 'Equipe % não pertence ao dia %.', v_id, p_dia_id
        USING ERRCODE = 'check_violation';
    END IF;

    IF op->>'acao' = 'renomear' THEN
      SELECT nome_equipe INTO v_nome_antes FROM public.field_equipes WHERE id = v_id;
      v_nome := NULLIF(BTRIM(op->>'nome'), '');
      IF v_nome IS NULL OR v_nome = v_nome_antes THEN CONTINUE; END IF;
      UPDATE public.field_equipes SET nome_equipe = v_nome WHERE id = v_id;
      PERFORM public.registrar_auditoria_edicao_dia(
        p_lote_id, p_dia_id, 'field_equipes', v_id, 'nome_equipe',
        to_jsonb(v_nome_antes), to_jsonb(v_nome));

    ELSIF op->>'acao' = 'excluir' THEN
      IF EXISTS (SELECT 1 FROM public.field_atividades WHERE equipe_id = v_id) THEN
        RAISE EXCEPTION 'Equipe % não pode ser excluída: há O.S. vinculadas.', v_id
          USING ERRCODE = 'check_violation';
      END IF;
      SELECT to_jsonb(eq) INTO v_antes FROM public.field_equipes eq WHERE id = v_id;
      DELETE FROM public.field_equipes WHERE id = v_id;
      PERFORM public.registrar_auditoria_edicao_dia(
        p_lote_id, p_dia_id, 'field_equipes', v_id, 'excluir', v_antes, NULL);

    ELSIF op->>'acao' = 'coletores' THEN
      SELECT tecnicos INTO v_antes FROM public.field_equipes WHERE id = v_id;
      v_tecnicos := COALESCE(v_antes, '[]'::jsonb);

      FOR v_rec IN
        SELECT value::INT
          FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(op->'remover') = 'array' THEN op->'remover' ELSE '[]'::jsonb END
          ) AS t(value)
      LOOP
        -- Remove o valor do array (jsonb - int remove por índice, não por valor).
        SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
          INTO v_tecnicos
          FROM jsonb_array_elements(v_tecnicos) AS t(elem)
          WHERE elem <> to_jsonb(v_rec);
        IF COALESCE(op->>'notas', 'manter') = 'acompanhar' THEN
          v_pendentes := v_pendentes || jsonb_build_object('equipe_id', v_id, 'recurso', v_rec);
        END IF;
        -- Padrão "manter": não altera equipe_id das notas já vinculadas.
      END LOOP;

      FOR v_rec IN
        SELECT value::INT
          FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(op->'adicionar') = 'array' THEN op->'adicionar' ELSE '[]'::jsonb END
          ) AS t(value)
      LOOP
        IF NOT (v_tecnicos @> to_jsonb(v_rec)) THEN
          v_tecnicos := v_tecnicos || to_jsonb(v_rec);
        END IF;
      END LOOP;

      IF v_tecnicos IS DISTINCT FROM v_antes THEN
        UPDATE public.field_equipes SET tecnicos = v_tecnicos WHERE id = v_id;
        PERFORM public.registrar_auditoria_edicao_dia(
          p_lote_id, p_dia_id, 'field_equipes', v_id, 'tecnicos', v_antes, v_tecnicos);
      END IF;
    END IF;
  END LOOP;

  -- 10.2) Passada B: "acompanhar" move as notas para a nova equipe do coletor
  --       no mesmo salvar (inclui equipes criadas ou alteradas neste lote).
  --       Sem notas na origem -> pula sem erro.
  --       Com notas e 0 ou >1 destino -> erro; a UI reenvia com
  --       "notas": "manter" + "mover_os" (equipe escolhida pelo usuário).
  FOR op IN SELECT * FROM jsonb_array_elements(v_pendentes) LOOP
    v_id := (op->>'equipe_id')::BIGINT;
    v_rec := (op->>'recurso')::INT;
    IF NOT EXISTS (
      SELECT 1 FROM public.field_atividades
      WHERE dia_id = p_dia_id AND equipe_id = v_id AND id_recurso = v_rec
    ) THEN
      CONTINUE;
    END IF;
    SELECT ARRAY(
      SELECT eq.id FROM public.field_equipes eq
      WHERE eq.dia_id = p_dia_id
        AND eq.id <> v_id
        AND eq.tecnicos @> to_jsonb(v_rec)
      ORDER BY eq.id
    ) INTO v_destinos;
    IF COALESCE(array_length(v_destinos, 1), 0) <> 1 THEN
      RAISE EXCEPTION
        'Coletor %: % equipe(s) de destino para "acompanhar"; reenvie com notas "manter" + mover_os.',
        v_rec, COALESCE(array_length(v_destinos, 1), 0)
        USING ERRCODE = 'check_violation';
    END IF;
    v_alvo := v_destinos[1];
    FOR v_registro IN
      SELECT id, equipe_id FROM public.field_atividades
      WHERE dia_id = p_dia_id AND equipe_id = v_id AND id_recurso = v_rec
    LOOP
      UPDATE public.field_atividades SET equipe_id = v_alvo WHERE id = v_registro.id;
      PERFORM public.registrar_auditoria_edicao_dia(
        p_lote_id, p_dia_id, 'field_atividades', v_registro.id, 'equipe_id',
        to_jsonb(v_registro.equipe_id), to_jsonb(v_alvo));
    END LOOP;
  END LOOP;

  -- 10.3) Mover várias O.S. de equipe (mantém id_recurso = quem executou)
  FOR op IN SELECT * FROM jsonb_array_elements(v_mover) LOOP
    v_alvo := NULL;
    IF op ? 'para_equipe_id' AND op->>'para_equipe_id' IS NOT NULL THEN
      v_alvo := (op->>'para_equipe_id')::BIGINT;
      IF NOT EXISTS (SELECT 1 FROM public.field_equipes WHERE id = v_alvo AND dia_id = p_dia_id) THEN
        RAISE EXCEPTION 'Equipe de destino % não pertence ao dia %.', v_alvo, p_dia_id
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    FOR v_registro IN
      SELECT id, equipe_id FROM public.field_atividades
      WHERE dia_id = p_dia_id
        AND id = ANY(COALESCE(
          ARRAY(SELECT jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(op->'atividade_ids') = 'array'
                 THEN op->'atividade_ids' ELSE '[]'::jsonb END))::BIGINT[],
          '{}'::BIGINT[]))
    LOOP
      IF v_registro.equipe_id IS DISTINCT FROM v_alvo THEN
        UPDATE public.field_atividades SET equipe_id = v_alvo WHERE id = v_registro.id;
        PERFORM public.registrar_auditoria_edicao_dia(
          p_lote_id, p_dia_id, 'field_atividades', v_registro.id, 'equipe_id',
          to_jsonb(v_registro.equipe_id),
          CASE WHEN v_alvo IS NULL THEN NULL ELSE to_jsonb(v_alvo) END);
      END IF;
    END LOOP;
  END LOOP;

  -- 10.4) Resolver vínculos ambíguos / "Sem equipe" por coletor e O.S.
  FOR op IN SELECT * FROM jsonb_array_elements(v_resolver) LOOP
    v_alvo := NULL;
    IF op ? 'para_equipe_id' AND op->>'para_equipe_id' IS NOT NULL THEN
      v_alvo := (op->>'para_equipe_id')::BIGINT;
      IF NOT EXISTS (SELECT 1 FROM public.field_equipes WHERE id = v_alvo AND dia_id = p_dia_id) THEN
        RAISE EXCEPTION 'Equipe de destino % não pertence ao dia %.', v_alvo, p_dia_id
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    FOR v_registro IN
      SELECT id, equipe_id FROM public.field_atividades
      WHERE dia_id = p_dia_id
        AND id_recurso = (op->>'id_recurso')::INT
        AND (
          NOT (op ? 'ordens_manutencao')
          OR jsonb_typeof(op->'ordens_manutencao') <> 'array'
          OR jsonb_array_length(op->'ordens_manutencao') = 0
          OR ordem_manutencao = ANY(COALESCE(
            ARRAY(SELECT jsonb_array_elements_text(op->'ordens_manutencao'))::BIGINT[],
            '{}'::BIGINT[]))
        )
    LOOP
      IF v_registro.equipe_id IS DISTINCT FROM v_alvo THEN
        UPDATE public.field_atividades SET equipe_id = v_alvo WHERE id = v_registro.id;
        PERFORM public.registrar_auditoria_edicao_dia(
          p_lote_id, p_dia_id, 'field_atividades', v_registro.id, 'equipe_id',
          to_jsonb(v_registro.equipe_id),
          CASE WHEN v_alvo IS NULL THEN NULL ELSE to_jsonb(v_alvo) END);
      END IF;
    END LOOP;
  END LOOP;

  -- 10.5) Marca o dia como revisado (ativa o cálculo por equipe_id)
  IF COALESCE((p_operacoes->>'marcar_revisado')::BOOLEAN, false) THEN
    SELECT COUNT(*) INTO v_pend
    FROM public.field_vinculos_ambiguos
    WHERE dia_id = p_dia_id AND NOT resolvido;
    IF v_pend > 0 AND NOT COALESCE((p_operacoes->>'confirmar_pendencias')::BOOLEAN, false) THEN
      RAISE EXCEPTION 'Ainda há % caso(s) ambíguo(s) não resolvido(s) neste dia.', v_pend
        USING ERRCODE = 'check_violation';
    END IF;
    UPDATE public.field_vinculos_ambiguos
    SET resolvido = true, resolvido_por = auth.uid(), resolvido_em = now()
    WHERE dia_id = p_dia_id AND NOT resolvido;
    SELECT vinculo_revisado INTO v_revisado FROM public.field_dias WHERE id = p_dia_id;
    IF NOT v_revisado THEN
      UPDATE public.field_dias SET vinculo_revisado = true WHERE id = p_dia_id;
      PERFORM public.registrar_auditoria_edicao_dia(
        p_lote_id, p_dia_id, 'field_dias', p_dia_id, 'vinculo_revisado',
        to_jsonb(false), to_jsonb(true));
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_alteracoes
  FROM public.field_edicoes_dia_auditoria WHERE lote_id = p_lote_id;
  SELECT vinculo_revisado INTO v_revisado FROM public.field_dias WHERE id = p_dia_id;

  RETURN jsonb_build_object(
    'alteracoes', v_alteracoes,
    'lote_id', p_lote_id,
    'vinculo_revisado', v_revisado
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.aplicar_edicao_dia(BIGINT, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aplicar_edicao_dia(BIGINT, UUID, JSONB) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- ROLLBACK (manual / somente se necessário)
-- ============================================================
-- BEGIN;
-- REVOKE ALL ON FUNCTION public.aplicar_edicao_dia(BIGINT, UUID, JSONB)
--   FROM PUBLIC, anon, authenticated, service_role;
-- DROP FUNCTION IF EXISTS public.aplicar_edicao_dia(BIGINT, UUID, JSONB);
-- DROP FUNCTION IF EXISTS public.registrar_auditoria_edicao_dia(UUID, BIGINT, TEXT, BIGINT, TEXT, JSONB, JSONB);
-- DROP TRIGGER IF EXISTS trg_validar_exclusao_equipe_field ON public.field_equipes;
-- DROP FUNCTION IF EXISTS public.validar_exclusao_equipe_field();
-- DO $$
-- DECLARE t TEXT;
-- BEGIN
--   FOREACH t IN ARRAY ARRAY[
--     'field_recursos', 'field_capacidade_dia', 'field_capacidade_padrao',
--     'field_metas_mensais', 'field_metas_individuais'
--   ] LOOP
--     EXECUTE format('DROP TRIGGER IF EXISTS trg_validar_edicao_produtividade ON public.%I', t);
--   END LOOP;
-- END $$;
-- DROP FUNCTION IF EXISTS public.validar_edicao_produtividade();
-- -- Restaura SOMENTE as 15 políticas de escrita alteradas pela 00107
-- -- (5 tabelas x insert/update/delete), com WITH CHECK no INSERT.
-- DO $$
-- DECLARE t TEXT; op TEXT;
-- BEGIN
--   FOREACH t IN ARRAY ARRAY[
--     'field_dias', 'field_equipes', 'field_atividades',
--     'field_justificativas', 'field_equipes_padrao'
--   ] LOOP
--     FOREACH op IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
--       EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_' || op, t);
--       IF op = 'insert' THEN
--         EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (auth.role() = ''authenticated'')',
--           t || '_' || op, t);
--       ELSIF op = 'update' THEN
--         EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (auth.role() = ''authenticated'')',
--           t || '_' || op, t);
--       ELSE
--         EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (auth.role() = ''authenticated'')',
--           t || '_' || op, t);
--       END IF;
--     END LOOP;
--   END LOOP;
-- END $$;
-- -- Restaura usuario_tem_permissao ao formato original (00100, sem SQL Editor).
-- CREATE OR REPLACE FUNCTION public.usuario_tem_permissao(chave TEXT)
-- RETURNS BOOLEAN AS $$
-- DECLARE ok BOOLEAN;
-- BEGIN
--   IF auth.role() = 'service_role' THEN RETURN true; END IF;
--   SELECT EXISTS (
--     SELECT 1 FROM profiles pr
--     JOIN cargo_panel_permissions cpp ON cpp.cargo_id = pr.cargo_id
--     JOIN permissions p ON p.id = cpp.permission_id
--     WHERE pr.id = auth.uid() AND p.key = chave
--   ) INTO ok;
--   RETURN COALESCE(ok, false);
-- END;
-- $$ LANGUAGE plpgsql SECURITY DEFINER STABLE;
-- UPDATE public.permissions
--   SET label = 'Editar', is_generic = true
--   WHERE key = 'produtividade.editar';
-- DROP TABLE IF EXISTS public.field_edicoes_dia_auditoria;
-- DROP TABLE IF EXISTS public.field_vinculos_ambiguos;
-- ALTER TABLE public.field_dias DROP COLUMN IF EXISTS vinculo_revisado;
-- ALTER TABLE public.field_atividades
--   DROP COLUMN IF EXISTS equipe_id,
--   DROP COLUMN IF EXISTS coletor_origem_id_recurso;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- Nota: se outros cargos receberam produtividade.editar via admin após a
-- migration, remover manualmente esses vínculos de cargo_panel_permissions.
