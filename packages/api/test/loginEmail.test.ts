import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authenticatorFrom } from '../src/auth';
import type { Sql } from '../src/db';
import { asIdentity, call, clock, makeApp, makeSql, seedAdminOnly } from './helpers';

let sql: Sql;
let app: ReturnType<typeof makeApp>;
let owner: string;

beforeAll(() => {
  sql = makeSql();
  app = makeApp(sql);
});
afterAll(async () => {
  await sql.end();
});
beforeEach(async () => {
  clock.now = new Date('2026-10-19T12:00:00Z');
  owner = await seedAdminOnly(sql);
  await sql`TRUNCATE admin_invites`;
});

const AUTH = '88888888-aaaa-4aaa-8aaa-888888888888';
const terms = { accepted_terms_version: 'v1' };
const registerByEmail = (over: Record<string, unknown> = {}, email: string | null = 'maria@empresa.com.br', id = AUTH) =>
  call(app, 'POST', '/v1/me/register', null, { role: 'client', full_name: 'Maria Souza', ...terms, ...over }, asIdentity(id, null, email));

describe('cadastro de cliente com login por e-mail', () => {
  it('/v1/me devolve o e-mail confirmado para quem ainda não tem cadastro', async () => {
    const r = await call(app, 'GET', '/v1/me', null, undefined, asIdentity(AUTH, null, 'maria@empresa.com.br'));
    expect(r.json).toMatchObject({ registered: false, email: 'maria@empresa.com.br', phone: null, next_step: 'register' });
  });

  it('cria a conta sem telefone, com e-mail verificado (o e-mail do login vale mais que o digitado)', async () => {
    const r = await registerByEmail({ email: 'outro@x.com' });
    expect(r.status).toBe(201);
    const u = (await sql`SELECT phone, email, email_verified_at, phone_verified_at FROM users WHERE id = ${AUTH}`)[0]!;
    expect(u.phone).toBeNull();
    expect(u.email).toBe('maria@empresa.com.br');
    expect(u.email_verified_at).not.toBeNull();
    expect(u.phone_verified_at).toBeNull();
  });

  it('sem telefone nem e-mail verificado, recusa', async () => {
    const r = await registerByEmail({}, null);
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe('phone_missing');
  });

  it('e-mail já usado em outra conta (sem diferenciar maiúsculas) é recusado', async () => {
    expect((await registerByEmail()).status).toBe(201);
    const r = await registerByEmail({}, 'MARIA@empresa.com.br', '99999999-aaaa-4aaa-8aaa-999999999999');
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('email_in_use');
  });

  it('profissional continua precisando de celular verificado', async () => {
    const r = await registerByEmail({ role: 'professional' });
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe('phone_required');
  });

  it('empresa pede CNPJ também por e-mail', async () => {
    const r = await registerByEmail({ client_kind: 'company' });
    expect(r.status).toBe(422);
    expect((await registerByEmail({ client_kind: 'company', cnpj: '12345678000190' })).status).toBe(201);
  });
});

describe('reconhecer a conta pelo e-mail confirmado', () => {
  const auth = (email: string | null, id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') =>
    authenticatorFrom(async () => ({ id, phone: null, email }), sql);
  const req = new Request('http://x/v1/me');

  it('e-mail confirmado de uma conta existente devolve a conta (mesmo com outro id no Supabase Auth)', async () => {
    await sql`UPDATE users SET email = 'dono@easylabor.com.br', email_verified_at = now() WHERE id = ${owner}`;
    const u = await auth('dono@easylabor.com.br')(req);
    expect(u).toMatchObject({ id: owner, role: 'admin', adminLevel: 'owner' });
  });

  it('e-mail que consta na conta mas nunca foi confirmado NÃO dá acesso', async () => {
    await sql`UPDATE users SET email = 'dono@easylabor.com.br', email_verified_at = NULL WHERE id = ${owner}`;
    expect(await auth('dono@easylabor.com.br')(req)).toBeNull();
  });

  it('login sem e-mail e sem conta não acha nada; conta suspensa não entra', async () => {
    expect(await auth(null)(req)).toBeNull();
    await sql`UPDATE users SET email = 'dono@easylabor.com.br', email_verified_at = now(), status = 'suspended' WHERE id = ${owner}`;
    expect(await auth('dono@easylabor.com.br')(req)).toBeNull();
  });
});

describe('convite da equipe por e-mail', () => {
  const invite = (body: Record<string, unknown>) => call(app, 'POST', '/v1/admin/team/invites', owner, body);
  const accept = (email: string | null, id = AUTH) => call(app, 'POST', '/v1/admin/accept-invite', null, undefined, asIdentity(id, null, email));

  it('convida por e-mail e a pessoa entra com o código enviado a esse e-mail', async () => {
    const i = await invite({ full_name: 'Paulo Operador', email: 'Paulo@Easylabor.com.br', level: 'operator' });
    expect(i.status).toBe(201);
    expect(i.json).toMatchObject({ email: 'paulo@easylabor.com.br', phone: null });
    const a = await accept('paulo@easylabor.com.br');
    expect(a.status).toBe(201);
    const u = (await sql`SELECT role, admin_level, phone, email, email_verified_at FROM users WHERE id = ${AUTH}`)[0]!;
    expect(u).toMatchObject({ role: 'admin', admin_level: 'operator', phone: null, email: 'paulo@easylabor.com.br' });
    expect(u.email_verified_at).not.toBeNull();
  });

  it('outro e-mail não aceita o convite', async () => {
    await invite({ full_name: 'Paulo Operador', email: 'paulo@easylabor.com.br' });
    expect((await accept('intruso@x.com')).status).toBe(404);
  });

  it('exige telefone OU e-mail, nunca os dois nem nenhum', async () => {
    expect((await invite({ full_name: 'Paulo Operador' })).status).toBe(400);
    expect((await invite({ full_name: 'Paulo Operador', email: 'p@x.com', phone: '27998881122' })).status).toBe(400);
    expect((await invite({ full_name: 'Paulo Operador', email: 'nao-e-email' })).status).toBe(400);
  });

  it('e-mail de conta existente e convite repetido são recusados; aparece na listagem da equipe', async () => {
    await sql`UPDATE users SET email = 'dono@easylabor.com.br' WHERE id = ${owner}`;
    expect((await invite({ full_name: 'Dono Dois', email: 'DONO@easylabor.com.br' })).json.error.code).toBe('email_in_use');
    expect((await invite({ full_name: 'Paulo Operador', email: 'paulo@easylabor.com.br' })).status).toBe(201);
    expect((await invite({ full_name: 'Paulo Operador', email: 'paulo@easylabor.com.br' })).json.error.code).toBe('invite_exists');
    const t = (await call(app, 'GET', '/v1/admin/team', owner)).json;
    expect(t.invites[0]).toMatchObject({ email: 'paulo@easylabor.com.br', phone: null });
    expect(t.members[0]).toMatchObject({ email: 'dono@easylabor.com.br' });
  });
});
