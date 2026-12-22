-- ============================================================
-- Migration 00103: Separação por Baixada na Produtividade
-- ============================================================
-- Objetivo:
--   - Identificar a qual baixada (1 ou 2) pertence cada dia importado.
--   - Permitir a mesma data em baixadas diferentes (sem sobrescrita).
--   - Separar também o template de equipes padrão por baixada.
--
-- Escopo (somente Produtividade / tabelas field_*):
--   - field_dias: adiciona coluna `baixada` e muda UNIQUE de (data)
--     para (data, baixada).
--   - field_equipes_padrao: adiciona coluna `baixada` (template por baixada).
--   - field_capacidade_padrao: adiciona coluna `baixada` e muda PK/unique de
--     (id_recurso) para (id_recurso, baixada) (capacidade padrão por baixada).
--
-- Tabelas filhas (field_equipes, field_atividades, field_justificativas,
-- field_capacidade_dia) NÃO recebem coluna: herdam a baixada pelo dia via
-- dia_id (FK para field_dias). Isso evita redundância/inconsistência.
--
-- Tabelas globais (NÃO alteradas): field_config, field_recursos,
-- field_metas_mensais, field_metas_individuais.
--
-- Segurança/RLS:
--   - NÃO altera nem enfraquece políticas RLS/grants existentes.
--
-- IMPORTANTE (DEFAULT temporário):
--   - DEFAULT 2 existe apenas para compatibilidade com a versão publicada
--     durante o deploy. TODO insert novo do app DEVE enviar `baixada`
--     explicitamente. REMOVER os DEFAULTs de field_dias, field_equipes_padrao
--     e field_capacidade_padrao após a versão nova estar publicada e validada
--     (ver bloco de rollback/pos-deploy no final).
-- ============================================================

-- 1) field_dias.baixada -------------------------------------------------------
ALTER TABLE field_dias
  ADD COLUMN IF NOT EXISTS baixada smallint NOT NULL DEFAULT 2;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_dias_baixada_check'
      AND conrelid = 'public.field_dias'::regclass
  ) THEN
    ALTER TABLE public.field_dias
      ADD CONSTRAINT field_dias_baixada_check CHECK (baixada IN (1, 2));
  END IF;
END $$;

-- Registros existentes ficam como Baixada 2 (DEFAULT já aplicou; garante idempotência).
UPDATE public.field_dias SET baixada = 2 WHERE baixada IS NULL;

-- Troca unicidade: (data) -> (data, baixada)
ALTER TABLE public.field_dias DROP CONSTRAINT IF EXISTS field_dias_data_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_dias_data_baixada_key'
      AND conrelid = 'public.field_dias'::regclass
  ) THEN
    ALTER TABLE public.field_dias
      ADD CONSTRAINT field_dias_data_baixada_key UNIQUE (data, baixada);
  END IF;
END $$;

-- Índice para filtros por data/baixada (consultas do dashboard e listagem).
CREATE INDEX IF NOT EXISTS idx_field_dias_data_baixada
  ON public.field_dias (data, baixada);
CREATE INDEX IF NOT EXISTS idx_field_dias_baixada
  ON public.field_dias (baixada);

-- 2) field_equipes_padrao.baixada ---------------------------------------------
-- O template de equipes é por baixada (a importação recria o padrão da baixada
-- selecionada). Sem essa coluna, um delete+insert de uma baixada apagaria a outra.
ALTER TABLE public.field_equipes_padrao
  ADD COLUMN IF NOT EXISTS baixada smallint NOT NULL DEFAULT 2;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_equipes_padrao_baixada_check'
      AND conrelid = 'public.field_equipes_padrao'::regclass
  ) THEN
    ALTER TABLE public.field_equipes_padrao
      ADD CONSTRAINT field_equipes_padrao_baixada_check CHECK (baixada IN (1, 2));
  END IF;
END $$;

UPDATE public.field_equipes_padrao SET baixada = 2 WHERE baixada IS NULL;

CREATE INDEX IF NOT EXISTS idx_field_equipes_padrao_baixada
  ON public.field_equipes_padrao (baixada);

-- 3) field_capacidade_padrao.baixada ------------------------------------------
-- Capacidade padrão também é salva pela importação (upsert por id_recurso).
-- Sem separação por baixada, salvar o padrão na B1 sobrescreveria a B2.
ALTER TABLE public.field_capacidade_padrao
  ADD COLUMN IF NOT EXISTS baixada smallint NOT NULL DEFAULT 2;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_capacidade_padrao_baixada_check'
      AND conrelid = 'public.field_capacidade_padrao'::regclass
  ) THEN
    ALTER TABLE public.field_capacidade_padrao
      ADD CONSTRAINT field_capacidade_padrao_baixada_check CHECK (baixada IN (1, 2));
  END IF;
END $$;

UPDATE public.field_capacidade_padrao SET baixada = 2 WHERE baixada IS NULL;

-- Troca PK de (id_recurso) para (id_recurso, baixada).
ALTER TABLE public.field_capacidade_padrao DROP CONSTRAINT IF EXISTS field_capacidade_padrao_pkey;
ALTER TABLE public.field_capacidade_padrao DROP CONSTRAINT IF EXISTS field_capacidade_padrao_id_recurso_baixada_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_capacidade_padrao_pkey'
      AND conrelid = 'public.field_capacidade_padrao'::regclass
  ) THEN
    ALTER TABLE public.field_capacidade_padrao
      ADD CONSTRAINT field_capacidade_padrao_pkey PRIMARY KEY (id_recurso, baixada);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_field_capacidade_padrao_baixada
  ON public.field_capacidade_padrao (baixada);

-- 4) Recarrega schema do PostgREST --------------------------------------------
NOTIFY pgrst, 'reload schema';

-- ============================================================
-- ROLLBACK (manual / somente se necessário)
-- ============================================================
-- PRÉ-REQUISITOS para rollback:
--   1) Não pode existir a mesma data em baixadas diferentes em field_dias.
--      Verifique:
--        SELECT data, COUNT(*) FROM public.field_dias GROUP BY data HAVING COUNT(*) > 1;
--      Se houver conflito, resolva (mova/exclua) antes de recriar UNIQUE(data).
--   2) field_equipes_padrao e field_capacidade_padrao terão os registros da
--      Baixada 1 REMOVIDOS antes de voltar à estrutura antiga (a estrutura
--      antiga não suporta separação por baixada). AVISO: isso causa PERDA DE
--      DADOS da configuração padrão da Baixada 1 (equipes/capacidades padrão).
--      Faça backup antes, se necessário:
--        SELECT * FROM public.field_equipes_padrao WHERE baixada = 1;
--        SELECT * FROM public.field_capacidade_padrao WHERE baixada = 1;
--   3) Em field_capacidade_padrao, após remover B1, NÃO pode restar o mesmo
--      id_recurso duplicado (conflito de PK antiga). Verifique:
--        SELECT id_recurso, COUNT(*) FROM public.field_capacidade_padrao
--        GROUP BY id_recurso HAVING COUNT(*) > 1;
--
-- BEGIN;
-- -- Remove dados da Baixada 1 das tabelas de padrão (perda de dados da B1).
-- DELETE FROM public.field_capacidade_padrao WHERE baixada = 1;
-- DELETE FROM public.field_equipes_padrao WHERE baixada = 1;
--
-- DROP INDEX IF EXISTS public.idx_field_capacidade_padrao_baixada;
-- ALTER TABLE public.field_capacidade_padrao DROP CONSTRAINT IF EXISTS field_capacidade_padrao_pkey;
-- ALTER TABLE public.field_capacidade_padrao DROP CONSTRAINT IF EXISTS field_capacidade_padrao_baixada_check;
-- ALTER TABLE public.field_capacidade_padrao ADD CONSTRAINT field_capacidade_padrao_pkey PRIMARY KEY (id_recurso);
-- ALTER TABLE public.field_capacidade_padrao DROP COLUMN IF EXISTS baixada;
--
-- DROP INDEX IF EXISTS public.idx_field_equipes_padrao_baixada;
-- ALTER TABLE public.field_equipes_padrao DROP CONSTRAINT IF EXISTS field_equipes_padrao_baixada_check;
-- ALTER TABLE public.field_equipes_padrao DROP COLUMN IF EXISTS baixada;
--
-- DROP INDEX IF EXISTS public.idx_field_dias_baixada;
-- DROP INDEX IF EXISTS public.idx_field_dias_data_baixada;
-- ALTER TABLE public.field_dias DROP CONSTRAINT IF EXISTS field_dias_data_baixada_key;
-- ALTER TABLE public.field_dias DROP CONSTRAINT IF EXISTS field_dias_baixada_check;
-- ALTER TABLE public.field_dias ADD CONSTRAINT field_dias_data_key UNIQUE (data);
-- ALTER TABLE public.field_dias DROP COLUMN IF EXISTS baixada;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
--
-- ============================================================
-- PÓS-DEPLOY (remover DEFAULT temporário) — executar SOMENTE depois que
-- a versão nova estiver publicada e validada (todos os inserts enviam baixada).
-- ============================================================
-- ALTER TABLE public.field_dias ALTER COLUMN baixada DROP DEFAULT;
-- ALTER TABLE public.field_equipes_padrao ALTER COLUMN baixada DROP DEFAULT;
-- ALTER TABLE public.field_capacidade_padrao ALTER COLUMN baixada DROP DEFAULT;
-- NOTIFY pgrst, 'reload schema';
-- ============================================================
