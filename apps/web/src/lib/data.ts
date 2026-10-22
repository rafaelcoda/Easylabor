import { createClient, type Category, type PolicySummary } from '../../../../packages/client/src';
import { DEFAULT_CONFIG, policySummary } from '../../../../packages/core/src';
import { API_URL } from './site';

export const api = createClient({ baseUrl: API_URL, getToken: async () => null });

/**
 * Serviços de reserva, usados só se a API estiver fora do ar na hora de montar o site ou de carregar a página.
 * Os textos seguem os iniciais cadastrados no painel; a API é sempre a fonte verdadeira.
 */
export const FALLBACK_CATEGORIES: Category[] = [
  {
    slug: 'pintor', name: 'Pintor', min_daily_rate_cents: 15000, max_daily_rate_cents: 35000, min_photos_checkout: 2, checklist: [],
    description: 'Pintura de paredes e tetos, com preparo da superfície e acabamento.', hours_per_day: 8,
    includes: ['Mão de obra do profissional', 'Proteção de móveis e piso antes de pintar', 'Aplicação da tinta', 'Limpeza final do local', 'Check-in por GPS e fotos do resultado'],
    client_provides: ['Tinta, massa e demais materiais', 'Andaimes e equipamentos de grande porte, quando necessários'],
  },
  {
    slug: 'diarista', name: 'Diarista', min_daily_rate_cents: 10000, max_daily_rate_cents: 25000, min_photos_checkout: 1, checklist: [],
    description: 'Limpeza e organização de residências, escritórios e áreas comuns.', hours_per_day: 8,
    includes: ['Mão de obra do profissional', 'Limpeza geral dos ambientes combinados', 'Check-in por GPS e fotos do resultado'],
    client_provides: ['Produtos de limpeza e materiais', 'Equipamentos de limpeza (aspirador, vassoura, rodo)'],
  },
  {
    slug: 'ajudante-geral', name: 'Ajudante geral', min_daily_rate_cents: 10000, max_daily_rate_cents: 22000, min_photos_checkout: 1, checklist: [],
    description: 'Apoio em carga e descarga, mudanças, organização e serviços gerais.', hours_per_day: 8,
    includes: ['Mão de obra do profissional', 'Check-in por GPS e fotos do serviço'],
    client_provides: ['Ferramentas e equipamentos', 'EPIs específicos da atividade, quando exigidos'],
  },
];

async function getJson<T>(path: string): Promise<T | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: ctl.signal, headers: { accept: 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Serviços ativos (na montagem do site). Se a API não responder, usa os de reserva. */
export async function loadCategories(): Promise<Category[]> {
  const r = await getJson<{ items: Category[] }>('/v1/categories');
  return r && Array.isArray(r.items) && r.items.length > 0 ? r.items : FALLBACK_CATEGORIES;
}

/** Regras em texto (na montagem do site). Se a API não responder, usa as do núcleo com a configuração padrão. */
export async function loadPolicies(): Promise<PolicySummary> {
  const r = await getJson<PolicySummary>('/v1/policies');
  return r && Array.isArray(r.items) && r.items.length > 0 ? r : policySummary(DEFAULT_CONFIG);
}
