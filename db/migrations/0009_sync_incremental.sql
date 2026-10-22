-- 0009_sync_incremental.sql — carga incremental de colaboradores.
--
-- mode: 'full' lê todas as páginas da Easy365; 'incremental' busca só os criados desde a última carga e confere, pelas
--       estatísticas (total e contagem por situação), se mais nada mudou. mode_reason explica a escolha.
-- stats_snapshot: estatísticas da Easy365 no início da carga; a última carga concluída serve de referência para a próxima.
-- force_full: pedido do operador ("Recarregar tudo").

ALTER TABLE sync_runs
  ADD COLUMN mode text NOT NULL DEFAULT 'full' CHECK (mode IN ('full', 'incremental')),
  ADD COLUMN mode_reason text,
  ADD COLUMN stats_snapshot jsonb,
  ADD COLUMN force_full boolean NOT NULL DEFAULT false;
