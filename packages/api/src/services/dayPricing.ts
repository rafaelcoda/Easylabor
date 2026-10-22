import { dayInfo, type DayInfo } from '@diaria/core';
import type { Sql } from '../db';
import { ApiError } from '../errors';

/**
 * Feriados cadastrados pela operação que valem para aquele dia e estado: os de todo o Brasil (uf nula) e os do estado informado.
 * Os feriados nacionais não vêm daqui: são calculados no núcleo.
 */
export async function extraHolidaysFor(sql: Sql, day: string, uf: string | null): Promise<Map<string, string>> {
  const r = await sql`
    SELECT name FROM holidays WHERE day = ${day}::date AND (uf IS NULL OR uf = ${uf}) ORDER BY uf NULLS LAST LIMIT 1`;
  return r[0] ? new Map([[day, r[0].name as string]]) : new Map();
}

/** Tipo do dia (dia útil, sábado, domingo ou feriado) para um serviço naquela data e estado. */
export async function dayInfoFor(sql: Sql, day: string, uf: string | null): Promise<DayInfo> {
  try {
    dayInfo(day); // valida o calendário antes de consultar o banco (30/02 não existe)
  } catch {
    throw new ApiError(400, 'validation_failed', 'Data inválida');
  }
  return dayInfo(day, await extraHolidaysFor(sql, day, uf));
}
