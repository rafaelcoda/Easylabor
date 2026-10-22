-- 0010_sync_errors.sql — log de erros e avisos da carga de colaboradores.
--
-- Uma linha por ocorrência (uma carga pode ter várias: aviso de estatísticas, falha de página, erro de gravação...).
-- Nada aqui guarda credenciais, tokens ou o corpo bruto das respostas: as mensagens e trechos passam por redação antes de gravar.
-- step: login | stats | list | write | finish | sync.  level: error (derruba a carga) ou warning (a carga seguiu).
-- Guardado por 90 dias (a rotina apaga os mais antigos).

CREATE TABLE sync_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,          -- ordem de gravação (desempata ocorrências no mesmo instante)
  run_id uuid NOT NULL REFERENCES sync_runs(id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  level text NOT NULL CHECK (level IN ('error', 'warning')),
  step text NOT NULL,
  code text NOT NULL,
  message text NOT NULL,
  http_status int,
  request_path text,
  page int,
  cursor text,
  attempt int,
  mode text,
  elapsed_ms int,
  details jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX sync_errors_run_idx ON sync_errors (run_id, occurred_at);
CREATE INDEX sync_errors_time_idx ON sync_errors (occurred_at DESC);

ALTER TABLE sync_errors ENABLE ROW LEVEL SECURITY;
