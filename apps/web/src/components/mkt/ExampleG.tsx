'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLive } from '../Live';
import { Banner, DayStrip, Pic, Rating, ServicePicker, Stepper, Verified, brl, brl0 } from './Parts';
import { MOCK_POS, MOCK_PROS, MOCK_SITES, distKm, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';

/**
 * Proposta G: mapa de obras. A empresa tem vários endereços (uma obra, uma loja, um condomínio). No mapa aparecem os endereços e os
 * profissionais; ela escolhe uma obra, vê quem está mais perto dela e monta a equipe de cada endereço, com o total das obras somado.
 */
export function ExampleG() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const allDays = useMemo(() => nextDays(45), []);
  const days = allDays.slice(0, 8);
  const [dayIso, setDayIso] = useState(() => days.find((d) => d.kind === 'weekday')?.iso ?? days[0]!.iso);
  const [nDays, setNDays] = useState(3);
  const [active, setActive] = useState('s1');
  const [need, setNeed] = useState<Record<string, number>>({ s1: 2, s2: 1, s3: 1 });
  const [teams, setTeams] = useState<Record<string, string[]>>({ s1: [], s2: [], s3: [] });

  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })), [svc]);
  const site = MOCK_SITES.find((s) => s.id === active)!;
  const siteOf = (pid: string) => MOCK_SITES.find((s) => teams[s.id]!.includes(pid)) ?? null;
  const assign = (pid: string) => setTeams((cur) => {
    const inActive = cur[active]!.includes(pid);
    const next: Record<string, string[]> = {};
    for (const s of MOCK_SITES) next[s.id] = cur[s.id]!.filter((x) => x !== pid);
    if (!inActive) next[active] = [...next[active]!, pid];
    return next;
  });

  const start = Math.max(0, allDays.findIndex((d) => d.iso === dayIso));
  const span = allDays.slice(start, start + nDays);
  const first = extraPct(span[0]?.kind ?? 'weekday', policies.dayPricing);
  const costOf = (sid: string) => span.reduce((sum, d) => { const px = extraPct(d.kind, policies.dayPricing); return sum + teams[sid]!.reduce((s, id) => s + withPct(pros.find((p) => p.id === id)!.rate, px), 0); }, 0);
  const lines = MOCK_SITES.filter((s) => teams[s.id]!.length > 0).map((s) => ({ s, n: teams[s.id]!.length, sum: costOf(s.id) }));
  const subtotal = lines.reduce((t, l) => t + l.sum, 0);
  const fee = feeOf(subtotal);
  const people = lines.reduce((t, l) => t + l.n, 0);
  const sorted = [...pros].sort((a, b) => distKm(MOCK_POS[a.id]!, site) - distKm(MOCK_POS[b.id]!, site));
  const team = teams[active]!;

  return (
    <>
      <Banner current="g" />
      <section className="sec page ex">
        <div className="wrap">
          <div className="ex-top">
            <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
            <ServicePicker categories={categories} slug={svc.slug} />
          </div>
          <h1 className="h1s">{svc.name} para cada uma das suas obras</h1>
          <p className="ex-sub">Tem mais de um endereço? Escolha a obra, veja quem está mais perto dela e monte a equipe de cada uma. O total das obras aparece somado.</p>
          <div className="ex-g-when">
            <div><h2 className="ex-label">Começa em</h2><DayStrip days={days} value={dayIso} onChange={setDayIso} pricing={policies.dayPricing} /></div>
            <div><h2 className="ex-label">Quantos dias seguidos</h2><Stepper value={nDays} min={1} max={30} onChange={setNDays} label="Quantidade de dias" /></div>
          </div>

          <div className="ex-c-grid">
            <div className="ex-c-mapwrap">
              <div className="ex-map ex-g-map" role="group" aria-label="Mapa das obras, ilustrativo">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <rect width="100" height="100" fill="#e4eff5" />
                  <path d="M62 100 C 70 88, 90 86, 100 66 L100 100 Z" fill="#cde3ee" />
                  {['M0 22 L100 40', 'M0 58 L100 48', 'M30 0 L40 100', 'M70 0 L58 100', 'M0 84 L60 70'].map((d) => <path key={d} d={d} stroke="#fff" strokeWidth="6" fill="none" vectorEffect="non-scaling-stroke" />)}
                  {['M0 22 L100 40', 'M0 58 L100 48', 'M30 0 L40 100', 'M70 0 L58 100', 'M0 84 L60 70'].map((d) => <path key={`l${d}`} d={d} stroke="#d3e3ec" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />)}
                  {MOCK_SITES.flatMap((s) => teams[s.id]!.map((id) => (
                    <line key={`${s.id}-${id}`} x1={MOCK_POS[id]!.x} y1={MOCK_POS[id]!.y} x2={s.x} y2={s.y} stroke={s.color} strokeWidth="2.5" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                  )))}
                </svg>
                {MOCK_SITES.map((s) => (
                  <button key={s.id} type="button" aria-pressed={s.id === active} aria-label={`${s.name}, ${teams[s.id]!.length} de ${need[s.id]} escolhidos`} className={`ex-site ${s.id === active ? 'on' : ''}`} style={{ left: `${s.x}%`, top: `${s.y}%`, ['--c' as string]: s.color }} onClick={() => setActive(s.id)}>
                    <i /><span>{s.name}</span>
                  </button>
                ))}
                {pros.map((p) => {
                  const own = siteOf(p.id);
                  return (
                    <button key={p.id} type="button" aria-label={`${p.name}, ${brl0(withPct(p.rate, first))}${own ? `, na ${own.name}` : ''}`} className={`ex-pin ex-g-pin ${own ? 'assigned' : ''} ${own?.id === active ? 'on' : ''}`} style={{ left: `${MOCK_POS[p.id]!.x}%`, top: `${MOCK_POS[p.id]!.y}%`, ...(own ? { ['--c' as string]: own.color } : {}) }} onClick={() => assign(p.id)}>
                      <Pic pro={p} size={28} className="ex-pin-photo" /><b>{brl0(withPct(p.rate, first))}</b>
                    </button>
                  );
                })}
              </div>
              <p className="ex-note">Mapa ilustrativo. Toque em uma obra para escolher onde montar a equipe e em um profissional para colocá-lo nela.</p>
            </div>

            <div className="ex-c-side">
              <div className="ex-g-tabs" role="tablist" aria-label="Obras">
                {MOCK_SITES.map((s) => (
                  <button key={s.id} type="button" role="tab" aria-selected={s.id === active} className={`ex-g-tab ${s.id === active ? 'on' : ''}`} style={{ ['--c' as string]: s.color }} onClick={() => setActive(s.id)}>
                    <i /><span>{s.name}</span><b>{teams[s.id]!.length}/{need[s.id]}</b>
                  </button>
                ))}
              </div>

              <div className="ex-config ex-g-card">
                <div className="ex-d-row"><span>Pessoas na {site.name}</span><Stepper value={need[active]!} min={1} max={20} onChange={(n) => setNeed((c) => ({ ...c, [active]: n }))} label={`Pessoas necessárias na ${site.name}`} /></div>
                <p className="ex-note ex-g-prog">{team.length >= need[active]! ? `Equipe completa: ${team.length} de ${need[active]}.` : `${team.length} de ${need[active]} escolhidas. Faltam ${need[active]! - team.length}.`}</p>
                <ul className="ex-g-list">
                  {sorted.map((p, i) => {
                    const own = siteOf(p.id); const here = own?.id === active; const d = distKm(MOCK_POS[p.id]!, site);
                    return (
                      <li key={p.id} className={here ? 'on' : ''}>
                        <Pic pro={p} size={44} />
                        <span className="ex-c-info"><b>{p.name}</b> <Verified />{i === 0 && <em className="ex-tag">Mais perto</em>}<br /><Rating pro={p} /> <span className="ex-dim">a {d.toFixed(1).replace('.', ',')} km da obra</span>{own && !here && <small className="ex-g-else"> está na {own.name}</small>}</span>
                        <span className="ex-c-price"><b>{brl0(withPct(p.rate, first))}</b><small> no 1º dia</small></span>
                        <button type="button" className={`btn ${here ? '' : 'ghost'} ex-g-btn`} aria-pressed={here} onClick={() => assign(p.id)}>{here ? 'Na obra' : own ? 'Mover para cá' : 'Adicionar'}</button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="ex-config ex-c-sum" id="obras">
                <h2>Suas obras</h2>
                {lines.length === 0 ? <p className="ex-empty-team">Escolha uma obra e adicione profissionais a ela.</p> : (
                  <ul className="ex-e-lines">
                    {lines.map((l) => <li key={l.s.id}><span><b><i className="ex-dot" style={{ background: l.s.color }} />{l.s.name}</b><small>{l.n} {l.n === 1 ? 'pessoa' : 'pessoas'} por {nDays} {nDays === 1 ? 'dia' : 'dias'}</small></span><span>{brl0(l.sum)}</span></li>)}
                  </ul>
                )}
                <div className="ex-sum">
                  <dl>
                    <div><dt>{people} {people === 1 ? 'pessoa' : 'pessoas'} em {lines.length} {lines.length === 1 ? 'obra' : 'obras'}</dt><dd>{brl(subtotal)}</dd></div>
                    <div><dt>Taxa de serviço (5%)</dt><dd>{brl(fee)}</dd></div>
                    <div className="total"><dt>Total estimado</dt><dd>{brl(subtotal + fee)}</dd></div>
                  </dl>
                  <Link className={`btn big ex-wide ${people === 0 ? 'off' : ''}`} aria-disabled={people === 0} href={`/proposta/?servico=${svc.slug}`}>Pedir proposta das obras</Link>
                  <p className="ex-note">Sem compromisso. A equipe confirma cada data e o pagamento é combinado na proposta.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="ex-bar"><div><small>{people} {people === 1 ? 'pessoa' : 'pessoas'} em {lines.length} {lines.length === 1 ? 'obra' : 'obras'}</small><b>{brl(subtotal + fee)}</b></div><a className="btn" href="#obras">Ver obras</a></div>
      </section>
    </>
  );
}
