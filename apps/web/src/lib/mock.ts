import { dayInfo, type DayKind } from '../../../../packages/core/src';

/**
 * Dados de EXEMPLO para os protótipos de página de serviço (rotas /exemplos). Nada disto é real:
 * os rostos são ilustrações e os números são inventados só para mostrar o desenho.
 */
export interface MockPro {
  id: string; name: string; photo: string; rating: number; reviews: number; jobs: number; km: number; district: string; accept: number;
  /** Onde o valor cai dentro da faixa do serviço (0 = mínimo, 1 = máximo). */
  factor: number;
}
export const MOCK_PROS: MockPro[] = [
  { id: 'p1', name: 'Marcos S.', photo: '/exemplos/a2.jpg', rating: 4.9, reviews: 38, jobs: 112, km: 2.1, district: 'Botafogo', accept: 96, factor: 0.55 },
  { id: 'p2', name: 'Patrícia M.', photo: '/exemplos/a1.jpg', rating: 4.8, reviews: 27, jobs: 74, km: 3.4, district: 'Tijuca', accept: 92, factor: 0.35 },
  { id: 'p3', name: 'Rafaela T.', photo: '/exemplos/a3.jpg', rating: 4.9, reviews: 51, jobs: 163, km: 4.8, district: 'Copacabana', accept: 98, factor: 0.75 },
  { id: 'p4', name: 'Diego L.', photo: '/exemplos/a5.jpg', rating: 4.7, reviews: 19, jobs: 41, km: 5.6, district: 'Méier', accept: 88, factor: 0.15 },
  { id: 'p5', name: 'Juliana R.', photo: '/exemplos/a4.jpg', rating: 5.0, reviews: 12, jobs: 29, km: 6.2, district: 'Barra da Tijuca', accept: 100, factor: 0.9 },
  { id: 'p6', name: 'André P.', photo: '/exemplos/a6.jpg', rating: 4.6, reviews: 8, jobs: 17, km: 7.9, district: 'Madureira', accept: 85, factor: 0 },
];

export const MOCK_REVIEWS = [
  { who: 'Condomínio em Botafogo', pro: 'Marcos S.', stars: 5, text: 'Pintou o hall em dois dias. Chegou no horário e mandou as fotos no fim de cada dia.' },
  { who: 'Loja em Copacabana', pro: 'Rafaela T.', stars: 5, text: 'Cuidou do piso e dos móveis antes de pintar e deixou tudo limpo. Vou chamar de novo.' },
  { who: 'Residência na Tijuca', pro: 'Patrícia M.', stars: 4, text: 'Serviço bem feito. Atrasou 20 minutos, avisou antes e compensou ficando até o fim.' },
];

/** Taxa de serviço usada nos exemplos (padrão do sistema: 5%). Na versão real, ela deve vir da API. */
export const FEE_PCT = 5;

/** Diária do profissional dentro da faixa do serviço, arredondada para R$ 10. */
export const proRate = (p: MockPro, minCents: number, maxCents: number) => Math.round((minCents + p.factor * (maxCents - minCents)) / 1000) * 1000;

export interface DayOpt { iso: string; weekday: string; label: string; kind: DayKind; holiday?: string }
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Os próximos dias a partir de amanhã (horário de Brasília), já classificados: dia útil, sábado, domingo ou feriado nacional. */
export function nextDays(n = 8, from: Date = new Date()): DayOpt[] {
  const sp = new Date(from.getTime() - 3 * 3_600_000);
  const out: DayOpt[] = [];
  for (let i = 1; i <= n; i++) {
    const d = new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate() + i));
    const iso = d.toISOString().slice(0, 10);
    const info = dayInfo(iso);
    out.push({ iso, weekday: WD[d.getUTCDay()]!, label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, kind: info.kind, ...(info.holiday ? { holiday: info.holiday } : {}) });
  }
  return out;
}

export const extraPct = (kind: DayKind, p: { saturdayPct: number; holidayPct: number }) => (kind === 'saturday' ? p.saturdayPct : kind === 'sunday_holiday' ? p.holidayPct : 0);
export const withPct = (cents: number, pct: number) => Math.round((cents * (100 + pct)) / 100);
export const feeOf = (subtotalCents: number) => Math.round((subtotalCents * FEE_PCT) / 100);

/** Em quais dias da semana cada profissional de exemplo trabalha (para a grade de escala). */
export const AVAIL: Record<string, string[]> = {
  p1: ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], p2: ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], p3: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],
  p4: ['seg', 'ter', 'qua', 'qui', 'sex'], p5: ['ter', 'qua', 'qui', 'sex', 'sáb'], p6: ['dom', 'seg', 'qua', 'sex', 'sáb'],
};
/** Ângulo (graus) de cada profissional no mapa em anéis: a distância ao centro é a distância real do exemplo. */
export const MAP_ANGLE: Record<string, number> = { p1: -55, p2: 15, p3: 100, p4: 160, p5: 215, p6: 300 };

/** Mapa plano do protótipo G (0 a 100 nos dois eixos; cada unidade vale cerca de 0,3 km). Posições ilustrativas. */
export const KM_PER_UNIT = 0.3;
export interface MockSite { id: string; name: string; x: number; y: number; color: string }
export const MOCK_SITES: MockSite[] = [
  { id: 's1', name: 'Obra Botafogo', x: 62, y: 56, color: '#1f6aae' },
  { id: 's2', name: 'Loja Tijuca', x: 46, y: 34, color: '#6f9a24' },
  { id: 's3', name: 'Condomínio Barra', x: 16, y: 70, color: '#d9822b' },
];
export const MOCK_POS: Record<string, { x: number; y: number }> = {
  p1: { x: 56, y: 63 }, p2: { x: 53, y: 41 }, p3: { x: 73, y: 64 }, p4: { x: 35, y: 37 }, p5: { x: 23, y: 77 }, p6: { x: 11, y: 50 },
};
export const distKm = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * KM_PER_UNIT;
