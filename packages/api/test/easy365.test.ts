import { describe, expect, it, vi } from 'vitest';
import { Easy365Error, createEasy365Client, easy365FromEnv, extractPage, extractStats, extractTotal, redact, type IntegrationEvent } from '../src/integrations/easy365';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const NOW = new Date('2026-10-20T09:00:00Z');
const LOGIN_OK = (token = 'tok-1', expires = '2026-10-20T10:00:00Z') => json(200, { accessToken: token, accessTokenExpiresAt: expires, refreshToken: 'r', userData: {} });

function make(handler: (url: string, init: RequestInit) => Response | Promise<Response>, extra: Record<string, unknown> = {}) {
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => handler(String(url), init ?? {}));
  const client = createEasy365Client({ baseUrl: 'https://api.test/', clientId: 'svc-eco', clientSecret: 's3cr3t-value', fetch: f as unknown as typeof fetch, now: () => NOW, ...extra });
  return { f, client };
}
const headersOf = (f: ReturnType<typeof make>['f'], i: number) => (f.mock.calls[i]![1]!.headers ?? {}) as Record<string, string>;

describe('cliente Easy365: autenticação', () => {
  it('entra com id e segredo, envia o Bearer e reaproveita o token enquanto vale', async () => {
    const { f, client } = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(200, [{ id: 'a' }])));
    await client.listCollaborators({ limit: 100 });
    await client.listCollaborators({ limit: 100, cursor: 'c2' });
    const urls = f.mock.calls.map((c) => String(c[0]));
    expect(urls).toEqual(['https://api.test/auth/login', 'https://api.test/collaborators?limit=100', 'https://api.test/collaborators?limit=100&cursor=c2']);
    expect(JSON.parse(f.mock.calls[0]![1]!.body as string)).toEqual({ id: 'svc-eco', secret: 's3cr3t-value' });
    expect(headersOf(f, 1).authorization).toBe('Bearer tok-1');
    expect(headersOf(f, 2).authorization).toBe('Bearer tok-1'); // sem novo login
  });

  it('token perto de vencer ou recusado (401) faz novo login uma vez', async () => {
    let n = 0;
    const { f, client } = make((url, init) => {
      if (url.endsWith('/auth/login')) return LOGIN_OK(`tok-${++n}`);
      return (init.headers as Record<string, string>).authorization === 'Bearer tok-2' ? json(200, []) : json(401, { error: 'expirado' });
    });
    await expect(client.listCollaborators({ limit: 10 })).resolves.toMatchObject({ items: [] });
    expect(f.mock.calls.filter((c) => String(c[0]).endsWith('/auth/login'))).toHaveLength(2);
    // segundo 401 seguido: desiste com erro claro, sem ficar em laço
    const bad = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(401, {})));
    await expect(bad.client.listCollaborators({ limit: 10 })).rejects.toMatchObject({ status: 401 });
    expect(bad.f.mock.calls.filter((c) => String(c[0]).endsWith('/auth/login'))).toHaveLength(2);
  });

  it('renova o token quando a validade informada já passou', async () => {
    const { f, client } = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK('tok', '2026-10-20T09:00:30Z') : json(200, []))); // vence em 30 s, menos a folga de 60 s
    await client.listCollaborators({ limit: 10 });
    await client.listCollaborators({ limit: 10 });
    expect(f.mock.calls.filter((c) => String(c[0]).endsWith('/auth/login'))).toHaveLength(2);
  });

  it('falha de login nunca vaza o segredo na mensagem', async () => {
    const { client } = make(() => json(401, { message: 'segredo s3cr3t-value inválido' }));
    const err = await client.listCollaborators({ limit: 10 }).catch((e) => e as Error);
    expect(err).toBeInstanceOf(Easy365Error);
    expect((err as Easy365Error).status).toBe(401);
    expect(String((err as Error).message)).not.toContain('s3cr3t');
    expect((err as Error).message).toMatch(/Login na Easy365 recusado \(HTTP 401\)/);
    const noToken = make((url) => (url.endsWith('/auth/login') ? json(200, {}) : json(200, [])));
    await expect(noToken.client.listCollaborators({ limit: 10 })).rejects.toThrow(/não devolveu o token/);
  });

  it('com só a chave de API, envia X-Api-Key e não tenta login', async () => {
    const f = vi.fn(async () => json(200, []));
    const client = createEasy365Client({ baseUrl: 'https://api.test', apiKey: 'cred.abc', fetch: f as unknown as typeof fetch });
    await client.listCollaborators({ limit: 5 });
    expect(f).toHaveBeenCalledTimes(1);
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>)['x-api-key']).toBe('cred.abc');
    const none = createEasy365Client({ baseUrl: 'https://api.test', fetch: f as unknown as typeof fetch });
    await expect(none.listCollaborators({ limit: 5 })).rejects.toThrow(/não configuradas/);
  });

  it('erros do servidor, rede e resposta que não é JSON viram mensagens claras', async () => {
    const e500 = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(503, {})));
    await expect(e500.client.listCollaborators({ limit: 10 })).rejects.toThrow('A Easy365 respondeu HTTP 503 em /collaborators');
    const net = make((url) => { if (url.endsWith('/auth/login')) return LOGIN_OK(); throw new TypeError('fetch failed: ECONNRESET com s3cr3t-value'); });
    const err = (await net.client.listCollaborators({ limit: 10 }).catch((e) => e)) as Error;
    expect(err.message).toBe('Falha de rede ao chamar /collaborators?limit=10');
    const html = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : new Response('<html>erro</html>', { status: 200 })));
    await expect(html.client.listCollaborators({ limit: 10 })).rejects.toThrow('não é JSON');
  });
});

describe('cliente Easy365: onde está a próxima página', () => {
  const h = (o: Record<string, string> = {}) => new Headers(o);
  it('cabeçalho X-Next-Cursor', () => {
    expect(extractPage([{ id: 1 }], h({ 'x-next-cursor': 'abc' }))).toEqual({ items: [{ id: 1 }], nextCursor: 'abc', pagination: 'cabeçalho x-next-cursor' });
  });
  it('cabeçalho Link com rel=next', () => {
    const r = extractPage([], h({ link: '<https://api.test/collaborators?limit=100&cursor=zzz>; rel="next", <https://x>; rel="prev"' }));
    expect(r.nextCursor).toBe('zzz');
    expect(r.pagination).toMatch(/Link/);
  });
  it('envelope no corpo: items/data e nextCursor/next_cursor/pagination.next', () => {
    expect(extractPage({ items: [1, 2], nextCursor: 'n1' }, h())).toMatchObject({ items: [1, 2], nextCursor: 'n1', pagination: 'campo nextCursor do corpo' });
    expect(extractPage({ data: [1], next_cursor: 'n2' }, h())).toMatchObject({ items: [1], nextCursor: 'n2' });
    expect(extractPage({ results: [1], pagination: { next: 'n3' } }, h())).toMatchObject({ nextCursor: 'n3', pagination: 'campo pagination.next do corpo' });
  });
  it('sem sinal: lista pura sem cursor, cursor vazio e corpo inesperado', () => {
    expect(extractPage([{ id: 1 }], h())).toEqual({ items: [{ id: 1 }], nextCursor: null, pagination: 'sem sinal de cursor' });
    expect(extractPage({ items: [], nextCursor: '' }, h()).nextCursor).toBeNull();
    expect(extractPage('texto', h()).items).toEqual([]);
    expect(extractPage(null, h()).items).toEqual([]);
  });
});

describe('configuração por variáveis de ambiente', () => {
  const env = (o: Record<string, string>) => (n: string) => o[n];
  it('só cria o cliente se houver credencial', () => {
    expect(easy365FromEnv(env({}))).toBeUndefined();
    expect(easy365FromEnv(env({ EASY365_CLIENT_ID: 'x' }))).toBeUndefined(); // faltou o segredo
    expect(easy365FromEnv(env({ EASY365_CLIENT_ID: 'x', EASY365_CLIENT_SECRET: 'y' }))).toBeDefined();
    expect(easy365FromEnv(env({ EASY365_API_KEY: 'k.z' }))).toBeDefined();
  });
});

describe('total de colaboradores (para o percentual da carga)', () => {
  it('lê o campo total ou soma as contagens por situação, em vários formatos', () => {
    expect(extractTotal({ total: 412, byStatus: { ACTIVE: 371 } })).toBe(412);
    expect(extractTotal({ count: 12 })).toBe(12);
    expect(extractTotal({ byStatus: { ACTIVE: 371, FIRED: 11, VACATION: 18 } })).toBe(400);
    expect(extractTotal({ by_status: { ACTIVE: 5, x: 'texto', y: -1 } })).toBe(5);
    expect(extractTotal({ statuses: [{ status: 'ACTIVE', count: 7 }, { status: 'FIRED', total: 3 }] })).toBe(10);
    expect(extractTotal({ total: 0 })).toBe(0);
    for (const bad of [null, undefined, 'texto', 12, [], {}, { total: '412' }, { total: -1 }, { total: 1.5 }, { byStatus: {} }, { byStatus: { A: 'x' } }]) expect(extractTotal(bad), JSON.stringify(bad)).toBeNull();
  });

  it('pergunta à rota de estatísticas, com o mesmo login, e nunca lança erro', async () => {
    const ok = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : url.endsWith('/collaborators/stats') ? json(200, { total: 412 }) : json(200, [])));
    expect(await ok.client.countCollaborators!()).toBe(412);
    expect(String(ok.f.mock.calls[1]![0])).toBe('https://api.test/collaborators/stats');
    expect(headersOf(ok.f, 1).authorization).toBe('Bearer tok-1');

    const forbidden = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(403, {})));
    expect(await forbidden.client.countCollaborators!()).toBeNull();
    const html = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : new Response('<html/>', { status: 200 })));
    expect(await html.client.countCollaborators!()).toBeNull();
    const net = make((url) => { if (url.endsWith('/auth/login')) return LOGIN_OK(); throw new TypeError('rede'); });
    expect(await net.client.countCollaborators!()).toBeNull();
    const noLogin = make(() => json(401, {}));
    expect(await noLogin.client.countCollaborators!()).toBeNull();
  });
});

describe('leitura incremental: filtro por data de criação e estatísticas', () => {
  it('envia startCreatedAt só quando pedido, junto com o cursor', async () => {
    const { f, client } = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(200, [])));
    await client.listCollaborators({ limit: 100 });
    await client.listCollaborators({ limit: 100, createdFrom: '2026-09-30T10:00:00.000Z', cursor: 'c2' });
    const urls = f.mock.calls.map((c) => String(c[0]));
    expect(urls[1]).toBe('https://api.test/collaborators?limit=100');
    expect(urls[2]).toBe('https://api.test/collaborators?limit=100&startCreatedAt=2026-09-30T10%3A00%3A00.000Z&cursor=c2');
  });

  it('lê o total e a contagem por situação; sem total, não há estatística', () => {
    expect(extractStats({ total: 412, byStatus: { ACTIVE: 371, FIRED: 11, junk: 'x' } })).toEqual({ total: 412, byStatus: { ACTIVE: 371, FIRED: 11 } });
    expect(extractStats({ total: 5 })).toEqual({ total: 5, byStatus: {} });
    expect(extractStats({ by_status: { ACTIVE: 2, FIRED: 1 } })).toEqual({ total: 3, byStatus: { ACTIVE: 2, FIRED: 1 } });
    expect(extractStats({})).toBeNull();
    expect(extractStats(null)).toBeNull();
  });

  it('stats() e countCollaborators() usam a rota de estatísticas e nunca lançam erro', async () => {
    const ok = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(200, { total: 7, byStatus: { ACTIVE: 7 } })));
    expect(await ok.client.stats!()).toEqual({ total: 7, byStatus: { ACTIVE: 7 } });
    expect(await ok.client.countCollaborators!()).toBe(7);
    const down = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(500, {})));
    expect(await down.client.stats!()).toBeNull();
    expect(await down.client.countCollaborators!()).toBeNull();
  });
});

describe('redação de segredos', () => {
  it('apaga Bearer, JWT, conexão, valores de senha e chave, CPF, e-mail e os segredos informados', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abc_DEF-123';
    expect(redact(`Authorization: Bearer ${jwt}`)).toBe('Authorization: [oculto]');
    expect(redact(`enviei Bearer ${jwt} no cabeçalho`)).toBe('enviei Bearer [oculto] no cabeçalho');
    expect(redact(`token ${jwt} expirou`)).toBe('token [jwt oculto] expirou');
    expect(redact('falha em postgresql://app:senha123@db.exemplo.com:6543/postgres')).toBe('falha em [conexão oculta]');
    expect(redact('{"password":"abc123","senha": "x y"}')).toBe('{"password":[oculto],"senha": [oculto]}');
    expect(redact('api_key=k.123456&secret: topsecret')).toBe('api_key=[oculto]&secret: [oculto]');
    expect(redact('CPF 123.456.789-09 e 12345678909')).toBe('CPF [cpf oculto] e [cpf oculto]');
    expect(redact('contato joao.silva@apoioecolimp.com ok')).toBe('contato [e-mail oculto] ok');
    expect(redact('a senha é Zebra-77 mesmo', ['Zebra-77'])).toBe('a senha é [oculto] mesmo');
    expect(redact('sem nada sensível: matrícula 000123, contrato CT-1')).toBe('sem nada sensível: matrícula 000123, contrato CT-1');
    expect(redact('ab', ['ab'])).toBe('ab'); // segredo curtíssimo não vira curinga
  });
});

describe('erros estruturados do cliente', () => {
  const failing = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : json(status, body, headers)));

  it('login recusado: etapa, código, caminho e trecho da resposta, sem a senha', async () => {
    const { client } = make(() => json(401, { message: 'Credencial inválida para 123.456.789-09: segredo s3cr3t-value não confere', code: 'BAD_CREDENTIALS' }));
    const err = (await client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error;
    expect(err.info).toMatchObject({ step: 'login', code: 'http_401', path: '/auth/login' });
    expect(err.info.snippet).toBe('Credencial inválida para [cpf oculto]: segredo [oculto] não confere | BAD_CREDENTIALS');
    expect(JSON.stringify([err.message, err.info])).not.toContain('s3cr3t');
  });

  it('erro de HTTP na lista: código, caminho com a consulta e o motivo informado pela API; Retry-After entra no trecho', async () => {
    const a = failing(400, { error: 'limit acima do máximo', code: 'INVALID_LIMIT' });
    const e1 = (await a.client.listCollaborators({ limit: 500, cursor: 'c2' }).catch((e) => e)) as Easy365Error;
    expect(e1.status).toBe(400);
    expect(e1.info).toMatchObject({ step: 'list', code: 'http_400', path: '/collaborators?limit=500&cursor=c2', snippet: 'limit acima do máximo | INVALID_LIMIT' });
    const b = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : new Response('Too many requests', { status: 429, headers: { 'retry-after': '30' } })));
    expect(((await b.client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error).info).toMatchObject({ code: 'http_429', snippet: 'retry-after 30s | Too many requests' });
  });

  it('rede, tempo esgotado, resposta que não é JSON e login sem token', async () => {
    const net = make((url) => { if (url.endsWith('/auth/login')) return LOGIN_OK(); throw new TypeError('fetch failed'); });
    expect(((await net.client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error).info).toMatchObject({ step: 'list', code: 'network', path: '/collaborators?limit=10' });
    const slow = createEasy365Client({
      baseUrl: 'https://api.test', clientId: 'a', clientSecret: 'bbbb', timeoutMs: 20, now: () => NOW,
      fetch: ((_u: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('abort'))))) as unknown as typeof fetch,
    });
    const to = (await slow.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error;
    expect(to.info).toMatchObject({ step: 'login', code: 'timeout', path: '/auth/login' }); // o login já estourou
    const html = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : new Response('<html/>', { status: 200 })));
    expect(((await html.client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error).info).toMatchObject({ step: 'list', code: 'invalid_json' });
    const noTok = make((url) => (url.endsWith('/auth/login') ? json(200, {}) : json(200, [])));
    expect(((await noTok.client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error).info).toMatchObject({ step: 'login', code: 'no_token' });
    const none = createEasy365Client({ baseUrl: 'https://api.test', fetch: vi.fn() as unknown as typeof fetch });
    expect(((await none.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error).info.code).toBe('not_configured');
  });

  it('o token em uso nunca aparece, nem se a API o repetir na resposta de erro', async () => {
    const { client } = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK('tok-super-secreto-9') : json(500, { message: 'falha ao validar tok-super-secreto-9' })));
    const err = (await client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error;
    expect(err.info.snippet).toBe('falha ao validar [oculto]');
    expect(JSON.stringify([err.message, err.info])).not.toContain('super-secreto');
  });

  it('falhas das estatísticas viram avisos no log (e nunca erro); token renovado também é avisado', async () => {
    const events: IntegrationEvent[] = [];
    const log = (e: IntegrationEvent) => events.push(e);
    const s500 = failing(500, { message: 'estatísticas indisponíveis' });
    expect(await s500.client.stats!({ log })).toBeNull();
    const html = make((url) => (url.endsWith('/auth/login') ? LOGIN_OK() : new Response('<html/>', { status: 200 })));
    expect(await html.client.stats!({ log })).toBeNull();
    const shape = failing(200, { nada: 'a ver' });
    expect(await shape.client.stats!({ log })).toBeNull();
    const net = make((url) => { if (url.endsWith('/auth/login')) return LOGIN_OK(); throw new TypeError('x'); });
    expect(await net.client.stats!({ log })).toBeNull();
    expect(events.map((e) => [e.level, e.step, e.code])).toEqual([['warning', 'stats', 'http_500'], ['warning', 'stats', 'invalid_json'], ['warning', 'stats', 'unexpected_shape'], ['warning', 'stats', 'network']]);
    expect(events[0]).toMatchObject({ status: 500, path: '/collaborators/stats', snippet: 'estatísticas indisponíveis' });
    expect(await s500.client.stats!()).toBeNull(); // sem log: continua sem lançar erro

    let n = 0;
    const refresh = make((url, init) => {
      if (url.endsWith('/auth/login')) return LOGIN_OK(`tok-${++n}`);
      return (init.headers as Record<string, string>).authorization === 'Bearer tok-2' ? json(200, { total: 3, byStatus: { ACTIVE: 3 } }) : json(401, {});
    });
    const ev2: IntegrationEvent[] = [];
    expect(await refresh.client.stats!({ log: (e) => ev2.push(e) })).toEqual({ total: 3, byStatus: { ACTIVE: 3 } });
    expect(ev2).toEqual([expect.objectContaining({ level: 'warning', code: 'token_refreshed', status: 401 })]);
  });
});

describe('login e chave de API: qual vale primeiro', () => {
  const both = (handler: (url: string, init: RequestInit) => Response | Promise<Response>) => {
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => handler(String(url), init ?? {}));
    const client = createEasy365Client({ baseUrl: 'https://api.test', apiKey: 'cred.chave-secreta', clientId: '12345678900', clientSecret: 'senha-da-pessoa', fetch: f as unknown as typeof fetch, now: () => NOW });
    return { f, client };
  };
  const hdr = (f: ReturnType<typeof both>['f'], i: number) => ((f.mock.calls[i] as unknown as [string, RequestInit])[1].headers ?? {}) as Record<string, string>;
  const paths = (f: ReturnType<typeof both>['f']) => f.mock.calls.map((c) => String(c[0]).replace('https://api.test', ''));

  it('com login e chave configurados, o login vem primeiro (é o que a documentação garante nas rotas de colaboradores)', async () => {
    const { f, client } = both((url) => (url.endsWith('/auth/login') ? LOGIN_OK('tok-1') : json(200, [])));
    await client.listCollaborators({ limit: 10 });
    expect(paths(f)).toEqual(['/auth/login', '/collaborators?limit=10']);
    expect(hdr(f, 1).authorization).toBe('Bearer tok-1');
    expect(hdr(f, 1)['x-api-key']).toBeUndefined();
  });

  it('login recusado (401 ou 403): avisa e passa a usar a chave de API, sem voltar a tentar o login', async () => {
    for (const status of [401, 403]) {
      const { f, client } = both((url, init) => {
        if (url.endsWith('/auth/login')) return json(status, { message: 'CPF ou senha inválidos' });
        return (init.headers as Record<string, string>)['x-api-key'] ? json(200, [{ id: 'a' }]) : json(401, {});
      });
      const events: IntegrationEvent[] = [];
      const page = await client.listCollaborators({ limit: 10, log: (e) => events.push(e) });
      expect(page.items).toHaveLength(1);
      expect(events).toEqual([expect.objectContaining({ level: 'warning', step: 'login', code: 'login_rejected', status, snippet: 'CPF ou senha inválidos' })]);
      await client.listCollaborators({ limit: 10 });
      expect(paths(f)).toEqual(['/auth/login', '/collaborators?limit=10', '/collaborators?limit=10']); // a 2ª lista já vai direto com a chave
      expect(hdr(f, 2)['x-api-key']).toBe('cred.chave-secreta');
      expect(hdr(f, 2).authorization).toBeUndefined();
    }
  });

  it('só com a chave de API (sem usuário e senha), usa a chave; se for recusada, o erro é claro e a chave não aparece', async () => {
    const f = vi.fn(async () => json(401, { message: 'chave cred.chave-secreta inválida' }));
    const client = createEasy365Client({ baseUrl: 'https://api.test', apiKey: 'cred.chave-secreta', fetch: f as unknown as typeof fetch });
    const err = (await client.listCollaborators({ limit: 10 }).catch((e) => e)) as Easy365Error;
    expect(err.status).toBe(401);
    expect(err.info).toMatchObject({ step: 'list', code: 'http_401', snippet: 'chave [oculto] inválida' });
    expect(f).toHaveBeenCalledTimes(1); // não ficou tentando
    expect(JSON.stringify([err.message, err.info])).not.toContain('chave-secreta');
  });

  it('se nem o login nem a chave funcionam, o erro mostrado é o do login (o mais útil), e o aviso da troca fica no log', async () => {
    const { f, client } = both((url) => (url.endsWith('/auth/login') ? json(401, { message: 'CPF ou senha inválidos' }) : json(401, {})));
    const events: IntegrationEvent[] = [];
    const err = (await client.listCollaborators({ limit: 10, log: (e) => events.push(e) }).catch((e) => e)) as Easy365Error;
    expect(err.message).toBe('Login na Easy365 recusado (HTTP 401)');
    expect(err.info).toMatchObject({ step: 'login', code: 'http_401', snippet: 'CPF ou senha inválidos' });
    expect(events.map((e) => e.code)).toEqual(['login_rejected']);
    expect(paths(f)).toEqual(['/auth/login', '/collaborators?limit=10']);
  });

  it('as estatísticas seguem a mesma ordem e também registram a troca como aviso', async () => {
    const { client } = both((url, init) => {
      if (url.endsWith('/auth/login')) return json(401, {});
      return (init.headers as Record<string, string>)['x-api-key'] ? json(200, { total: 4, byStatus: { ACTIVE: 4 } }) : json(401, {});
    });
    const events: IntegrationEvent[] = [];
    expect(await client.stats!({ log: (e) => events.push(e) })).toEqual({ total: 4, byStatus: { ACTIVE: 4 } });
    expect(events.map((e) => e.code)).toEqual(['login_rejected']);
  });
});
