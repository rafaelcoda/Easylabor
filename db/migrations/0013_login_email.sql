-- Login por e-mail (código de 6 dígitos) além do telefone.
-- Telefone passa a ser opcional; a conta precisa ter telefone OU e-mail.
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_phone_or_email CHECK (phone IS NOT NULL OR email IS NOT NULL);
CREATE UNIQUE INDEX users_email_lower ON users (lower(email)) WHERE email IS NOT NULL;

-- Convite da equipe também por e-mail.
ALTER TABLE admin_invites ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE admin_invites ADD COLUMN email text;
ALTER TABLE admin_invites ADD CONSTRAINT admin_invites_phone_or_email CHECK (phone IS NOT NULL OR email IS NOT NULL);
CREATE UNIQUE INDEX admin_invites_open_email ON admin_invites (lower(email)) WHERE email IS NOT NULL AND accepted_at IS NULL AND revoked_at IS NULL;
