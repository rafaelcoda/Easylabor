-- 0008_sync_progress.sql — total esperado da carga, para mostrar o percentual de conclusão em tempo real.
--
-- expected_total: quantos colaboradores a carga deve ler. Vem da própria Easy365 (source = 'api') ou, se ela não
-- informar, da última carga concluída (source = 'previous', uma estimativa). Sem nenhum dos dois, o painel mostra
-- só o contador de lidos, sem percentual.

ALTER TABLE sync_runs
  ADD COLUMN expected_total int CHECK (expected_total IS NULL OR expected_total >= 0),
  ADD COLUMN expected_source text CHECK (expected_source IN ('api', 'previous'));
