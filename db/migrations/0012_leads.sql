-- 0012_leads.sql — pedidos de proposta e interesse vindos do site (empresas, pessoas e profissionais).
--
-- Dados pessoais fornecidos pela própria pessoa, com consentimento registrado (LGPD). Guarda só o necessário para retornar o contato.
-- O IP não é gravado: só um hash dele, usado apenas para limitar abusos (10 envios por hora).
-- in_launch_area: a cidade informada é a de lançamento (Rio de Janeiro); fora dela é lista de espera.

CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('empresa', 'pessoa', 'profissional')),
  name text NOT NULL,
  company text,
  cnpj text CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'),
  phone text NOT NULL,
  email text,
  city text NOT NULL,
  in_launch_area boolean NOT NULL DEFAULT false,
  service_slug text,
  quantity int CHECK (quantity IS NULL OR quantity BETWEEN 1 AND 200),
  when_text text,
  message text,
  consent_at timestamptz NOT NULL,
  consent_version text NOT NULL,
  source text,
  ip_hash text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'won', 'lost', 'archived')),
  status_by uuid REFERENCES users(id),
  status_at timestamptz,
  note text
);
CREATE INDEX leads_status_idx ON leads (status, created_at DESC);
CREATE INDEX leads_ip_idx ON leads (ip_hash, created_at DESC);
CREATE INDEX leads_phone_idx ON leads (phone, kind, created_at DESC);
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
