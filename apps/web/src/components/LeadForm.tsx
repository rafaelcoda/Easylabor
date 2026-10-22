'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiClientError, errorMessage, type LeadInput } from '../../../../packages/client/src';
import { useLive } from './Live';
import { api } from '@/lib/data';
import { SITE } from '@/lib/site';

const CITY_OTHER = '__outra__';
type Who = 'empresa' | 'pessoa';

const digits = (s: string) => s.replace(/\D/g, '');
const phoneOk = (s: string) => { const d = digits(s); return (d.length === 10 || d.length === 11) || ((d.length === 12 || d.length === 13) && d.startsWith('55')); };

/** Mensagem do servidor em português: para erro de preenchimento, junta o que cada campo disse. */
function serverMessage(e: unknown): string {
  if (e instanceof ApiClientError) {
    if (e.status === 429) return 'Muitos envios em pouco tempo. Tente de novo daqui a pouco.';
    const issues = e.details.issues as { path: string; message: string }[] | undefined;
    if (e.code === 'validation_failed' && Array.isArray(issues) && issues.length > 0) return issues.map((i) => i.message).join(' ');
  }
  return errorMessage(e);
}

/**
 * Formulário de proposta (empresas e pessoas) ou de interesse (profissionais). Envia para a API sem login.
 * O campo "website" é uma isca invisível para robôs: pessoas nunca o veem nem preenchem.
 */
export function LeadForm({ mode, defaultService = '', source }: { mode: 'proposta' | 'profissional'; defaultService?: string; source: string }) {
  const { categories } = useLive();
  const pro = mode === 'profissional';
  const [who, setWho] = useState<Who>('empresa');
  const [f, setF] = useState({ name: '', company: '', cnpj: '', phone: '', email: '', cityPick: SITE.city as string, cityOther: '', service: defaultService, quantity: '1', when: '', message: '', consent: false, website: '' });
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' | 'error'; text?: string; waitlist?: boolean }>({ kind: 'idle' });
  useEffect(() => { setF((cur) => ({ ...cur, service: cur.service || defaultService })); }, [defaultService]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const city = f.cityPick === CITY_OTHER ? f.cityOther.trim() : f.cityPick;
  const outside = city !== '' && city.toLowerCase() !== SITE.city.toLowerCase();

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (f.name.trim().length < 3) return setState({ kind: 'error', text: 'Informe seu nome.' });
    if (!phoneOk(f.phone)) return setState({ kind: 'error', text: 'Informe o telefone com DDD, por exemplo (21) 99999-0000.' });
    if (city.length < 2) return setState({ kind: 'error', text: 'Informe a cidade.' });
    if (!f.consent) return setState({ kind: 'error', text: 'Marque a concordância com o uso dos dados para podermos retornar o contato.' });
    const qty = Number(f.quantity);
    const body: LeadInput = {
      kind: pro ? 'profissional' : who, name: f.name.trim(), phone: f.phone.trim(), city, consent: true, source,
      ...(f.email.trim() ? { email: f.email.trim() } : {}),
      ...(f.service ? { service: f.service } : {}),
      ...(f.message.trim() ? { message: f.message.trim() } : {}),
      ...(!pro && who === 'empresa' && f.company.trim() ? { company: f.company.trim() } : {}),
      ...(!pro && who === 'empresa' && f.cnpj.trim() ? { cnpj: f.cnpj.trim() } : {}),
      ...(!pro && Number.isInteger(qty) && qty >= 1 ? { quantity: Math.min(qty, 200) } : {}),
      ...(!pro && f.when.trim() ? { when: f.when.trim() } : {}),
      ...(f.website ? { website: f.website } : {}),
    };
    setState({ kind: 'sending' });
    try {
      await api.createLead(body);
      setState({ kind: 'done', waitlist: outside });
    } catch (e) {
      setState({ kind: 'error', text: serverMessage(e) });
    }
  };

  if (state.kind === 'done') {
    return (
      <div className="done" role="status">
        <h2>Recebemos o seu pedido.</h2>
        {state.waitlist
          ? <p>Ainda não atendemos {city}, então você entrou na nossa lista de espera. Avisamos pelo telefone informado quando chegarmos.</p>
          : <p>{pro ? 'Nossa equipe vai falar com você pelo telefone informado sobre os próximos passos.' : 'Nossa equipe vai entrar em contato pelo telefone informado para montar a proposta com você.'}</p>}
        <p><Link href="/">Voltar ao início</Link></p>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      {!pro && (
        <fieldset className="who">
          <legend>Você contrata como</legend>
          <label><input type="radio" name="who" checked={who === 'empresa'} onChange={() => setWho('empresa')} /> Empresa ou condomínio</label>
          <label><input type="radio" name="who" checked={who === 'pessoa'} onChange={() => setWho('pessoa')} /> Pessoa física</label>
        </fieldset>
      )}
      <div className="grid2">
        <div className="fld"><label htmlFor="lf-name">Seu nome</label><input id="lf-name" autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} required /></div>
        <div className="fld"><label htmlFor="lf-phone">Telefone com WhatsApp</label><input id="lf-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(21) 99999-0000" value={f.phone} onChange={(e) => set('phone', e.target.value)} required /></div>
      </div>
      {!pro && who === 'empresa' && (
        <div className="grid2">
          <div className="fld"><label htmlFor="lf-co">Empresa ou condomínio</label><input id="lf-co" autoComplete="organization" value={f.company} onChange={(e) => set('company', e.target.value)} /></div>
          <div className="fld"><label htmlFor="lf-cnpj">CNPJ <span className="opt">(opcional)</span></label><input id="lf-cnpj" inputMode="numeric" placeholder="00.000.000/0000-00" value={f.cnpj} onChange={(e) => set('cnpj', e.target.value)} /></div>
        </div>
      )}
      <div className="grid2">
        <div className="fld"><label htmlFor="lf-email">E-mail <span className="opt">(opcional)</span></label><input id="lf-email" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
        <div className="fld">
          <label htmlFor="lf-city">Cidade</label>
          <select id="lf-city" value={f.cityPick} onChange={(e) => set('cityPick', e.target.value)}>
            <option value={SITE.city}>{SITE.city}</option>
            <option value={CITY_OTHER}>Outra cidade</option>
          </select>
        </div>
      </div>
      {f.cityPick === CITY_OTHER && (
        <div className="fld"><label htmlFor="lf-city2">Qual cidade?</label><input id="lf-city2" value={f.cityOther} onChange={(e) => set('cityOther', e.target.value)} /></div>
      )}
      {outside && <p className="hint">Ainda não atendemos {city}. Você pode deixar o contato mesmo assim: entra na nossa lista de espera.</p>}
      <div className={pro ? 'fld' : 'grid2'}>
        <div className="fld">
          <label htmlFor="lf-svc">{pro ? 'Serviço que você faz' : 'Serviço'}</label>
          <select id="lf-svc" value={f.service} onChange={(e) => set('service', e.target.value)}>
            <option value="">{pro ? 'Escolha o principal' : 'Ainda não sei'}</option>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        {!pro && <div className="fld"><label htmlFor="lf-qty">Quantos profissionais</label><input id="lf-qty" type="number" inputMode="numeric" min={1} max={200} value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></div>}
      </div>
      {!pro && <div className="fld"><label htmlFor="lf-when">Quando e por quantos dias</label><input id="lf-when" placeholder="Ex.: segunda a sexta, de 3 a 14 de novembro" value={f.when} onChange={(e) => set('when', e.target.value)} /></div>}
      <div className="fld">
        <label htmlFor="lf-msg">{pro ? 'Conte da sua experiência' : 'O que precisa ser feito'} <span className="opt">(opcional)</span></label>
        <textarea id="lf-msg" rows={4} maxLength={800} value={f.message} onChange={(e) => set('message', e.target.value)} />
      </div>
      <div className="bait" aria-hidden="true"><label>Não preencha este campo<input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} /></label></div>
      <label className="consent">
        <input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />
        <span>Concordo que a {SITE.name} use estes dados para retornar o meu contato. Veja a <Link href="/privacidade/">política de privacidade</Link>.</span>
      </label>
      <div aria-live="polite">{state.kind === 'error' && <p className="err">{state.text}</p>}</div>
      <button className="btn big" type="submit" disabled={state.kind === 'sending'}>{state.kind === 'sending' ? 'Enviando' : pro ? 'Quero fazer parte' : 'Pedir proposta'}</button>
    </form>
  );
}
