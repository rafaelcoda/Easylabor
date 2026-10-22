import { createHash } from 'node:crypto';
import { inTransaction, type Sql } from '../db';
import { ApiError, notFound } from '../errors';
import type { AuthUser, Ctx } from '../types';
import { audit } from './manage';

/** Cidade de lançamento: pedidos de outras cidades entram, mas marcados como lista de espera. */
export const LAUNCH_CITY = 'Rio de Janeiro';
export const CONSENT_VERSION = 'v1';
const DUPLICATE_MINUTES = 10;
const MAX_PER_HOUR = 10;

export interface LeadInput {
  kind: 'empresa' | 'pessoa' | 'profissional';
  name: string;
  company?: string;
  cnpj?: string;
  phone: string;
  email?: string;
  city: string;
  service?: string;
  quantity?: number;
  when?: string;
  message?: string;
  source?: string;
  /** Campo isca, invisível para pessoas: se vier preenchido, é robô. */
  website?: string;
}

/** Sem acento, em minúsculas e sem estado ("Rio de Janeiro - RJ" vira "rio de janeiro"). */
export function normalizeCity(city: string): string {
  return city.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\s*[-,/]\s*(rj|rio de janeiro)\s*$/, '').replace(/\s+/g, ' ').trim();
}
export const isLaunchCity = (city: string) => normalizeCity(city) === normalizeCity(LAUNCH_CITY);

/** Telefone brasileiro: aceita com ou sem +55 e devolve +55DDDNÚMERO; nulo se não parecer um telefone. */
export function normalizePhone(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  const local = d.startsWith('55') && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
  if (local.length !== 10 && local.length !== 11) return null;
  if (Number(local.slice(0, 2)) < 11) return null; // DDD inexistente
  if (local.length === 11 && local[2] !== '9') return null; // celular com 11 dígitos começa em 9
  return `+55${local}`;
}

/** CNPJ com os dois dígitos verificadores; devolve só os 14 números, ou nulo se inválido. */
export function normalizeCnpj(raw: string): string | null {
  const d = raw.replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return null;
  const dv = (base: string) => {
    let sum = 0, w = base.length - 7;
    for (const ch of base) { sum += Number(ch) * w--; if (w < 2) w = 9; }
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(d.slice(0, 12)) === Number(d[12]) && dv(d.slice(0, 13)) === Number(d[13]) ? d : null;
}

const hashIp = (ip: string) => createHash('sha256').update(`easylabor-leads:${ip}`).digest('hex');
const invalid = (message: string) => new ApiError(400, 'validation_failed', message);

/** Recebe um pedido de proposta ou interesse do site. Sempre responde sucesso a robôs e a repetições, sem gravar de novo. */
export async function createLead(ctx: Ctx, input: LeadInput, ip: string): Promise<void> {
  if (input.website && input.website.trim() !== '') return; // isca preenchida: descarta em silêncio
  const phone = normalizePhone(input.phone);
  if (!phone) throw invalid('Telefone inválido: informe o DDD e o número.');
  let cnpj: string | null = null;
  if (input.cnpj) {
    cnpj = normalizeCnpj(input.cnpj);
    if (!cnpj) throw invalid('CNPJ inválido. Confira os números ou deixe em branco.');
  }
  const now = ctx.now();
  const ipHash = hashIp(ip);
  await inTransaction(ctx.sql, async (tx) => {
    const lastHour = new Date(now.getTime() - 3_600_000).toISOString();
    const n = Number((await tx`SELECT count(*)::int AS n FROM leads WHERE ip_hash = ${ipHash} AND created_at > ${lastHour}::timestamptz`)[0]!.n);
    if (n >= MAX_PER_HOUR) throw new ApiError(429, 'rate_limited', 'Muitos envios em pouco tempo. Tente de novo mais tarde.');
    const recent = new Date(now.getTime() - DUPLICATE_MINUTES * 60_000).toISOString();
    if ((await tx`SELECT 1 FROM leads WHERE phone = ${phone} AND kind = ${input.kind} AND created_at > ${recent}::timestamptz LIMIT 1`)[0]) return;
    await tx`
      INSERT INTO leads (created_at, kind, name, company, cnpj, phone, email, city, in_launch_area, service_slug, quantity, when_text, message, consent_at, consent_version, source, ip_hash)
      VALUES (${now.toISOString()}::timestamptz, ${input.kind}, ${input.name}, ${input.company ?? null}, ${cnpj}, ${phone}, ${input.email ?? null}, ${input.city}, ${isLaunchCity(input.city)},
              ${input.service ?? null}, ${input.quantity ?? null}, ${input.when ?? null}, ${input.message ?? null}, ${now.toISOString()}::timestamptz, ${CONSENT_VERSION}, ${input.source ?? null}, ${ipHash})`;
  });
}

export interface LeadView {
  id: string; created_at: string; kind: string; name: string; company: string | null; cnpj: string | null; phone: string; email: string | null; city: string;
  in_launch_area: boolean; service_slug: string | null; quantity: number | null; when_text: string | null; message: string | null; source: string | null;
  status: string; status_at: string | null; note: string | null;
}
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null));
const view = (r: Record<string, unknown>): LeadView => ({ ...(r as unknown as LeadView), created_at: iso(r.created_at) as string, status_at: iso(r.status_at) });

export async function adminLeads(sql: Sql, f: { status?: string; kind?: string; q?: string; limit: number }) {
  const like = f.q ? `%${f.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
  const rows = await sql`
    SELECT id, created_at, kind, name, company, cnpj, phone, email, city, in_launch_area, service_slug, quantity, when_text, message, source, status, status_at, note
    FROM leads
    WHERE TRUE ${f.status ? sql`AND status = ${f.status}` : sql``} ${f.kind ? sql`AND kind = ${f.kind}` : sql``}
      ${like ? sql`AND (name ILIKE ${like} OR company ILIKE ${like} OR phone ILIKE ${like} OR email ILIKE ${like} OR city ILIKE ${like})` : sql``}
    ORDER BY created_at DESC, id LIMIT ${f.limit}`;
  const counts = await sql`SELECT status, count(*)::int AS n FROM leads GROUP BY status`;
  return {
    items: rows.map(view),
    counts: Object.fromEntries(['new', 'contacted', 'won', 'lost', 'archived'].map((s) => [s, Number(counts.find((c) => c.status === s)?.n ?? 0)])) as Record<string, number>,
  };
}

export async function updateLead(ctx: Ctx, admin: AuthUser, id: string, patch: { status?: string; note?: string | null }) {
  return inTransaction(ctx.sql, async (tx) => {
    const cur = (await tx`SELECT status, note FROM leads WHERE id = ${id} FOR UPDATE`)[0];
    if (!cur) throw notFound('Pedido de proposta');
    const next = { status: patch.status ?? (cur.status as string), note: patch.note === undefined ? ((cur.note as string | null) ?? null) : patch.note };
    const changedStatus = next.status !== cur.status;
    if (changedStatus) {
      await tx`UPDATE leads SET status = ${next.status}, note = ${next.note}, status_by = ${admin.id}, status_at = ${ctx.now().toISOString()}::timestamptz WHERE id = ${id}`;
    } else {
      await tx`UPDATE leads SET note = ${next.note} WHERE id = ${id}`; // só a anotação mudou: o último responsável pelo estado continua o mesmo
    }
    await audit(tx, admin.id, 'lead.updated', 'leads', id, { status: cur.status, note: cur.note }, next);
    return { id, ...next };
  });
}
