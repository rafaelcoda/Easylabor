'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { Category } from '../../../../../packages/client/src';
import { priceRange } from '@/lib/format';
import { extraPct, type DayOpt, type MockPro } from '@/lib/mock';

export const brl = (cents: number) => `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const brl0 = (cents: number) => (cents % 100 === 0 ? `R$ ${(cents / 100).toLocaleString('pt-BR')}` : brl(cents));
const stars = (n: number) => n.toFixed(1).replace('.', ',');

/** Lê da URL se as fotos reais estão ligadas (?fotos=reais). */
export function usePhotoMode(): boolean {
  return useSearchParams().get('fotos') === 'reais';
}

const OPTIONS: [string, string][] = [['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['e', 'E'], ['f', 'F'], ['g', 'G']];

export function Banner({ current }: { current: string }) {
  const sp = useSearchParams(); const path = usePathname();
  const real = usePhotoMode();
  const servico = sp.get('servico');
  const q = (fotos: boolean) => { const p = new URLSearchParams(); if (servico) p.set('servico', servico); if (fotos) p.set('fotos', 'reais'); const t = p.toString(); return t ? `?${t}` : ''; };
  return (
    <div className="ex-banner" role="note">
      <div className="wrap ex-banner-in">
        <p><b>Protótipo de design.</b> Profissionais, avaliações, distâncias e valores são ilustrativos, e nada aqui é enviado. O serviço, a descrição e os adicionais de dia são os reais.</p>
        <nav className="ex-banner-links" aria-label="Propostas">
          <span>Proposta:</span>
          {OPTIONS.map(([k, label]) => <Link key={k} href={`/exemplos/${k}/${q(real)}`} aria-current={k === current ? 'page' : undefined} className={k === current ? 'cur' : ''}>{label}</Link>)}
          <Link href={`${path}${q(!real)}`}>{real ? 'Ver com desenhos' : 'Ver com fotos'}</Link>
        </nav>
      </div>
    </div>
  );
}

/**
 * Troca o serviço mostrado só na URL, sem pedir nada ao servidor: em site estático, navegar pelo roteador para a mesma página com outro
 * ?servico= busca dados que a hospedagem não tem. O Next acompanha o history.replaceState e atualiza o useSearchParams.
 */
export function setServico(sp: URLSearchParams | { toString(): string }, slug: string) {
  const p = new URLSearchParams(sp.toString()); p.set('servico', slug);
  window.history.replaceState(null, '', `${window.location.pathname}?${p.toString()}`);
}

/** Troca o serviço mostrado, mantendo a mesma proposta de página. */
export function ServicePicker({ categories, slug }: { categories: Category[]; slug: string }) {
  const sp = useSearchParams();
  return (
    <label className="ex-picker">Serviço de exemplo
      <select value={slug} onChange={(e) => setServico(sp, e.target.value)}>
        {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
    </label>
  );
}

/** Foto do profissional. Com ?fotos=reais lê /exemplos/fotos/<id>.jpg; se o arquivo não existir, volta ao desenho. */
export function Pic({ pro, size, className }: { pro: MockPro; size?: number; className?: string }) {
  const real = usePhotoMode();
  return (
    <img
      className={className ?? 'ex-photo'} src={real ? `/exemplos/fotos/${pro.id}.jpg` : pro.photo} alt={`${real ? 'Foto' : 'Ilustração'} de exemplo para ${pro.name}`}
      width={size ?? 220} height={size ?? 220} style={size ? { width: size, height: size } : undefined}
      onError={(e) => { const el = e.currentTarget; if (el.dataset.fb !== '1') { el.dataset.fb = '1'; el.src = pro.photo; } }}
    />
  );
}
export const Photo = ({ pro, size = 56 }: { pro: MockPro; size?: number }) => <Pic pro={pro} size={size} />;

export function Rating({ pro }: { pro: MockPro }) {
  return (
    <span className="ex-rating" aria-label={`Nota ${stars(pro.rating)} em ${pro.reviews} avaliações`}>
      <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M10 1.6l2.5 5.3 5.8.8-4.2 4 1 5.8L10 14.8 4.9 17.5l1-5.8-4.2-4 5.8-.8z" fill="currentColor" /></svg>
      <b>{stars(pro.rating)}</b> <span className="ex-dim">({pro.reviews})</span>
    </span>
  );
}

export const Verified = () => <span className="ex-verified" title="Documentos conferidos pela equipe">Verificado</span>;

/** Faixa de dias: cada um mostra o tipo do dia (dia útil, sábado, feriado) e o adicional que ele traz. */
export function DayStrip({ days, value, onChange, pricing }: { days: DayOpt[]; value: string; onChange: (iso: string) => void; pricing: { saturdayPct: number; holidayPct: number } }) {
  return (
    <div className="ex-days" role="radiogroup" aria-label="Dia do serviço">
      {days.map((d) => {
        const pct = extraPct(d.kind, pricing);
        return (
          <button key={d.iso} type="button" role="radio" aria-checked={value === d.iso} className={`ex-day ${value === d.iso ? 'on' : ''}`} onClick={() => onChange(d.iso)}>
            <span className="ex-day-w">{d.weekday}</span>
            <span className="ex-day-d">{d.label}</span>
            <span className={`ex-day-t ${pct > 0 ? 'x' : ''}`}>{d.holiday ? 'Feriado' : pct > 0 ? `+${pct}%` : 'Dia útil'}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="ex-step" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Diminuir">−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Aumentar">+</button>
    </div>
  );
}

export const dayLabelLong = (d: DayOpt) => `${d.weekday}, ${d.label}`;


/** Pictograma simples de cada serviço (linha, na cor do texto). Serviços novos usam o ícone genérico. */
export function ServiceIcon({ slug }: { slug: string }) {
  const common = { viewBox: '0 0 24 24', width: 26, height: 26, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
  if (slug === 'pintor') return <svg {...common}><rect x="3" y="3" width="14" height="6" rx="1.5" /><path d="M17 6h3v5h-9v3" /><rect x="9.5" y="14" width="3" height="7" rx="1" /></svg>;
  if (slug === 'diarista') return <svg {...common}><path d="M5 9h14l-1.5 11a1.5 1.5 0 0 1-1.5 1.3H8A1.5 1.5 0 0 1 6.5 20z" /><path d="M8 9a4 4 0 0 1 8 0" /><circle cx="10" cy="15" r="1" /><circle cx="14" cy="17" r="1" /></svg>;
  if (slug === 'ajudante-geral') return <svg {...common}><path d="M12 3l8 4v10l-8 4-8-4V7z" /><path d="M4 7l8 4 8-4" /><path d="M12 11v10" /></svg>;
  return <svg {...common}><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M9 8V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2" /><path d="M3 13h18" /></svg>;
}

/** Escolha do serviço em cards (nome, descrição curta e faixa da diária). Mantém o restante da URL, como as fotos. */
export function ServiceCards({ categories, slug }: { categories: Category[]; slug: string }) {
  const sp = useSearchParams();
  const go = (next: string) => setServico(sp, next);
  return (
    <div className="ex-svc-wrap">
      <h2 className="ex-label">Escolha o serviço</h2>
      <div className="ex-svc-cards" role="radiogroup" aria-label="Serviço">
        {categories.map((c) => {
          const on = c.slug === slug;
          return (
            <button key={c.slug} type="button" role="radio" aria-checked={on} className={`ex-svc ${on ? 'on' : ''}`} onClick={() => go(c.slug)}>
              <span className="ex-svc-icon"><ServiceIcon slug={c.slug} /></span>
              <span className="ex-svc-name">{c.name}</span>
              <span className="ex-svc-desc">{c.description ?? 'Profissional por diária.'}</span>
              <span className="ex-svc-price">Diária de {priceRange(c.min_daily_rate_cents, c.max_daily_rate_cents)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
