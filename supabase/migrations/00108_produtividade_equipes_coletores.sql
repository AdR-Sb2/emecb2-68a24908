-- Suporta edição completa de equipes no mesmo lote: equipes temporárias,
-- movimentação antes da exclusão e transferência das notas por coletor de origem.

ALTER FUNCTION public.aplicar_edicao_dia(BIGINT, UUID, JSONB)
  RENAME TO aplicar_edicao_dia_base_00107;

REVOKE ALL ON FUNCTION public.aplicar_edicao_dia_base_00107(BIGINT, UUID, JSONB)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validar_exclusao_equipe_field()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.field_dias WHERE id = OLD.dia_id)
     AND EXISTS (
       SELECT 1 FROM public.field_atividades
       WHERE equipe_id = OLD.id AND ordem_manutencao > 0
     ) THEN
    RAISE EXCEPTION 'Equipe não pode ser excluída enquanto houver O.S. vinculadas.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_validar_exclusao_equipe_field ON public.field_equipes;
CREATE TRIGGER trg_validar_exclusao_equipe_field
  BEFORE DELETE ON public.field_equipes
  FOR EACH ROW EXECUTE FUNCTION public.validar_exclusao_equipe_field();

CREATE OR REPLACE FUNCTION public.aplicar_edicao_dia(
  p_dia_id BIGINT,
  p_lote_id UUID,
  p_operacoes JSONB
) RETURNS JSONB AS $$
DECLARE
  op JSONB;
  v_equipes JSONB;
  v_equipes_base JSONB := '[]'::jsonb;
  v_mover JSONB;
  v_mover_base JSONB := '[]'::jsonb;
  v_excluir JSONB := '[]'::jsonb;
  v_acompanhar JSONB := '[]'::jsonb;
  v_mapa_temp JSONB := '{}'::jsonb;
  v_temp TEXT;
  v_id BIGINT;
  v_alvo BIGINT;
  v_rec INT;
  v_nome TEXT;
  v_tecnicos JSONB;
  v_antes JSONB;
  v_registro RECORD;
  v_destinos BIGINT[];
  v_revisado BOOLEAN;
  v_alteracoes INT;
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
    RAISE EXCEPTION 'p_operacoes deve ser um objeto JSON.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_equipes := CASE WHEN jsonb_typeof(p_operacoes->'equipes') = 'array'
                    THEN p_operacoes->'equipes' ELSE '[]'::jsonb END;
  v_mover := CASE WHEN jsonb_typeof(p_operacoes->'mover_os') = 'array'
                  THEN p_operacoes->'mover_os' ELSE '[]'::jsonb END;

  -- Cria primeiro as equipes novas para que a RPC base possa receber IDs reais.
  FOR op IN SELECT * FROM jsonb_array_elements(v_equipes) LOOP
    IF COALESCE(op->>'acao', '') <> 'criar' THEN CONTINUE; END IF;
    v_temp := op->>'temp_id';
    v_nome := NULLIF(BTRIM(op->>'nome'), '');
    IF v_temp IS NULL OR v_nome IS NULL OR v_mapa_temp ? v_temp THEN
      RAISE EXCEPTION 'Equipe nova inválida ou temp_id duplicado.'
        USING ERRCODE = 'check_violation';
    END IF;
    v_tecnicos := CASE WHEN jsonb_typeof(op->'tecnicos') = 'array'
                       THEN op->'tecnicos' ELSE '[]'::jsonb END;
    INSERT INTO public.field_equipes (dia_id, nome_equipe, tecnicos)
      VALUES (p_dia_id, v_nome, v_tecnicos)
      RETURNING id INTO v_id;
    v_mapa_temp := v_mapa_temp || jsonb_build_object(v_temp, v_id);
    PERFORM public.registrar_auditoria_edicao_dia(
      p_lote_id, p_dia_id, 'field_equipes', v_id, 'criar', NULL,
      jsonb_build_object('nome_equipe', v_nome, 'tecnicos', v_tecnicos));
  END LOOP;

  -- Retira criações/exclusões e converte as referências temporárias para a RPC base.
  FOR op IN SELECT * FROM jsonb_array_elements(v_equipes) LOOP
    IF op->>'acao' = 'criar' THEN CONTINUE; END IF;
    IF op->>'acao' = 'excluir' THEN
      v_excluir := v_excluir || jsonb_build_array(op);
      CONTINUE;
    END IF;

    IF op ? 'temp_id' THEN
      v_temp := op->>'temp_id';
      v_id := (v_mapa_temp->>v_temp)::BIGINT;
      IF v_id IS NULL THEN
        RAISE EXCEPTION 'Equipe temporária % não encontrada.', v_temp
          USING ERRCODE = 'check_violation';
      END IF;
      op := (op - 'temp_id') || jsonb_build_object('id', v_id);
    ELSE
      v_id := NULLIF(op->>'id', '')::BIGINT;
    END IF;

    IF op ? 'destino_notas_id' AND op->>'destino_notas_id' IS NOT NULL THEN
      v_temp := op->>'destino_notas_id';
      IF v_temp LIKE '-%' THEN
        v_alvo := (v_mapa_temp->>v_temp)::BIGINT;
        IF v_alvo IS NULL THEN
          RAISE EXCEPTION 'Equipe temporária de destino das notas % não encontrada.', v_temp
            USING ERRCODE = 'check_violation';
        END IF;
      ELSE
        v_alvo := v_temp::BIGINT;
      END IF;
      op := jsonb_set(op, '{destino_notas_id}', to_jsonb(v_alvo), true);
    END IF;

    IF op->>'acao' = 'coletores' AND COALESCE(op->>'notas', 'manter') = 'acompanhar' THEN
      FOR v_rec IN
        SELECT value::INT
        FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(op->'remover') = 'array'
               THEN op->'remover' ELSE '[]'::jsonb END
        ) AS t(value)
      LOOP
        v_acompanhar := v_acompanhar || jsonb_build_array(
          jsonb_build_object(
            'equipe_id', v_id,
            'recurso', v_rec,
            'destino_equipe_id', op->'destino_notas_id'
          )
        );
      END LOOP;
      op := jsonb_set(op, '{notas}', '"manter"'::jsonb, true);
    END IF;
    v_equipes_base := v_equipes_base || jsonb_build_array(op);
  END LOOP;

  FOR op IN SELECT * FROM jsonb_array_elements(v_mover) LOOP
    IF op ? 'para_temp_id' AND op->>'para_temp_id' IS NOT NULL THEN
      v_temp := op->>'para_temp_id';
      v_id := (v_mapa_temp->>v_temp)::BIGINT;
      IF v_id IS NULL THEN
        RAISE EXCEPTION 'Equipe temporária de destino % não encontrada.', v_temp
          USING ERRCODE = 'check_violation';
      END IF;
      op := (op - 'para_temp_id') || jsonb_build_object('para_equipe_id', v_id);
    END IF;
    v_mover_base := v_mover_base || jsonb_build_array(op);
  END LOOP;

  p_operacoes := jsonb_set(p_operacoes, '{equipes}', v_equipes_base, true);
  p_operacoes := jsonb_set(p_operacoes, '{mover_os}', v_mover_base, true);
  PERFORM public.aplicar_edicao_dia_base_00107(p_dia_id, p_lote_id, p_operacoes);

  -- A origem é o coletor importado, não necessariamente quem executou a O.S.
  -- Se não houver notas nessa equipe, não há destino a resolver nem erro.
  FOR op IN SELECT * FROM jsonb_array_elements(v_acompanhar) LOOP
    v_id := (op->>'equipe_id')::BIGINT;
    v_rec := (op->>'recurso')::INT;
    IF NOT EXISTS (
      SELECT 1 FROM public.field_atividades
      WHERE dia_id = p_dia_id AND equipe_id = v_id
        AND COALESCE(coletor_origem_id_recurso, id_recurso) = v_rec
    ) THEN
      CONTINUE;
    END IF;

    v_alvo := NULLIF(op->>'destino_equipe_id', '')::BIGINT;
    IF v_alvo IS NULL THEN
      SELECT ARRAY(
        SELECT eq.id
        FROM public.field_equipes eq
        WHERE eq.dia_id = p_dia_id AND eq.id <> v_id
          AND eq.tecnicos @> to_jsonb(v_rec)
        ORDER BY eq.id
      ) INTO v_destinos;
      IF COALESCE(array_length(v_destinos, 1), 0) <> 1 THEN
        RAISE EXCEPTION
          'Coletor %: % equipe(s) de destino para "acompanhar"; escolha "manter" ou uma equipe de destino.',
          v_rec, COALESCE(array_length(v_destinos, 1), 0)
          USING ERRCODE = 'check_violation';
      END IF;
      v_alvo := v_destinos[1];
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.field_equipes WHERE id = v_alvo AND dia_id = p_dia_id
    ) THEN
      RAISE EXCEPTION 'Equipe de destino das notas % não pertence ao dia %.', v_alvo, p_dia_id
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_alvo = v_id THEN
      RAISE EXCEPTION 'A equipe de destino das notas deve ser diferente da equipe de origem.'
        USING ERRCODE = 'check_violation';
    END IF;
    FOR v_registro IN
      SELECT id, equipe_id
      FROM public.field_atividades
      WHERE dia_id = p_dia_id AND equipe_id = v_id
        AND COALESCE(coletor_origem_id_recurso, id_recurso) = v_rec
    LOOP
      UPDATE public.field_atividades SET equipe_id = v_alvo WHERE id = v_registro.id;
      PERFORM public.registrar_auditoria_edicao_dia(
        p_lote_id, p_dia_id, 'field_atividades', v_registro.id, 'equipe_id',
        to_jsonb(v_registro.equipe_id), to_jsonb(v_alvo));
    END LOOP;
  END LOOP;

  -- Exclusões ficam por último para permitir mover as O.S. no mesmo Salvar.
  FOR op IN SELECT * FROM jsonb_array_elements(v_excluir) LOOP
    v_id := NULLIF(op->>'id', '')::BIGINT;
    IF v_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.field_equipes WHERE id = v_id AND dia_id = p_dia_id
    ) THEN
      RAISE EXCEPTION 'Equipe % não pertence ao dia %.', v_id, p_dia_id
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.field_atividades
      WHERE equipe_id = v_id AND ordem_manutencao > 0
    ) THEN
      RAISE EXCEPTION 'Equipe % não pode ser excluída: há O.S. vinculadas.', v_id
        USING ERRCODE = 'check_violation';
    END IF;
    SELECT to_jsonb(eq) INTO v_antes FROM public.field_equipes eq WHERE id = v_id;
    DELETE FROM public.field_equipes WHERE id = v_id;
    PERFORM public.registrar_auditoria_edicao_dia(
      p_lote_id, p_dia_id, 'field_equipes', v_id, 'excluir', v_antes, NULL);
  END LOOP;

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
GRANT EXECUTE ON FUNCTION public.aplicar_edicao_dia(BIGINT, UUID, JSONB)
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
