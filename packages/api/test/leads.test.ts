import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db';
import { isLaunchCity, normalizeCity, normalizeCnpj, normalizePhone } from '../src/services/leads';
import { call, clock, makeApp, makeSql, seedWorld, type World } from './helpers';

let sql: Sql;
let app: ReturnType<typeof makeApp>;
let w: World;
let operator: string;

beforeAll(() => { sql = makeSql(); app = makeApp(sql); });
afterAll(async () => { await sql.end(); });
beforeEach(async () => {
  clock.now = new Date('2026-10-19T12:00:00Z');
  w = await seedWorld(sql);
  await sql`TRUNCATE leads`;
  operator = (await sql`INSERT INTO users (role, admin_level, full_name, phone, accepted_terms_version, accepted_terms_at) VALUES ('admin', 'operator', 'Operador', '+5527900000077', 'v1', now()) RETURNING id`)[0]!.id as string;
});

const base = {
  kind: 'empresa', name: 'Maria Souza', company: 'Condomínio Aurora', cnpj: '11.222.333/0001-81', phone: '(21) 99876-5432', email: 'maria@aurora.com.br',
  city: 'Rio de Janeiro', service: 'pintor', quantity: 3, when: 'Seg a sex, de 3 a 14/11', message: 'Pintar o hall e as escadas.', consent: true, source: 'proposta',
};
const send = (over: Record<string, unknown> = {}, ip = '203.0.113.9', a = app) => call(a, 'POST', '/v1/leads', null, { ...base, ...over }, { 'x-forwarded-for': ip });
const rows = () => sql`SELECT * FROM leads ORDER BY created_at, id`;

describe('normalização', () => {
  it('telefone brasileiro, com ou sem +55', () => {
    for (const ok of ['(21) 99876-5432', '21998765432', '+55 21 99876-5432', '5521998765432', '(21) 3456-7890', '2134567890']) expect(normalizePhone(ok), ok).toMatch(/^\+55\d{10,11}$/);
    expect(normalizePhone('(21) 99876-5432')).toBe('+5521998765432');
    expect(normalizePhone('(21) 3456-7890')).toBe('+552134567890');
    for (const bad of ['123', '', 'abc', '(00) 99999-9999', '(10) 99999-9999', '(21) 88876-5432', '999999999', '+1 415 555 0100']) expect(normalizePhone(bad), bad).toBeNull();
  });

  it('CNPJ com dígitos verificadores', () => {
    expect(normalizeCnpj('11.222.333/0001-81')).toBe('11222333000181');
    expect(normalizeCnpj('11222333000181')).toBe('11222333000181');
    for (const bad of ['11.222.333/0001-82', '11111111111111', '123', '', '00000000000000']) expect(normalizeCnpj(bad), bad).toBeNull();
  });

  it('cidade de lançamento: sem acento, caixa ou estado', () => {
    expect(normalizeCity('Rio de Janeiro - RJ')).toBe('rio de janeiro');
    for (const yes of ['Rio de Janeiro', 'rio de janeiro', 'RIO DE JANEIRO', 'Rio de Janeiro - RJ', 'Rio de Janeiro, RJ', ' Rio  de Janeiro ']) expect(isLaunchCity(yes), yes).toBe(true);
    for (const no of ['Niterói', 'São Paulo', 'Rio das Ostras', 'Rio', 'Vitória']) expect(isLaunchCity(no), no).toBe(false);
  });
});

describe('POST /v1/leads (público)', () => {
  it('recebe sem login, normaliza os dados e registra o consentimento; o IP não é guardado', async () => {
    const r = await send();
    expect(r).toMatchObject({ status: 201, json: { ok: true } });
    const [row] = await rows();
    expect(row).toMatchObject({
      kind: 'empresa', name: 'Maria Souza', company: 'Condomínio Aurora', cnpj: '11222333000181', phone: '+5521998765432', email: 'maria@aurora.com.br', city: 'Rio de Janeiro',
      in_launch_area: true, service_slug: 'pintor', quantity: 3, when_text: 'Seg a sex, de 3 a 14/11', message: 'Pintar o hall e as escadas.', source: 'proposta', status: 'new', consent_version: 'v1',
    });
    expect(row!.consent_at.toISOString()).toBe(clock.now.toISOString());
    expect(row!.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain('203.0.113.9');
  });

  it('cidade fora do Rio entra como lista de espera; pessoa e profissional também são aceitos', async () => {
    await send({ city: 'Niterói', phone: '(21) 98888-7777' });
    clock.now = new Date('2026-10-19T12:01:00Z');
    await send({ kind: 'pessoa', name: 'João Lima', company: undefined, cnpj: undefined, city: 'rio de janeiro - RJ', phone: '(21) 97777-6666' });
    clock.now = new Date('2026-10-19T12:02:00Z');
    await send({ kind: 'profissional', name: 'Carlos Dias', company: undefined, cnpj: undefined, quantity: undefined, phone: '(21) 96666-5555' });
    const r = await rows();
    expect(r.map((x) => [x.kind, x.in_launch_area])).toEqual([['empresa', false], ['pessoa', true], ['profissional', true]]);
  });

  it('campos opcionais em branco viram nulos', async () => {
    expect((await send({ company: '', cnpj: '', email: '', service: '', when: '', message: '', source: '', quantity: undefined })).status).toBe(201);
    expect((await rows())[0]).toMatchObject({ company: null, cnpj: null, email: null, service_slug: null, when_text: null, message: null, source: null, quantity: null });
  });

  it('recusa preenchimento inválido, com mensagem clara, sem gravar nada', async () => {
    const bad: [string, Record<string, unknown>][] = [
      ['sem consentimento', { consent: false }], ['consentimento ausente', { consent: undefined }], ['nome curto', { name: 'Jo' }], ['tipo inválido', { kind: 'outro' }],
      ['e-mail inválido', { email: 'sem-arroba' }], ['telefone inválido', { phone: '123' }], ['cnpj inválido', { cnpj: '11.222.333/0001-82' }], ['cidade vazia', { city: '' }],
      ['quantidade zero', { quantity: 0 }], ['quantidade demais', { quantity: 201 }], ['quantidade quebrada', { quantity: 2.5 }], ['mensagem longa', { message: 'x'.repeat(801) }],
    ];
    for (const [label, over] of bad) expect((await send(over)).status, label).toBe(400);
    const consent = (await send({ consent: false })).json.error;
    expect(consent.code).toBe('validation_failed');
    expect(consent.details.issues).toContainEqual({ path: 'consent', message: expect.stringContaining('concordar') });
    expect((await send({ phone: '(21) 88876-5432' })).json.error.message).toContain('Telefone inválido');
    expect((await send({ cnpj: '11.222.333/0001-82' })).json.error.message).toContain('CNPJ inválido');
    expect((await call(app, 'POST', '/v1/leads', null, {})).status).toBe(400);
    expect((await app.request('/v1/leads', { method: 'POST', body: 'não é json', headers: { 'content-type': 'application/json' } })).status).toBe(400);
    expect(await rows()).toHaveLength(0);
  });

  it('campo isca preenchido (robô): responde sucesso, mas não grava', async () => {
    expect((await send({ website: 'http://spam.example' })).status).toBe(201);
    expect(await rows()).toHaveLength(0);
    expect((await send({ website: '' })).status).toBe(201);
    expect(await rows()).toHaveLength(1);
  });

  it('o mesmo telefone e tipo em até 10 minutos conta uma vez; depois disso, ou com outro tipo, entra de novo', async () => {
    await send(); await send();
    expect(await rows()).toHaveLength(1);
    clock.now = new Date('2026-10-19T12:11:00Z');
    await send();
    expect(await rows()).toHaveLength(2);
    await send({ kind: 'pessoa' });
    expect(await rows()).toHaveLength(3);
  });

  it('limita 10 envios por hora por origem, sem afetar outras origens', async () => {
    for (let i = 0; i < 10; i++) expect((await send({ phone: `(21) 9${String(1000 + i).padStart(4, '0')}-0000` }, '198.51.100.7')).status, `envio ${i + 1}`).toBe(201);
    const blocked = await send({ phone: '(21) 99999-0000' }, '198.51.100.7');
    expect(blocked).toMatchObject({ status: 429, json: { error: { code: 'rate_limited' } } });
    expect((await send({ phone: '(21) 99999-0000' }, '198.51.100.8')).status).toBe(201);
    clock.now = new Date('2026-10-19T13:01:00Z');
    expect((await send({ phone: '(21) 99999-0001' }, '198.51.100.7')).status).toBe(201);
  });
});

describe('acesso de outros sites (CORS)', () => {
  const restricted = () => makeApp(sql, true, undefined, { corsOrigins: ['https://painel.test'] });

  it('serviços, regras e o formulário aceitam qualquer origem; o resto continua restrito ao painel', async () => {
    const a = restricted();
    const h = (path: string, init: RequestInit = {}) => a.request(path, { ...init, headers: { ...(init.headers as Record<string, string>) } });
    const cat = await h('/v1/categories', { headers: { origin: 'https://qualquer.site' } });
    expect(cat.status).toBe(200);
    expect(cat.headers.get('access-control-allow-origin')).toBe('*');
    expect((await h('/v1/policies', { headers: { origin: 'https://qualquer.site' } })).headers.get('access-control-allow-origin')).toBe('*');

    const pre = await h('/v1/leads', { method: 'OPTIONS', headers: { origin: 'https://qualquer.site', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('*');
    expect(pre.headers.get('access-control-allow-methods')).toContain('POST');
    expect(pre.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('content-type');
    const post = await h('/v1/leads', { method: 'POST', headers: { origin: 'https://qualquer.site', 'content-type': 'application/json' }, body: JSON.stringify(base) });
    expect(post.status).toBe(201);
    expect(post.headers.get('access-control-allow-origin')).toBe('*');

    expect((await h('/v1/me', { headers: { origin: 'https://qualquer.site' } })).headers.get('access-control-allow-origin')).toBeNull();
    expect((await h('/v1/me', { headers: { origin: 'https://painel.test' } })).headers.get('access-control-allow-origin')).toBe('https://painel.test');
    expect((await h('/v1/admin/leads', { headers: { origin: 'https://qualquer.site' } })).headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('gestão das propostas (painel)', () => {
  const seed = async () => {
    await send({ name: 'Maria Souza' });
    clock.now = new Date('2026-10-19T13:00:00Z');
    await send({ kind: 'pessoa', name: 'João Lima', company: undefined, cnpj: undefined, email: 'joao@exemplo.com', city: 'Niterói', phone: '(21) 97777-6666', service: 'diarista' });
    clock.now = new Date('2026-10-19T14:00:00Z');
    await send({ kind: 'profissional', name: 'Carlos Dias', company: undefined, cnpj: undefined, email: undefined, quantity: undefined, phone: '(21) 96666-5555', service: undefined });
  };
  const list = (qs = '', who: string | null = w.admin) => call(app, 'GET', `/v1/admin/leads${qs}`, who);

  it('só a equipe vê, do mais novo ao mais antigo, com a contagem por estado', async () => {
    await seed();
    expect((await list('', w.client)).status).toBe(403);
    expect((await list('', w.pro)).status).toBe(403);
    expect((await list('', null)).status).toBe(401);
    for (const who of [w.admin, operator]) {
      const r = (await list('', who)).json;
      expect(r.items.map((i: any) => i.name)).toEqual(['Carlos Dias', 'João Lima', 'Maria Souza']);
      expect(r.counts).toEqual({ new: 3, contacted: 0, won: 0, lost: 0, archived: 0 });
    }
    expect((await list()).json.items[2]).toMatchObject({ kind: 'empresa', company: 'Condomínio Aurora', cnpj: '11222333000181', phone: '+5521998765432', in_launch_area: true, status: 'new', service_slug: 'pintor', quantity: 3 });
    expect(Object.keys((await list()).json.items[0])).not.toContain('ip_hash');
  });

  it('filtra por tipo, estado e busca (nome, empresa, telefone, e-mail, cidade); o limite é validado', async () => {
    await seed();
    const names = async (qs: string) => (await list(qs)).json.items.map((i: any) => i.name);
    expect(await names('?kind=pessoa')).toEqual(['João Lima']);
    expect(await names('?q=aurora')).toEqual(['Maria Souza']);
    expect(await names('?q=96666')).toEqual(['Carlos Dias']);
    expect(await names('?q=niter')).toEqual(['João Lima']);
    expect(await names('?q=%25')).toEqual([]); // % é texto, não curinga
    expect(await names('?limit=2')).toHaveLength(2);
    for (const bad of ['?limit=0', '?limit=201', '?status=outro', '?kind=x']) expect((await list(bad)).status, bad).toBe(400);
  });

  it('muda o estado e a anotação; quem mudou o estado fica registrado e tudo vai para a auditoria', async () => {
    await seed();
    const id = (await list('?kind=empresa')).json.items[0].id as string;
    const patch = (b: unknown, who: string | null = w.admin, target = id) => call(app, 'PATCH', `/v1/admin/leads/${target}`, who, b);
    expect((await patch({ status: 'contacted', note: 'Ligar de manhã' }, operator)).json).toMatchObject({ id, status: 'contacted', note: 'Ligar de manhã' });
    const a = (await sql`SELECT status, note, status_by, status_at FROM leads WHERE id = ${id}`)[0]!;
    expect(a).toMatchObject({ status: 'contacted', note: 'Ligar de manhã', status_by: operator });
    expect(a.status_at.toISOString()).toBe(clock.now.toISOString());

    clock.now = new Date('2026-10-19T15:00:00Z');
    expect((await patch({ note: 'Reunião marcada para quinta' })).json).toMatchObject({ status: 'contacted', note: 'Reunião marcada para quinta' });
    const b = (await sql`SELECT status_by, status_at FROM leads WHERE id = ${id}`)[0]!;
    expect(b.status_by).toBe(operator); // só a anotação mudou: o último responsável pelo estado continua o mesmo
    expect(b.status_at.toISOString()).toBe('2026-10-19T14:00:00.000Z');
    expect((await patch({ note: null })).json.note).toBeNull();
    expect((await list()).json.counts).toMatchObject({ new: 2, contacted: 1 });
    expect((await list('?status=contacted')).json.items.map((i: any) => i.id)).toEqual([id]);

    const log = await sql`SELECT actor_id, before, after FROM audit_logs WHERE action = 'lead.updated' AND entity_id = ${id} ORDER BY created_at, id`;
    expect(log).toHaveLength(3);
    expect(log[0]).toMatchObject({ actor_id: operator, before: { status: 'new', note: null }, after: { status: 'contacted', note: 'Ligar de manhã' } });
  });

  it('recusa estado inválido, corpo vazio, id desconhecido e quem não é da equipe', async () => {
    await seed();
    const id = (await list()).json.items[0].id as string;
    const patch = (b: unknown, who: string | null = w.admin, target = id) => call(app, 'PATCH', `/v1/admin/leads/${target}`, who, b);
    expect((await patch({ status: 'sumiu' })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ note: 'x'.repeat(501) })).status).toBe(400);
    expect((await patch({ status: 'won' }, w.client)).status).toBe(403);
    expect((await patch({ status: 'won' }, null)).status).toBe(401);
    expect((await patch({ status: 'won' }, w.admin, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await patch({ status: 'won' }, w.admin, 'nao-e-uuid')).status).toBe(400);
    expect((await list()).json.counts.won).toBe(0);
  });
});
