-- 0011_service_info_day_pricing.sql — "o que está incluso" por serviço, feriados cadastrados e preço por tipo de dia.
--
-- 1) service_categories ganha descrição, jornada da diária e as listas "incluso" e "por conta do cliente" (editáveis no painel).
-- 2) holidays: feriados estaduais, municipais e pontos facultativos cadastrados pela operação (os nacionais são calculados no código).
-- 3) bookings guarda a diária base do profissional, o tipo do dia e o multiplicador aplicado, para o preço cobrado ser sempre explicável.
--    `daily_rate_cents` continua sendo o valor cobrado (já com o adicional), então ledger, comissão e estornos não mudam.

ALTER TABLE service_categories
  ADD COLUMN description text,
  ADD COLUMN hours_per_day smallint NOT NULL DEFAULT 8 CHECK (hours_per_day BETWEEN 1 AND 12),
  ADD COLUMN includes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(includes) = 'array'),
  ADD COLUMN client_provides jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(client_provides) = 'array');

-- Textos iniciais (sugestões para a operação revisar em Plataforma → Serviços); só preenche o que ainda está vazio.
UPDATE service_categories SET
  description = 'Pintura de paredes e tetos, com preparo da superfície e acabamento.',
  includes = '["Mão de obra do profissional", "Proteção de móveis e piso antes de pintar", "Aplicação da tinta", "Limpeza final do local", "Check-in por GPS e fotos do resultado"]'::jsonb,
  client_provides = '["Tinta, massa e demais materiais", "Andaimes e equipamentos de grande porte, quando necessários"]'::jsonb
WHERE slug = 'pintor' AND description IS NULL AND includes = '[]'::jsonb AND client_provides = '[]'::jsonb;

UPDATE service_categories SET
  description = 'Limpeza e organização de residências, escritórios e áreas comuns.',
  includes = '["Mão de obra do profissional", "Limpeza geral dos ambientes combinados", "Check-in por GPS e fotos do resultado"]'::jsonb,
  client_provides = '["Produtos de limpeza e materiais", "Equipamentos de limpeza (aspirador, vassoura, rodo)"]'::jsonb
WHERE slug = 'diarista' AND description IS NULL AND includes = '[]'::jsonb AND client_provides = '[]'::jsonb;

UPDATE service_categories SET
  description = 'Apoio em carga e descarga, mudanças, organização e serviços gerais.',
  includes = '["Mão de obra do profissional", "Check-in por GPS e fotos do serviço"]'::jsonb,
  client_provides = '["Ferramentas e equipamentos", "EPIs específicos da atividade, quando exigidos"]'::jsonb
WHERE slug = 'ajudante-geral' AND description IS NULL AND includes = '[]'::jsonb AND client_provides = '[]'::jsonb;

CREATE TABLE holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day date NOT NULL,
  name text NOT NULL,
  uf char(2),                                   -- NULL = vale em todo o Brasil
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$')
);
CREATE UNIQUE INDEX holidays_day_uf_idx ON holidays (day, coalesce(uf, ''));
CREATE INDEX holidays_day_idx ON holidays (day);
ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;

ALTER TABLE bookings
  ADD COLUMN base_rate_cents bigint,
  ADD COLUMN day_kind text NOT NULL DEFAULT 'weekday' CHECK (day_kind IN ('weekday', 'saturday', 'sunday_holiday')),
  ADD COLUMN rate_multiplier_bps int NOT NULL DEFAULT 10000 CHECK (rate_multiplier_bps BETWEEN 10000 AND 40000);

UPDATE bookings SET base_rate_cents = daily_rate_cents WHERE base_rate_cents IS NULL;

-- Quem inserir um pedido sem informar a base (testes, rotinas antigas) fica com base = valor cobrado, sem adicional.
CREATE FUNCTION bookings_default_base() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.base_rate_cents IS NULL THEN NEW.base_rate_cents := NEW.daily_rate_cents; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_bookings_default_base BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION bookings_default_base();
ALTER TABLE bookings ALTER COLUMN base_rate_cents SET NOT NULL;
