import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, PHOTO_BUCKET, STATUS_LABEL, categoryName, createClient, eventLabel, PAYMENT_STATUS_LABEL, WEEKDAYS, auditLabel, formatSetting, LEVEL_NAME, LEVEL_HELP, COLLABORATOR_STATUS_LABEL, SYNC_STATUS_LABEL, syncCodeLabel, formatSyncLog, SYNC_STEP_LABEL, DAY_KIND_LABEL, dayPriceNote, dayExtraLabel, LEAD_KIND_LABEL, LEAD_STATUS_LABEL, type SyncErrorLog, errorMessage, formatBRL, photoPath } from '../src';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const make = (impl: (url: string, init: RequestInit) => Response | Promise<Response>, token: string | null = 'tok') => {
  const f = vi.fn(async (url: string, init: RequestInit) => impl(url, init));
  return { f, api: createClient({ baseUrl: 'https://api.test/', getToken: () => token, fetch: f as unknown as typeof fetch }) };
};

describe('cliente da API', () => {
  it('envia o token e monta a URL sem barra duplicada', async () => {
    const { f, api } = make(() => json(200, { registered: false, id: 'u', phone: null, next_step: 'register' }));
    await api.me();
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://api.test/v1/me');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('não envia Authorization sem token', async () => {
    const { f, api } = make(() => json(200, { items: [] }), null);
    await api.categories();
    expect((f.mock.calls[0]![1].headers as Record<string, string>).authorization).toBeUndefined();
  });

  it('desembrulha listas e monta a busca com parâmetros', async () => {
    const { f, api } = make(() => json(200, { items: [{ professional_id: 'p1' }] }));
    const r = await api.search({ category: 'pintor', date: '2026-10-20', address_id: 'a1' });
    expect(r).toEqual([{ professional_id: 'p1' }]);
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/search/professionals?category=pintor&date=2026-10-20&address_id=a1');
  });

  it('ignora parâmetros vazios e codifica os demais', async () => {
    const { f, api } = make(() => json(200, { items: [] }));
    await api.adminBookings({ date: '2026-10-20', status: undefined, limit: 10 });
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/admin/bookings?date=2026-10-20&limit=10');
  });

  it('manda JSON no corpo e o método certo', async () => {
    const { f, api } = make(() => json(200, { visible: true }));
    await api.setVisible(true);
    const [, init] = f.mock.calls[0]!;
    expect(init.method).toBe('PUT');
    expect(init.body).toBe('{"visible":true}');
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('transforma o erro da API em ApiClientError com código, detalhes e id da requisição', async () => {
    const { api } = make(() => json(422, { error: { code: 'rate_out_of_range', message: 'Valor fora da faixa', details: { min_cents: 15000 }, request_id: 'req_1' } }));
    const err = await api.saveOffer('pintor', 100).catch((e) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 422, code: 'rate_out_of_range', message: 'Valor fora da faixa', details: { min_cents: 15000 }, requestId: 'req_1' });
    expect(errorMessage(err)).toBe('Valor fora da faixa');
  });

  it('trata falha de rede e resposta sem JSON', async () => {
    const down = createClient({ baseUrl: 'https://x', getToken: () => null, fetch: (async () => { throw new TypeError('x'); }) as unknown as typeof fetch });
    expect(await down.categories().catch((e) => e)).toMatchObject({ code: 'network_error', status: 0 });
    const html = make(() => new Response('<html>erro</html>', { status: 502 }));
    expect(await html.api.me().catch((e) => e)).toMatchObject({ status: 502, code: 'http_error' });
  });

  it('DELETE com 204 não tenta ler corpo', async () => {
    const { api } = make(() => new Response(null, { status: 204 }));
    expect(await api.deleteAddress('a1')).toBeUndefined();
  });

  it('formata reais e traduz todos os estados', () => {
    expect(formatBRL(21000)).toBe('R$ 210,00');
    expect(formatBRL(17072)).toBe('R$ 170,72');
    expect(Object.keys(STATUS_LABEL)).toHaveLength(16);
    expect(errorMessage('x')).toBe('Algo deu errado. Tente novamente.');
  });

  it('monta o caminho da foto no formato exigido pela API e limpa o nome do arquivo', () => {
    expect(PHOTO_BUCKET).toBe('booking-photos');
    expect(photoPath('u1', 'b1', 'foto 1.jpg')).toBe('u1/b1/foto-1.jpg');
    expect(photoPath('u1', 'b1', '../x.jpg')).toBe('u1/b1/..-x.jpg');
    expect(photoPath('u1', 'b1', 'a/b.jpg')).not.toContain('a/b');
  });

  it('traduz serviço, pagamento e histórico para exibição', () => {
    expect(categoryName('pintor')).toBe('Pintor');
    expect(categoryName('ajudante-geral')).toBe('Ajudante geral');
    expect(PAYMENT_STATUS_LABEL.paid).toBe('pago');
    expect(eventLabel('booking.check_in')).toBe('Chegada confirmada');
    expect(eventLabel('booking.created')).toBe('Pedido criado');
    expect(eventLabel('booking.algo_novo')).toBe('algo novo'); // tipo desconhecido não quebra
  });

  it('disponibilidade semanal: chama as rotas certas e usa 1 a 7 (segunda a domingo)', async () => {
    const { f, api } = make(() => json(200, { days: [1, 3], start_time: '06:00', end_time: '20:00' }));
    await api.saveWeekly([1, 3], '06:00', '20:00');
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://api.test/v1/professional/availability/weekly');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ days: [1, 3], start_time: '06:00', end_time: '20:00' });
    expect(WEEKDAYS.map((d) => d.iso)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(WEEKDAYS[0]!.label).toBe('Segunda-feira');
    expect(WEEKDAYS[6]!.label).toBe('Domingo');
    const setup = make(() => json(200, { profile: null, offers: [], weekly: { days: [], start_time: '06:00', end_time: '20:00' } }));
    expect((await setup.api.professionalSetup()).offers).toEqual([]);
    expect(setup.f.mock.calls[0]![0]).toBe('https://api.test/v1/professional/setup');
    const del = make(() => new Response(null, { status: 204 }));
    await del.api.removeOffer('pintor');
    expect(del.f.mock.calls[0]![1].method).toBe('DELETE');
  });

  it('gestão: monta as consultas com filtros e chama as rotas certas', async () => {
    const { f, api } = make(() => json(200, { total: 0, summary: {}, items: [] }));
    await api.adminProfessionals({ q: 'ma rc', kyc: 'pending', visible: false, limit: 20, offset: 40 });
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/admin/professionals?q=ma%20rc&kyc=pending&visible=false&limit=20&offset=40');
    await api.adminClients({ status: 'suspended' });
    expect(f.mock.calls[1]![0]).toBe('https://api.test/v1/admin/clients?status=suspended');
    await api.platformOverview(7);
    expect(f.mock.calls[2]![0]).toBe('https://api.test/v1/admin/platform/overview?days=7');
    await api.suspendUser('u1', 'Fraude');
    expect(f.mock.calls[3]![1].method).toBe('POST');
    expect(JSON.parse(f.mock.calls[3]![1].body as string)).toEqual({ reason: 'Fraude' });
    await api.setConfigValue('client_fee_bps', 800);
    expect(f.mock.calls[4]![0]).toBe('https://api.test/v1/admin/config/client_fee_bps');
    expect(f.mock.calls[4]![1].method).toBe('PUT');
    await api.resetConfigValue('client_fee_bps');
    expect(f.mock.calls[5]![1].method).toBe('DELETE');
    await api.adminProfessionals({ view: 'base', origin: 'protheus' });
    expect(String(f.mock.calls[6]![0])).toBe('https://api.test/v1/admin/professionals?view=base&origin=protheus');
  });

  it('gestão: textos de exibição em português', () => {
    expect(formatSetting(500, 'bps')).toBe('5%');
    expect(formatSetting(1250, 'bps')).toBe('12,5%');
    expect(formatSetting(15, 'minutos')).toBe('15 minutos');
    expect(formatSetting(1, 'horas')).toBe('1 hora');
    expect(formatSetting(300, 'metros')).toBe('300 metros');
    expect(auditLabel('user.suspended')).toBe('Conta suspensa');
    expect(auditLabel('algo.novo')).toBe('algo.novo');
  });

  it('equipe: chama as rotas certas e traduz os níveis', async () => {
    const { f, api } = make(() => json(200, {}));
    await api.adminTeam();
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/admin/team');
    await api.inviteMember({ full_name: 'Beatriz Lopes', phone: '(27) 99888-1122', level: 'operator' });
    expect(f.mock.calls[1]![1].method).toBe('POST');
    expect(JSON.parse(f.mock.calls[1]![1].body as string)).toEqual({ full_name: 'Beatriz Lopes', phone: '(27) 99888-1122', level: 'operator' });
    await api.setMemberLevel('u1', 'owner');
    expect([f.mock.calls[2]![0], f.mock.calls[2]![1].method]).toEqual(['https://api.test/v1/admin/team/members/u1', 'PUT']);
    await api.deactivateMember('u1');
    expect(f.mock.calls[3]![0]).toBe('https://api.test/v1/admin/team/members/u1/deactivate');
    await api.revokeInvite('i1');
    expect(f.mock.calls[4]![1].method).toBe('DELETE');
    await api.acceptInvite();
    expect(f.mock.calls[5]![0]).toBe('https://api.test/v1/admin/accept-invite');
    expect(LEVEL_NAME).toEqual({ owner: 'Administrador', operator: 'Operador' });
    expect(LEVEL_HELP.operator).toMatch(/Não altera equipe/);
    expect(auditLabel('team.invited')).toBe('Convite enviado');
  });

  it('colaboradores: consultas, vínculo e carga manual', async () => {
    const { f, api } = make(() => json(200, { items: [] }));
    await api.adminCollaborators({ q: 'maria', view: 'waiting', contract: 'CT-1', limit: 25, offset: 50 });
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/admin/collaborators?q=maria&view=waiting&contract=CT-1&limit=25&offset=50');
    await api.collaboratorSyncRuns();
    expect(f.mock.calls[1]![0]).toBe('https://api.test/v1/admin/collaborators/sync-runs');
    await api.requestCollaboratorSync();
    expect([f.mock.calls[2]![0], f.mock.calls[2]![1].method]).toEqual(['https://api.test/v1/admin/collaborators/sync', 'POST']);
    expect(JSON.parse(f.mock.calls[2]![1].body as string)).toEqual({ full: false });
    await api.linkCollaborator('c1', '(27) 99888-1122');
    expect([f.mock.calls[3]![0], f.mock.calls[3]![1].method]).toEqual(['https://api.test/v1/admin/collaborators/c1/link', 'PUT']);
    expect(JSON.parse(f.mock.calls[3]![1].body as string)).toEqual({ phone: '(27) 99888-1122' });
    await api.unlinkCollaborator('c1');
    expect(f.mock.calls[4]![1].method).toBe('DELETE');
    await api.requestCollaboratorSync(true);
    expect(JSON.parse(f.mock.calls[5]![1].body as string)).toEqual({ full: true });
    expect(COLLABORATOR_STATUS_LABEL.FIRED).toBe('Desligado');
    expect(SYNC_STATUS_LABEL.error).toBe('Com erro');
    expect(auditLabel('collaborator.auto_linked')).toMatch(/automático/);
  });

  it('log da carga: consulta, nomes legíveis e texto para copiar', async () => {
    const { f, api } = make(() => json(200, { items: [] }));
    await api.collaboratorSyncErrors({ run: 'r1', level: 'error', limit: 20 });
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/admin/collaborators/sync-errors?run=r1&level=error&limit=20');
    expect(syncCodeLabel('http_401')).toBe('HTTP 401');
    expect(syncCodeLabel('timeout')).toBe('Tempo esgotado');
    expect(syncCodeLabel('no_cursor')).toBe('Cursor da próxima página não encontrado');
    expect(syncCodeLabel('algo_novo')).toBe('algo_novo');
    expect(SYNC_STEP_LABEL.write).toBe('Gravação no banco');

    const e = (over: Partial<SyncErrorLog>): SyncErrorLog => ({
      id: 'x', seq: 1, run_id: '3f2a9c10-aaaa-4bbb-8ccc-000000000000', occurred_at: '2026-10-20T06:00:12Z', level: 'error', step: 'list', code: 'http_503',
      message: 'A Easy365 respondeu HTTP 503 em /collaborators', http_status: 503, request_path: '/collaborators?limit=100&cursor=1', page: 2, cursor: '1', attempt: 1, mode: 'full', elapsed_ms: 900,
      details: { snippet: 'retry-after 30s | indisponível' }, ...over,
    });
    expect(formatSyncLog([e({}), e({ level: 'warning', step: 'stats', code: 'network', message: 'Falha de rede', http_status: null, request_path: null, page: null, cursor: null, mode: 'incremental', details: {} })])).toBe(
      '20/10/2026 03:00:12 | ERRO | Leitura de página | http_503 | A Easy365 respondeu HTTP 503 em /collaborators | /collaborators?limit=100&cursor=1 | HTTP 503 | página 2 | cursor 1 | carga 3f2a9c10 | tentativa 1 | completa | resposta: retry-after 30s | indisponível\n' +
      '20/10/2026 03:00:12 | AVISO | Estatísticas | network | Falha de rede | carga 3f2a9c10 | tentativa 1 | incremental',
    );
  });

  it('preço por tipo de dia, políticas e feriados: rotas e textos', async () => {
    const { f, api } = make(() => json(200, { items: [], year: 2026 }));
    await api.quote('pro1', 'pintor', { date: '2026-10-24', address_id: 'a1' });
    expect(f.mock.calls[0]![0]).toBe('https://api.test/v1/bookings/quote');
    expect(JSON.parse((f.mock.calls[0]![1] as RequestInit).body as string)).toEqual({ professional_id: 'pro1', category: 'pintor', date: '2026-10-24', address_id: 'a1' });
    await api.quote('pro1', 'pintor');
    expect(JSON.parse((f.mock.calls[1]![1] as RequestInit).body as string)).toEqual({ professional_id: 'pro1', category: 'pintor' });
    await api.policies();
    expect(f.mock.calls[2]![0]).toBe('https://api.test/v1/policies');
    await api.adminHolidays(2027);
    expect(f.mock.calls[3]![0]).toBe('https://api.test/v1/admin/holidays?year=2027');
    await api.createHoliday({ day: '2026-10-28', name: 'Servidor', uf: 'ES' });
    expect((f.mock.calls[4]![1] as RequestInit).method).toBe('POST');
    await api.deleteHoliday('h1');
    expect([f.mock.calls[5]![0], (f.mock.calls[5]![1] as RequestInit).method]).toEqual(['https://api.test/v1/admin/holidays/h1', 'DELETE']);

    expect(DAY_KIND_LABEL).toEqual({ weekday: 'Dia útil', saturday: 'Sábado', sunday_holiday: 'Domingo ou feriado' });
    expect(dayPriceNote('weekday', 10000)).toBeNull();
    expect(dayPriceNote('saturday', 12500)).toBe('Sábado · +25%');
    expect(dayPriceNote('sunday_holiday', 15000)).toBe('Domingo ou feriado · +50%');
    expect(dayPriceNote('saturday', 11250)).toBe('Sábado · +12,5%');
    expect(dayPriceNote('saturday', 10000)).toBeNull(); // adicional desligado: sem nota
    expect(dayExtraLabel('saturday', 12500)).toBe('Adicional de sábado (+25%)');
    expect(dayExtraLabel('sunday_holiday', 15000)).toBe('Adicional de domingo (+50%)');
    expect(dayExtraLabel('sunday_holiday', 15000, 'Finados')).toBe('Adicional de feriado (Finados, +50%)');
    expect(dayExtraLabel('saturday', 11250)).toBe('Adicional de sábado (+12,5%)');
    expect(dayExtraLabel('weekday', 10000)).toBeNull();
  });

  it('propostas do site: rotas e rótulos', async () => {
    const { f, api } = make(() => json(200, { ok: true, items: [], counts: {} }));
    await api.createLead({ kind: 'empresa', name: 'Maria Souza', phone: '21998765432', city: 'Rio de Janeiro', consent: true });
    expect([f.mock.calls[0]![0], (f.mock.calls[0]![1] as RequestInit).method]).toEqual(['https://api.test/v1/leads', 'POST']);
    expect(JSON.parse((f.mock.calls[0]![1] as RequestInit).body as string)).toMatchObject({ kind: 'empresa', consent: true });
    await api.adminLeads({ status: 'new', q: 'aurora', limit: 50 });
    expect(f.mock.calls[1]![0]).toBe('https://api.test/v1/admin/leads?status=new&q=aurora&limit=50');
    await api.updateLead('l1', { status: 'contacted', note: 'Ligar' });
    expect([f.mock.calls[2]![0], (f.mock.calls[2]![1] as RequestInit).method]).toEqual(['https://api.test/v1/admin/leads/l1', 'PATCH']);
    expect(LEAD_STATUS_LABEL).toEqual({ new: 'Nova', contacted: 'Em contato', won: 'Fechada', lost: 'Perdida', archived: 'Arquivada' });
    expect(LEAD_KIND_LABEL.profissional).toBe('Profissional');
  });
});
