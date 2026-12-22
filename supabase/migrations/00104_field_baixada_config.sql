-- ============================================================
-- Migration 00104: Baixada em "Gerenciar IDs" e "Configurações"
-- ============================================================
-- Escopo: field_recursos, field_metas_mensais, field_config.
-- NÃO altera RLS nem grants; NÃO apaga tabelas; não edita 00103.
-- DEFAULT 2 é TEMPORÁRIO (compatibilidade durante deploy): todo
-- insert novo do app deve enviar `baixada` explicitamente.
-- field_metas_individuais permanece 1 meta por id_recurso único.
-- ============================================================

-- 1) field_recursos: ID único (id_recurso), classificado por baixada
ALTER TABLE public.field_recursos
  ADD COLUMN IF NOT EXISTS baixada smallint NOT NULL DEFAULT 2;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_recursos_baixada_check'
      AND conrelid = 'public.field_recursos'::regclass
  ) THEN
    ALTER TABLE public.field_recursos
      ADD CONSTRAINT field_recursos_baixada_check CHECK (baixada IN (1, 2));
  END IF;
END $$;

UPDATE public.field_recursos SET baixada = 2 WHERE baixada IS NULL;

CREATE INDEX IF NOT EXISTS idx_field_recursos_baixada
  ON public.field_recursos (baixada);

-- 2) field_metas_mensais: uma meta por (baixada, mes)
ALTER TABLE public.field_metas_mensais
  ADD COLUMN IF NOT EXISTS baixada smallint NOT NULL DEFAULT 2;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_metas_mensais_baixada_check'
      AND conrelid = 'public.field_metas_mensais'::regclass
  ) THEN
    ALTER TABLE public.field_metas_mensais
      ADD CONSTRAINT field_metas_mensais_baixada_check CHECK (baixada IN (1, 2));
  END IF;
END $$;

UPDATE public.field_metas_mensais SET baixada = 2 WHERE baixada IS NULL;

ALTER TABLE public.field_metas_mensais DROP CONSTRAINT IF EXISTS field_metas_mensais_pkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_metas_mensais_pkey'
      AND conrelid = 'public.field_metas_mensais'::regclass
  ) THEN
    ALTER TABLE public.field_metas_mensais
      ADD CONSTRAINT field_metas_mensais_pkey PRIMARY KEY (baixada, mes);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_field_metas_mensais_baixada
  ON public.field_metas_mensais (baixada);

-- 3) field_config: limite de corretivas por baixada (intervalo KPI segue global)
ALTER TABLE public.field_config
  ADD COLUMN IF NOT EXISTS max_corretivas_mes_b1 integer NOT NULL DEFAULT 0;

ALTER TABLE public.field_config
  ADD COLUMN IF NOT EXISTS max_corretivas_mes_b2 integer NOT NULL DEFAULT 0;

-- Valor atual (hoje 2) passa para a Baixada 2; Baixada 1 começa vazia (0).
-- Guarda idempotente: só backfill quando os dois campos novos estão zerados.
UPDATE public.field_config
   SET max_corretivas_mes_b2 = COALESCE(max_corretivas_mes, 0)
 WHERE id = 1
   AND max_corretivas_mes_b1 = 0
   AND max_corretivas_mes_b2 = 0
   AND COALESCE(max_corretivas_mes, 0) > 0;

-- A coluna antiga max_corretivas_mes permanece intacta (compatibilidade).

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- ROLLBACK (manual / somente se necessário)
-- ============================================================
-- PRÉ-REQUISITO: confira e faça backup dos registros B1 antes:
--   SELECT * FROM public.field_recursos WHERE baixada = 1;
--   SELECT * FROM public.field_metas_mensais WHERE baixada = 1;
-- O rollback preserva os técnicos, mas remove a classificação baixada de
-- field_recursos. A estrutura antiga (PK somente em mes) não suporta a mesma
-- meta nas duas baixadas, então os registros B1 de metas serão removidos.
--
-- BEGIN;
-- ALTER TABLE public.field_config DROP COLUMN IF EXISTS max_corretivas_mes_b1;
-- ALTER TABLE public.field_config DROP COLUMN IF EXISTS max_corretivas_mes_b2;
--
-- DELETE FROM public.field_metas_mensais WHERE baixada = 1;
-- DROP INDEX IF EXISTS public.idx_field_metas_mensais_baixada;
-- ALTER TABLE public.field_metas_mensais DROP CONSTRAINT IF EXISTS field_metas_mensais_pkey;
-- ALTER TABLE public.field_metas_mensais DROP CONSTRAINT IF EXISTS field_metas_mensais_baixada_check;
-- ALTER TABLE public.field_metas_mensais DROP COLUMN IF EXISTS baixada;
-- ALTER TABLE public.field_metas_mensais ADD CONSTRAINT field_metas_mensais_pkey PRIMARY KEY (mes);
--
-- DROP INDEX IF EXISTS public.idx_field_recursos_baixada;
-- ALTER TABLE public.field_recursos DROP CONSTRAINT IF EXISTS field_recursos_baixada_check;
-- ALTER TABLE public.field_recursos DROP COLUMN IF EXISTS baixada;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;

-- ============================================================
-- PÓS-DEPLOY (remover DEFAULTs temporários) — executar SOMENTE depois
-- que a versão nova estiver publicada e validada (todos os inserts
-- do app enviam `baixada` explicitamente).
-- ============================================================
-- ALTER TABLE public.field_recursos ALTER COLUMN baixada DROP DEFAULT;
-- ALTER TABLE public.field_metas_mensais ALTER COLUMN baixada DROP DEFAULT;
-- NOTIFY pgrst, 'reload schema';
