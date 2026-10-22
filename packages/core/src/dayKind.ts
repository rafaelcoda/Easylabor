import type { Config } from './config';
import { applyBps, assertCents, type Cents } from './money';

/**
 * Tipo do dia de serviço, que define o adicional sobre a diária (como no mercado: dia útil, sábado, domingo e feriado).
 *  - weekday: segunda a sexta (sem feriado);
 *  - saturday: sábado (sem feriado);
 *  - sunday_holiday: domingo ou feriado (inclusive sábado que é feriado).
 */
export type DayKind = 'weekday' | 'saturday' | 'sunday_holiday';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDay(day: string): { y: number; m: number; d: number } {
  const t = DAY.exec(day);
  if (!t) throw new RangeError(`Data inválida: "${day}" (use AAAA-MM-DD)`);
  const [y, m, d] = [Number(t[1]), Number(t[2]), Number(t[3])];
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw new RangeError(`Data inválida: "${day}"`);
  return { y, m, d };
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easterSunday(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), dayOfMonth = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, dayOfMonth);
}

const addDays = (day: string, n: number) => {
  const { y, m, d } = parseDay(day);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const FIXED: [string, string][] = [
  ['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência do Brasil'],
  ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Dia da Consciência Negra'], ['12-25', 'Natal'],
];

/**
 * Feriados nacionais do ano: os fixos e a Sexta-feira Santa. Carnaval e Corpus Christi são pontos facultativos (não feriados
 * nacionais) e feriados estaduais e municipais variam por local: esses a operação cadastra à parte.
 */
export function nationalHolidays(year: number): { day: string; name: string }[] {
  return [...FIXED.map(([md, name]) => ({ day: `${year}-${md}`, name })), { day: addDays(easterSunday(year), -2), name: 'Sexta-feira Santa' }]
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Feriados cadastrados pela operação (estaduais, municipais e pontos facultativos): data AAAA-MM-DD para o nome. */
export type ExtraHolidays = ReadonlyMap<string, string>;

export interface DayInfo {
  kind: DayKind;
  /** Nome do feriado, quando for um. */
  holiday?: string;
}

/** Classifica um dia (AAAA-MM-DD, no horário local do serviço). */
export function dayInfo(day: string, extra: ExtraHolidays = new Map()): DayInfo {
  const { y, m, d } = parseDay(day);
  const holiday = extra.get(day) ?? nationalHolidays(y).find((h) => h.day === day)?.name;
  if (holiday) return { kind: 'sunday_holiday', holiday };
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  if (dow === 0) return { kind: 'sunday_holiday' };
  if (dow === 6) return { kind: 'saturday' };
  return { kind: 'weekday' };
}

export const dayKindOf = (day: string, extra: ExtraHolidays = new Map()): DayKind => dayInfo(day, extra).kind;

export const DAY_KIND_LABEL: Record<DayKind, string> = { weekday: 'Dia útil', saturday: 'Sábado', sunday_holiday: 'Domingo ou feriado' };

export interface DayRate {
  /** Diária cobrada naquele dia (base + adicional). */
  rateCents: Cents;
  /** A diária cadastrada pelo profissional (dia útil). */
  baseRateCents: Cents;
  /** Adicional aplicado, em pontos-base (2500 = +25%). */
  surchargeBps: number;
  /** Multiplicador resultante (12500 = ×1,25). */
  multiplierBps: number;
}

/** Aplica o adicional do tipo do dia à diária base. */
export function rateForDay(baseRateCents: Cents, kind: DayKind, cfg: Pick<Config, 'saturdaySurchargeBps' | 'holidaySurchargeBps'>): DayRate {
  assertCents(baseRateCents, 'diária');
  const surchargeBps = kind === 'saturday' ? cfg.saturdaySurchargeBps : kind === 'sunday_holiday' ? cfg.holidaySurchargeBps : 0;
  return { rateCents: baseRateCents + applyBps(baseRateCents, surchargeBps), baseRateCents, surchargeBps, multiplierBps: 10_000 + surchargeBps };
}

/** Aplica um multiplicador já conhecido (por exemplo, o gravado no pedido) à diária base, sem reler a configuração. */
export function rateAtMultiplier(baseRateCents: Cents, multiplierBps: number): Cents {
  assertCents(baseRateCents, 'diária');
  if (!Number.isInteger(multiplierBps) || multiplierBps < 10_000) throw new RangeError(`multiplicador inválido: ${multiplierBps}`);
  return baseRateCents + applyBps(baseRateCents, multiplierBps - 10_000);
}
