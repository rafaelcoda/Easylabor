'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLive } from '../Live';
import { Banner, DayStrip, Photo, Rating, ServicePicker, Stepper, Verified, brl, brl0 } from './Parts';
import { MOCK_PROS, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';

type Sort = 'rec' | 'price' | 'rating' | 'near';
const SORTS: [Sort, string][] = [['rec', 'Recomendados'], ['price', 'Menor preço'], ['rating', 'Melhor nota'], ['near', 'Mais perto']];

/**
 * Proposta B: busca no estilo de marketplace. Filtros à esquerda, profissionais em lista no centro e, à direita, "Sua equipe":
 * a empresa junta várias pessoas e dias num só pedido. É o que uma loja de cargos não consegue oferecer.
 */
export function ExampleB() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const allDays = useMemo(() => nextDays(45), []);
  const days = allDays.slice(0, 8);
  const [dayIso, setDayIso] = useState(() => days.find((d) => d.kind === 'saturday')?.iso ?? days[0]!.iso);
  const [sort, setSort] = useState<Sort>('rec');
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [minRating, setMinRating] = useState(0);
  const [maxKm, setMaxKm] = useState(0);
  const [team, setTeam] = useState<string[]>([]);
  const [nDays, setNDays] = useState(1);
  const [openFilters, setOpenFilters] = useState(false);

  const day = days.find((d) => d.iso === dayIso) ?? days[0]!;
  const pct = extraPct(day.kind, policies.dayPricing);
  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })), [svc]);
  const limit = maxPrice ?? svc.max_daily_rate_cents;

  const list = useMemo(() => {
    const f = pros.filter((p) => p.rate <= limit && p.rating >= minRating && (maxKm === 0 || p.km <= maxKm));
    const by: Record<Sort, (a: (typeof f)[number], b: (typeof f)[number]) => number> = {
      rec: (a, b) => (b.rating * 20 + b.accept / 5 + b.jobs / 40 - b.km) - (a.rating * 20 + a.accept / 5 + a.jobs / 40 - a.km),
      price: (a, b) => a.rate - b.rate, rating: (a, b) => b.rating - a.rating || b.reviews - a.reviews, near: (a, b) => a.km - b.km,
    };
    return [...f].sort(by[sort]);
  }, [pros, limit, minRating, maxKm, sort]);

  const members = team.map((id) => pros.find((p) => p.id === id)!).filter(Boolean);
  // Vários dias seguidos a partir do escolhido: cada dia entra com o seu próprio adicional (sábado, domingo e feriado custam mais).
  const start = Math.max(0, allDays.findIndex((d) => d.iso === dayIso));
  const span = allDays.slice(start, start + nDays);
  const subtotal = span.reduce((sum, d) => { const px = extraPct(d.kind, policies.dayPricing); return sum + members.reduce((s, p) => s + withPct(p.rate, px), 0); }, 0);
  const mix = [
    [span.filter((d) => d.kind === 'weekday').length, 'dia útil', 'dias úteis'],
    [span.filter((d) => d.kind === 'saturday').length, 'sábado', 'sábados'],
    [span.filter((d) => d.kind === 'sunday_holiday').length, 'domingo ou feriado', 'domingos e feriados'],
  ].filter(([n]) => (n as number) > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(', ');
  const fee = feeOf(subtotal);
  const toggle = (id: string) => setTeam((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const reset = () => { setMaxPrice(null); setMinRating(0); setMaxKm(0); setSort('rec'); };
  const filtered = maxPrice !== null || minRating > 0 || maxKm > 0;

  return (
    <>
      <Banner current="b" />
      <section className="sec page ex">
        <div className="wrap">
          <div className="ex-top">
            <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
            <ServicePicker categories={categories} slug={svc.slug} />
          </div>
          <h1 className="h1s">{svc.name} no Rio de Janeiro</h1>
          <div className="ex-search">
            <div><h2 className="ex-label">Para quando</h2><DayStrip days={days} value={dayIso} onChange={setDayIso} pricing={policies.dayPricing} /></div>
          </div>
          <p className="ex-count" aria-live="polite"><b>{list.length}</b> de {pros.length} profissionais disponíveis em {day.weekday}, {day.label}. Chegada por GPS e fotos do resultado em todas as diárias.</p>

          <div className="ex-b-grid">
            <aside className="ex-filters" aria-label="Filtros">
              <button type="button" className="ex-filters-toggle btn ghost" aria-expanded={openFilters} onClick={() => setOpenFilters((v) => !v)}>Filtros e ordenação{filtered ? ' (ativos)' : ''}</button>
              <div className={`ex-filters-body ${openFilters ? 'open' : ''}`}>
                <fieldset><legend>Ordenar por</legend>
                  {SORTS.map(([k, label]) => <label key={k}><input type="radio" name="sort" checked={sort === k} onChange={() => setSort(k)} /> {label}</label>)}
                </fieldset>
                <fieldset><legend>Diária até {brl0(limit)}</legend>
                  <input type="range" min={svc.min_daily_rate_cents} max={svc.max_daily_rate_cents} step={1000} value={limit} onChange={(e) => setMaxPrice(Number(e.target.value))} aria-label="Diária máxima no dia útil" />
                  <p className="ex-note">Valor do dia útil, sem adicionais.</p>
                </fieldset>
                <fieldset><legend>Nota mínima</legend>
                  {[[0, 'Qualquer nota'], [4.5, '4,5 ou mais'], [4.8, '4,8 ou mais']].map(([v, label]) => <label key={String(v)}><input type="radio" name="rate" checked={minRating === v} onChange={() => setMinRating(v as number)} /> {label}</label>)}
                </fieldset>
                <fieldset><legend>Distância do endereço</legend>
                  {[[0, 'Qualquer distância'], [5, 'Até 5 km'], [8, 'Até 8 km']].map(([v, label]) => <label key={String(v)}><input type="radio" name="km" checked={maxKm === v} onChange={() => setMaxKm(v as number)} /> {label}</label>)}
                </fieldset>
                {filtered && <button type="button" className="ex-link" onClick={reset}>Limpar filtros</button>}
              </div>
            </aside>

            <div className="ex-b-list">
              {list.length === 0 && <p className="ex-empty">Ninguém atende a esses filtros neste dia. <button type="button" className="ex-link" onClick={reset}>Limpar filtros</button> ou <Link href={`/proposta/?servico=${svc.slug}`}>peça uma proposta</Link>.</p>}
              <ul className="ex-rows">
                {list.map((p) => {
                  const on = team.includes(p.id);
                  return (
                    <li key={p.id} className={`ex-row ${on ? 'on' : ''}`}>
                      <Photo pro={p} size={76} />
                      <div className="ex-row-info">
                        <p className="ex-row-name"><b>{p.name}</b> <Verified /></p>
                        <p><Rating pro={p} /></p>
                        <p className="ex-dim">{p.jobs} diárias feitas, aceita {p.accept}% dos pedidos</p>
                        <p className="ex-dim">A {p.km.toFixed(1).replace('.', ',')} km, em {p.district}</p>
                      </div>
                      <div className="ex-row-act">
                        <p className="ex-row-price"><b>{brl0(withPct(p.rate, pct))}</b><span className="ex-dim"> por diária</span></p>
                        {pct > 0 && <p className="ex-tag">{day.holiday ? 'Feriado' : day.kind === 'saturday' ? 'Sábado' : 'Domingo'} +{pct}%</p>}
                        <button type="button" className={`btn ${on ? '' : 'ghost'}`} aria-pressed={on} onClick={() => toggle(p.id)}>{on ? 'Na equipe' : 'Adicionar à equipe'}</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <aside className="ex-team" id="equipe" aria-label="Sua equipe">
              <div className="ex-config">
                <h2>Sua equipe</h2>
                {members.length === 0 ? (
                  <p className="ex-empty-team">Adicione profissionais para montar a equipe: um para um serviço pontual ou vários para uma obra, um condomínio, uma loja.</p>
                ) : (
                  <ul className="ex-members">
                    {members.map((p) => (
                      <li key={p.id}>
                        <Photo pro={p} size={40} />
                        <span><b>{p.name}</b><small>{brl0(withPct(p.rate, pct))} por dia</small></span>
                        <button type="button" onClick={() => toggle(p.id)} aria-label={`Tirar ${p.name} da equipe`}>×</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="ex-days-row"><h3>Quantos dias</h3><Stepper value={nDays} min={1} max={30} onChange={setNDays} label="Quantidade de dias" /></div>
                <p className="ex-note">{span.length > 0 ? `De ${span[0]!.label} a ${span[span.length - 1]!.label}: ${mix}. ` : ''}Sábado, domingo e feriado têm adicional, e a equipe confirma cada data.</p>
                <div className="ex-sum">
                  <dl>
                    <div><dt>{members.length} {members.length === 1 ? 'profissional' : 'profissionais'} por {nDays} {nDays === 1 ? 'dia' : 'dias'}</dt><dd>{brl(subtotal)}</dd></div>
                    <div><dt>Taxa de serviço (5%)</dt><dd>{brl(fee)}</dd></div>
                    <div className="total"><dt>Total estimado</dt><dd>{brl(subtotal + fee)}</dd></div>
                  </dl>
                  <Link className={`btn big ex-wide ${members.length === 0 ? 'off' : ''}`} aria-disabled={members.length === 0} href={`/proposta/?servico=${svc.slug}`}>Pedir proposta da equipe</Link>
                  <p className="ex-note">Sem compromisso. O pagamento é combinado na proposta.</p>
                </div>
              </div>
            </aside>
          </div>
        </div>
        <div className="ex-bar">
          <div><small>{members.length} na equipe</small><b>{brl(subtotal + fee)}</b></div>
          <a className="btn" href="#equipe">Ver equipe</a>
        </div>
      </section>
    </>
  );
}
