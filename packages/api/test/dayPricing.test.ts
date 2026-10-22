import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db';
import { DAY, call, clock, makeApp, makeSql, paidBooking, bookingBody, seedWorld, type World } from './helpers';

let sql: Sql;
let app: ReturnType<typeof makeApp>;
let live: ReturnType<typeof makeApp>; // com os parâmetros lidos do banco
let w: World;

// Datas de teste (o relógio fica em 19/10/2026, uma segunda): quarta 21 (útil), sábado 24, domingo 25, segunda 02/11 (Finados, feriado nacional).
const WED = '2026-10-21', SAT = '2026-10-24', SUN = '2026-10-25', FINADOS = '2026-11-02';

beforeAll(() => { sql = makeSql(); app = makeApp(sql); live = makeApp(sql, true, undefined, { dbConfig: true }); });
afterAll(async () => { await sql.end(); });
beforeEach(async () => {
  clock.now = new Date('2026-10-19T12:00:00Z');
  w = await seedWorld(sql);
  await sql`TRUNCATE config_settings`;
  await sql`TRUNCATE holidays`;
  await sql`DELETE FROM service_categories WHERE slug LIKE 'teste-%'`;
  for (const day of [WED, SAT, SUN, FINADOS]) {
    for (const p of [w.pro, w.pro2]) await sql`INSERT INTO availabilities (professional_id, day, start_time, end_time) VALUES (${p}, ${day}::date, '06:00', '20:00')`;
  }
});

const quote = (extra: Record<string, unknown> = {}, who: string | null = w.client, a = app) => call(a, 'POST', '/v1/bookings/quote', who, { professional_id: w.pro, category: 'pintor', ...extra });
const setParam = (key: string, value: number) => call(app, 'PUT', `/v1/admin/config/${key}`, w.admin, { value });

describe('orçamento por tipo de dia', () => {
  it('sem data, ou em dia útil, o valor é o de sempre', async () => {
    for (const extra of [{}, { date: DAY }, { date: WED }]) {
      expect((await quote(extra)).json).toEqual({ dailyRateCents: 20000, clientFeeCents: 1000, totalCents: 21000, commissionCents: 2400, professionalNetCents: 17600, currency: 'BRL', baseRateCents: 20000, dayKind: 'weekday', multiplierBps: 10000 });
    }
  });

  it('sábado tem 25% a mais; domingo e feriado, 50%; taxa e comissão incidem sobre o valor com adicional', async () => {
    expect((await quote({ date: SAT })).json).toMatchObject({ dailyRateCents: 25000, clientFeeCents: 1250, totalCents: 26250, commissionCents: 3000, professionalNetCents: 22000, baseRateCents: 20000, dayKind: 'saturday', multiplierBps: 12500 });
    expect((await quote({ date: SUN })).json).toMatchObject({ dailyRateCents: 30000, clientFeeCents: 1500, totalCents: 31500, commissionCents: 3600, professionalNetCents: 26400, dayKind: 'sunday_holiday', multiplierBps: 15000 });
    expect((await quote({ date: FINADOS })).json).toMatchObject({ dailyRateCents: 30000, dayKind: 'sunday_holiday', holiday: 'Finados' });
    expect((await quote({ date: SUN })).json.holiday).toBeUndefined(); // domingo comum não tem nome de feriado
  });

  it('o adicional segue o que a operação configurou, e 0 desliga', async () => {
    expect((await setParam('saturday_surcharge_bps', 4000)).status).toBe(200);
    expect((await setParam('holiday_surcharge_bps', 0)).status).toBe(200);
    expect((await quote({ date: SAT }, w.client, live)).json).toMatchObject({ dailyRateCents: 28000, multiplierBps: 14000 });
    expect((await quote({ date: SUN }, w.client, live)).json).toMatchObject({ dailyRateCents: 20000, dayKind: 'sunday_holiday', multiplierBps: 10000 });
    expect((await quote({ date: SAT }, w.client, app)).json.dailyRateCents).toBe(25000); // sem ler o banco, vale o padrão do código
  });

  it('feriado cadastrado vale para todo o Brasil ou só para o estado do endereço', async () => {
    const sp = (await sql`INSERT INTO addresses (client_id, street, number, district, city, state, location) VALUES (${w.client}, 'Av. Paulista', '1', 'Bela Vista', 'São Paulo', 'SP', ST_SetSRID(ST_MakePoint(-46.65, -23.56), 4326)::geography) RETURNING id`)[0]!.id as string;
    await call(app, 'POST', '/v1/admin/holidays', w.admin, { day: WED, name: 'Dia do Servidor local', uf: 'ES' });
    expect((await quote({ date: WED, address_id: w.address })).json).toMatchObject({ dayKind: 'sunday_holiday', holiday: 'Dia do Servidor local', dailyRateCents: 30000 });
    expect((await quote({ date: WED, address_id: sp })).json.dayKind).toBe('weekday'); // outro estado
    expect((await quote({ date: WED })).json.dayKind).toBe('weekday'); // sem endereço, só vale o que é de todo o Brasil

    await call(app, 'POST', '/v1/admin/holidays', w.admin, { day: '2026-10-22', name: 'Ponto facultativo' });
    expect((await quote({ date: '2026-10-22', address_id: sp })).json).toMatchObject({ dayKind: 'sunday_holiday', holiday: 'Ponto facultativo' });
    expect((await quote({ date: '2026-10-22' })).json.dayKind).toBe('sunday_holiday');
  });

  it('endereço de outro cliente é ignorado (só vale o feriado de todo o Brasil) e a data é validada', async () => {
    const other = (await sql`INSERT INTO addresses (client_id, street, number, district, city, state, location) VALUES (${w.otherClient}, 'Rua B', '2', 'Centro', 'Vitória', 'ES', ST_SetSRID(ST_MakePoint(-40.3, -20.3), 4326)::geography) RETURNING id`)[0]!.id as string;
    await call(app, 'POST', '/v1/admin/holidays', w.admin, { day: WED, name: 'Estadual', uf: 'ES' });
    expect((await quote({ date: WED, address_id: other })).json.dayKind).toBe('weekday');
    expect((await quote({ date: '2026-02-30' })).status).toBe(400); // formato certo, mas o dia não existe
    expect((await call(app, 'GET', `/v1/search/professionals?category=pintor&date=2026-02-30&address_id=${w.address}`, w.client)).status).toBe(400);
    expect((await quote({ date: '21/10/2026' })).status).toBe(400);
    expect((await quote({ date: WED, address_id: 'x' })).status).toBe(400);
  });
});

describe('pedido com adicional de dia', () => {
  it('grava a diária base, o tipo do dia e o multiplicador; a cobrança já vem com o adicional', async () => {
    const created = await call(app, 'POST', '/v1/bookings', w.client, bookingBody(w, { date: SAT }));
    expect(created.status).toBe(201);
    const row = (await sql`SELECT daily_rate_cents, client_fee_cents, commission_cents, base_rate_cents, day_kind, rate_multiplier_bps FROM bookings WHERE id = ${created.json.id}`)[0]!;
    expect(row).toMatchObject({ daily_rate_cents: 25000, client_fee_cents: 1250, commission_cents: 3000, base_rate_cents: 20000, day_kind: 'saturday', rate_multiplier_bps: 12500 });
    expect(created.json.amounts).toMatchObject({ daily_rate_cents: 25000, total_cents: 26250, professional_net_cents: 22000 });
    expect(created.json.pricing).toEqual({ base_rate_cents: 20000, day_kind: 'saturday', multiplier_bps: 12500 });
    expect(Number((await sql`SELECT amount_cents FROM payments WHERE booking_id = ${created.json.id}`)[0]!.amount_cents)).toBe(26250);
  });

  it('em dia útil nada muda: valores de sempre, com o tipo do dia registrado', async () => {
    const created = await call(app, 'POST', '/v1/bookings', w.client, bookingBody(w, { date: WED }));
    expect(created.json.amounts).toMatchObject({ daily_rate_cents: 20000, total_cents: 21000 });
    expect(created.json.pricing).toEqual({ base_rate_cents: 20000, day_kind: 'weekday', multiplier_bps: 10000 });
  });

  it('mudar o adicional depois não altera pedidos que já existem', async () => {
    const created = await call(app, 'POST', '/v1/bookings', w.client, bookingBody(w, { date: SAT }));
    await setParam('saturday_surcharge_bps', 0);
    const again = await call(live, 'GET', `/v1/bookings/${created.json.id}`, w.client);
    expect(again.json.amounts).toMatchObject({ daily_rate_cents: 25000, total_cents: 26250 });
    const next = await call(live, 'POST', '/v1/bookings', w.client, bookingBody(w, { date: SAT, start_time: '10:00', duration_minutes: 60, professional_id: w.pro2 }));
    expect(next.json.amounts.daily_rate_cents).toBe(20000); // pedido novo já usa o parâmetro atual
  });

  it('feriado nacional e feriado cadastrado entram na criação do pedido', async () => {
    const f = await call(app, 'POST', '/v1/bookings', w.client, bookingBody(w, { date: FINADOS }));
    expect(f.json.pricing).toEqual({ base_rate_cents: 20000, day_kind: 'sunday_holiday', multiplier_bps: 15000 });
    await call(app, 'POST', '/v1/admin/holidays', w.admin, { day: WED, name: 'Municipal', uf: 'ES' });
    const m = await call(app, 'POST', '/v1/bookings', w.client, bookingBody(w, { date: WED }));
    expect(m.json.pricing.day_kind).toBe('sunday_holiday');
    expect(m.json.amounts.daily_rate_cents).toBe(30000);
  });

  it('o profissional vê quanto vai receber, já com o adicional (diária menos a comissão)', async () => {
    const a = await paidBooking(app, w, { date: SUN });
    const view = await call(app, 'GET', `/v1/bookings/${a.id}`, w.pro);
    expect(view.json.amounts).toMatchObject({ daily_rate_cents: 30000, commission_cents: 3600, professional_net_cents: 26400 });
  });
});

describe('busca com preço do dia', () => {
  const search = (date: string, q = '') => call(app, 'GET', `/v1/search/professionals?category=pintor&date=${date}&address_id=${w.address}${q}`, w.client);

  it('mostra o valor cobrado naquele dia e a diária base do profissional', async () => {
    const wed = (await search(WED)).json.items[0];
    expect(wed).toMatchObject({ daily_rate_cents: 20000, base_rate_cents: 20000, day_kind: 'weekday', multiplier_bps: 10000 });
    const sat = (await search(SAT)).json.items[0];
    expect(sat).toMatchObject({ daily_rate_cents: 25000, base_rate_cents: 20000, day_kind: 'saturday', multiplier_bps: 12500 });
    expect((await search(SUN)).json.items[0]).toMatchObject({ daily_rate_cents: 30000, day_kind: 'sunday_holiday', multiplier_bps: 15000 });
    expect((await search(FINADOS)).json.items[0]).toMatchObject({ daily_rate_cents: 30000, day_kind: 'sunday_holiday' });
  });

  it('o adicional é o mesmo para todos e não muda a ordem dos profissionais', async () => {
    await sql`UPDATE service_offers SET daily_rate_cents = 24000 WHERE professional_id = ${w.pro2}`;
    const wed = (await search(WED)).json.items;
    const sat = (await search(SAT)).json.items;
    expect(sat.map((i: any) => i.professional_id)).toEqual(wed.map((i: any) => i.professional_id));
    expect(sat.map((i: any) => i.daily_rate_cents).sort()).toEqual([25000, 30000]);
  });

  it('o feriado do estado do endereço entra na busca', async () => {
    await call(app, 'POST', '/v1/admin/holidays', w.admin, { day: WED, name: 'Estadual', uf: 'ES' });
    expect((await search(WED)).json.items[0]).toMatchObject({ daily_rate_cents: 30000, day_kind: 'sunday_holiday' });
  });
});

describe('reenvio de pedido em dia com adicional', () => {
  it('passa ao próximo profissional quando o valor cobrado no dia é igual ou menor', async () => {
    const a = await paidBooking(app, w, { date: SAT });
    const d = await call(app, 'POST', `/v1/bookings/${a.id}/decline`, w.pro);
    expect(d.json).toMatchObject({ status: 'declined', resent: true });
    expect((await sql`SELECT status, professional_id, daily_rate_cents, base_rate_cents, day_kind FROM bookings WHERE id = ${a.id}`)[0]).toMatchObject({ status: 'requested', professional_id: w.pro2, daily_rate_cents: 25000, base_rate_cents: 20000, day_kind: 'saturday' });
  });

  it('não reenvia a quem cobraria mais naquele dia, e o cliente é estornado', async () => {
    await sql`UPDATE service_offers SET daily_rate_cents = 21000 WHERE professional_id = ${w.pro2}`; // 26.250 no sábado, acima dos 25.000 já pagos
    const a = await paidBooking(app, w, { date: SAT });
    expect((await call(app, 'POST', `/v1/bookings/${a.id}/decline`, w.pro)).json.status).toBe('declined');
    expect((await sql`SELECT status, professional_id FROM bookings WHERE id = ${a.id}`)[0]).toMatchObject({ status: 'declined', professional_id: w.pro });
    expect(Number((await sql`SELECT amount_cents FROM refunds`)[0]!.amount_cents)).toBe(26250);
  });

  it('o multiplicador do pedido vale mesmo que a configuração mude entre a compra e a recusa', async () => {
    const a = await paidBooking(app, w, { date: SAT });
    await setParam('saturday_surcharge_bps', 0); // agora o sábado custaria 20.000, mas o pedido foi fechado a 25.000
    await sql`UPDATE service_offers SET daily_rate_cents = 24000 WHERE professional_id = ${w.pro2}`; // com o multiplicador do pedido (×1,25) = 30.000 > 25.000
    expect((await call(live, 'POST', `/v1/bookings/${a.id}/decline`, w.pro)).json.status).toBe('declined');
    expect((await sql`SELECT professional_id FROM bookings WHERE id = ${a.id}`)[0]!.professional_id).toBe(w.pro);
  });
});
