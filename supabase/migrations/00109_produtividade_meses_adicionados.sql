-- Importação histórica mensal, isolada das tabelas de produtividade diária.

CREATE TABLE IF NOT EXISTS public.field_produtividade_meses (
  id BIGSERIAL PRIMARY KEY,
  mes DATE NOT NULL CHECK (
    mes = date_trunc('month', mes)::date
    AND mes >= DATE '2026-08-01'
    AND mes < DATE '2026-12-01'
  ),
  baixada SMALLINT NOT NULL CHECK (baixada IN (1, 2)),
  arquivo TEXT NOT NULL DEFAULT '',
  total_os INTEGER NOT NULL DEFAULT 0 CHECK (total_os >= 0),
  repetidas_removidas INTEGER NOT NULL DEFAULT 0 CHECK (repetidas_removidas >= 0),
  conflitos_ignorados INTEGER NOT NULL DEFAULT 0 CHECK (conflitos_ignorados >= 0),
  linhas_com_erro INTEGER NOT NULL DEFAULT 0 CHECK (linhas_com_erro >= 0),
  criado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT field_produtividade_meses_mes_baixada_key UNIQUE (mes, baixada)
);

CREATE TABLE IF NOT EXISTS public.field_produtividade_mes_os (
  id BIGSERIAL PRIMARY KEY,
  importacao_id BIGINT NOT NULL REFERENCES public.field_produtividade_meses(id) ON DELETE CASCADE,
  ordem_manutencao BIGINT NOT NULL CHECK (ordem_manutencao > 0),
  data_execucao DATE NOT NULL,
  status TEXT NOT NULL DEFAULT '',
  tipo_atividade TEXT NOT NULL,
  texto_breve TEXT NOT NULL DEFAULT '',
  planta TEXT NOT NULL DEFAULT '',
  CONSTRAINT field_produtividade_mes_os_importacao_ordem_key UNIQUE (importacao_id, ordem_manutencao)
);

ALTER TABLE public.field_produtividade_mes_os
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_field_produtividade_mes_os_data
  ON public.field_produtividade_mes_os (data_execucao, importacao_id);

ALTER TABLE public.field_produtividade_meses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.field_produtividade_mes_os ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS field_produtividade_meses_select_authenticated ON public.field_produtividade_meses;
CREATE POLICY field_produtividade_meses_select_authenticated
  ON public.field_produtividade_meses FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS field_produtividade_meses_select_anon_link ON public.field_produtividade_meses;
CREATE POLICY field_produtividade_meses_select_anon_link
  ON public.field_produtividade_meses FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.field_config
    WHERE id = 1 AND link_publico_token IS NOT NULL
  ));

DROP POLICY IF EXISTS field_produtividade_mes_os_select_authenticated ON public.field_produtividade_mes_os;
CREATE POLICY field_produtividade_mes_os_select_authenticated
  ON public.field_produtividade_mes_os FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS field_produtividade_mes_os_select_anon_link ON public.field_produtividade_mes_os;
CREATE POLICY field_produtividade_mes_os_select_anon_link
  ON public.field_produtividade_mes_os FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.field_config
    WHERE id = 1 AND link_publico_token IS NOT NULL
  ));

REVOKE ALL ON public.field_produtividade_meses FROM anon, authenticated;
REVOKE ALL ON public.field_produtividade_mes_os FROM anon, authenticated;
GRANT SELECT ON public.field_produtividade_meses, public.field_produtividade_mes_os TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.validar_mes_produtividade_sem_dias()
RETURNS TRIGGER AS $$
DECLARE
  v_inicio DATE;
BEGIN
  v_inicio := date_trunc('month', NEW.mes)::date;
  PERFORM pg_advisory_xact_lock(
    hashtext('field_produtividade_mes'),
    hashtext(v_inicio::text || ':' || NEW.baixada::text)
  );

  IF EXISTS (
    SELECT 1
    FROM public.field_dias d
    WHERE d.baixada = NEW.baixada
      AND d.data >= v_inicio
      AND d.data < (v_inicio + INTERVAL '1 month')::date
  ) THEN
    RAISE EXCEPTION 'MES_PRODUTIVIDADE_CONFLITA_DIARIO'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.validar_dia_sem_mes_produtividade()
RETURNS TRIGGER AS $$
DECLARE
  v_mes DATE;
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.data IS NOT DISTINCT FROM NEW.data
     AND OLD.baixada IS NOT DISTINCT FROM NEW.baixada THEN
    RETURN NEW;
  END IF;

  v_mes := date_trunc('month', NEW.data)::date;
  PERFORM pg_advisory_xact_lock(
    hashtext('field_produtividade_mes'),
    hashtext(v_mes::text || ':' || NEW.baixada::text)
  );

  IF EXISTS (
    SELECT 1
    FROM public.field_produtividade_meses m
    WHERE m.mes = v_mes AND m.baixada = NEW.baixada
  ) THEN
    RAISE EXCEPTION 'MES_PRODUTIVIDADE_CONFLITA_DIARIO'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_validar_mes_produtividade_sem_dias ON public.field_produtividade_meses;
CREATE TRIGGER trg_validar_mes_produtividade_sem_dias
  BEFORE INSERT ON public.field_produtividade_meses
  FOR EACH ROW EXECUTE FUNCTION public.validar_mes_produtividade_sem_dias();

DROP TRIGGER IF EXISTS trg_validar_dia_sem_mes_produtividade_insert ON public.field_dias;
CREATE TRIGGER trg_validar_dia_sem_mes_produtividade_insert
  BEFORE INSERT ON public.field_dias
  FOR EACH ROW EXECUTE FUNCTION public.validar_dia_sem_mes_produtividade();
DROP TRIGGER IF EXISTS trg_validar_dia_sem_mes_produtividade_update ON public.field_dias;
CREATE TRIGGER trg_validar_dia_sem_mes_produtividade_update
  BEFORE UPDATE OF data, baixada ON public.field_dias
  FOR EACH ROW EXECUTE FUNCTION public.validar_dia_sem_mes_produtividade();

CREATE OR REPLACE FUNCTION public.adicionar_mes_produtividade(
  p_mes DATE,
  p_baixada SMALLINT,
  p_arquivo TEXT,
  p_itens JSONB,
  p_repetidas_removidas INTEGER,
  p_conflitos_ignorados INTEGER,
  p_linhas_com_erro INTEGER
) RETURNS BIGINT AS $$
DECLARE
  v_id BIGINT;
  v_inicio DATE;
  v_total INTEGER;
BEGIN
  IF NOT public.usuario_tem_permissao('produtividade.editar') THEN
    RAISE EXCEPTION 'Sem permissão para editar a Produtividade (produtividade.editar).'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_baixada NOT IN (1, 2)
     OR p_mes <> date_trunc('month', p_mes)::date
     OR p_mes < DATE '2026-08-01'
     OR p_mes >= DATE '2026-12-01'
     OR jsonb_typeof(p_itens) <> 'array' THEN
    RAISE EXCEPTION 'Mês, Baixada ou lista de O.S. inválida.' USING ERRCODE = 'check_violation';
  END IF;

  v_inicio := date_trunc('month', p_mes)::date;
  v_total := jsonb_array_length(p_itens);
  IF v_total = 0 THEN
    RAISE EXCEPTION 'Não há O.S. válidas para adicionar neste mês.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_itens) AS i(
      ordem_manutencao BIGINT,
      data_execucao DATE,
      status TEXT,
      tipo_atividade TEXT
    )
    WHERE i.ordem_manutencao IS NULL OR i.ordem_manutencao < 100000
       OR i.data_execucao IS NULL
       OR i.data_execucao < v_inicio
       OR i.data_execucao >= (v_inicio + INTERVAL '1 month')::date
       OR NULLIF(BTRIM(i.tipo_atividade), '') IS NULL
       OR (NULLIF(BTRIM(i.status), '') IS NOT NULL AND UPPER(BTRIM(i.status)) NOT IN (
         'CONCLUIDO', 'CONCLUÍDO', 'ENCERRADA', 'ENCERRADA TECNICA', 'ENCERRADA TÉCNICA',
         'FINALIZADA', 'EXECUTADA', 'REALIZADA'
       ))
       OR i.ordem_manutencao::text LIKE '39%'
       OR UPPER(BTRIM(i.tipo_atividade)) IN (
         'DDS', 'ALMOÇO', 'ALMOCO', 'RETORNO PARA BASE',
         'MONTAR EQUIPE', 'SEPARAR MATERIAL / FERRAMENTA',
         'SEPARAR MATERIAL / FERRAMENTAS', 'FEEDBACK',
         'PROBLEMAS COM VEÍCULO', 'PROBLEMAS COM VEICULO',
         'REUNIÃO', 'REUNIÕES', 'REUNIAO', 'TREINAMENTO',
         'ABASTECIMENTO', 'ABASTECIMENTO DE VEÍCULO',
         'ABASTECIMENTO DE COMBUSTÍVEL', 'ABASTECIMENTO DE VEICULO',
         'REABASTECIMENTO'
       )
       OR UPPER(BTRIM(i.tipo_atividade)) LIKE 'ABASTECIMENTO%'
  ) THEN
    RAISE EXCEPTION 'A lista contém O.S. inválida para o mês informado.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.field_produtividade_meses (
    mes, baixada, arquivo, total_os, repetidas_removidas,
    conflitos_ignorados, linhas_com_erro, criado_por
  ) VALUES (
    v_inicio, p_baixada, COALESCE(p_arquivo, ''), v_total,
    GREATEST(COALESCE(p_repetidas_removidas, 0), 0),
    GREATEST(COALESCE(p_conflitos_ignorados, 0), 0),
    GREATEST(COALESCE(p_linhas_com_erro, 0), 0), auth.uid()
  ) RETURNING id INTO v_id;

  INSERT INTO public.field_produtividade_mes_os (
    importacao_id, ordem_manutencao, data_execucao, status, tipo_atividade, texto_breve, planta
  )
  SELECT v_id, i.ordem_manutencao, i.data_execucao, COALESCE(i.status, ''), i.tipo_atividade,
         COALESCE(i.texto_breve, ''), COALESCE(i.planta, '')
  FROM jsonb_to_recordset(p_itens) AS i(
    ordem_manutencao BIGINT,
    data_execucao DATE,
    status TEXT,
    tipo_atividade TEXT,
    texto_breve TEXT,
    planta TEXT
  );

  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.excluir_mes_produtividade(p_id BIGINT)
RETURNS VOID AS $$
BEGIN
  IF NOT public.usuario_tem_permissao('produtividade.editar') THEN
    RAISE EXCEPTION 'Sem permissão para editar a Produtividade (produtividade.editar).'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM public.field_produtividade_meses WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mês adicionado não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.validar_mes_produtividade_sem_dias() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validar_dia_sem_mes_produtividade() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.adicionar_mes_produtividade(DATE, SMALLINT, TEXT, JSONB, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.excluir_mes_produtividade(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adicionar_mes_produtividade(DATE, SMALLINT, TEXT, JSONB, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_mes_produtividade(BIGINT) TO authenticated;

NOTIFY pgrst, 'reload schema';