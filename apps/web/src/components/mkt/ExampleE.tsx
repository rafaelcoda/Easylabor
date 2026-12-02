'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLive } from '../Live';
import { Banner, Pic, Rating, ServicePicker, Verified, brl, brl0 } from './Parts';
import { AVAIL, MOCK_PROS, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';

/**
 * Proposta E: grade de escala. Linhas são os profissionais; colunas, os dias. Cada célula mostra o preço do dia e liga ou desliga aquela
 * diária. Para empresas que montam escalas de vários profissionais em vários dias, e querem ver quem está livre e quanto custa cada dia.
 */
export function ExampleE() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const days = useMemo(() => nextDays(8), []);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })).sort((a, b) => b.rating - a.rating), [svc]);

  const k = (pid: string, iso: string) => `${pid}|${iso}`;
  const toggle = (key: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const weekdaysOf = (pid: string) => days.filter((d) => d.kind === 'weekday' && AVAIL[pid]!.includes(d.weekday));
  const rowAll = (pid: string) => {
    const cells = weekdaysOf(pid).map((d) => k(pid, d.iso));
    setPicked((cur) => { const n = new Set(cur); const allOn = cells.every((c) => n.has(c)); cells.forEach((c) => (allOn ? n.delete(c) : n.add(c))); return n; });
  };

  const lines = days.map((d) => {
    const px = extraPct(d.kind, policies.dayPricing);
    const who = pros.filter((p) => picked.has(k(p.id, d.iso)));
    return { d, who, sum: who.reduce((s, p) => s + withPct(p.rate, px), 0) };
  }).filter((l) => l.who.length > 0);
  const count = lines.reduce((s, l) => s + l.who.length, 0);
  const subtotal = lines.reduce((s, l) => s + l.sum, 0);
  const fee = feeOf(subtotal);

  return (
    <>
      <Banner current="e" />
      <section className="sec page ex">
        <div className="wrap">
          <div className="ex-top">
            <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
            <ServicePicker categories={categories} slug={svc.slug} />
          </div>
          <h1 className="h1s">Escala de {svc.name.toLowerCase()}</h1>
          <p className="ex-sub">Toque nos dias em que você precisa de cada profissional. O preço de cada dia já inclui o adicional de sábado, domingo e feriado.</p>
          <div className="ex-e-grid">
            <div className="ex-e-scroll">
              <table className="ex-e-table">
                <caption className="sr">Disponibilidade e preço por profissional e por dia</caption>
                <thead>
                  <tr>
                    <th scope="col" className="ex-e-who">Profissional</th>
                    {days.map((d) => {
                      const px = extraPct(d.kind, policies.dayPricing);
                      return <th scope="col" key={d.iso}><span className="ex-day-w">{d.weekday}</span><span className="ex-day-d">{d.label}</span><span className={`ex-day-t ${px > 0 ? 'x' : ''}`}>{d.holiday ? 'Feriado' : px > 0 ? `+${px}%` : 'Dia útil'}</span></th>;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {pros.map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className="ex-e-who">
                        <Pic pro={p} size={44} />
                        <span><b>{p.name}</b> <Verified /><br /><Rating pro={p} /> <button type="button" className="ex-link" onClick={() => rowAll(p.id)}>Seg a sex</button></span>
                      </th>
                      {days.map((d) => {
                        const free = AVAIL[p.id]!.includes(d.weekday);
                        const on = picked.has(k(p.id, d.iso));
                        const px = extraPct(d.kind, policies.dayPricing);
                        return (
                          <td key={d.iso}>
                            {free
                              ? <button type="button" className={`ex-cell ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${p.name}, ${d.weekday} ${d.label}, ${brl0(withPct(p.rate, px))}`} onClick={() => toggle(k(p.id, d.iso))}>{brl0(withPct(p.rate, px))}</button>
                              : <span className="ex-cell off" aria-label={`${p.name} não atende em ${d.weekday}`}>Indisponível</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="ex-note ex-e-hint">A grade rola para o lado: há mais dias à direita.</p>
            </div>

            <aside className="ex-config ex-e-sum" id="escala" aria-label="Resumo da escala">
              <h2>Sua escala</h2>
              {count === 0 ? <p className="ex-empty-team">Nenhum dia marcado. Toque em um preço da grade, ou em &quot;Seg a sex&quot; para marcar a semana de um profissional.</p> : (
                <ul className="ex-e-lines">
                  {lines.map((l) => (
                    <li key={l.d.iso}><span><b>{l.d.weekday}, {l.d.label}</b><small>{l.who.map((p) => p.name.split(' ')[0]).join(', ')}</small></span><span>{brl0(l.sum)}</span></li>
                  ))}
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
            </aside>
          </div>
        </div>
        <div className="ex-bar"><div><small>{count} {count === 1 ? 'diária' : 'diárias'}</small><b>{brl(subtotal + fee)}</b></div><a className="btn" href="#escala">Ver escala</a></div>
      </section>
    </>
  );
}
