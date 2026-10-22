import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db';
import { call, clock, makeApp, makeSql, seedWorld, type World } from './helpers';

let sql: Sql;
let app: ReturnType<typeof makeApp>;
let live: ReturnType<typeof makeApp>;
let w: World;
let operator: string;

beforeAll(() => { sql = makeSql(); app = makeApp(sql); live = makeApp(sql, true, undefined, { dbConfig: true }); });
afterAll(async () => { await sql.end(); });
beforeEach(async () => {
  clock.now = new Date('2026-10-19T12:00:00Z');
  w = await seedWorld(sql);
  await sql`TRUNCATE config_settings`;
  await sql`TRUNCATE holidays`;
  await sql`DELETE FROM service_categories WHERE slug LIKE 'teste-%'`;
  await sql`UPDATE service_categories SET description = NULL, hours_per_day = 8, includes = '[]'::jsonb, client_provides = '[]'::jsonb WHERE slug = 'pintor'`;
  operator = (await sql`INSERT INTO users (role, admin_level, full_name, phone, accepted_terms_version, accepted_terms_at) VALUES ('admin', 'operator', 'Operador', '+5527900000077', 'v1', now()) RETURNING id`)[0]!.id as string;
});

describe('regras e garantias publicadas', () => {
  it('é pública (sem login) e traz os textos das regras e os adicionais de fim de semana', async () => {
    const r = await call(app, 'GET', '/v1/policies', null);
    expect(r.status).toBe(200);
    expect(r.json.items.map((i: any) => i.id)).toEqual(['cancel_free', 'cancel_late', 'no_show_pro', 'resend', 'proof', 'client_no_show', 'day_pricing']);
    expect(r.json.items[0]).toEqual({ id: 'cancel_free', title: 'Cancelamento sem custo', text: 'Cancele até 24 horas antes do início do serviço sem nenhum custo.' });
    expect(r.json.dayPricing).toEqual({ saturdayPct: 25, holidayPct: 50 });
    expect(r.json.paymentsEnabled).toBe(false);
  });

  it('acompanha os parâmetros da operação: mudou no painel, mudou no texto', async () => {
    await call(app, 'PUT', '/v1/admin/config/accept_deadline_minutes', w.admin, { value: 30 });
    await call(app, 'PUT', '/v1/admin/config/saturday_surcharge_bps', w.admin, { value: 0 });
    const r = await call(live, 'GET', '/v1/policies', null);
    expect(r.json.items.find((i: any) => i.id === 'resend').text).toContain('O profissional tem 30 minutos para responder');
    expect(r.json.items.find((i: any) => i.id === 'day_pricing').text).toContain('aos domingos e feriados, 50%');
    expect(r.json.items.find((i: any) => i.id === 'day_pricing').text).not.toContain('sábados');
    expect(r.json.dayPricing).toEqual({ saturdayPct: 0, holidayPct: 50 });
  });

  it('só fala em pagamento protegido quando o pagamento online está ativo', async () => {
    const on = await call(makeApp(sql, true, undefined, { paymentsEnabled: true }), 'GET', '/v1/policies', null);
    expect(on.json.paymentsEnabled).toBe(true);
    expect(on.json.items.map((i: any) => i.id)).toContain('payment_protection');
    expect((await call(app, 'GET', '/v1/policies', null)).json.items.map((i: any) => i.id)).not.toContain('payment_protection');
  });
});

describe('o que está incluso em cada serviço', () => {
  const body = {
    description: 'Pintura de paredes e tetos.', hours_per_day: 8,
    includes: ['Mão de obra do profissional', 'Check-in por GPS e fotos do resultado'], client_provides: ['Tinta e materiais', 'Andaimes'],
  };
  const pintor = async () => (await call(app, 'GET', '/v1/categories', null)).json.items.find((c: any) => c.slug === 'pintor');

  it('sem preenchimento, a lista pública traz os campos vazios (jornada padrão de 8 horas)', async () => {
    expect(await pintor()).toMatchObject({ description: null, hours_per_day: 8, includes: [], client_provides: [] });
  });

  it('a operação edita e o texto aparece na lista pública e na do painel; edição parcial não apaga o resto', async () => {
    expect((await call(app, 'PUT', '/v1/admin/categories/pintor', w.admin, body)).status).toBe(200);
    expect(await pintor()).toMatchObject({ description: 'Pintura de paredes e tetos.', hours_per_day: 8, includes: body.includes, client_provides: body.client_provides });
    expect((await call(app, 'GET', '/v1/admin/categories', w.admin)).json.items.find((c: any) => c.slug === 'pintor')).toMatchObject({ description: 'Pintura de paredes e tetos.', includes: body.includes });

    await call(app, 'PUT', '/v1/admin/categories/pintor', w.admin, { hours_per_day: 6 });
    expect(await pintor()).toMatchObject({ description: 'Pintura de paredes e tetos.', hours_per_day: 6, includes: body.includes, client_provides: body.client_provides });
    await call(app, 'PUT', '/v1/admin/categories/pintor', w.admin, { description: null, client_provides: [] });
    expect(await pintor()).toMatchObject({ description: null, hours_per_day: 6, includes: body.includes, client_provides: [] });
  });

  it('um novo serviço já nasce com os textos; sem eles, com padrões', async () => {
    const base = { slug: 'teste-jardim', name: 'Jardineiro', min_daily_rate_cents: 12000, max_daily_rate_cents: 28000, min_photos_checkout: 2 };
    expect((await call(app, 'POST', '/v1/admin/categories', w.admin, { ...base, ...body, hours_per_day: 6 })).status).toBe(201);
    expect((await call(app, 'POST', '/v1/admin/categories', w.admin, { ...base, slug: 'teste-vazio', name: 'Outro' })).status).toBe(201);
    const items = (await call(app, 'GET', '/v1/categories', null)).json.items;
    expect(items.find((c: any) => c.slug === 'teste-jardim')).toMatchObject({ description: body.description, hours_per_day: 6, includes: body.includes });
    expect(items.find((c: any) => c.slug === 'teste-vazio')).toMatchObject({ description: null, hours_per_day: 8, includes: [], client_provides: [] });
  });

  it('recusa textos fora dos limites', async () => {
    const put = (b: unknown) => call(app, 'PUT', '/v1/admin/categories/pintor', w.admin, b);
    expect((await put({ hours_per_day: 0 })).status).toBe(400);
    expect((await put({ hours_per_day: 13 })).status).toBe(400);
    expect((await put({ hours_per_day: 7.5 })).status).toBe(400);
    expect((await put({ description: 'x'.repeat(401) })).status).toBe(400);
    expect((await put({ includes: Array.from({ length: 13 }, (_, i) => `Item ${i}`) })).status).toBe(400);
    expect((await put({ includes: ['x'.repeat(121)] })).status).toBe(400);
    expect((await put({ includes: ['   '] })).status).toBe(400);
    expect((await put({ includes: 'texto solto' })).status).toBe(400);
    expect((await put({ client_provides: [42] })).status).toBe(400);
    expect(await pintor()).toMatchObject({ includes: [] }); // nada foi gravado
  });

  it('a mudança fica na auditoria, com o antes e o depois', async () => {
    await call(app, 'PUT', '/v1/admin/categories/pintor', w.admin, body);
    const log = (await sql`SELECT before, after FROM audit_logs WHERE action = 'category.updated' ORDER BY created_at DESC, id LIMIT 1`)[0]!;
    expect(log.before).toMatchObject({ description: null, hours_per_day: 8, includes: [], client_provides: [] });
    expect(log.after).toMatchObject({ description: body.description, hours_per_day: 8, includes: body.includes, client_provides: body.client_provides });
  });
});

describe('feriados cadastrados', () => {
  const post = (b: unknown, who = w.admin) => call(app, 'POST', '/v1/admin/holidays', who, b);
  const list = async (qs = '?year=2026', who = w.admin) => (await call(app, 'GET', `/v1/admin/holidays${qs}`, who)).json;

  it('lista os 10 feriados nacionais do ano, em ordem, mesmo sem nada cadastrado (o ano padrão é o atual)', async () => {
    const r = await list('');
    expect(r.year).toBe(2026);
    expect(r.items).toHaveLength(10);
    expect(r.items.every((i: any) => i.source === 'national' && i.id === null && i.uf === null)).toBe(true);
    expect(r.items.map((i: any) => i.day)).toEqual([...r.items.map((i: any) => i.day)].sort());
    expect(r.items.find((i: any) => i.name === 'Sexta-feira Santa').day).toBe('2026-04-03');
    expect((await list('?year=2027')).items.find((i: any) => i.name === 'Sexta-feira Santa').day).toBe('2027-03-26');
  });

  it('o dono cadastra, a lista mistura nacionais e cadastrados por data, e o operador só consulta', async () => {
    const a = await post({ day: '2026-02-17', name: 'Carnaval' });
    expect(a.status).toBe(201);
    expect(a.json).toMatchObject({ day: '2026-02-17', name: 'Carnaval', uf: null });
    const b = await post({ day: '2026-10-28', name: 'Dia do Servidor Público', uf: 'es' }); // minúsculas viram maiúsculas
    expect(b.json.uf).toBe('ES');
    const items = (await list()).items;
    expect(items).toHaveLength(12);
    expect(items.find((i: any) => i.name === 'Carnaval')).toMatchObject({ id: a.json.id, source: 'custom', uf: null });
    expect(items.find((i: any) => i.name === 'Dia do Servidor Público')).toMatchObject({ source: 'custom', uf: 'ES', day: '2026-10-28' });
    expect(items.map((i: any) => i.day)).toEqual([...items.map((i: any) => i.day)].sort());
    expect((await list('?year=2026', operator)).items).toHaveLength(12);
    expect((await post({ day: '2026-03-01', name: 'Teste' }, operator)).status).toBe(403);
    expect((await call(app, 'DELETE', `/v1/admin/holidays/${a.json.id}`, operator)).status).toBe(403);
  });

  it('não duplica a mesma data e estado, aceita o mesmo dia em estados diferentes e recusa dia que já é feriado nacional', async () => {
    expect((await post({ day: '2026-03-10', name: 'Municipal', uf: 'ES' })).status).toBe(201);
    expect((await post({ day: '2026-03-10', name: 'Outro nome', uf: 'ES' })).json.error.code).toBe('holiday_exists');
    expect((await post({ day: '2026-03-10', name: 'Municipal', uf: 'RJ' })).status).toBe(201);
    expect((await post({ day: '2026-03-10', name: 'Em todo o Brasil' })).status).toBe(201);
    expect((await post({ day: '2026-03-10', name: 'Em todo o Brasil de novo' })).json.error.code).toBe('holiday_exists');
    expect((await post({ day: '2026-11-02', name: 'Finados de novo' })).json.error.code).toBe('already_national');
    expect((await post({ day: '2026-11-02', name: 'Finados no ES', uf: 'ES' })).json.error.code).toBe('already_national');
  });

  it('valida data, estado e nome', async () => {
    expect((await post({ day: '2026-02-30', name: 'Impossível' })).status).toBe(422);
    expect((await post({ day: '2026-03-10', name: 'Estado errado', uf: 'XX' })).status).toBe(422);
    expect((await post({ day: '10/03/2026', name: 'Formato' })).status).toBe(400);
    expect((await post({ day: '2026-03-10', name: 'x' })).status).toBe(400);
    expect((await post({ day: '2026-03-10', name: 'Estado curto', uf: 'E' })).status).toBe(400);
    expect((await call(app, 'GET', '/v1/admin/holidays?year=2023', w.admin)).status).toBe(400);
    expect((await call(app, 'GET', '/v1/admin/holidays?year=abc', w.admin)).status).toBe(400);
  });

  it('remove, 404 para o que não existe, e o preço volta ao normal', async () => {
    const made = await post({ day: '2026-10-21', name: 'Ponto facultativo' });
    const q = async () => (await call(app, 'POST', '/v1/bookings/quote', w.client, { professional_id: w.pro, category: 'pintor', date: '2026-10-21' })).json.dayKind;
    expect(await q()).toBe('sunday_holiday');
    expect((await call(app, 'DELETE', `/v1/admin/holidays/${made.json.id}`, w.admin)).status).toBe(204);
    expect(await q()).toBe('weekday');
    expect((await call(app, 'DELETE', `/v1/admin/holidays/${made.json.id}`, w.admin)).status).toBe(404);
    expect((await call(app, 'DELETE', '/v1/admin/holidays/nao-e-uuid', w.admin)).status).toBe(400);
  });

  it('cadastro e remoção ficam na auditoria', async () => {
    const made = await post({ day: '2026-10-21', name: 'Municipal', uf: 'ES' });
    await call(app, 'DELETE', `/v1/admin/holidays/${made.json.id}`, w.admin);
    const logs = await sql`SELECT action, before, after, actor_id FROM audit_logs WHERE entity_id = ${made.json.id} ORDER BY created_at, id`;
    expect(logs.map((l) => l.action)).toEqual(['holiday.created', 'holiday.deleted']);
    expect(logs[0]).toMatchObject({ actor_id: w.admin, before: null, after: { day: '2026-10-21', name: 'Municipal', uf: 'ES' } });
    expect(logs[1]).toMatchObject({ before: { day: '2026-10-21', name: 'Municipal', uf: 'ES' }, after: null });
  });
});
