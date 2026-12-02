'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { STATUS_LABEL, errorMessage, formatBRL, type Address, type Booking, type Me } from '../../../../packages/client/src';
import { authedApi, openPanel, signOutSite, supabase } from '@/lib/auth';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'America/Sao_Paulo' });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

const GOOD = new Set(['approved', 'paid', 'completed']);
const BAD = new Set(['declined', 'expired', 'disputed', 'cancelled_by_client', 'cancelled_by_professional', 'refunded']);
const tone = (s: string) => (GOOD.has(s) ? 'ok' : BAD.has(s) ? 'bad' : 'wait');

type View = { kind: 'loading' } | { kind: 'out' } | { kind: 'ready'; me: Me } | { kind: 'error'; text: string };

/** Área do cliente: pedidos, endereços e dados da conta. Quem não é cliente é encaminhado para o lugar certo. */
export function ContaClient() {
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const me = await authedApi.me();
      if (!me.registered) return void window.location.assign('/entrar/');
      if (me.role === 'admin') { if (await openPanel()) return; }
      if (me.role !== 'client') return void window.location.assign('/entrar/');
      setView({ kind: 'ready', me });
      const [b, a] = await Promise.all([authedApi.bookings().catch(() => []), authedApi.addresses().catch(() => [])]);
      setBookings(b); setAddresses(a);
    } catch (e) {
      setView({ kind: 'error', text: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    supabase().auth.getSession().then(({ data }) => {
      if (!data.session) { setView({ kind: 'out' }); window.location.assign('/entrar/'); } else void load();
    });
  }, [load]);

  const removeAddress = async (id: string) => {
    setMsg(null);
    try { await authedApi.deleteAddress(id); setAddresses((cur) => (cur ?? []).filter((x) => x.id !== id)); } catch (e) { setMsg(errorMessage(e)); }
  };
  const leave = async () => { await signOutSite(); window.location.assign('/'); };

  if (view.kind === 'loading' || view.kind === 'out') return <section className="sec page"><div className="wrap"><p className="hint" role="status">Carregando sua conta…</p></div></section>;
  if (view.kind === 'error') return <section className="sec page"><div className="wrap"><p className="err" role="alert">{view.text}</p><button className="btn" onClick={() => void load()}>Tentar de novo</button></div></section>;

  const { me } = view;
  const first = (me.full_name ?? '').split(' ')[0];
  return (
    <section className="sec page">
      <div className="wrap">
        <div className="conta-head">
          <div>
            <h1 className="h1s">Olá{first ? `, ${first}` : ''}</h1>
            <p className="sec-lead" style={{ margin: 0 }}>Seus pedidos e dados em um só lugar.</p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/proposta/" className="btn">Pedir proposta</Link>
            <button className="btn ghost" onClick={leave}>Sair</button>
          </div>
        </div>
        {msg && <p className="err" role="alert">{msg}</p>}

        <div className="conta-grid">
          <div className="card-box">
            <h2>Pedidos</h2>
            {bookings === null && <p className="hint">Carregando…</p>}
            {bookings && bookings.length === 0 && (
              <p className="muted">Você ainda não tem pedidos. A contratação por diária é feita no aplicativo; para uma equipe ou para vários dias, <Link href="/proposta/">peça uma proposta</Link>.</p>
            )}
            {bookings && bookings.length > 0 && (
              <ul className="ped">
                {bookings.map((b) => (
                  <li key={b.id}>
                    <div>
                      <div className="t">{b.category.replace(/-/g, ' ')} · {b.code}</div>
                      <div className="s">{fmtDate(b.starts_at)}, {fmtTime(b.starts_at)} às {fmtTime(b.ends_at)}{b.district ? ` · ${b.district}` : ''}</div>
                      <span className={`pill ${tone(b.status)}`}>{STATUS_LABEL[b.status] ?? b.status}</span>
                    </div>
                    <div className="v">{formatBRL(b.amounts.total_cents)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div style={{ display: 'grid', gap: 22 }}>
            <div className="card-box">
              <h2>Seus dados</h2>
              <dl className="facts-w">
                <div><dt>Nome</dt><dd>{me.full_name}</dd></div>
                <div><dt>E-mail</dt><dd>{me.email ?? 'não informado'}</dd></div>
                {me.phone && <div><dt>Celular</dt><dd>{me.phone}</dd></div>}
                <div><dt>Tipo</dt><dd>{me.client?.kind === 'company' ? 'Empresa' : 'Pessoa'}</dd></div>
              </dl>
            </div>
            <div className="card-box">
              <h2>Endereços</h2>
              {addresses === null && <p className="hint">Carregando…</p>}
              {addresses && addresses.length === 0 && <p className="muted">Nenhum endereço salvo. Eles são cadastrados na hora de contratar, no aplicativo.</p>}
              {addresses && addresses.length > 0 && (
                <ul className="ped">
                  {addresses.map((a) => (
                    <li key={a.id}>
                      <div>
                        <div className="t">{a.label ?? a.street}</div>
                        <div className="s">{a.street}{a.number ? `, ${a.number}` : ''}{a.district ? ` · ${a.district}` : ''} · {a.city}/{a.state}</div>
                      </div>
                      <button className="btn ghost" onClick={() => void removeAddress(a.id)} aria-label={`Remover endereço ${a.label ?? a.street}`}>Remover</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
