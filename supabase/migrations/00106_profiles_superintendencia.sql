ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS superintendencia TEXT
  CONSTRAINT profiles_superintendencia_check
  CHECK (superintendencia IN ('baixada_1', 'baixada_2', 'baixadas'));
