/**
 * Cliente da API Easy365 (colaboradores vindos do Protheus).
 *
 * Autenticação. A Easy365 tem dois jeitos, e a documentação deles só aceita um nas rotas de colaboradores:
 *  - Bearer (JWT) por `POST /auth/login` com `{ id, secret }`: é o login de PESSOA (id = CPF do colaborador, secret = a senha dele).
 *    É o único declarado para `/collaborators` e, por isso, vem primeiro. O token expira: o cliente entra de novo sozinho se receber 401.
 *  - chave de API (`X-Api-Key`, de uma credencial do tipo API), indicada para integrações, mas documentada só em outras rotas (GED, MV).
 *    Fica como alternativa: usada sozinha se não houver usuário e senha, ou de reserva se o login for recusado.
 *
 * Paginação: a documentação fala em "cursor" mas não diz onde a próxima página é informada. O cliente procura em
 * cabeçalhos, no cabeçalho Link e em campos do corpo, e devolve como encontrou (`pagination`) para ficar registrado.
 */

export interface Easy365Options {
  baseUrl: string;
  clientId?: string;
  clientSecret?: string;
  apiKey?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

export interface CollaboratorPage {
  items: unknown[];
  nextCursor: string | null;
  /** Como o cursor foi identificado (ou "sem sinal de cursor"). */
  pagination: string;
}

/** Estatísticas da API: total de colaboradores e contagem por situação. */
export interface Easy365Stats {
  total: number;
  byStatus: Record<string, number>;
}

export interface Easy365Client {
  /** `createdFrom` (RFC3339) limita aos criados a partir dessa data (filtro `startCreatedAt` da API): é o que permite a carga incremental. */
  listCollaborators(p: { cursor?: string | null; limit: number; createdFrom?: string; log?: LogFn }): Promise<CollaboratorPage>;
  /** Total e contagem por situação (`GET /collaborators/stats`). Nunca lança erro: devolve null se a API não informar. */
  stats?(p?: { log?: LogFn }): Promise<Easy365Stats | null>;
  /**
   * Quantos colaboradores a API tem para esta credencial (a partir de `GET /collaborators/stats`), usado para calcular o
   * percentual da carga. Devolve null se a API não informar; nunca lança erro, porque é só um complemento.
   */
  countCollaborators?(): Promise<number | null>;
}

/** Onde e por que a integração falhou. Nunca contém credenciais. */
export interface ErrorInfo {
  /** login | stats | list | sync */
  step: string;
  /** http_401, timeout, network, invalid_json, no_token, no_cursor, repeated_cursor, max_pages... */
  code: string;
  /** Caminho chamado (com a consulta, sem credenciais). */
  path?: string;
  /** Trecho curto e já sem segredos da resposta de erro da API. */
  snippet?: string;
}

/** Ocorrência para o log: erro que derrubou a carga ou aviso de algo que não impediu a carga. */
export interface IntegrationEvent extends ErrorInfo {
  level: 'error' | 'warning';
  message: string;
  status?: number;
}

export type LogFn = (e: IntegrationEvent) => void;

/** Erro da integração. A mensagem nunca contém credenciais. */
export class Easy365Error extends Error {
  readonly info: ErrorInfo;
  constructor(message: string, readonly status?: number, info?: Partial<ErrorInfo>) {
    super(message);
    this.name = 'Easy365Error';
    this.info = { step: 'sync', code: status ? `http_${status}` : 'error', ...info };
  }
}

/**
 * Tira de um texto qualquer coisa que pareça segredo, antes de ele ir para o log: Bearer e JWT, strings de conexão, valores de
 * senha, segredo, token e chave, CPF e e-mail. Também apaga, literalmente, os segredos informados (a senha da própria integração).
 */
export function redact(text: string, secrets: (string | undefined)[] = []): string {
  let t = text;
  for (const sec of secrets) if (sec && sec.length >= 3) t = t.split(sec).join('[oculto]');
  return t
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [oculto]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt oculto]')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"']*@[^\s"']+/gi, '[conexão oculta]')
    .replace(/("?(?:password|passwd|senha|secret|segredo|token|api[_-]?key|authorization)"?\s*[:=]\s*)("[^"]*"|'[^']*'|(?:Bearer\s+|Basic\s+)?[^\s,;}&]+)/gi, '$1[oculto]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf oculto]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail oculto]');
}

const CURSOR_HEADERS = ['x-next-cursor', 'x-cursor', 'next-cursor', 'x-pagination-cursor', 'x-next-page-token'];
const ITEM_FIELDS = ['items', 'data', 'results', 'collaborators'];
const CURSOR_FIELDS = ['nextCursor', 'next_cursor', 'cursor', 'next'];

const asCursor = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);

/** Extrai a lista e o cursor da próxima página de uma resposta. */
export function extractPage(body: unknown, headers: Pick<Headers, 'get'>): CollaboratorPage {
  let items: unknown[] = [];
  let envelope: Record<string, unknown> | null = null;
  if (Array.isArray(body)) items = body;
  else if (body && typeof body === 'object') {
    envelope = body as Record<string, unknown>;
    const key = ITEM_FIELDS.find((k) => Array.isArray(envelope![k]));
    if (key) items = envelope[key] as unknown[];
  }

  for (const h of CURSOR_HEADERS) {
    const v = asCursor(headers.get(h));
    if (v) return { items, nextCursor: v, pagination: `cabeçalho ${h}` };
  }
  const link = headers.get('link');
  if (link) {
    const m = /<([^>]+)>\s*;\s*rel="?next"?/i.exec(link);
    if (m) {
      try {
        const c = asCursor(new URL(m[1]!, 'https://x.invalid').searchParams.get('cursor'));
        if (c) return { items, nextCursor: c, pagination: 'cabeçalho Link (rel=next)' };
      } catch { /* link malformado: segue procurando */ }
    }
  }
  if (envelope) {
    for (const f of CURSOR_FIELDS) {
      const v = asCursor(envelope[f]);
      if (v) return { items, nextCursor: v, pagination: `campo ${f} do corpo` };
    }
    const nested = envelope.pagination;
    if (nested && typeof nested === 'object') {
      for (const f of CURSOR_FIELDS) {
        const v = asCursor((nested as Record<string, unknown>)[f]);
        if (v) return { items, nextCursor: v, pagination: `campo pagination.${f} do corpo` };
      }
    }
  }
  return { items, nextCursor: null, pagination: 'sem sinal de cursor' };
}

const TOTAL_FIELDS = ['total', 'count', 'totalCount', 'total_count'];
const GROUP_FIELDS = ['byStatus', 'by_status', 'statuses', 'status', 'counts'];
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Lê o total de uma resposta de estatísticas: campo `total` ou a soma das contagens por situação. */
export function extractTotal(body: unknown): number | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  for (const k of TOTAL_FIELDS) if (isCount(o[k])) return o[k] as number;
  for (const k of GROUP_FIELDS) {
    const g = o[k];
    if (Array.isArray(g)) {
      const nums = g.map((x) => (x && typeof x === 'object' ? ['count', 'total', 'quantity', 'value'].map((f) => (x as Record<string, unknown>)[f]).find(isCount) : undefined)).filter(isCount);
      if (nums.length > 0) return nums.reduce((a, b) => a + b, 0);
    } else if (g && typeof g === 'object') {
      const nums = Object.values(g as Record<string, unknown>).filter(isCount);
      if (nums.length > 0) return nums.reduce((a, b) => a + b, 0);
    }
  }
  return null;
}

/** Lê as estatísticas: o total (campo `total` ou soma) e a contagem por situação, quando houver. */
export function extractStats(body: unknown): Easy365Stats | null {
  const total = extractTotal(body);
  if (total === null) return null;
  const o = body as Record<string, unknown>;
  const group = [o.byStatus, o.by_status].find((g) => g && typeof g === 'object' && !Array.isArray(g)) as Record<string, unknown> | undefined;
  const byStatus: Record<string, number> = {};
  if (group) for (const [k, v] of Object.entries(group)) if (isCount(v)) byStatus[k] = v;
  return { total, byStatus };
}

export function createEasy365Client(opts: Easy365Options): Easy365Client {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? (() => new Date());
  const timeoutMs = opts.timeoutMs ?? 8000;
  let token: { value: string; expiresAt: number } | null = null;

  /** Qualquer texto que vá para mensagem, log ou erro passa por aqui: apaga a senha, a chave e o token em uso, e o que parecer segredo. */
  const clean = (t: string) => redact(t, [opts.clientSecret, opts.apiKey, token?.value]);
  const shortPath = (path: string) => clean(path).slice(0, 200);

  /** Trecho curto da resposta de erro da API (só campos de mensagem, ou o começo do texto), sempre sem segredos. */
  async function snippetOf(res: Response): Promise<string | undefined> {
    try {
      const text = await res.text();
      let out = text;
      try {
        const j = JSON.parse(text) as unknown;
        if (j && typeof j === 'object') {
          const parts = ['message', 'error', 'detail', 'title', 'code']
            .map((k) => (j as Record<string, unknown>)[k]).filter((v) => typeof v === 'string' || typeof v === 'number');
          if (parts.length > 0) out = parts.join(' | ');
        }
      } catch { /* não é JSON: usa o texto */ }
      const retry = res.headers.get('retry-after');
      if (retry) out = `retry-after ${retry}s | ${out}`;
      return clean(out).replace(/\s+/g, ' ').trim().slice(0, 300) || undefined;
    } catch {
      return undefined;
    }
  }

  async function send(path: string, init: RequestInit, step: string): Promise<Response> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await doFetch(`${base}${path}`, { ...init, signal: ctl.signal });
    } catch {
      const aborted = ctl.signal.aborted;
      throw new Easy365Error(aborted ? `Tempo esgotado ao chamar ${shortPath(path)}` : `Falha de rede ao chamar ${shortPath(path)}`, undefined, {
        step, code: aborted ? 'timeout' : 'network', path: shortPath(path),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function login(): Promise<string> {
    if (!opts.clientId || !opts.clientSecret) throw new Easy365Error('Credenciais da Easy365 não configuradas', undefined, { step: 'login', code: 'not_configured' });
    const res = await send('/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ id: opts.clientId, secret: opts.clientSecret }),
    }, 'login');
    if (!res.ok) throw new Easy365Error(`Login na Easy365 recusado (HTTP ${res.status})`, res.status, { step: 'login', code: `http_${res.status}`, path: '/auth/login', snippet: await snippetOf(res) });
    const body = (await res.json().catch(() => null)) as { accessToken?: string; accessTokenExpiresAt?: string } | null;
    if (!body?.accessToken) throw new Easy365Error('Login na Easy365 não devolveu o token de acesso', undefined, { step: 'login', code: 'no_token', path: '/auth/login' });
    const exp = body.accessTokenExpiresAt ? Date.parse(body.accessTokenExpiresAt) : NaN;
    token = { value: body.accessToken, expiresAt: Number.isFinite(exp) ? exp - 60_000 : now().getTime() + 5 * 60_000 };
    return token.value;
  }

  const canLogin = Boolean(opts.clientId && opts.clientSecret);
  // Métodos de autenticação em ordem de preferência; passa ao próximo quando a Easy365 recusa o atual.
  const methods: ('login' | 'key')[] = [...(canLogin ? ['login' as const] : []), ...(opts.apiKey ? ['key' as const] : [])];
  let current = 0;
  let loginFailure: Easy365Error | null = null; // por que o login foi recusado (para o erro final, se nada mais funcionar)

  async function authHeaders(step: string, log?: LogFn): Promise<Record<string, string>> {
    for (;;) {
      const method = methods[current];
      if (method === 'key') return { 'x-api-key': opts.apiKey! };
      if (method === 'login') {
        try {
          const t = token && token.expiresAt > now().getTime() ? token.value : await login();
          return { authorization: `Bearer ${t}` };
        } catch (e) {
          // Login recusado e há a chave de API como alternativa: passa a usá-la, registrando o motivo.
          if (e instanceof Easy365Error && (e.status === 401 || e.status === 403) && current + 1 < methods.length) {
            loginFailure = e;
            current += 1;
            log?.({ level: 'warning', step: 'login', code: 'login_rejected', message: `${e.message}; a integração passou a usar a chave de API`, status: e.status, path: e.info.path, snippet: e.info.snippet });
            continue;
          }
          throw e;
        }
      }
      throw new Easy365Error('Credenciais da Easy365 não configuradas', undefined, { step, code: 'not_configured' });
    }
  }

  async function get(path: string, step: string, log?: LogFn, retried = false): Promise<Response> {
    const res = await send(path, { method: 'GET', headers: { accept: 'application/json', ...(await authHeaders(step, log)) } }, step);
    const method = methods[current];
    if (res.status === 401 && method === 'login' && !retried) {
      token = null; // token recusado: entra de novo uma vez
      log?.({ level: 'warning', step, code: 'token_refreshed', message: 'O token foi recusado (HTTP 401) e a integração entrou de novo na Easy365', status: 401, path: shortPath(path) });
      return get(path, step, log, true);
    }
    return res;
  }

  async function statsFn(p?: { log?: LogFn }): Promise<Easy365Stats | null> {
    const log = p?.log;
    try {
      const res = await get('/collaborators/stats', 'stats', log);
      if (!res.ok) {
        log?.({ level: 'warning', step: 'stats', code: `http_${res.status}`, message: `A Easy365 respondeu HTTP ${res.status} em /collaborators/stats`, status: res.status, path: '/collaborators/stats', snippet: await snippetOf(res) });
        return null;
      }
      const body = await res.json().catch(() => undefined);
      const st = body === undefined ? null : extractStats(body);
      if (!st) {
        log?.({
          level: 'warning', step: 'stats', path: '/collaborators/stats',
          code: body === undefined ? 'invalid_json' : 'unexpected_shape',
          message: body === undefined ? 'A rota de estatísticas devolveu uma resposta que não é JSON' : 'A rota de estatísticas não informou o total de colaboradores',
        });
      }
      return st;
    } catch (e) {
      if (e instanceof Easy365Error) log?.({ level: 'warning', step: e.info.step, code: e.info.code, message: e.message, status: e.status, path: e.info.path, snippet: e.info.snippet });
      return null;
    }
  }

  return {
    async listCollaborators({ cursor, limit, createdFrom, log }) {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (createdFrom) qs.set('startCreatedAt', createdFrom);
      if (cursor) qs.set('cursor', cursor);
      const path = `/collaborators?${qs}`;
      const res = await get(path, 'list', log);
      if ((res.status === 401 || res.status === 403) && loginFailure) throw loginFailure; // nada funcionou: o motivo do login é o mais útil
      if (!res.ok) throw new Easy365Error(`A Easy365 respondeu HTTP ${res.status} em /collaborators`, res.status, { step: 'list', code: `http_${res.status}`, path: shortPath(path), snippet: await snippetOf(res) });
      const body = await res.json().catch(() => { throw new Easy365Error('A Easy365 devolveu uma resposta que não é JSON', undefined, { step: 'list', code: 'invalid_json', path: shortPath(path) }); });
      return extractPage(body, res.headers);
    },
    stats: statsFn,
    async countCollaborators() {
      return (await statsFn())?.total ?? null;
    },
  };
}

/**
 * Monta o cliente a partir das variáveis de ambiente do Netlify. Devolve undefined se a integração não estiver configurada.
 *   EASY365_CLIENT_ID e EASY365_CLIENT_SECRET (login que gera o Bearer) ou EASY365_API_KEY; EASY365_API_URL é opcional.
 */
export function easy365FromEnv(get: (name: string) => string | undefined): Easy365Client | undefined {
  const clientId = get('EASY365_CLIENT_ID');
  const clientSecret = get('EASY365_CLIENT_SECRET');
  const apiKey = get('EASY365_API_KEY');
  if (!(clientId && clientSecret) && !apiKey) return undefined;
  return createEasy365Client({ baseUrl: get('EASY365_API_URL') || 'https://easy365-api.fly.dev', clientId, clientSecret, apiKey });
}
