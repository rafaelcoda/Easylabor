'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLive } from '../Live';
import { GuaranteeList } from '../Sections';
import { Banner, DayStrip, Pic, Rating, ServicePicker, Stepper, Verified, brl, brl0, dayLabelLong } from './Parts';
import { MOCK_PROS, MOCK_REVIEWS, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';

const TIMES = ['07:00', '08:00', '09:00', '13:00'];
const cepMask = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; };
/** CEPs da cidade do Rio de Janeiro vão de 20000-000 a 23799-999. */
const cepInRio = (v: string) => { const d = v.replace(/\D/g, ''); return d.length === 8 && Number(d) >= 20000000 && Number(d) <= 23799999; };

/**
 * Proposta A: página de contratação no estilo de loja. À esquerda, o serviço e os profissionais disponíveis; à direita, o painel
 * "monte a sua diária" (dia, horário, quantidade, endereço e resumo), que acompanha a rolagem.
 */
export function ExampleA() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const days = useMemo(() => nextDays(8), []);
  const [dayIso, setDayIso] = useState(() => days.find((d) => d.kind === 'saturday')?.iso ?? days[0]!.iso);
  const [time, setTime] = useState('08:00');
  const [qty, setQty] = useState(1);
  const [cep, setCep] = useState('');
  const [proId, setProId] = useState<string | null>(null);

  const day = days.find((d) => d.iso === dayIso) ?? days[0]!;
  const pct = extraPct(day.kind, policies.dayPricing);
  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })).sort((a, b) => a.km - b.km), [svc]);
  const chosen = pros.find((p) => p.id === proId) ?? null;
  const base = chosen?.rate ?? Math.min(...pros.map((p) => p.rate));
  const dayRate = withPct(base, pct);
  const subtotal = dayRate * qty;
  const fee = feeOf(subtotal);
  const avg = pros.reduce((s, p) => s + p.rating, 0) / pros.length;
  const cepState = cep.replace(/\D/g, '').length === 8 ? (cepInRio(cep) ? 'ok' : 'out') : 'idle';

  return (
    <>
      <Banner current="a" />
      <section className="sec page ex">
        <div className="wrap">
          <div className="ex-top">
            <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
            <ServicePicker categories={categories} slug={svc.slug} />
          </div>
          <div className="ex-a-grid">
            <div className="ex-a-main">
              <header className="ex-hero">
                <div>
                  <h1 className="h1s">{svc.name} por diária</h1>
                  {svc.description && <p className="ex-hero-lead">{svc.description}</p>}
                  <p className="ex-hero-facts">
                    <span><b>{pros.length}</b> profissionais disponíveis em {dayLabelLong(day)}</span>
                    <span>Nota média <b>{avg.toFixed(1).replace('.', ',')}</b></span>
                    <span>Cobre até <b>{svc.hours_per_day} horas</b></span>
                  </p>
                </div>
                <div className="ex-stack" aria-hidden="true">{pros.slice(0, 4).map((p) => <Pic key={p.id} pro={p} size={56} className="ex-stack-img" />)}</div>
              </header>

              <h2 className="ex-h">Profissionais disponíveis</h2>
              <p className="ex-sub">Escolha uma pessoa ou deixe a equipe indicar a melhor para o dia. Os valores já incluem o adicional de {day.holiday ? 'feriado' : day.kind === 'saturday' ? 'sábado' : day.kind === 'sunday_holiday' ? 'domingo' : 'dia útil (nenhum)'}.</p>
              <ul className="ex-grid">
                {pros.map((p) => {
                  const on = p.id === proId;
                  return (
                    <li key={p.id} className={`ex-card ${on ? 'on' : ''}`}>
                      <Pic pro={p} className="ex-card-photo" />
                      <div className="ex-card-body">
                        <p className="ex-card-name"><b>{p.name}</b> <Verified /></p>
                        <p className="ex-card-line"><Rating pro={p} /></p>
                        <p className="ex-card-line ex-dim">{p.jobs} diárias feitas, a {p.km.toFixed(1).replace('.', ',')} km em {p.district}</p>
                        <p className="ex-card-price"><b>{brl0(withPct(p.rate, pct))}</b> <span className="ex-dim">por diária{pct > 0 ? `, com +${pct}%` : ''}</span></p>
                        <button type="button" className={`btn ${on ? '' : 'ghost'} ex-wide`} aria-pressed={on} onClick={() => setProId(on ? null : p.id)}>{on ? 'Escolhido' : 'Escolher'}</button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {(svc.includes.length > 0 || svc.client_provides.length > 0) && (
                <div className="ex-two">
                  <div><h2 className="ex-h">O que está incluso</h2><ul className="checks">{svc.includes.map((i) => <li key={i}>{i}</li>)}</ul></div>
                  {svc.client_provides.length > 0 && <div><h2 className="ex-h">Por conta do cliente</h2><ul className="plain dots">{svc.client_provides.map((i) => <li key={i}>{i}</li>)}</ul></div>}
                </div>
              )}

              <h2 className="ex-h">Avaliações recentes</h2>
              <p className="ex-sub">Exemplos ilustrativos: as avaliações reais, de quem contratou, aparecem aqui.</p>
              <ul className="ex-reviews">
                {MOCK_REVIEWS.map((r) => (
                  <li key={r.who}>
                    <p className="ex-rv-head"><b>{r.who}</b> <span className="ex-dim">sobre {r.pro}</span> <span className="ex-rv-stars" aria-label={`${r.stars} de 5`}>{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</span></p>
                    <p>{r.text}</p>
                  </li>
                ))}
              </ul>

              <h2 className="ex-h">Se algo sair do combinado</h2>
              <GuaranteeList ids={['cancel_free', 'no_show_pro', 'proof']} />
            </div>

            <aside className="ex-a-side" id="resumo" aria-label="Monte a sua diária">
              <div className="ex-config">
                <h2>Monte a sua diária</h2>
                <ol className="ex-steps">
                  <li><h3>Quando</h3><DayStrip days={days} value={dayIso} onChange={setDayIso} pricing={policies.dayPricing} /></li>
                  <li><h3>Horário de início</h3>
                    <div className="ex-chips" role="radiogroup" aria-label="Horário de início">
                      {TIMES.map((t) => <button key={t} type="button" role="radio" aria-checked={time === t} className={`ex-chip ${time === t ? 'on' : ''}`} onClick={() => setTime(t)}>{t}</button>)}
                    </div>
                    <p className="ex-note">A diária cobre até {svc.hours_per_day} horas de trabalho.</p>
                  </li>
                  <li><h3>Quantos profissionais</h3><Stepper value={qty} min={1} max={20} onChange={setQty} label="Quantidade de profissionais" />
                    {qty > 1 && <p className="ex-note">{chosen ? `${chosen.name} e mais ${qty - 1}, escolhidos pela equipe.` : 'A equipe escolhe os melhores disponíveis para o seu endereço.'}</p>}
                  </li>
                  <li><h3>Onde</h3>
                    <input className="ex-input" inputMode="numeric" placeholder="CEP do serviço" aria-label="CEP do serviço" value={cep} onChange={(e) => setCep(cepMask(e.target.value))} />
                    {cepState === 'out' && <p className="ex-note warn">Esse CEP parece fora do Rio de Janeiro: você entra na lista de espera.</p>}
                    {cepState === 'ok' && <p className="ex-note ok">Atendemos o seu endereço.</p>}
                  </li>
                </ol>

                <div className="ex-sum">
                  <dl>
                    <div><dt>{chosen ? `Diária de ${chosen.name}` : 'Diária a partir de'}</dt><dd>{brl(base)}</dd></div>
                    {pct > 0 && <div><dt>Adicional de {day.holiday ? 'feriado' : day.kind === 'saturday' ? 'sábado' : 'domingo'} (+{pct}%)</dt><dd>{brl(dayRate - base)}</dd></div>}
                    {qty > 1 && <div><dt>{qty} profissionais</dt><dd>{brl(subtotal)}</dd></div>}
                    <div><dt>Taxa de serviço (5%)</dt><dd>{brl(fee)}</dd></div>
                    <div className="total"><dt>Total</dt><dd>{brl(subtotal + fee)}</dd></div>
                  </dl>
                  <Link className="btn big ex-wide" href={`/proposta/?servico=${svc.slug}`}>Pedir proposta</Link>
                  <p className="ex-note">Sem compromisso. O pagamento é combinado na proposta, e você cancela sem custo até 24 horas antes.</p>
                </div>
              </div>
            </aside>
          </div>
        </div>
        <div className="ex-bar" aria-hidden="false">
          <div><small>Total estimado</small><b>{brl(subtotal + fee)}</b></div>
          <a className="btn" href="#resumo">Ver resumo</a>
        </div>
      </section>
    </>
  );
}
