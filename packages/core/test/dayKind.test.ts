import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, dayInfo, dayKindOf, easterSunday, nationalHolidays, quote, quoteForDay, rateAtMultiplier, rateForDay } from '../src';

const dow = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 domingo ... 6 sábado

describe('Páscoa e feriados nacionais', () => {
  it('calcula o domingo de Páscoa (datas conhecidas)', () => {
    const known: [number, string][] = [[2024, '2024-03-31'], [2025, '2025-04-20'], [2026, '2026-04-05'], [2027, '2027-03-28'], [2028, '2028-04-16'], [2000, '2000-04-23'], [2038, '2038-04-25']];
    for (const [y, d] of known) expect(easterSunday(y), String(y)).toBe(d);
    for (const [y] of known) expect(dow(easterSunday(y))).toBe(0);
  });

  it('lista 10 feriados por ano, em ordem, com a Sexta-feira Santa dois dias antes da Páscoa', () => {
    const h = nationalHolidays(2026);
    expect(h).toHaveLength(10);
    expect(h.map((x) => x.day)).toEqual([...h.map((x) => x.day)].sort());
    expect(h.find((x) => x.name === 'Sexta-feira Santa')!.day).toBe('2026-04-03');
    expect(nationalHolidays(2027).find((x) => x.name === 'Sexta-feira Santa')!.day).toBe('2027-03-26');
    expect(h.map((x) => x.day.slice(5))).toEqual(expect.arrayContaining(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']));
    expect(h.find((x) => x.day === '2026-11-20')!.name).toBe('Dia da Consciência Negra');
  });
});

describe('tipo do dia', () => {
  it('dia útil, sábado, domingo e feriado', () => {
    expect(dayKindOf('2026-10-21')).toBe('weekday'); // quarta
    expect(dayKindOf('2026-10-23')).toBe('weekday'); // sexta
    expect(dayKindOf('2026-10-24')).toBe('saturday');
    expect(dayKindOf('2026-10-25')).toBe('sunday_holiday'); // domingo
    expect(dayKindOf('2026-10-12')).toBe('sunday_holiday'); // segunda, Nossa Senhora Aparecida
    expect(dayInfo('2026-10-12')).toEqual({ kind: 'sunday_holiday', holiday: 'Nossa Senhora Aparecida' });
    expect(dayInfo('2026-04-03').holiday).toBe('Sexta-feira Santa');
    expect(dayInfo('2026-10-21')).toEqual({ kind: 'weekday' });
  });

  it('sábado que é feriado conta como feriado (vale o adicional maior)', () => {
    expect(dow('2027-05-01')).toBe(6); // Dia do Trabalho cai num sábado em 2027
    expect(dayInfo('2027-05-01')).toEqual({ kind: 'sunday_holiday', holiday: 'Dia do Trabalho' });
  });

  it('feriados cadastrados pela operação (Carnaval, estadual, municipal) entram na conta', () => {
    const extra = new Map([['2026-02-17', 'Carnaval'], ['2026-10-21', 'Feriado municipal']]);
    expect(dayKindOf('2026-02-17')).toBe('weekday'); // sem cadastro, é terça comum
    expect(dayInfo('2026-02-17', extra)).toEqual({ kind: 'sunday_holiday', holiday: 'Carnaval' });
    expect(dayKindOf('2026-10-21', extra)).toBe('sunday_holiday');
    expect(dayKindOf('2026-10-22', extra)).toBe('weekday');
  });

  it('recusa datas inválidas', () => {
    for (const bad of ['2026-02-30', '2026-13-01', '21/10/2026', '2026-1-1', '', 'abc']) expect(() => dayKindOf(bad), bad).toThrow(RangeError);
  });
});

describe('preço por tipo de dia', () => {
  it('dia útil não tem adicional; sábado e domingo/feriado seguem a configuração', () => {
    expect(rateForDay(20000, 'weekday', DEFAULT_CONFIG)).toEqual({ rateCents: 20000, baseRateCents: 20000, surchargeBps: 0, multiplierBps: 10000 });
    expect(rateForDay(20000, 'saturday', DEFAULT_CONFIG)).toEqual({ rateCents: 25000, baseRateCents: 20000, surchargeBps: 2500, multiplierBps: 12500 });
    expect(rateForDay(20000, 'sunday_holiday', DEFAULT_CONFIG)).toEqual({ rateCents: 30000, baseRateCents: 20000, surchargeBps: 5000, multiplierBps: 15000 });
  });

  it('adicional zerado desliga a cobrança extra; valores inválidos são recusados', () => {
    const off = { ...DEFAULT_CONFIG, saturdaySurchargeBps: 0, holidaySurchargeBps: 0 };
    expect(rateForDay(20000, 'saturday', off).rateCents).toBe(20000);
    expect(rateForDay(20000, 'sunday_holiday', off).rateCents).toBe(20000);
    expect(() => rateForDay(-1, 'weekday', DEFAULT_CONFIG)).toThrow(RangeError);
    expect(() => rateForDay(1.5, 'weekday', DEFAULT_CONFIG)).toThrow(RangeError);
  });

  it('taxa e comissão incidem sobre o valor já com adicional, e os totais fecham em centavos', () => {
    const q = quoteForDay(20000, 'saturday', DEFAULT_CONFIG); // diária 250,00
    expect(q).toMatchObject({ baseRateCents: 20000, dayKind: 'saturday', multiplierBps: 12500, dailyRateCents: 25000, clientFeeCents: 1250, totalCents: 26250, commissionCents: 3000, professionalNetCents: 22000 });
    const h = quoteForDay(15050, 'sunday_holiday', DEFAULT_CONFIG); // 15050 + 50% = 22575
    expect(h.dailyRateCents).toBe(22575);
    expect(Number.isInteger(h.totalCents)).toBe(true);
    expect(h.totalCents).toBe(h.dailyRateCents + h.clientFeeCents);
    expect(h.professionalNetCents).toBe(h.dailyRateCents - h.commissionCents);
  });

  it('em dia útil o resultado é idêntico ao orçamento de sempre', () => {
    const { baseRateCents, dayKind, multiplierBps, ...rest } = quoteForDay(20000, 'weekday', DEFAULT_CONFIG);
    expect(rest).toEqual(quote(20000));
    expect([baseRateCents, dayKind, multiplierBps]).toEqual([20000, 'weekday', 10000]);
  });

  it('aplica o multiplicador gravado no pedido sem depender da configuração atual', () => {
    expect(rateAtMultiplier(20000, 10000)).toBe(20000);
    expect(rateAtMultiplier(20000, 12500)).toBe(25000);
    expect(rateAtMultiplier(20000, 12500)).toBe(rateForDay(20000, 'saturday', DEFAULT_CONFIG).rateCents);
    expect(() => rateAtMultiplier(20000, 9000)).toThrow(RangeError);
    expect(() => rateAtMultiplier(20000, 12500.5)).toThrow(RangeError);
  });
});
