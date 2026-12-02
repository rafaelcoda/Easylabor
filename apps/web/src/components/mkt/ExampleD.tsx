'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLive } from '../Live';
import { Banner, DayStrip, Pic, Rating, ServicePicker, Stepper, Verified, brl, brl0 } from './Parts';
import { MOCK_PROS, extraPct, feeOf, nextDays, proRate, withPct } from '@/lib/mock';
import { SITE } from '@/lib/site';
import { whatsHref } from '@/lib/format';

const cepMask = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; };
const cepInRio = (v: string) => { const d = v.replace(/\D/g, ''); return d.length === 8 && Number(d) >= 20000000 && Number(d) <= 23799999; };
const STEPS = ['Equipe', 'Quando', 'Onde', 'Indicação'];
const score = (p: { rating: number; accept: number; jobs: number; km: number }) => p.rating * 20 + p.accept / 5 + p.jobs / 40 - p.km;

/**
 * Proposta D: assistente. A empresa responde três perguntas (quantos e por quantos dias, quando, onde) e a plataforma indica a equipe,
 * com o preço de cada dia somado. Ela pode trocar qualquer pessoa. Serve a quem não quer comparar perfis: quer o serviço resolvido.
 */
export function ExampleD() {
  const { categories, policies } = useLive();
  const sp = useSearchParams();
  const svc = categories.find((c) => c.slug === sp.get('servico')) ?? categories[0]!;
  const allDays = useMemo(() => nextDays(45), []);
  const days = allDays.slice(0, 8);
  const [step, setStep] = useState(1);
  const [qty, setQty] = useState(2);
  const [nDays, setNDays] = useState(1);
  const [dayIso, setDayIso] = useState(() => days.find((d) => d.kind === 'saturday')?.iso ?? days[0]!.iso);
  const [cep, setCep] = useState('');
  const [swap, setSwap] = useState<{ key: string; ids: string[] } | null>(null);

  const pros = useMemo(() => MOCK_PROS.map((p) => ({ ...p, rate: proRate(p, svc.min_daily_rate_cents, svc.max_daily_rate_cents) })).sort((a, b) => score(b) - score(a)), [svc]);
  const shownN = Math.min(qty, pros.length);
  const key = `${svc.slug}|${qty}`;
  const ids = swap && swap.key === key ? swap.ids : pros.slice(0, shownN).map((p) => p.id);
  const team = ids.map((id) => pros.find((p) => p.id === id)!).filter(Boolean);
  const extra = qty - shownN;
  const avgRate = Math.round(pros.reduce((s, p) => s + p.rate, 0) / pros.length / 1000) * 1000;

  const start = Math.max(0, allDays.findIndex((d) => d.iso === dayIso));
  const span = allDays.slice(start, start + nDays);
  const subtotal = span.reduce((sum, d) => { const px = extraPct(d.kind, policies.dayPricing); return sum + team.reduce((s, p) => s + withPct(p.rate, px), 0) + extra * withPct(avgRate, px); }, 0);
  const fee = feeOf(subtotal);
  const mix = [
    [span.filter((d) => d.kind === 'weekday').length, 'dia útil', 'dias úteis'], [span.filter((d) => d.kind === 'saturday').length, 'sábado', 'sábados'],
    [span.filter((d) => d.kind === 'sunday_holiday').length, 'domingo ou feriado', 'domingos e feriados'],
  ].filter(([n]) => (n as number) > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(', ');
  const cepOk = cep.replace(/\D/g, '').length === 8;
  const first = extraPct(span[0]?.kind ?? 'weekday', policies.dayPricing);

  const replace = (i: number) => {
    const next = pros.find((p) => !ids.includes(p.id));
    if (!next) return;
    const copy = [...ids]; copy[i] = next.id; setSwap({ key, ids: copy });
  };

  return (
    <>
      <Banner current="d" />
      <section className="sec page ex">
        <div className="wrap ex-d">
          <div className="ex-top">
            <p className="crumb"><Link href="/servicos/">Serviços</Link> / {svc.name}</p>
            <ServicePicker categories={categories} slug={svc.slug} />
          </div>
          <h1 className="h1s">Peça {svc.name.toLowerCase()} em três respostas</h1>
          <ol className="ex-d-progress" aria-label="Etapas">
            {STEPS.map((l, i) => <li key={l} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''} aria-current={step === i + 1 ? 'step' : undefined}><span>{i + 1}</span>{l}</li>)}
          </ol>

          <div className="ex-d-panel">
            {step === 1 && (
              <>
                <h2>Quantos profissionais, e por quantos dias?</h2>
                <div className="ex-d-row"><span>Profissionais</span><Stepper value={qty} min={1} max={30} onChange={setQty} label="Quantidade de profissionais" /></div>
                <div className="ex-d-row"><span>Dias seguidos</span><Stepper value={nDays} min={1} max={30} onChange={setNDays} label="Quantidade de dias" /></div>
                <p className="ex-note">A diária cobre até {svc.hours_per_day} horas de trabalho. Mais de {pros.length} pessoas? A equipe indica o restante.</p>
              </>
            )}
            {step === 2 && (
              <>
                <h2>Quando começa?</h2>
                <DayStrip days={days} value={dayIso} onChange={setDayIso} pricing={policies.dayPricing} />
                <p className="ex-note">Sábado, domingo e feriado têm adicional, já somado no valor final.</p>
              </>
            )}
            {step === 3 && (
              <>
                <h2>Onde é o serviço?</h2>
                <input className="ex-input" inputMode="numeric" placeholder="CEP do serviço" aria-label="CEP do serviço" value={cep} onChange={(e) => setCep(cepMask(e.target.value))} />
                {cepOk && !cepInRio(cep) && <p className="ex-note warn">Esse CEP parece fora do Rio de Janeiro: você entra na lista de espera.</p>}
                {cepOk && cepInRio(cep) && <p className="ex-note ok">Atendemos o seu endereço.</p>}
              </>
            )}
            {step === 4 && (
              <>
                <h2>Esta é a equipe que indicamos</h2>
                <p className="ex-sub">Escolhidos pela nota, pela chance de aceitar e pela distância do seu endereço. Troque quem quiser.</p>
                <ul className="ex-d-team">
                  {team.map((p, i) => (
                    <li key={p.id}>
                      <Pic pro={p} size={56} />
                      <span className="ex-c-info"><b>{p.name}</b> <Verified /><br /><Rating pro={p} /> <span className="ex-dim">a {p.km.toFixed(1).replace('.', ',')} km</span></span>
                      <span className="ex-c-price"><b>{brl0(withPct(p.rate, first))}</b><small> no 1º dia</small></span>
                      <button type="button" className="ex-link" onClick={() => replace(i)} disabled={ids.length >= pros.length}>Trocar</button>
                    </li>
                  ))}
                  {extra > 0 && <li className="ex-d-extra">Mais {extra} {extra === 1 ? 'profissional' : 'profissionais'} a indicar pela equipe, ao valor médio de {brl0(avgRate)} por diária.</li>}
                </ul>
                <div className="ex-sum">
                  <dl>
                    <div><dt>{qty} {qty === 1 ? 'profissional' : 'profissionais'} por {nDays} {nDays === 1 ? 'dia' : 'dias'}</dt><dd>{brl(subtotal)}</dd></div>
                    <div className="ex-dim-row"><dt>{span.length === 0 ? '' : span.length === 1 ? `Em ${span[0]!.label}: ${mix}` : `De ${span[0]!.label} a ${span[span.length - 1]!.label}: ${mix}`}</dt><dd /></div>
                    <div><dt>Taxa de serviço (5%)</dt><dd>{brl(fee)}</dd></div>
                    <div className="total"><dt>Total estimado</dt><dd>{brl(subtotal + fee)}</dd></div>
                  </dl>
                  <Link className="btn big ex-wide" href={`/proposta/?servico=${svc.slug}`}>Pedir proposta desta equipe</Link>
                  {SITE.whatsapp && <a className="btn ghost ex-wide" href={whatsHref(SITE.whatsapp, `Quero ${qty} ${svc.name.toLowerCase()} por ${nDays} dia(s) a partir de ${span[0]?.label}`)} target="_blank" rel="noreferrer">Falar com a equipe</a>}
                  <p className="ex-note">Sem compromisso. A equipe confirma a disponibilidade e o pagamento é combinado na proposta.</p>
                </div>
              </>
            )}
            <div className="ex-d-nav">
              {step > 1 ? <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}>Voltar</button> : <span />}
              {step < 4 && <button type="button" className="btn big" disabled={step === 3 && !cepOk} onClick={() => setStep(step + 1)}>{step === 3 ? 'Ver a equipe' : 'Continuar'}</button>}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
