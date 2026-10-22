import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../src/db';
import { Easy365Error, type Easy365Client } from '../src/integrations/easy365';
import { collaboratorSyncTick, mapCollaborator, parseDate, percentOf, requestSync, runSyncStep, syncRuns } from '../src/services/collaborators';
import { asIdentity, call, clock, makeApp, makeCtx, makeSql, seedWorld, type World } from './helpers';

let sql: Sql;
let w: World;
let operator: string;

beforeAll(() => { sql = makeSql(); });
afterAll(async () => { await sql.end(); });
beforeEach(async () => {
  clock.now = new Date('2026-10-19T12:00:00Z'); // 09h em São Paulo
  w = await seedWorld(sql);
  operator = (await sql`
    INSERT INTO users (role, admin_level, full_name, phone, accepted_terms_version, accepted_terms_at)
    VALUES ('admin', 'operator', 'Ana Operadora', '+5527900000070', 'staff-v1', now()) RETURNING id`)[0]!.id as string;
});

// ------------------------------------------------------------------ apoio
const raw = (n: number, over: Record<string, unknown> = {}) => ({
  id: `ext-${n}`, register: String(n).padStart(6, '0'), name: `Colaborador ${n}`, status: 'ACTIVE',
  contract: { id: 'CT-1', name: 'Contrato A', branch: '01', companyId: '10' }, managedContracts: [{ id: 'CT-1', name: 'Contrato A', branch: '01', companyId: '10' }],
  role: { id: '45', title: 'Auxiliar' }, position: { id: '12', title: 'Operação' },
  workShift: { id: '001', label: 'Segunda a sexta', notationRule: '5x2', sequence: '01' }, degree: 'Médio',
  hiredAt: '2022-03-14T00:00:00Z', hiredType: '1', firedAt: '', firedType: '', parentId: '', nextiPersonIds: [1000 + n],
  medicalRecord: `FM-${n}`, medicalRecordUpdatedAt: '2026-08-02T14:30:00Z', wageInCents: 300000 + n,
  createdAt: '2022-03-14T09:12:00Z', updatedAt: '2026-09-20T17:45:10Z', ...over,
});

function fake(initial: unknown[][]) {
  const state = { pages: initial, calls: [] as { cursor: string | null; limit: number }[], fail: null as Error | null, count: null as number | null | 'throw', countCalls: 0 };
  const client: Easy365Client = {
    async listCollaborators({ cursor, limit }) {
      state.calls.push({ cursor: cursor ?? null, limit });
      if (state.fail) throw state.fail;
      const i = cursor ? Number(cursor) : 0;
      return { items: state.pages[i] ?? [], nextCursor: i + 1 < state.pages.length ? String(i + 1) : null, pagination: 'cabeçalho x-next-cursor' };
    },
    async countCollaborators() {
      state.countCalls += 1;
      if (state.count === 'throw') throw new Error('stats fora do ar');
      return state.count;
    },
  };
  return { client, state };
}
const ctxWith = (client?: Easy365Client) => ({ ...makeCtx(sql), easy365: client });
const newRun = async (trigger = 'schedule', day = '2026-10-19') =>
  (await sql`INSERT INTO sync_runs (trigger, status, run_date) VALUES (${trigger}, 'queued', ${day}::date) RETURNING id`)[0]!.id as string;
const run = async (id: string) => (await sql`SELECT * FROM sync_runs WHERE id = ${id}`)[0]!;
const count = async () => (await sql`SELECT count(*)::int AS n FROM collaborators`)[0]!.n as number;
const doSync = async (f: ReturnType<typeof fake>, opts: { budgetMs?: number; pageSize?: number } = { pageSize: 2 }) => {
  const id = await newRun();
  const out = await runSyncStep(ctxWith(f.client), f.client, id, opts);
  return { id, out, row: await run(id) };
};
/** Cliente falso que sempre devolve a lista inteira numa página só, sem cursor, e informa o total nas estatísticas. */
const fakeStats = (pages: unknown[][], total: number) => {
  const st = { pages, calls: [] as unknown[] };
  const client: Easy365Client = {
    async stats() { return { total, byStatus: {} }; },
    async listCollaborators() { return { items: st.pages[0] ?? [], nextCursor: null, pagination: 'sem sinal de cursor' }; },
  };
  return { client, state: st as unknown as ReturnType<typeof fake>['state'] };
};
const FIVE = () => [[raw(1), raw(2)], [raw(3), raw(4)], [raw(5)]];

// ------------------------------------------------------------------ mapeamento
describe('mapeamento dos campos da API', () => {
  it('lê datas nos formatos AAAA-MM-DD, AAAAMMDD e DD/MM/AAAA e ignora datas vazias ou zeradas', () => {
    for (const [input, want] of [['2022-03-14T00:00:00Z', '2022-03-14'], ['2022-03-14', '2022-03-14'], ['20220314', '2022-03-14'], ['14/03/2022', '2022-03-14'],
      ['', null], ['00000000', null], ['0001-01-01T00:00:00Z', null], ['31/02/2022', null], ['abc', null], [null, null], [20220314, '2022-03-14']] as [unknown, string | null][]) {
      expect(parseDate(input), String(input)).toBe(want);
    }
  });

  it('separa o que é sensível, guarda campos novos em extra e descarta registro sem id ou nome', async () => {
    const m = (await mapCollaborator(raw(7, { apelido: 'Zé', novoCampo: { a: 1 }, firedAt: '', nextiPersonIds: [5, 'x', 6.5, 7] })))!;
    expect(m.row).toMatchObject({
      external_id: 'ext-7', register: '000007', name: 'Colaborador 7', status: 'ACTIVE', contract_id: 'CT-1', contract_company_id: '10', role_title: 'Auxiliar', position_title: 'Operação',
      work_shift_notation_rule: '5x2', hired_on: '2022-03-14', fired_on: null, fired_at: null, parent_external_id: null, nexti_person_ids: [5, 7],
      source_updated_at: '2026-09-20T17:45:10.000Z',
    });
    expect(m.row.extra).toEqual({ apelido: 'Zé', novoCampo: { a: 1 } });
    expect(JSON.stringify(m.row)).not.toContain('FM-7');
    expect(JSON.stringify(m.row)).not.toContain('300007');
    expect(m.priv).toEqual({ wage_cents: 300007, medical_record: 'FM-7' });
    expect(await mapCollaborator({ name: 'Sem id' })).toBeNull();
    expect(await mapCollaborator({ id: 'x' })).toBeNull();
    expect(await mapCollaborator('lixo')).toBeNull();
    expect((await mapCollaborator({ id: 'só-id-e-nome', name: 'Fulano' }))!.row.status).toBe('UNKNOWN');
  });

  it('o resumo identifica mudança em qualquer campo, inclusive nos sensíveis', async () => {
    const a = await mapCollaborator(raw(1));
    expect((await mapCollaborator(raw(1)))!.hash).toBe(a!.hash);
    expect((await mapCollaborator(raw(1, { role: { id: '45', title: 'Encarregado' } })))!.hash).not.toBe(a!.hash);
    expect((await mapCollaborator(raw(1, { wageInCents: 1 })))!.hash).not.toBe(a!.hash);
    expect((await mapCollaborator(raw(1, { extra1: true })))!.hash).not.toBe(a!.hash);
  });
});

// ------------------------------------------------------------------ gravação
describe('carga de colaboradores', () => {
  it('primeira carga: lê todas as páginas, cria os registros e guarda os dados sensíveis à parte', async () => {
    const f = fake(FIVE());
    const { out, row } = await doSync(f);
    expect(out.status).toBe('ok');
    expect(row).toMatchObject({ status: 'ok', pages: 3, fetched: 5, created: 5, updated: 0, unchanged: 0, missing: 0, pagination: 'cabeçalho x-next-cursor', error: null, cursor: null });
    expect(f.state.calls).toEqual([{ cursor: null, limit: 2 }, { cursor: '1', limit: 2 }, { cursor: '2', limit: 2 }]);
    expect(await count()).toBe(5);

    const c = (await sql`SELECT * FROM collaborators WHERE external_id = 'ext-3'`)[0]!;
    expect(c).toMatchObject({ register: '000003', name: 'Colaborador 3', status: 'ACTIVE', contract_name: 'Contrato A', role_title: 'Auxiliar', work_shift_label: 'Segunda a sexta', nexti_person_ids: [1003], missing_since: null, user_id: null });
    expect(String(c.hired_on)).toContain('2022');
    expect(c.managed_contracts).toEqual([{ id: 'CT-1', name: 'Contrato A', branch: '01', companyId: '10' }]);
    expect(Object.keys(c)).not.toContain('wage_cents');
    expect(JSON.stringify(c)).not.toContain('FM-3');
    const p = (await sql`SELECT p.wage_cents, p.medical_record FROM collaborator_private p JOIN collaborators c ON c.id = p.collaborator_id WHERE c.external_id = 'ext-3'`)[0]!;
    expect(p).toMatchObject({ wage_cents: 300003, medical_record: 'FM-3' });
  });

  it('segunda carga igual não altera nada; mudança em um campo atualiza só aquele registro', async () => {
    const f = fake(FIVE());
    await doSync(f);
    const before = (await sql`SELECT synced_at FROM collaborators WHERE external_id = 'ext-1'`)[0]!.synced_at as Date;
    clock.now = new Date('2026-10-20T12:00:00Z');
    const same = await doSync(f);
    expect(same.row).toMatchObject({ created: 0, updated: 0, unchanged: 5, missing: 0 });
    expect((await sql`SELECT synced_at, last_seen_at FROM collaborators WHERE external_id = 'ext-1'`)[0]).toMatchObject({ synced_at: before, last_seen_at: new Date('2026-10-20T12:00:00Z') });

    f.state.pages = [[raw(1), raw(2, { role: { id: '50', title: 'Encarregado' }, status: 'VACATION' })], [raw(3), raw(4)], [raw(5, { campoNovo: 'x' })]];
    const changed = await doSync(f);
    expect(changed.row).toMatchObject({ created: 0, updated: 2, unchanged: 3 });
    expect((await sql`SELECT role_title, status FROM collaborators WHERE external_id = 'ext-2'`)[0]).toEqual({ role_title: 'Encarregado', status: 'VACATION' });
    expect((await sql`SELECT extra FROM collaborators WHERE external_id = 'ext-5'`)[0]!.extra).toEqual({ campoNovo: 'x' });
  });

  it('mudança só nos dados sensíveis atualiza a tabela restrita', async () => {
    const f = fake([[raw(1)]]);
    await doSync(f);
    f.state.pages = [[raw(1, { wageInCents: 999900 })]];
    expect((await doSync(f)).row).toMatchObject({ updated: 1 });
    expect(Number((await sql`SELECT wage_cents FROM collaborator_private`)[0]!.wage_cents)).toBe(999900);
  });

  it('quem deixa de vir na API fica marcado como ausente; se voltar, a marca sai', async () => {
    const f = fake(FIVE());
    await doSync(f);
    f.state.pages = [[raw(1), raw(2)], [raw(3), raw(4)]];
    clock.now = new Date('2026-10-20T12:00:00Z');
    const gone = await doSync(f);
    expect(gone.row).toMatchObject({ status: 'ok', missing: 1, unchanged: 4 });
    expect((await sql`SELECT external_id, missing_since FROM collaborators WHERE missing_since IS NOT NULL`).map((r) => r.external_id)).toEqual(['ext-5']);
    clock.now = new Date('2026-10-21T12:00:00Z');
    expect((await doSync(f)).row.missing).toBe(0); // já estava marcado: não conta de novo
    f.state.pages = FIVE();
    await doSync(f);
    expect((await sql`SELECT count(*)::int AS n FROM collaborators WHERE missing_since IS NOT NULL`)[0]!.n).toBe(0);
  });

  it('registros repetidos na mesma página valem uma vez; inválidos são ignorados sem derrubar a carga', async () => {
    const f = fake([[raw(1), raw(1, { name: 'Colaborador 1 (atualizado)' }), { name: 'sem id' }, 'lixo', raw(2)]]);
    const { row } = await doSync(f, { pageSize: 100 });
    expect(row).toMatchObject({ status: 'ok', fetched: 5, created: 2 });
    expect((await sql`SELECT name FROM collaborators WHERE external_id = 'ext-1'`)[0]!.name).toBe('Colaborador 1 (atualizado)');
  });
});

describe('carga: travas de segurança', () => {
  it('lista vazia depois de já ter colaboradores é erro e não marca ninguém como ausente', async () => {
    const f = fake(FIVE());
    await doSync(f);
    f.state.pages = [[]];
    const { row } = await doSync(f);
    expect(row.status).toBe('error');
    expect(row.error).toMatch(/lista vazia/);
    expect((await sql`SELECT count(*)::int AS n FROM collaborators WHERE missing_since IS NOT NULL`)[0]!.n).toBe(0);
  });

  it('menos da metade dos colaboradores conhecidos é erro (credencial que perdeu acesso a contratos)', async () => {
    const many = Array.from({ length: 30 }, (_, i) => raw(i + 1));
    const f = fake([many]);
    await doSync(f, { pageSize: 100 });
    f.state.pages = [many.slice(0, 10)];
    const { row } = await doSync(f, { pageSize: 100 });
    expect(row.status).toBe('error');
    expect(row.error).toMatch(/só 10 de 30/);
    expect((await sql`SELECT count(*)::int AS n FROM collaborators WHERE missing_since IS NOT NULL`)[0]!.n).toBe(0);
    f.state.pages = [many.slice(0, 20)]; // 2/3: normal
    expect((await doSync(f, { pageSize: 100 })).row).toMatchObject({ status: 'ok', missing: 10 });
  });

  it('página cheia sem cursor, sem nunca ter visto cursor, para com instrução; a última página cheia depois de cursores é normal', async () => {
    const nocursor: Easy365Client = { async listCollaborators() { return { items: [raw(1), raw(2)], nextCursor: null, pagination: 'sem sinal de cursor' }; } };
    const id = await newRun();
    const out = await runSyncStep(ctxWith(nocursor), nocursor, id, { pageSize: 2 });
    expect(out.status).toBe('error');
    expect((await run(id)).error).toMatch(/página cheia e não informou o cursor/);
    expect(await count()).toBe(2); // o que foi lido fica salvo

    const f = fake([[raw(1), raw(2)], [raw(3), raw(4)]]); // a última página tem exatamente 2 (= limite) e não traz cursor: fim legítimo
    expect((await doSync(f)).row).toMatchObject({ status: 'ok', fetched: 4 });
  });

  it('página cheia sem cursor é o fim legítimo quando já foi lido tudo o que a API diz ter', async () => {
    const f = fakeStats([[raw(1), raw(2)]], 2); // 2 colaboradores, página de 2: exatamente cheia
    const { row } = await doSync(f, { pageSize: 2 });
    expect(row).toMatchObject({ status: 'ok', fetched: 2, created: 2 });
    await sql`TRUNCATE sync_runs CASCADE`; // recomeça do zero
    const g = fakeStats([[raw(1), raw(2)]], 5); // a API diz ter 5, mas só entregou 2 e nenhum cursor: não dá para saber onde está o resto
    const bad = await doSync(g, { pageSize: 2 });
    expect(bad.row.status).toBe('error');
    expect(bad.row.error).toMatch(/página cheia e não informou o cursor/);
  });

  it('cursor repetido interrompe a carga; falha da API vira erro legível e não apaga dados', async () => {
    const loop: Easy365Client = { async listCollaborators() { return { items: [raw(1)], nextCursor: 'mesmo', pagination: 'x' }; } };
    const id = await newRun();
    expect((await runSyncStep(ctxWith(loop), loop, id, { pageSize: 5 })).status).toBe('error');
    expect((await run(id)).error).toMatch(/repetiu o mesmo cursor/);

    const f = fake(FIVE());
    await doSync(f);
    f.state.fail = new Easy365Error('Login na Easy365 recusado (HTTP 401)', 401);
    const bad = await doSync(f);
    expect(bad.row).toMatchObject({ status: 'error', error: 'Login na Easy365 recusado (HTTP 401)' });
    f.state.fail = new Error('boom');
    expect((await doSync(f)).row.error).toBe('Erro inesperado na carga: boom');
    expect(await count()).toBe(5);
  });

  it('sem tempo para terminar, fica parcial com o cursor e continua de onde parou, sem repetir nem perder', async () => {
    const f = fake(FIVE());
    const id = await newRun();
    const ctx = ctxWith(f.client);
    expect((await runSyncStep(ctx, f.client, id, { pageSize: 2, budgetMs: 0 })).status).toBe('partial');
    expect(await run(id)).toMatchObject({ status: 'partial', cursor: '1', pages: 1, fetched: 2, created: 2, attempt: 1 });
    expect(await count()).toBe(2);
    expect((await runSyncStep(ctx, f.client, id, { pageSize: 2 })).status).toBe('ok');
    expect(await run(id)).toMatchObject({ status: 'ok', cursor: null, pages: 3, fetched: 5, created: 5, attempt: 2 });
    expect(f.state.calls.map((c) => c.cursor)).toEqual([null, '1', '2']);
    expect(await count()).toBe(5);
    expect((await runSyncStep(ctx, f.client, id, { pageSize: 2 })).status).toBe('skipped'); // não reabre carga concluída
  });
});

// ------------------------------------------------------------------ andamento
describe('andamento da carga (percentual em tempo real)', () => {
  it('o cálculo do percentual', () => {
    expect(percentOf('ok', 5, 3)).toBe(100);
    expect(percentOf('ok', 0, null)).toBe(100);
    expect(percentOf('running', 2, 5)).toBe(40);
    expect(percentOf('running', 255, 412)).toBe(61);
    expect(percentOf('running', 0, 5)).toBe(0);
    expect(percentOf('running', 5, 5)).toBe(99); // só chega a 100 quando termina de verdade
    expect(percentOf('running', 9, 5)).toBe(99); // total estimado pode ser menor que o real
    expect(percentOf('error', 3, 5)).toBe(60); // mostra até onde chegou
    expect(percentOf('partial', 1, 3)).toBe(33);
    expect(percentOf('queued', 0, null)).toBeNull();
    expect(percentOf('running', 3, null)).toBeNull();
    expect(percentOf('running', 3, 0)).toBeNull();
  });

  it('o percentual sobe a cada página, e o total esperado vem da Easy365', async () => {
    const f = fake(FIVE());
    f.state.count = 5;
    const snaps: { status: string; fetched: number; percent: number | null; expected: number | null; source: string | null }[] = [];
    const spy: Easy365Client = {
      countCollaborators: f.client.countCollaborators,
      async listCollaborators(p) {
        const r = (await syncRuns(ctxWith(undefined), 1))[0]!;
        snaps.push({ status: r.status, fetched: r.fetched, percent: r.percent, expected: r.expected_total, source: r.expected_source });
        return f.client.listCollaborators(p);
      },
    };
    const id = await newRun();
    expect((await runSyncStep(ctxWith(spy), spy, id, { pageSize: 2 })).status).toBe('ok');
    expect(snaps).toEqual([
      { status: 'running', fetched: 0, percent: 0, expected: 5, source: 'api' },
      { status: 'running', fetched: 2, percent: 40, expected: 5, source: 'api' },
      { status: 'running', fetched: 4, percent: 80, expected: 5, source: 'api' },
    ]);
    const done = (await syncRuns(ctxWith(undefined), 1))[0]!;
    expect(done).toMatchObject({ status: 'ok', fetched: 5, percent: 100, expected_total: 5, expected_source: 'api' });
    expect(f.state.countCalls).toBe(1);
  });

  it('sem total da Easy365, usa o da última carga concluída e marca como estimativa', async () => {
    const f = fake(FIVE());
    const first = await doSync(f); // 1ª carga: nada para estimar
    expect(first.row).toMatchObject({ expected_total: null, expected_source: null });
    expect((await syncRuns(ctxWith(undefined), 1))[0]!.percent).toBe(100);
    clock.now = new Date('2026-10-20T12:00:00Z');
    const second = await doSync(f);
    expect(second.row).toMatchObject({ status: 'ok', expected_total: 5, expected_source: 'previous' });
  });

  it('sem nenhum total, não inventa percentual; a Easy365 informando 0 também não vale', async () => {
    const f = fake(FIVE());
    f.state.count = 0;
    const id = await newRun();
    const out = await runSyncStep(ctxWith({ ...f.client, async listCollaborators(p) { const r = (await syncRuns(ctxWith(undefined), 1))[0]!; expect(r.percent).toBeNull(); expect(r.expected_total).toBeNull(); return f.client.listCollaborators(p); } }), f.client, id, { pageSize: 2 });
    expect(out.status).toBe('ok');
  });

  it('falha ao perguntar o total não derruba a carga', async () => {
    const f = fake(FIVE());
    f.state.count = 'throw';
    const { row } = await doSync(f);
    expect(row).toMatchObject({ status: 'ok', fetched: 5, expected_total: null });
  });

  it('carga parcial mantém o total esperado e não pergunta de novo ao retomar', async () => {
    const f = fake(FIVE());
    f.state.count = 5;
    const id = await newRun();
    const ctx = ctxWith(f.client);
    await runSyncStep(ctx, f.client, id, { pageSize: 2, budgetMs: 0 });
    const mid = (await syncRuns(ctx, 1))[0]!;
    expect(mid).toMatchObject({ status: 'partial', fetched: 2, percent: 40, expected_total: 5 });
    f.state.count = 999; // se perguntasse de novo, mudaria
    await runSyncStep(ctx, f.client, id, { pageSize: 2 });
    expect((await syncRuns(ctx, 1))[0]).toMatchObject({ status: 'ok', percent: 100, expected_total: 5 });
    expect(f.state.countCalls).toBe(1);
  });

  it('carga com erro mostra até onde chegou; a que está na fila aparece com 0% ou sem percentual', async () => {
    const f = fake(FIVE());
    f.state.count = 5;
    const broken: Easy365Client = { countCollaborators: f.client.countCollaborators, async listCollaborators(p) { if (p.cursor === '1') throw new Easy365Error('API caiu', 503); return f.client.listCollaborators(p); } };
    const id = await newRun();
    await runSyncStep(ctxWith(broken), broken, id, { pageSize: 2 });
    expect((await syncRuns(ctxWith(undefined), 1))[0]).toMatchObject({ status: 'error', fetched: 2, percent: 40, error: 'API caiu' });
    const q = await newRun();
    expect((await syncRuns(ctxWith(undefined), 2)).find((r) => r.id === q)).toMatchObject({ status: 'queued', percent: null, expected_total: null });
  });

  it('o histórico da API traz o percentual e o total esperado', async () => {
    const f = fake(FIVE());
    f.state.count = 5;
    await doSync(f);
    const app = makeApp(sql, true, undefined, { easy365: f.client });
    const r = await call(app, 'GET', '/v1/admin/collaborators/sync-runs', w.admin);
    expect(r.json.items[0]).toMatchObject({ status: 'ok', percent: 100, expected_total: 5, expected_source: 'api' });
    const l = await call(app, 'GET', '/v1/admin/collaborators', w.admin);
    expect(l.json.sync.last).toMatchObject({ percent: 100, expected_total: 5 });
  });
});

// ------------------------------------------------------------------ carga incremental
describe('carga incremental: lê só o que mudou', () => {
  type Rec = ReturnType<typeof raw>;
  const rec = (n: number, createdAt: string, over: Record<string, unknown> = {}) => raw(n, { createdAt, ...over });
  const BASE = () => [rec(1, '2026-09-01T09:00:00Z'), rec(2, '2026-09-15T09:00:00Z'), rec(3, '2026-10-01T10:00:00Z')];
  const at = (iso: string) => { clock.now = new Date(iso); };

  function fakeApi(records: Rec[]) {
    const st = { records, calls: [] as { cursor: string | null; limit: number; createdFrom: string | null }[], statsCalls: 0, statsDown: false, failList: null as Error | null };
    const client: Easy365Client = {
      async stats() {
        st.statsCalls += 1;
        if (st.statsDown) return null;
        const byStatus: Record<string, number> = {};
        for (const r of st.records) byStatus[r.status as string] = (byStatus[r.status as string] ?? 0) + 1;
        return { total: st.records.length, byStatus };
      },
      async listCollaborators({ cursor, limit, createdFrom }) {
        st.calls.push({ cursor: cursor ?? null, limit, createdFrom: createdFrom ?? null });
        if (st.failList) throw st.failList;
        const all = createdFrom ? st.records.filter((r) => Date.parse(r.createdAt as string) >= Date.parse(createdFrom)) : st.records;
        const from = cursor ? Number(cursor) : 0;
        const items = all.slice(from, from + limit);
        return { items, nextCursor: from + limit < all.length ? String(from + limit) : null, pagination: 'cabeçalho x-next-cursor' };
      },
    };
    return { client, st };
  }
  const step = async (f: ReturnType<typeof fakeApi>, opts: { budgetMs?: number; pageSize?: number } = { pageSize: 2 }, force = false) => {
    const id = await newRun();
    if (force) await sql`UPDATE sync_runs SET force_full = true WHERE id = ${id}`;
    const out = await runSyncStep(ctxWith(f.client), f.client, id, opts);
    return { id, out, row: await run(id) };
  };
  const listCalls = (f: ReturnType<typeof fakeApi>) => f.st.calls.length;

  it('a primeira carga lê tudo e guarda as estatísticas para a próxima comparar', async () => {
    const f = fakeApi(BASE());
    const { row } = await step(f);
    expect(row).toMatchObject({ status: 'ok', mode: 'full', fetched: 3, created: 3, expected_total: 3, expected_source: 'api' });
    expect(row.mode_reason).toMatch(/Primeira carga/);
    expect(row.stats_snapshot).toEqual({ total: 3, byStatus: { ACTIVE: 3 } });
    expect(f.st.calls.every((c) => c.createdFrom === null)).toBe(true);
  });

  it('sem mudanças, no dia seguinte lê só os criados recentemente, e não regrava nada', async () => {
    const f = fakeApi(BASE());
    await step(f);
    const before = listCalls(f);
    at('2026-10-20T12:00:00Z');
    const { row } = await step(f);
    expect(row).toMatchObject({ status: 'ok', mode: 'incremental', fetched: 1, created: 0, updated: 0, unchanged: 1, missing: 0, pages: 1 });
    expect(row.mode_reason).toBe('Incremental: só os criados desde 30/09/2026');
    expect(listCalls(f) - before).toBe(1); // uma chamada de lista, em vez de duas
    expect(f.st.calls.at(-1)!.createdFrom).toBe('2026-09-30T10:00:00.000Z'); // a mais recente (01/10 10h) menos 1 dia de folga
    expect(row.stats_snapshot).toEqual({ total: 3, byStatus: { ACTIVE: 3 } });
    expect(row.expected_total).toBeNull(); // sem percentual: é uma verificação rápida
    expect(await count()).toBe(3);
  });

  it('um colaborador novo entra pela leitura incremental, e as estatísticas conferem', async () => {
    const f = fakeApi(BASE());
    await step(f);
    f.st.records = [...f.st.records, rec(4, '2026-10-19T08:00:00Z')];
    at('2026-10-20T12:00:00Z');
    const { row, out } = await step(f);
    expect(out).toEqual({ status: 'ok' }); // sem leitura completa de acompanhamento
    expect(row).toMatchObject({ mode: 'incremental', created: 1, unchanged: 1, fetched: 2 }); // o novo e o da janela de folga
    expect(row.stats_snapshot).toEqual({ total: 4, byStatus: { ACTIVE: 4 } });
    expect(await count()).toBe(4);
    // a referência avançou: o dia seguinte também é incremental
    at('2026-10-21T12:00:00Z');
    const next = await step(f);
    expect(next.row).toMatchObject({ mode: 'incremental', created: 0 });
    expect(next.row.mode_reason).toBe('Incremental: só os criados desde 18/10/2026');
  });

  it('alteração em quem foi criado recentemente é pega já na incremental', async () => {
    const f = fakeApi(BASE());
    await step(f);
    f.st.records = [rec(1, '2026-09-01T09:00:00Z'), rec(2, '2026-09-15T09:00:00Z'), rec(3, '2026-10-01T10:00:00Z', { role: { id: '50', title: 'Encarregado' } })];
    at('2026-10-20T12:00:00Z');
    const { row } = await step(f);
    expect(row).toMatchObject({ mode: 'incremental', updated: 1, created: 0 });
    expect((await sql`SELECT role_title FROM collaborators WHERE external_id = 'ext-3'`)[0]!.role_title).toBe('Encarregado');
  });

  it('mudança de situação (desligamento, afastamento) faz a leitura completa no mesmo dia', async () => {
    const f = fakeApi(BASE());
    await step(f);
    f.st.records = [BASE()[0]!, rec(2, '2026-09-15T09:00:00Z', { status: 'FIRED' }), BASE()[2]!];
    at('2026-10-20T12:00:00Z');
    const inc = await step(f);
    expect(inc.out.status).toBe('ok');
    expect(inc.out.followUp).toBeTruthy();
    expect(inc.row.mode_reason).toMatch(/leitura completa em seguida/);
    const full = await runSyncStep(ctxWith(f.client), f.client, inc.out.followUp!, { pageSize: 2 });
    expect(full.status).toBe('ok');
    expect(await run(inc.out.followUp!)).toMatchObject({ mode: 'full', status: 'ok', updated: 1, unchanged: 2 });
    expect((await sql`SELECT status FROM collaborators WHERE external_id = 'ext-2'`)[0]!.status).toBe('FIRED');
    expect((await run(inc.out.followUp!)).stats_snapshot).toEqual({ total: 3, byStatus: { ACTIVE: 2, FIRED: 1 } });
  });

  it('pela rodada agendada, a incremental que encontra mudança já é seguida da leitura completa', async () => {
    const f = fakeApi(BASE());
    at('2026-10-20T06:00:00Z');
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 2 })).toBe('ok');
    f.st.records = [BASE()[0]!, rec(2, '2026-09-15T09:00:00Z', { status: 'VACATION' }), BASE()[2]!];
    at('2026-10-21T06:00:00Z');
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 2 })).toBe('ok');
    const runs = await sql`SELECT mode, status, run_date::text AS day FROM sync_runs ORDER BY created_at, id`;
    expect(runs.map((r) => `${r.mode}:${r.status}`)).toEqual(['full:ok', 'incremental:ok', 'full:ok']);
    expect((await sql`SELECT status FROM collaborators WHERE external_id = 'ext-2'`)[0]!.status).toBe('VACATION');
  });

  it('o total que diminuiu (alguém removido) vai direto para a leitura completa e marca quem saiu', async () => {
    const f = fakeApi(BASE());
    await step(f);
    f.st.records = BASE().slice(0, 2); // ext-3 sumiu
    at('2026-10-20T12:00:00Z');
    const before = listCalls(f);
    const { row } = await step(f);
    expect(row).toMatchObject({ mode: 'full', status: 'ok', missing: 1 });
    expect(row.mode_reason).toMatch(/diminuiu/);
    expect(listCalls(f) - before).toBe(1); // não perdeu tempo com a incremental (1 página de 2)
    expect((await sql`SELECT external_id FROM collaborators WHERE missing_since IS NOT NULL`).map((r) => r.external_id)).toEqual(['ext-3']);
  });

  it('a incremental nunca marca ninguém como ausente', async () => {
    const f = fakeApi(BASE());
    await step(f);
    at('2026-10-20T12:00:00Z');
    await step(f); // incremental: só viu o ext-3
    expect((await sql`SELECT count(*)::int AS n FROM collaborators WHERE missing_since IS NOT NULL`)[0]!.n).toBe(0);
  });

  it('uma vez por semana, lê tudo de qualquer forma', async () => {
    const f = fakeApi(BASE());
    await step(f); // dia 0: completa
    for (const d of ['20', '21', '22', '23', '24', '25']) { at(`2026-10-${d}T12:00:00Z`); expect((await step(f)).row.mode, d).toBe('incremental'); }
    at('2026-10-26T12:00:00Z'); // 7 dias depois da completa
    const { row } = await step(f);
    expect(row).toMatchObject({ mode: 'full', fetched: 3 });
    expect(row.mode_reason).toMatch(/Conferência completa semanal/);
    at('2026-10-27T12:00:00Z');
    expect((await step(f)).row.mode).toBe('incremental'); // e volta ao normal
  });

  it('"Recarregar tudo" força a leitura completa', async () => {
    const f = fakeApi(BASE());
    await step(f);
    at('2026-10-20T12:00:00Z');
    const { row } = await step(f, { pageSize: 2 }, true);
    expect(row).toMatchObject({ mode: 'full', fetched: 3, unchanged: 3 });
    expect(row.mode_reason).toMatch(/pedida pelo operador/);
    // pelo painel: o pedido manual carrega a marca
    const q = await requestSync(ctxWith(f.client), { id: w.admin, role: 'admin', adminLevel: 'owner' }, true);
    expect((await run(q.id)).force_full).toBe(true);
    await sql`DELETE FROM sync_runs WHERE id = ${q.id}`;
    const q2 = await requestSync(ctxWith(f.client), { id: w.admin, role: 'admin', adminLevel: 'owner' });
    expect((await run(q2.id)).force_full).toBe(false);
  });

  it('na dúvida, lê tudo: estatísticas fora do ar, ou a carga anterior falhou', async () => {
    const f = fakeApi(BASE());
    await step(f);
    at('2026-10-20T12:00:00Z');
    f.st.statsDown = true;
    const a = await step(f);
    expect(a.row).toMatchObject({ mode: 'full', status: 'ok' });
    expect(a.row.mode_reason).toMatch(/não informou as estatísticas/);
    f.st.statsDown = false;
    at('2026-10-21T12:00:00Z');
    f.st.failList = new Easy365Error('API fora do ar', 503);
    expect((await step(f)).row.status).toBe('error');
    f.st.failList = null;
    at('2026-10-21T13:00:00Z');
    const c = await step(f);
    expect(c.row).toMatchObject({ mode: 'full', status: 'ok' });
    expect(c.row.mode_reason).toMatch(/anterior falhou/);
    at('2026-10-22T12:00:00Z');
    expect((await step(f)).row.mode).toBe('incremental'); // depois de uma carga boa, volta à incremental
  });

  it('sem referência (nenhuma estatística guardada ou nenhuma data de criação), lê tudo', async () => {
    const f = fakeApi(BASE());
    await step(f);
    at('2026-10-20T12:00:00Z');
    await sql`UPDATE sync_runs SET stats_snapshot = NULL`;
    expect((await step(f)).row.mode_reason).toMatch(/Sem estatísticas da carga anterior/);
    at('2026-10-21T12:00:00Z');
    await sql`UPDATE collaborators SET source_created_at = NULL`;
    expect((await step(f)).row.mode_reason).toMatch(/Sem data de criação/);
  });

  it('incremental interrompida por tempo não é retomada às cegas: passa para a leitura completa', async () => {
    const f = fakeApi(BASE());
    await step(f);
    f.st.records = [...f.st.records, rec(4, '2026-10-19T08:00:00Z'), rec(5, '2026-10-19T09:00:00Z'), rec(6, '2026-10-19T10:00:00Z')];
    at('2026-10-20T12:00:00Z');
    const id = await newRun();
    const ctx = ctxWith(f.client);
    expect((await runSyncStep(ctx, f.client, id, { pageSize: 2, budgetMs: 0 })).status).toBe('partial');
    expect((await run(id)).mode).toBe('incremental');
    expect((await runSyncStep(ctx, f.client, id, { pageSize: 2 })).status).toBe('ok');
    const done = await run(id);
    expect(done).toMatchObject({ mode: 'full', status: 'ok' });
    expect(done.mode_reason).toMatch(/Incremental interrompida por tempo/);
    expect(await count()).toBe(6);
  });

  it('o histórico e a lista da API mostram o modo e o motivo', async () => {
    const f = fakeApi(BASE());
    await step(f);
    at('2026-10-20T12:00:00Z');
    await step(f);
    const app = makeApp(sql, true, undefined, { easy365: f.client });
    const r = await call(app, 'GET', '/v1/admin/collaborators/sync-runs', w.admin);
    expect(r.json.items.map((i: any) => i.mode)).toEqual(['incremental', 'full']);
    expect(r.json.items[0].mode_reason).toMatch(/^Incremental: só os criados desde/);
    expect((await call(app, 'GET', '/v1/admin/collaborators', w.admin)).json.sync.last).toMatchObject({ mode: 'incremental' });
  });

  it('o botão "Recarregar tudo" da API: só administrador, corpo validado', async () => {
    const f = fakeApi(BASE());
    const app = makeApp(sql, true, undefined, { easy365: f.client });
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', operator, { full: true })).status).toBe(403);
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', w.admin, { full: 'sim' })).status).toBe(400);
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', w.admin, { full: true })).status).toBe(202);
    expect((await sql`SELECT force_full FROM sync_runs WHERE status = 'queued'`)[0]!.force_full).toBe(true);
    await sql`DELETE FROM sync_runs`;
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', w.admin, {})).status).toBe(202);
    expect((await sql`SELECT force_full FROM sync_runs WHERE status = 'queued'`)[0]!.force_full).toBe(false);
  });
});

// ------------------------------------------------------------------ log de erros
describe('log de erros da carga', () => {
  const logs = () => sql`SELECT * FROM sync_errors ORDER BY occurred_at, seq`;
  const consoleLines = () => [...(console.error as unknown as ReturnType<typeof vi.fn>).mock.calls, ...(console.warn as unknown as ReturnType<typeof vi.fn>).mock.calls].map((c) => String(c[0]));
  /** Cliente que lê as páginas de `fake()` mas permite falhar em pontos específicos. */
  const withFailure = (base: ReturnType<typeof fake>, onList: (cursor: string | null) => void) => {
    const client: Easy365Client = {
      stats: base.client.stats,
      countCollaborators: base.client.countCollaborators,
      async listCollaborators(p) { onList(p.cursor ?? null); return base.client.listCollaborators(p); },
    };
    return client;
  };
  const exec = async (client: Easy365Client, opts: { pageSize?: number } = { pageSize: 2 }) => {
    const id = await newRun();
    const out = await runSyncStep(ctxWith(client), client, id, opts);
    return { id, out, row: await run(id) };
  };

  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('erro de login: etapa, código, status, caminho e trecho da resposta ficam no log, junto com o contexto da carga', async () => {
    const f = fake(FIVE());
    const client = withFailure(f, () => { throw new Easy365Error('Login na Easy365 recusado (HTTP 401)', 401, { step: 'login', code: 'http_401', path: '/auth/login', snippet: 'Credencial inválida | BAD_CREDENTIALS' }); });
    const { id, row } = await exec(client);
    expect(row).toMatchObject({ status: 'error', error: 'Login na Easy365 recusado (HTTP 401)' });
    const e = (await logs())[0]!;
    expect(e).toMatchObject({
      run_id: id, level: 'error', step: 'login', code: 'http_401', message: 'Login na Easy365 recusado (HTTP 401)', http_status: 401,
      request_path: '/auth/login', page: 1, cursor: null, attempt: 1, mode: 'full',
    });
    expect(e.details).toEqual({ snippet: 'Credencial inválida | BAD_CREDENTIALS' });
    expect(e.elapsed_ms).toBeGreaterThanOrEqual(0);
    expect((await syncRuns(ctxWith(undefined), 1))[0]).toMatchObject({ error_count: 1, warning_count: 0 });
  });

  it('falha numa página do meio: registra a página e o cursor, e o que já foi lido continua salvo', async () => {
    const f = fake(FIVE());
    const client = withFailure(f, (cursor) => { if (cursor === '1') throw new Easy365Error('A Easy365 respondeu HTTP 503 em /collaborators', 503, { step: 'list', code: 'http_503', path: '/collaborators?limit=2&cursor=1', snippet: 'retry-after 30s | indisponível' }); });
    const { row } = await exec(client);
    expect(row).toMatchObject({ status: 'error', fetched: 2, created: 2 });
    const e = (await logs())[0]!;
    expect(e).toMatchObject({ step: 'list', code: 'http_503', http_status: 503, page: 2, cursor: '1', request_path: '/collaborators?limit=2&cursor=1' });
    expect(await count()).toBe(2);
  });

  it('avisos (estatísticas fora do ar) ficam no log sem derrubar a carga', async () => {
    const f = fake(FIVE());
    const client: Easy365Client = {
      listCollaborators: f.client.listCollaborators,
      async stats(p) { p?.log?.({ level: 'warning', step: 'stats', code: 'http_500', message: 'A Easy365 respondeu HTTP 500 em /collaborators/stats', status: 500, path: '/collaborators/stats', snippet: 'erro interno' }); return null; },
    };
    const { row } = await exec(client);
    expect(row.status).toBe('ok');
    expect(await logs()).toMatchObject([{ level: 'warning', step: 'stats', code: 'http_500', http_status: 500, page: null, attempt: 1, mode: 'full' }]);
    expect((await syncRuns(ctxWith(undefined), 1))[0]).toMatchObject({ status: 'ok', error_count: 0, warning_count: 1 });
  });

  it('erro inesperado (banco): etapa de gravação, nome do erro e começo da pilha', async () => {
    const f = fake(FIVE());
    await sql`ALTER TABLE collaborators RENAME TO collaborators_x`;
    try {
      const { row } = await exec(f.client);
      expect(row.status).toBe('error');
    } finally { await sql`ALTER TABLE collaborators_x RENAME TO collaborators`; }
    const e = (await logs())[0]!;
    expect(e).toMatchObject({ level: 'error', step: 'write', code: 'unexpected', page: 1 });
    expect(e.message).toMatch(/^Erro inesperado na carga:/);
    expect(e.details.name).toBe('PostgresError');
    expect(String(e.details.stack)).toMatch(/at /);
    expect(String(e.details.stack).split('\n').length).toBeLessThanOrEqual(6);
  });

  it('nada sensível vai para o banco, para o erro da carga nem para o log do Netlify', async () => {
    const f = fake(FIVE());
    const client = withFailure(f, () => { throw new Error('conexão postgres://app:Zebra-77@db.exemplo.com/postgres caiu; password=abc123; Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura; CPF 123.456.789-09; joao@apoioecolimp.com'); });
    const { row } = await exec(client);
    const e = (await logs())[0]!;
    const stored = JSON.stringify([row.error, e.message, e.details, e.request_path, e.cursor]);
    for (const secret of ['Zebra-77', 'abc123', 'eyJhbGci', 'assinatura', '123.456.789-09', 'joao@apoio']) {
      expect(stored, secret).not.toContain(secret);
      expect(consoleLines().join('\n'), secret).not.toContain(secret);
    }
    expect(e.message).toContain('[conexão oculta]');
    expect(e.message).toContain('password=[oculto]');
  });

  it('cada ocorrência também sai no log do Netlify, em uma linha JSON', async () => {
    const f = fake(FIVE());
    const client = withFailure(f, (cursor) => { if (cursor === '1') throw new Easy365Error('A Easy365 respondeu HTTP 500 em /collaborators', 500, { step: 'list', code: 'http_500' }); });
    const { id } = await exec(client);
    const line = consoleLines().map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((j) => j?.evt === 'collaborator_sync');
    expect(line).toEqual({ evt: 'collaborator_sync', level: 'error', run: id, step: 'list', code: 'http_500', status: 500, path: null, page: 2, attempt: 1, mode: 'full', message: 'A Easy365 respondeu HTTP 500 em /collaborators' });
  });

  it('as travas da própria carga também são registradas: sem cursor, cursor repetido, lista vazia, menos da metade', async () => {
    const nocursor: Easy365Client = { async listCollaborators() { return { items: [raw(1), raw(2)], nextCursor: null, pagination: 'sem sinal de cursor' }; } };
    await exec(nocursor);
    const loop: Easy365Client = { async listCollaborators() { return { items: [raw(3)], nextCursor: 'mesmo', pagination: 'x' }; } };
    await exec(loop, { pageSize: 5 });
    expect((await logs()).map((l) => [l.step, l.code])).toEqual([['list', 'no_cursor'], ['list', 'repeated_cursor']]);

    await sql`TRUNCATE sync_runs CASCADE`;
    const f = fake(FIVE());
    await doSync(f);
    f.state.pages = [[]];
    clock.now = new Date('2026-10-20T12:00:00Z');
    await doSync(f);
    const last = (await logs()).at(-1)!;
    expect(last).toMatchObject({ level: 'error', step: 'finish', code: 'empty_list', page: null });
    expect(last.details).toEqual({ known: 5 });

    await sql`TRUNCATE sync_runs CASCADE`;
    const many = fake([Array.from({ length: 30 }, (_, i) => raw(i + 1))]);
    await doSync(many, { pageSize: 100 });
    many.state.pages = [many.state.pages[0]!.slice(0, 10)];
    clock.now = new Date('2026-10-21T12:00:00Z');
    await doSync(many, { pageSize: 100 });
    expect((await logs()).at(-1)).toMatchObject({ step: 'finish', code: 'below_half', details: { seen: 10, total: 30 } });
  });

  it('a incremental que encontra mudança além dos novos deixa um aviso com o esperado e o informado', async () => {
    const base = [raw(1, { createdAt: '2026-09-01T09:00:00Z' }), raw(2, { createdAt: '2026-10-01T10:00:00Z' })];
    const st = { records: base };
    const client: Easy365Client = {
      async stats() { const byStatus: Record<string, number> = {}; for (const r of st.records) byStatus[r.status as string] = (byStatus[r.status as string] ?? 0) + 1; return { total: st.records.length, byStatus }; },
      async listCollaborators({ createdFrom }) { return { items: createdFrom ? st.records.filter((r) => Date.parse(r.createdAt as string) >= Date.parse(createdFrom)) : st.records, nextCursor: null, pagination: 'x' }; },
    };
    await exec(client, { pageSize: 100 });
    st.records = [base[0]!, raw(2, { createdAt: '2026-10-01T10:00:00Z', status: 'FIRED' })];
    clock.now = new Date('2026-10-20T12:00:00Z');
    const { out } = await exec(client, { pageSize: 100 });
    expect(out.followUp).toBeTruthy();
    const w = (await logs())[0]!;
    expect(w).toMatchObject({ level: 'warning', step: 'finish', code: 'stats_changed', mode: 'incremental' });
    expect(w.details).toMatchObject({ expected: { total: 2, byStatus: { ACTIVE: 2 } }, actual: { total: 2, byStatus: { ACTIVE: 1, FIRED: 1 } } });
  });

  it('carga travada vira erro com registro; log antigo (mais de 90 dias) é apagado, o recente fica', async () => {
    const f = fake([[raw(1)]]);
    clock.now = new Date('2026-10-20T06:20:00Z');
    const stuck = (await sql`INSERT INTO sync_runs (trigger, status, run_date, updated_at, attempt) VALUES ('schedule', 'running', '2026-10-20', '2026-10-20T05:55:00Z', 2) RETURNING id`)[0]!.id as string;
    await sql`INSERT INTO sync_errors (run_id, occurred_at, level, step, code, message) VALUES (${stuck}, '2026-07-01T00:00:00Z', 'error', 'list', 'http_500', 'muito antigo')`;
    await sql`INSERT INTO sync_errors (run_id, occurred_at, level, step, code, message) VALUES (${stuck}, '2026-10-10T00:00:00Z', 'error', 'list', 'http_500', 'recente')`;
    await collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 });
    const rows = await logs();
    expect(rows.map((r) => r.message)).toEqual(['recente', 'A carga ficou sem andamento por mais de 10 minutos (a função foi interrompida antes de terminar)']);
    expect(rows[1]).toMatchObject({ run_id: stuck, level: 'error', step: 'sync', code: 'stale', attempt: 2 });
  });

  it('falhar ao registrar não derruba a carga', async () => {
    const f = fake(FIVE());
    const client: Easy365Client = {
      listCollaborators: f.client.listCollaborators,
      async stats(p) { p?.log?.({ level: 'warning', step: 'stats', code: 'http_500', message: 'fora do ar' }); return { total: 5, byStatus: {} }; },
    };
    await sql`ALTER TABLE sync_errors RENAME TO sync_errors_x`;
    try {
      const { row } = await exec(client);
      expect(row).toMatchObject({ status: 'ok', fetched: 5 });
      expect(consoleLines().some((l) => l.includes('collaborator_sync_log_failed'))).toBe(true);
    } finally { await sql`ALTER TABLE sync_errors_x RENAME TO sync_errors`; }
  });

  it('a API entrega o log só para a equipe, com filtros e limite', async () => {
    const f = fake(FIVE());
    const bad = withFailure(f, (cursor) => { if (cursor === '1') throw new Easy365Error('HTTP 500', 500, { step: 'list', code: 'http_500', snippet: 'boom' }); });
    const first = await exec(bad);
    clock.now = new Date('2026-10-20T12:00:00Z');
    const warn: Easy365Client = { listCollaborators: f.client.listCollaborators, async stats(p) { p?.log?.({ level: 'warning', step: 'stats', code: 'network', message: 'Falha de rede ao chamar /collaborators/stats' }); return null; } };
    const second = await exec(warn);
    const app = makeApp(sql, true, undefined, { easy365: f.client });
    const get = (qs = '', who: string | null = w.admin) => call(app, 'GET', `/v1/admin/collaborators/sync-errors${qs}`, who);
    expect((await get('', w.client)).status).toBe(403);
    expect((await get('', w.pro)).status).toBe(403);
    expect((await get('', null)).status).toBe(401);
    const all = (await get('', operator)).json.items;
    expect(all.map((i: any) => [i.level, i.code])).toEqual([['warning', 'network'], ['error', 'http_500']]); // do mais recente para o mais antigo
    expect(all[1]).toMatchObject({ run_id: first.id, step: 'list', http_status: 500, page: 2, cursor: '1', attempt: 1, mode: 'full', details: { snippet: 'boom' } });
    expect((await get(`?run=${second.id}`)).json.items.map((i: any) => i.code)).toEqual(['network']);
    expect((await get('?level=error')).json.items.map((i: any) => i.code)).toEqual(['http_500']);
    expect((await get('?limit=1')).json.items).toHaveLength(1);
    for (const bad of ['?limit=0', '?limit=201', '?run=nao-e-uuid', '?level=info']) expect((await get(bad)).status, bad).toBe(400);
    const runs = (await call(app, 'GET', '/v1/admin/collaborators/sync-runs', w.admin)).json.items;
    expect(runs.map((r: any) => [r.status, r.error_count, r.warning_count])).toEqual([['ok', 0, 1], ['error', 1, 0]]);
  });
});

// ------------------------------------------------------------------ agendamento
describe('agendamento da carga diária', () => {
  const at = (iso: string) => { clock.now = new Date(iso); };
  const runs = async () => await sql`SELECT trigger, status, run_date::text AS day FROM sync_runs ORDER BY created_at, id`;

  it('sem credenciais não faz nada', async () => {
    expect(await collaboratorSyncTick(ctxWith(undefined))).toBe('not_configured');
    expect(await runs()).toEqual([]);
  });

  it('só começa depois das 03h de São Paulo e faz uma carga bem-sucedida por dia', async () => {
    const f = fake([[raw(1), raw(2)]]);
    const ctx = () => ctxWith(f.client);
    at('2026-10-20T05:30:00Z'); // 02h30 em São Paulo
    expect(await collaboratorSyncTick(ctx(), { pageSize: 5 })).toBe('idle');
    expect(await runs()).toEqual([]);
    at('2026-10-20T06:10:00Z'); // 03h10
    expect(await collaboratorSyncTick(ctx(), { pageSize: 5 })).toBe('ok');
    expect(await runs()).toEqual([{ trigger: 'schedule', status: 'ok', day: '2026-10-20' }]);
    expect(await count()).toBe(2);
    at('2026-10-20T15:00:00Z');
    expect(await collaboratorSyncTick(ctx(), { pageSize: 5 })).toBe('idle'); // já fez hoje
    expect(f.state.calls).toHaveLength(1);
    at('2026-10-21T06:05:00Z');
    expect(await collaboratorSyncTick(ctx(), { pageSize: 5 })).toBe('ok'); // dia seguinte
    expect((await runs()).map((r) => r.day)).toEqual(['2026-10-20', '2026-10-21']);
  });

  it('o dia é o de São Paulo: 01h de São Paulo ainda é o dia anterior para efeito de horário', async () => {
    const f = fake([[raw(1)]]);
    at('2026-10-21T02:00:00Z'); // 23h do dia 20 em São Paulo: depois das 03h do dia 20, ainda sem carga nesse dia
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 })).toBe('ok');
    expect((await runs())[0]!.day).toBe('2026-10-20');
  });

  it('erro: espera 15 minutos entre tentativas e para depois de 5 no dia', async () => {
    const f = fake([[raw(1)]]);
    f.state.fail = new Easy365Error('API fora do ar', 503);
    const tick = () => collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 });
    at('2026-10-20T06:00:00Z');
    expect(await tick()).toBe('error');
    at('2026-10-20T06:10:00Z');
    expect(await tick()).toBe('waiting'); // só 10 min
    expect(f.state.calls).toHaveLength(1);
    for (let i = 1; i < 5; i++) { at(`2026-10-20T${String(6 + i).padStart(2, '0')}:00:00Z`); expect(await tick(), `tentativa ${i + 1}`).toBe('error'); }
    f.state.fail = null;
    at('2026-10-20T14:00:00Z');
    expect(await tick()).toBe('idle'); // 5 erros hoje: para até amanhã
    at('2026-10-21T06:00:00Z');
    expect(await tick()).toBe('ok');
  });

  it('credencial recusada não é repetida no mesmo dia (evita bloquear a conta); amanhã e a pedido, tenta de novo', async () => {
    const f = fake([[raw(1)]]);
    const denied = new Easy365Error('Login na Easy365 recusado (HTTP 401)', 401, { step: 'login', code: 'http_401', path: '/auth/login' });
    f.state.fail = denied;
    const tick = () => collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 });
    at('2026-10-20T06:00:00Z');
    expect(await tick()).toBe('error');
    for (const h of ['06:20', '07:00', '12:00', '23:00']) { at(`2026-10-20T${h}:00Z`); expect(await tick(), h).toBe('idle'); }
    expect((await runs()).length).toBe(1);
    expect(f.state.calls).toHaveLength(1); // nenhuma chamada nova à Easy365

    // depois de corrigir a credencial, o operador pede e funciona
    f.state.fail = null;
    at('2026-10-20T13:00:00Z');
    await requestSync(ctxWith(f.client), { id: w.admin, role: 'admin', adminLevel: 'owner' });
    expect(await tick()).toBe('ok');

    // sem correção, no dia seguinte tenta uma vez
    f.state.fail = denied;
    await sql`UPDATE sync_runs SET status = 'error', error = 'Login na Easy365 recusado (HTTP 401)'`;
    at('2026-10-21T06:00:00Z');
    expect(await tick()).toBe('error');
    at('2026-10-21T06:30:00Z');
    expect(await tick()).toBe('idle');
  });

  it('o mesmo vale quando é a chave de API que a Easy365 recusa na leitura (HTTP 401 ou 403)', async () => {
    for (const status of [401, 403]) {
      await sql`TRUNCATE sync_runs CASCADE`;
      const f = fake([[raw(1)]]);
      f.state.fail = new Easy365Error(`A Easy365 respondeu HTTP ${status} em /collaborators`, status, { step: 'list', code: `http_${status}` });
      const tick = () => collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 });
      at('2026-10-20T06:00:00Z');
      expect(await tick(), String(status)).toBe('error');
      at('2026-10-20T06:30:00Z');
      expect(await tick(), String(status)).toBe('idle');
    }
  });

  it('continua uma carga parcial na rodada seguinte, mesmo fora do horário', async () => {
    const f = fake(FIVE());
    at('2026-10-20T06:00:00Z');
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 2, budgetMs: 0 })).toBe('partial');
    at('2026-10-20T06:05:00Z');
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 2 })).toBe('ok');
    expect(await count()).toBe(5);
    expect((await runs())).toEqual([{ trigger: 'schedule', status: 'ok', day: '2026-10-20' }]); // uma única carga
  });

  it('carga travada há mais de 10 minutos vira erro; carga em andamento recente faz esperar', async () => {
    const f = fake([[raw(1)]]);
    at('2026-10-20T06:00:00Z');
    const id = (await sql`INSERT INTO sync_runs (trigger, status, run_date, updated_at) VALUES ('schedule', 'running', '2026-10-20', '2026-10-20T05:55:00Z') RETURNING id`)[0]!.id as string;
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 })).toBe('waiting'); // 5 min: ainda vale
    at('2026-10-20T06:20:00Z');
    await collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 });
    expect(await run(id)).toMatchObject({ status: 'error' });
    expect((await run(id)).error).toMatch(/Interrompida/);
  });

  it('pedido manual vai para a fila e é atendido na próxima rodada, a qualquer hora', async () => {
    const f = fake([[raw(1)]]);
    const admin = { id: w.admin, role: 'admin' as const, adminLevel: 'owner' as const };
    at('2026-10-20T04:00:00Z'); // 01h em São Paulo
    const q = await requestSync(ctxWith(f.client), admin);
    expect(q.status).toBe('queued');
    await expect(requestSync(ctxWith(f.client), admin)).rejects.toMatchObject({ code: 'sync_in_progress' });
    expect(await collaboratorSyncTick(ctxWith(f.client), { pageSize: 5 })).toBe('ok');
    expect(await runs()).toEqual([{ trigger: 'manual', status: 'ok', day: '2026-10-20' }]);
    expect((await run(q.id)).requested_by).toBe(w.admin);
    await expect(requestSync(ctxWith(undefined), admin)).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('a rodada geral (runJobs) executa a carga e uma falha nela não derruba as outras rotinas', async () => {
    const { runJobs } = await import('../src/jobs');
    const f = fake([[raw(1)]]);
    at('2026-10-20T06:00:00Z');
    expect((await runJobs(ctxWith(f.client), { payouts: false })).collaborator_sync).toBe('ok');
    expect((await runJobs(ctxWith(undefined), { payouts: false })).collaborator_sync).toBe('not_configured');
    await sql`ALTER TABLE sync_runs RENAME TO sync_runs_x`; // simula falha de banco só nessa etapa
    try {
      const s = await runJobs(ctxWith(f.client), { payouts: false });
      expect(s.collaborator_sync).toBe('error');
      expect(s.errors).toBe(0);
    } finally { await sql`ALTER TABLE sync_runs_x RENAME TO sync_runs`; }
  });
});

// ------------------------------------------------------------------ painel (API)
describe('colaboradores no painel', () => {
  const PHONE_RAW = '(27) 99888-1122';
  const PHONE = '+5527998881122';
  const AUTH_ID = '66666666-aaaa-4aaa-8aaa-666666666666';
  let app: ReturnType<typeof makeApp>;
  let f: ReturnType<typeof fake>;
  const list = (qs = '', who: string | null = w.admin) => call(app, 'GET', `/v1/admin/collaborators${qs}`, who);
  const idOf = async (ext: string) => (await sql`SELECT id FROM collaborators WHERE external_id = ${ext}`)[0]!.id as string;

  beforeEach(async () => {
    f = fake([[raw(1), raw(2, { status: 'VACATION' })], [raw(3, { contract: { id: 'CT-2', name: 'Contrato B', branch: '02', companyId: '10' } })]]);
    app = makeApp(sql, true, undefined, { easy365: f.client });
    await doSync(f);
  });

  it('só a equipe vê; a resposta nunca traz salário nem ficha médica', async () => {
    expect((await list('', w.client)).status).toBe(403);
    expect((await list('', w.pro)).status).toBe(403);
    expect((await list('', null)).status).toBe(401);
    const r = await list('', operator);
    expect(r.status).toBe(200);
    const text = JSON.stringify(r.json);
    expect(text).not.toMatch(/FM-\d/);
    expect(text).not.toContain('30000');
    expect(text).not.toMatch(/wage|medical_record"/);
  });

  it('lista com resumo, contratos, situações, filtros e paginação', async () => {
    const r = (await list()).json;
    expect(r.total).toBe(3);
    expect(r.summary).toMatchObject({ total: 3, active: 2, missing: 0, linked: 0, waiting: 0 });
    expect(r.contracts).toEqual([{ id: 'CT-1', name: 'Contrato A', count: 2 }, { id: 'CT-2', name: 'Contrato B', count: 1 }]);
    expect(r.statuses).toEqual([{ status: 'ACTIVE', count: 2 }, { status: 'VACATION', count: 1 }]);
    expect(r.sync.configured).toBe(true);
    expect(r.sync.last).toMatchObject({ status: 'ok', fetched: 3, created: 3 });
    expect(r.items[0]).toMatchObject({
      register: '000001', name: 'Colaborador 1', status: 'ACTIVE', contract: { id: 'CT-1', name: 'Contrato A', branch: '01' }, role_title: 'Auxiliar',
      work_shift: { label: 'Segunda a sexta', notation_rule: '5x2' }, hired_on: '2022-03-14', link: { state: 'none', phone: null, user_id: null },
    });
    const names = async (qs: string) => (await list(qs)).json.items.map((i: any) => i.name);
    expect(await names('?q=colaborador 2')).toEqual(['Colaborador 2']);
    expect(await names('?q=000003')).toEqual(['Colaborador 3']);
    expect(await names('?status=VACATION')).toEqual(['Colaborador 2']);
    expect(await names('?contract=CT-2')).toEqual(['Colaborador 3']);
    expect(await names('?view=unlinked')).toHaveLength(3);
    expect(await names('?view=missing')).toEqual([]);
    expect(await names('?q=%25')).toEqual([]);
    expect((await list('?limit=1&offset=1')).json.items.map((i: any) => i.name)).toEqual(['Colaborador 2']);
    expect((await list('?view=qualquer')).status).toBe(400);
  });

  it('o histórico de cargas está disponível para a equipe', async () => {
    const r = await call(app, 'GET', '/v1/admin/collaborators/sync-runs', operator);
    expect(r.json.items[0]).toMatchObject({ trigger: 'schedule', status: 'ok', fetched: 3, created: 3, pagination: 'cabeçalho x-next-cursor' });
    expect((await call(app, 'GET', '/v1/admin/collaborators/sync-runs', w.client)).status).toBe(403);
  });

  it('pedir carga agora: só administrador, entra na fila uma vez', async () => {
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', operator, {})).status).toBe(403);
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', w.admin, {})).status).toBe(202);
    expect((await call(app, 'POST', '/v1/admin/collaborators/sync', w.admin, {})).json.error.code).toBe('sync_in_progress');
    const semIntegracao = makeApp(sql);
    await sql`DELETE FROM sync_runs WHERE status = 'queued'`;
    expect((await call(semIntegracao, 'POST', '/v1/admin/collaborators/sync', w.admin, {})).json.error.code).toBe('not_configured');
    expect((await call(semIntegracao, 'GET', '/v1/admin/collaborators', w.admin)).json.sync.configured).toBe(false);
  });

  it('vincular a um celular novo deixa aguardando; o cadastro como profissional com esse celular faz o vínculo sozinho', async () => {
    const id = await idOf('ext-1');
    expect((await call(app, 'PUT', `/v1/admin/collaborators/${id}/link`, operator, { phone: PHONE_RAW })).status).toBe(403);
    const r = await call(app, 'PUT', `/v1/admin/collaborators/${id}/link`, w.admin, { phone: PHONE_RAW });
    expect(r.json).toEqual({ id, state: 'waiting', phone: PHONE });
    expect((await list('?view=waiting')).json.items.map((i: any) => [i.name, i.link.state, i.link.phone])).toEqual([['Colaborador 1', 'waiting', PHONE]]);
    expect((await list()).json.summary).toMatchObject({ waiting: 1, linked: 0 });

    const reg = await call(app, 'POST', '/v1/me/register', null, { role: 'professional', full_name: 'Colaborador Um', accepted_terms_version: 'v1' }, asIdentity(AUTH_ID, '5527998881122'));
    expect(reg.status).toBe(201);
    const c = (await sql`SELECT user_id, link_phone, linked_at FROM collaborators WHERE id = ${id}`)[0]!;
    expect(c.user_id).toBe(AUTH_ID);
    expect(c.link_phone).toBeNull();
    expect(c.linked_at).not.toBeNull();
    expect((await list('?view=linked')).json.items[0]).toMatchObject({ name: 'Colaborador 1', link: { state: 'linked', user_id: AUTH_ID, user_name: 'Colaborador Um' } });
    expect((await sql`SELECT action FROM audit_logs WHERE action LIKE 'collaborator.%' ORDER BY created_at, id`).map((a) => a.action)).toEqual(['collaborator.linked', 'collaborator.auto_linked']);

    const pros = (await call(app, 'GET', '/v1/admin/professionals?q=Colaborador', w.admin)).json.items;
    expect(pros.find((p: any) => p.id === AUTH_ID)).toMatchObject({ is_collaborator: true });
    const det = (await call(app, 'GET', `/v1/admin/professionals/${AUTH_ID}`, w.admin)).json;
    expect(det.collaborator).toMatchObject({ register: '000001', status: 'ACTIVE', contract: 'Contrato A', role: 'Auxiliar', work_shift: 'Segunda a sexta', hired_on: '2022-03-14' });
    expect((await call(app, 'GET', `/v1/admin/professionals/${w.pro}`, w.admin)).json.collaborator).toBeNull();
  });

  it('vincular a um profissional que já tem conta faz o vínculo na hora', async () => {
    const id = await idOf('ext-2');
    const r = await call(app, 'PUT', `/v1/admin/collaborators/${id}/link`, w.admin, { phone: '(27) 90000-0003' }); // telefone do profissional de teste
    expect(r.json).toEqual({ id, state: 'linked', phone: null });
    expect((await sql`SELECT user_id, link_phone FROM collaborators WHERE id = ${id}`)[0]).toEqual({ user_id: w.pro, link_phone: null });
  });

  it('recusa telefone inválido, de conta que não é profissional, repetido, e colaborador já vinculado', async () => {
    const [a, b] = [await idOf('ext-1'), await idOf('ext-2')];
    const put = (id: string, phone: string) => call(app, 'PUT', `/v1/admin/collaborators/${id}/link`, w.admin, { phone });
    expect((await put(a, '12345678')).json.error.code).toBe('phone_invalid');
    expect((await put(a, '123')).status).toBe(400);
    expect((await put(a, '(27) 90000-0001')).json.error.code).toBe('phone_in_use'); // é de um cliente
    expect((await put(a, '(27) 90000-0005')).json.error.code).toBe('phone_in_use'); // é de um administrador
    expect((await put(a, PHONE_RAW)).status).toBe(200);
    expect((await put(b, '27998881122')).json.error.code).toBe('phone_taken');
    expect((await put(b, '(27) 90000-0003')).status).toBe(200);
    expect((await put(a, '(27) 90000-0004')).status).toBe(200); // reservado pode ser trocado enquanto aguarda
    const c = await idOf('ext-3');
    expect((await put(c, '(27) 90000-0003')).json.error.code).toBe('user_already_linked'); // essa conta já é do ext-2
    expect((await put(b, '(27) 90000-0004')).json.error.code).toBe('already_linked');
    expect((await call(app, 'PUT', '/v1/admin/collaborators/11111111-1111-4111-8111-111111111111/link', w.admin, { phone: PHONE_RAW })).status).toBe(404);
  });

  it('colaborador desligado ou fora da base não pode ser vinculado', async () => {
    f.state.pages = [[raw(1), raw(2, { status: 'FIRED' }), raw(3, { status: 'INACTIVE' })]];
    await doSync(f, { pageSize: 100 });
    for (const ext of ['ext-2', 'ext-3']) {
      expect((await call(app, 'PUT', `/v1/admin/collaborators/${await idOf(ext)}/link`, w.admin, { phone: PHONE_RAW })).json.error.code, ext).toBe('collaborator_left');
    }
    f.state.pages = [[raw(1), raw(2, { status: 'FIRED' })]]; // ext-3 saiu da base
    clock.now = new Date('2026-10-20T12:00:00Z');
    await doSync(f, { pageSize: 100 });
    expect((await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-3')}/link`, w.admin, { phone: PHONE_RAW })).json.error.code).toBe('collaborator_left');
    expect((await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-1')}/link`, w.admin, { phone: PHONE_RAW })).status).toBe(200);
  });

  it('profissional vinculado que é desligado ou sai da base some da busca, com registro; os demais não são afetados', async () => {
    const search = () => call(app, 'GET', `/v1/search/professionals?category=pintor&date=2026-10-20&address_id=${w.address}`, w.client);
    f.state.pages = [[raw(1), raw(2), raw(3)]];
    await doSync(f, { pageSize: 100 });
    await sql`UPDATE users SET phone = '+5527900000003' WHERE id = ${w.pro}`;
    await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-1')}/link`, w.admin, { phone: '(27) 90000-0003' }); // w.pro
    await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-2')}/link`, w.admin, { phone: '(27) 90000-0004' }); // w.pro2
    expect((await search()).json.items).toHaveLength(2);

    f.state.pages = [[raw(1, { status: 'FIRED' }), raw(3)]]; // ext-1 desligado; ext-2 saiu da base
    clock.now = new Date('2026-10-20T12:00:00Z');
    await doSync(f, { pageSize: 100 });
    expect((await sql`SELECT user_id, visible FROM professional_profiles ORDER BY visible, user_id`).map((r) => r.visible)).toEqual([false, false]);
    expect((await search()).json.items).toEqual([]);
    const log = await sql`SELECT actor_id, after FROM audit_logs WHERE action = 'collaborator.auto_hidden' ORDER BY (after->>'name')`;
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ actor_id: null, after: { visible: false, reason: 'Situação FIRED no Protheus', name: 'Colaborador 1' } });
    expect(log[1]!.after).toMatchObject({ reason: 'Saiu da base do Protheus', name: 'Colaborador 2' });
    // a conta continua ativa, e a operação pode exibir de novo se decidir
    expect((await sql`SELECT status FROM users WHERE id = ${w.pro}`)[0]!.status).toBe('active');
    expect((await call(app, 'PUT', `/v1/admin/professionals/${w.pro}/visible`, w.admin, { visible: true })).status).toBe(200);
    // uma nova carga não repete o registro para quem já estava oculto
    clock.now = new Date('2026-10-21T12:00:00Z');
    await doSync(f, { pageSize: 100 });
    expect((await sql`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'collaborator.auto_hidden'`)[0]!.n).toBe(3); // ext-1 voltou a ser ocultado pois foi reexibido
  });

  it('desvincular libera o colaborador e o celular', async () => {
    const id = await idOf('ext-1');
    await call(app, 'PUT', `/v1/admin/collaborators/${id}/link`, w.admin, { phone: PHONE_RAW });
    expect((await call(app, 'DELETE', `/v1/admin/collaborators/${id}/link`, operator)).status).toBe(403);
    expect((await call(app, 'DELETE', `/v1/admin/collaborators/${id}/link`, w.admin)).status).toBe(204);
    expect((await list('?view=unlinked')).json.items).toHaveLength(3);
    expect((await call(app, 'DELETE', `/v1/admin/collaborators/${id}/link`, w.admin)).json.error.code).toBe('not_linked');
    // o celular fica livre para outro colaborador
    expect((await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-2')}/link`, w.admin, { phone: PHONE_RAW })).status).toBe(200);
  });

  it('quem se cadastra como cliente com um celular reservado não é vinculado', async () => {
    await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-1')}/link`, w.admin, { phone: PHONE_RAW });
    await call(app, 'POST', '/v1/me/register', null, { role: 'client', full_name: 'Alguém', accepted_terms_version: 'v1' }, asIdentity(AUTH_ID, '5527998881122'));
    expect((await sql`SELECT user_id, link_phone FROM collaborators WHERE external_id = 'ext-1'`)[0]).toEqual({ user_id: null, link_phone: PHONE });
  });
});

// ------------------------------------------------------------------ lista única de profissionais
describe('lista única: profissionais e colaboradores juntos', () => {
  let app: ReturnType<typeof makeApp>;
  let f: ReturnType<typeof fake>;
  const list = (qs = '', who: string | null = w.admin) => call(app, 'GET', `/v1/admin/professionals${qs}`, who);
  const names = async (qs = '') => (await list(qs)).json.items.map((i: any) => i.full_name).sort();
  const idOf = async (ext: string) => (await sql`SELECT id FROM collaborators WHERE external_id = ${ext}`)[0]!.id as string;

  beforeEach(async () => {
    f = fake([[raw(1), raw(2), raw(3, { status: 'FIRED' }), raw(4), raw(5), raw(6)]]);
    app = makeApp(sql, true, undefined, { easy365: f.client });
    await doSync(f, { pageSize: 100 });
    // ext-1 vira o profissional de teste (conta existente); ext-2 é convidado e ainda não entrou
    await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-1')}/link`, w.admin, { phone: '(27) 90000-0003' });
    await call(app, 'PUT', `/v1/admin/collaborators/${await idOf('ext-2')}/link`, w.admin, { phone: '(27) 99888-1122' });
  });

  it('"Todos" mostra as contas de profissional e os colaboradores convidados que ainda não entraram; a base inteira fica de fora', async () => {
    const r = (await list()).json;
    expect(r.total).toBe(3);
    expect(await names()).toEqual(['Colaborador 2', 'Marcos S.', 'Rafaela T.']);
    expect(r.summary).toMatchObject({ total: 3, approved: 2, visible: 2, prereg: 1, base: 3, from_protheus: 2, suspended: 0, incomplete: 0 });
  });

  it('cada linha diz de onde vem: conta com registro no Protheus, conta direta, ou colaborador aguardando o 1º acesso', async () => {
    const items = (await list()).json.items;
    const by = (n: string) => items.find((i: any) => i.full_name === n);
    expect(by('Marcos S.')).toMatchObject({
      kind: 'professional', is_collaborator: true, kyc_status: 'approved', visible: true,
      collaborator: { register: '000001', contract: 'Contrato A', role: 'Auxiliar', position: 'Operação', status: 'ACTIVE', hired_on: '2022-03-14', link_state: 'linked', link_phone: null },
    });
    expect(by('Marcos S.').offers).toEqual([{ category: 'pintor', rate_cents: 20000 }]);
    expect(by('Rafaela T.')).toMatchObject({ kind: 'professional', is_collaborator: false, collaborator: null });
    const waiting = by('Colaborador 2');
    expect(waiting).toMatchObject({
      kind: 'collaborator', id: await idOf('ext-2'), phone: '+5527998881122', is_collaborator: true, has_profile: false, kyc_status: null, visible: false,
      rating_count: 0, completed_count: 0, offers: [], bookings_total: 0, active_strikes: 0,
      collaborator: { register: '000002', link_state: 'waiting', link_phone: '+5527998881122' },
    });
  });

  it('"Base Protheus" lista só quem ainda pode ser convidado: sem convite, sem conta, ativo e presente na base', async () => {
    await sql`UPDATE collaborators SET missing_since = now() WHERE external_id = 'ext-6'`;
    const r = (await list('?view=base')).json;
    expect(r.items.map((i: any) => i.full_name).sort()).toEqual(['Colaborador 4', 'Colaborador 5']); // 1 e 2 já têm convite/conta, 3 foi desligado, 6 saiu da base
    expect(r.items.every((i: any) => i.kind === 'collaborator' && i.phone === null && i.collaborator.link_state === 'none')).toBe(true);
    expect(r.total).toBe(2);
    expect((await list('?view=prereg')).json.items.map((i: any) => i.full_name)).toEqual(['Colaborador 2']);
  });

  it('origem: Protheus (com conta ou convidado) ou cadastro direto', async () => {
    expect(await names('?origin=protheus')).toEqual(['Colaborador 2', 'Marcos S.']);
    expect(await names('?origin=direct')).toEqual(['Rafaela T.']);
  });

  it('filtros que só valem para quem tem conta tiram os colaboradores da lista', async () => {
    for (const qs of ['?kyc=approved', '?visible=true', '?service=pintor', '?status=active']) expect(await names(qs), qs).toEqual(['Marcos S.', 'Rafaela T.']);
    expect(await names('?kyc=pending')).toEqual([]);
    expect(await names('?kyc=incomplete')).toEqual([]);
    expect(await names('?status=suspended')).toEqual([]);
    expect(await names('?origin=direct&kyc=approved')).toEqual(['Rafaela T.']);
  });

  it('a busca acha pelo nome, matrícula e celular, e respeita onde a pessoa está', async () => {
    expect(await names('?q=Colaborador 2')).toEqual(['Colaborador 2']);
    expect(await names('?q=000002')).toEqual(['Colaborador 2']);
    expect(await names('?q=99888')).toEqual(['Colaborador 2']);
    expect(await names('?q=marc')).toEqual(['Marcos S.']);
    expect(await names('?q=Colaborador 4')).toEqual([]); // está na base, não em "Todos"
    expect(await names('?view=base&q=Colaborador 4')).toEqual(['Colaborador 4']);
    expect(await names('?view=base&q=000005')).toEqual(['Colaborador 5']);
    expect(await names('?q=%25')).toEqual([]);
  });

  it('a paginação percorre as duas fontes sem repetir nem perder ninguém', async () => {
    const seen: string[] = [];
    for (let offset = 0; offset < 4; offset++) {
      const r = (await list(`?limit=1&offset=${offset}`)).json;
      expect(r.total).toBe(3);
      seen.push(...r.items.map((i: any) => `${i.kind}:${i.id}`));
    }
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);
  });

  it('quando o convidado faz o 1º acesso, a linha de colaborador dá lugar à conta, sem duplicar', async () => {
    const AUTH = '55555555-aaaa-4aaa-8aaa-555555555555';
    const before = (await list()).json;
    expect(before.items.filter((i: any) => i.full_name === 'Colaborador 2')).toHaveLength(1);
    await call(app, 'POST', '/v1/me/register', null, { role: 'professional', full_name: 'José Carlos', accepted_terms_version: 'v1' }, asIdentity(AUTH, '5527998881122'));
    const after = (await list()).json;
    expect(after.total).toBe(3);
    expect(after.items.find((i: any) => i.full_name === 'Colaborador 2')).toBeUndefined();
    expect(after.items.find((i: any) => i.id === AUTH)).toMatchObject({ kind: 'professional', has_profile: false, collaborator: { register: '000002', link_state: 'linked' } });
    expect(after.summary).toMatchObject({ incomplete: 1, prereg: 0, from_protheus: 2 });
    expect((await list('?kyc=incomplete')).json.items.map((i: any) => i.id)).toEqual([AUTH]);
  });

  it('salário e ficha médica não aparecem; acesso e validação', async () => {
    const text = JSON.stringify([(await list()).json, (await list('?view=base')).json]);
    expect(text).not.toMatch(/FM-\d|3000\d\d|wage|medical/);
    expect((await list('', operator)).status).toBe(200);
    expect((await list('', w.client)).status).toBe(403);
    expect((await list('', null)).status).toBe(401);
    expect((await list('?origin=xyz')).status).toBe(400);
    expect((await list('?view=xyz')).status).toBe(400);
  });
});
