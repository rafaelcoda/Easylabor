'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLive } from '../Live';
import { Banner, DayStrip, Pic, Rating, ServicePicker, Verified, brl, brl0 } from './Parts';
import { MAP_ANGLE, MOCK_PROS, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';

const KM = 34; // pixels (no desenho de 600) por quilômetro

/**
 * Proposta C: mapa em anéis. O endereço do cliente fica no centro e cada profissional aparece à sua distância real, com o preço do dia
 * no marcador. Escolher no mapa ou na lista mostra o resumo e o botão de pedir. É o desenho que torna a distância (e o deslocamento) visível.
 */
export function ExampleC() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const days = useMemo(() => nextDays(8), []);
  const [dayIso, setDayIso] = useState(() => days.find((d) => d.kind === 'saturday')?.iso ?? days[0]!.iso);
  const [km, setKm] = useState(0);
  const [sel, setSel] = useState<string | null>(null);

  const day = days.find((d) => d.iso === dayIso) ?? days[0]!;
  const pct = extraPct(day.kind, policies.dayPricing);
  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })), [svc]);
  const shown = pros.filter((p) => km === 0 || p.km <= km).sort((a, b) => a.km - b.km);
  const chosen = shown.find((p) => p.id === sel) ?? null;
  const rate = chosen ? withPct(chosen.rate, pct) : 0;
  const fee = feeOf(rate);
  const label = day.holiday ? 'feriado' : day.kind === 'saturday' ? 'sábado' : 'domingo';

  return (
    <>
      <Banner current="c" />
      <section className="sec page ex">
        <div className="wrap">
          <div className="ex-top">
            <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
            <ServicePicker categories={categories} slug={svc.slug} />
          </div>
          <h1 className="h1s">{svc.name} perto de você</h1>
          <p className="ex-sub">Quanto mais perto, menos tempo de deslocamento e mais chance de chegar no horário. O marcador mostra a diária do dia escolhido.</p>
          <h2 className="ex-label">Para quando</h2>
          <DayStrip days={days} value={dayIso} onChange={setDayIso} pricing={policies.dayPricing} />
          <div className="ex-chips ex-c-filter" role="radiogroup" aria-label="Distância">
            {[[0, 'Qualquer distância'], [5, 'Até 5 km'], [8, 'Até 8 km']].map(([v, l]) => (
              <button key={String(v)} type="button" role="radio" aria-checked={km === v} className={`ex-chip ${km === v ? 'on' : ''}`} onClick={() => { setKm(v as number); setSel(null); }}>{l}</button>
            ))}
          </div>

          <div className="ex-c-grid">
            <div className="ex-c-mapwrap">
              <div className="ex-map" role="group" aria-label="Mapa de distância, ilustrativo">
                <svg viewBox="0 0 600 600" aria-hidden="true">
                  <defs><radialGradient id="exg" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#f4f9fc" /><stop offset="1" stopColor="#dcebf3" /></radialGradient></defs>
                  <rect width="600" height="600" fill="url(#exg)" />
                  {[0.5, 1].map((t) => <line key={t} x1={t === 1 ? 0 : 300} y1={t === 1 ? 300 : 0} x2={t === 1 ? 600 : 300} y2={t === 1 ? 300 : 600} stroke="#c9dde9" strokeWidth="1.5" strokeDasharray="4 8" />)}
                  {[2, 4, 6, 8].map((k) => (
                    <g key={k}>
                      <circle cx="300" cy="300" r={k * KM} fill="none" stroke="#a9c8da" strokeWidth="1.6" strokeDasharray={k === 8 ? '0' : '3 7'} />
                      <text x={300 + k * KM * 0.707 + 4} y={300 - k * KM * 0.707 - 4} fontSize="14" fill="#44607a" fontWeight="600">{k} km</text>
                    </g>
                  ))}
                </svg>
                <div className="ex-map-home" aria-label="Seu endereço"><span>Seu endereço</span></div>
                {shown.map((p) => {
                  const a = (MAP_ANGLE[p.id]! * Math.PI) / 180;
                  const x = 50 + ((p.km * KM * Math.cos(a)) / 600) * 100; const y = 50 + ((p.km * KM * Math.sin(a)) / 600) * 100;
                  const on = p.id === sel;
                  return (
                    <button key={p.id} type="button" aria-pressed={on} aria-label={`${p.name}, ${brl0(withPct(p.rate, pct))}, a ${p.km} km`} className={`ex-pin ${on ? 'on' : ''}`} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => setSel(on ? null : p.id)}>
                      <Pic pro={p} size={30} className="ex-pin-photo" /><b>{brl0(withPct(p.rate, pct))}</b>
                    </button>
                  );
                })}
              </div>
              <p className="ex-note">Mapa ilustrativo: a distância de cada profissional ao seu endereço é a do exemplo. Na versão real, o mapa mostra as ruas.</p>
            </div>

            <div className="ex-c-side">
              <p className="ex-count" aria-live="polite"><b>{shown.length}</b> {shown.length === 1 ? 'profissional' : 'profissionais'} em {day.weekday}, {day.label}</p>
              <ul className="ex-c-list">
                {shown.map((p) => {
                  const on = p.id === sel;
                  return (
                    <li key={p.id}>
                      <button type="button" className={`ex-c-item ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setSel(on ? null : p.id)}>
                        <Pic pro={p} size={52} />
                        <span className="ex-c-info"><b>{p.name}</b> <Verified /><br /><Rating pro={p} /> <span className="ex-dim">a {p.km.toFixed(1).replace('.', ',')} km, {p.district}</span></span>
                        <span className="ex-c-price"><b>{brl0(withPct(p.rate, pct))}</b></span>
                      </button>
                    </li>
                  );
                })}
                {shown.length === 0 && <li className="ex-empty">Ninguém neste raio. Aumente a distância.</li>}
              </ul>

              <div className="ex-config ex-c-sum" id="resumo">
                {chosen ? (
                  <>
                    <h2>{chosen.name}</h2>
                    <p className="ex-dim">{chosen.jobs} diárias feitas, aceita {chosen.accept}% dos pedidos</p>
                    <div className="ex-sum">
                      <dl>
                        <div><dt>Diária do profissional</dt><dd>{brl(chosen.rate)}</dd></div>
                        {pct > 0 && <div><dt>Adicional de {label} (+{pct}%)</dt><dd>{brl(rate - chosen.rate)}</dd></div>}
                        <div><dt>Taxa de serviço (5%)</dt><dd>{brl(fee)}</dd></div>
                        <div className="total"><dt>Total</dt><dd>{brl(rate + fee)}</dd></div>
                      </dl>
                      <Link className="btn big ex-wide" href={`/proposta/?servico=${svc.slug}`}>Pedir proposta com {chosen.name.split(' ')[0]}</Link>
                      <p className="ex-note">Sem compromisso. O pagamento é combinado na proposta.</p>
                    </div>
                  </>
                ) : (
                  <p className="ex-empty-team">Toque em um marcador do mapa ou em um nome da lista para ver o valor completo e pedir.</p>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="ex-bar"><div><small>{chosen ? chosen.name : 'Escolha no mapa'}</small><b>{chosen ? brl(rate + fee) : 'R$ 0,00'}</b></div><a className="btn" href="#resumo">Ver resumo</a></div>
      </section>
    </>
  );
}
