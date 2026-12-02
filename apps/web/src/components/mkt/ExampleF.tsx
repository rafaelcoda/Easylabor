'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useLive } from '../Live';
import { Banner, Pic, Rating, ServiceCards, Verified, brl, brl0 } from './Parts';
import { AVAIL, MAP_ANGLE, MOCK_PROS, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';

const KM = 34;

/**
 * Proposta F: mapa mais escala. Como na C, o mapa mostra quem está perto. Ao tocar numa pessoa, o painel mostra a semana dela, com o preço
 * de cada dia, e a empresa marca os dias que precisa. Os marcadores mostram quantos dias cada um já tem na escala.
 */
export function ExampleF() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const days = useMemo(() => nextDays(8), []);
  const [sel, setSel] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [km, setKm] = useState(0);
  // Trocar de serviço troca a equipe e os valores: a escala anterior não vale mais.
  useEffect(() => { setPicked(new Set()); setSel(null); }, [svc.slug]);

  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })), [svc]);
  const shown = pros.filter((p) => km === 0 || p.km <= km).sort((a, b) => a.km - b.km);
  const focus = pros.find((p) => p.id === sel) ?? null;
  const k = (pid: string, iso: string) => `${pid}|${iso}`;
  const toggle = (key: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const weekdaysOf = (pid: string) => days.filter((d) => d.kind === 'weekday' && AVAIL[pid]!.includes(d.weekday));
  const week = (pid: string) => {
    const cells = weekdaysOf(pid).map((d) => k(pid, d.iso));
    setPicked((cur) => { const n = new Set(cur); const all = cells.every((c) => n.has(c)); cells.forEach((c) => (all ? n.delete(c) : n.add(c))); return n; });
  };
  const rows = pros.map((p) => {
    const ds = days.filter((d) => picked.has(k(p.id, d.iso)));
    return { p, ds, sum: ds.reduce((s, d) => s + withPct(p.rate, extraPct(d.kind, policies.dayPricing)), 0) };
  }).filter((r) => r.ds.length > 0);
  const count = rows.reduce((s, r) => s + r.ds.length, 0);
  const subtotal = rows.reduce((s, r) => s + r.sum, 0);
  const fee = feeOf(subtotal);

  return (
    <>
      <Banner current="f" />
      <section className="sec page ex">
        <div className="wrap">
          <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
          <h1 className="h1s">{svc.name}: escolha no mapa, marque os dias</h1>
          <p className="ex-sub">Toque em um marcador para ver a semana da pessoa e marcar os dias em que você precisa dela. O número no marcador mostra quantos dias ela já tem na sua escala.</p>
          <ServiceCards categories={categories} slug={svc.slug} />
          <div className="ex-chips ex-c-filter" role="radiogroup" aria-label="Distância">
            {[[0, 'Qualquer distância'], [5, 'Até 5 km'], [8, 'Até 8 km']].map(([v, l]) => (
              <button key={String(v)} type="button" role="radio" aria-checked={km === v} className={`ex-chip ${km === v ? 'on' : ''}`} onClick={() => { setKm(v as number); setSel(null); }}>{l}</button>
            ))}
          </div>

          <div className="ex-c-grid">
            <div className="ex-c-mapwrap">
              <div className="ex-map" role="group" aria-label="Mapa de distância, ilustrativo">
                <svg viewBox="0 0 600 600" aria-hidden="true">
                  <defs><radialGradient id="exf" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#f4f9fc" /><stop offset="1" stopColor="#dcebf3" /></radialGradient></defs>
                  <rect width="600" height="600" fill="url(#exf)" />
                  {[0.5, 1].map((t) => <line key={t} x1={t === 1 ? 0 : 300} y1={t === 1 ? 300 : 0} x2={t === 1 ? 600 : 300} y2={t === 1 ? 300 : 600} stroke="#c9dde9" strokeWidth="1.5" strokeDasharray="4 8" />)}
                  {[2, 4, 6, 8].map((r) => (
                    <g key={r}>
                      <circle cx="300" cy="300" r={r * KM} fill="none" stroke="#a9c8da" strokeWidth="1.6" strokeDasharray={r === 8 ? '0' : '3 7'} />
                      <text x={300 + r * KM * 0.707 + 4} y={300 - r * KM * 0.707 - 4} fontSize="14" fill="#44607a" fontWeight="600">{r} km</text>
                    </g>
                  ))}
                </svg>
                <div className="ex-map-home" aria-label="Seu endereço"><span>Seu endereço</span></div>
                {shown.map((p) => {
                  const a = (MAP_ANGLE[p.id]! * Math.PI) / 180;
                  const x = 50 + ((p.km * KM * Math.cos(a)) / 600) * 100; const y = 50 + ((p.km * KM * Math.sin(a)) / 600) * 100;
                  const n = days.filter((d) => picked.has(k(p.id, d.iso))).length;
                  return (
                    <button key={p.id} type="button" aria-pressed={p.id === sel} aria-label={`${p.name}, a ${p.km} km${n ? `, ${n} dias na escala` : ''}`} className={`ex-pin ${p.id === sel ? 'on' : ''} ${n > 0 ? 'has' : ''}`} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => setSel(p.id === sel ? null : p.id)}>
                      <Pic pro={p} size={30} className="ex-pin-photo" /><b>{p.name.split(' ')[0]}</b>{n > 0 && <i className="ex-pin-badge">{n}</i>}
                    </button>
                  );
                })}
              </div>
              <p className="ex-note">Mapa ilustrativo: a distância de cada profissional ao seu endereço é a do exemplo.</p>
            </div>

            <div className="ex-c-side">
              <div className="ex-config ex-f-week">
                {focus ? (
                  <>
                    <div className="ex-f-who"><Pic pro={focus} size={56} /><div><h2>{focus.name} <Verified /></h2><p><Rating pro={focus} /> <span className="ex-dim">a {focus.km.toFixed(1).replace('.', ',')} km, {focus.district}</span></p></div></div>
                    <div className="ex-f-head"><h3>Dias de {focus.name.split(' ')[0]}</h3><button type="button" className="ex-link" onClick={() => week(focus.id)}>Seg a sex</button></div>
                    <div className="ex-f-days">
                      {days.map((d) => {
                        const free = AVAIL[focus.id]!.includes(d.weekday); const on = picked.has(k(focus.id, d.iso)); const px = extraPct(d.kind, policies.dayPricing);
                        return free
                          ? <button key={d.iso} type="button" aria-pressed={on} className={`ex-f-day ${on ? 'on' : ''}`} onClick={() => toggle(k(focus.id, d.iso))}><span className="ex-day-w">{d.weekday} {d.label}</span><b>{brl0(withPct(focus.rate, px))}</b><span className={`ex-day-t ${px > 0 ? 'x' : ''}`}>{d.holiday ? 'Feriado' : px > 0 ? `+${px}%` : 'Dia útil'}</span></button>
                          : <span key={d.iso} className="ex-f-day off"><span className="ex-day-w">{d.weekday} {d.label}</span><small>Indisponível</small></span>;
                      })}
                    </div>
                  </>
                ) : <p className="ex-empty-team">Toque em um marcador do mapa para ver a semana da pessoa.</p>}
              </div>

              <div className="ex-config ex-c-sum" id="escala">
                <h2>Sua escala</h2>
                {rows.length === 0 ? <p className="ex-empty-team">Nenhum dia marcado ainda.</p> : (
                  <ul className="ex-e-lines">
                    {rows.map((r) => <li key={r.p.id}><span><b>{r.p.name}</b><small>{r.ds.map((d) => `${d.weekday} ${d.label.slice(0, 2)}`).join(', ')}</small></span><span>{brl0(r.sum)}</span></li>)}
                  </ul>
                )}
                <div className="ex-sum">
                  <dl>
                    <div><dt>{count} {count === 1 ? 'diária' : 'diárias'}</dt><dd>{brl(subtotal)}</dd></div>
                    <div><dt>Taxa de serviço (5%)</dt><dd>{brl(fee)}</dd></div>
                    <div className="total"><dt>Total estimado</dt><dd>{brl(subtotal + fee)}</dd></div>
                  </dl>
                  <Link className={`btn big ex-wide ${count === 0 ? 'off' : ''}`} aria-disabled={count === 0} href={`/proposta/?servico=${svc.slug}`}>Pedir proposta da escala</Link>
                  {count > 0 && <button type="button" className="ex-link ex-clear" onClick={() => setPicked(new Set())}>Limpar a escala</button>}
                  <p className="ex-note">Sem compromisso. A equipe confirma cada data e o pagamento é combinado na proposta.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="ex-bar"><div><small>{count} {count === 1 ? 'diária' : 'diárias'}</small><b>{brl(subtotal + fee)}</b></div><a className="btn" href="#escala">Ver escala</a></div>
      </section>
    </>
  );
}
