'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage, type Me } from '../../../../packages/client/src';
import { authedApi, emailOk, normalizeEmail, openPanel, sendEmailCode, signOutSite, supabase, verifyEmailCode } from '@/lib/auth';
import { TERMS_VERSION } from '@/lib/site';

type Step = 'checking' | 'email' | 'code' | 'routing' | 'register' | 'professional' | 'error';

const digits = (s: string) => s.replace(/\D/g, '');

/**
 * Login único: e-mail e código de 6 dígitos. Depois de entrar, cada pessoa vai para o lugar do seu papel:
 * equipe da operação para o painel, cliente para a área do cliente, profissional para o aplicativo.
 */
export function EntrarClient() {
  const [step, setStep] = useState<Step>('checking');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<Me | null>(null);

  const route = useCallback(async () => {
    setStep('routing');
    try {
      let current = await authedApi.me();
      if (!current.registered) {
        // Primeiro acesso: se este e-mail foi convidado para a equipe, o acesso é criado agora.
        try {
          await authedApi.acceptInvite();
          current = await authedApi.me();
        } catch {
          setMe(current);
          setStep('register');
          return;
        }
      }
      setMe(current);
      if (current.role === 'admin') {
        if (!(await openPanel())) setStep('email');
        return;
      }
      if (current.role === 'client') {
        window.location.assign('/conta/');
        return;
      }
      setStep('professional');
    } catch (e) {
      setMsg(errorMessage(e));
      setStep('error');
    }
  }, []);

  useEffect(() => {
    supabase().auth.getSession().then(({ data }) => {
      if (data.session) void route();
      else setStep('email');
    });
  }, [route]);

  const send = async () => {
    setBusy(true); setMsg(null);
    const e = await sendEmailCode(email);
    setBusy(false);
    if (e) setMsg(e); else setStep('code');
  };
  const verify = async () => {
    setBusy(true); setMsg(null);
    const e = await verifyEmailCode(email, code);
    setBusy(false);
    if (e) setMsg(e); else void route();
  };
  const leave = async () => { await signOutSite(); setCode(''); setMsg(null); setStep('email'); };

  return (
    <section className="sec page">
      <div className="wrap login-wrap">
        <div className="form login-box">
          <h1 className="h1s">Entrar</h1>

          {(step === 'checking' || step === 'routing') && <p className="hint" role="status">Entrando…</p>}

          {step === 'email' && (
            <>
              <p className="hint">Digite o e-mail da sua conta. Enviamos um código de 6 dígitos. Sem senha para lembrar.</p>
              <div className="fld">
                <label htmlFor="em">E-mail</label>
                <input id="em" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && emailOk(email) && !busy) void send(); }} />
              </div>
              {msg && <p className="err" role="alert">{msg}</p>}
              <button className="btn big" onClick={send} disabled={busy || !emailOk(email)}>{busy ? 'Enviando…' : 'Enviar código'}</button>
              <p className="hint">Profissional? Entre pelo aplicativo, com o celular. <Link href="/seja-profissional/">Saiba como se cadastrar</Link>.</p>
            </>
          )}

          {step === 'code' && (
            <>
              <p className="hint">Enviamos o código para <b>{normalizeEmail(email)}</b>. Pode levar um minuto; olhe também o spam.</p>
              <div className="fld">
                <label htmlFor="cd">Código de 6 dígitos</label>
                <input id="cd" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && digits(code).length >= 6 && !busy) void verify(); }} />
              </div>
              {msg && <p className="err" role="alert">{msg}</p>}
              <button className="btn big" onClick={verify} disabled={busy || digits(code).length < 6}>{busy ? 'Conferindo…' : 'Entrar'}</button>
              <button className="btn ghost" onClick={() => { setStep('email'); setCode(''); setMsg(null); }}>Trocar e-mail</button>
            </>
          )}

          {step === 'register' && me && <RegisterForm email={me.email ?? normalizeEmail(email)} onDone={route} onCancel={leave} />}

          {step === 'professional' && (
            <>
              <p>Sua conta é de <b>profissional</b>. Os pedidos e a agenda ficam no aplicativo EasyLabor, onde você entra com o celular.</p>
              <button className="btn ghost" onClick={leave}>Sair</button>
            </>
          )}

          {step === 'error' && (
            <>
              <p className="err" role="alert">{msg}</p>
              <button className="btn" onClick={() => void route()}>Tentar de novo</button>{' '}
              <button className="btn ghost" onClick={leave}>Sair</button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** Primeiro acesso de quem não foi convidado para a equipe: cria a conta de cliente (pessoa ou empresa). */
function RegisterForm({ email, onDone, onCancel }: { email: string; onDone: () => void; onCancel: () => void }) {
  const [kind, setKind] = useState<'company' | 'person'>('company');
  const [name, setName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cnpjOk = digits(cnpj).length === 14;
  const ready = name.trim().length >= 3 && consent && (kind === 'person' || cnpjOk);

  const submit = async () => {
    setBusy(true); setMsg(null);
    try {
      await authedApi.register({
        role: 'client', full_name: name.trim(), accepted_terms_version: TERMS_VERSION, client_kind: kind,
        ...(kind === 'company' ? { cnpj: digits(cnpj) } : {}),
      });
      onDone();
    } catch (e) {
      setMsg(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <p className="hint">Não encontramos uma conta para <b>{email}</b>. Complete o cadastro para contratar profissionais.</p>
      <fieldset className="who">
        <legend>Você contrata como</legend>
        <label><input type="radio" name="kind" checked={kind === 'company'} onChange={() => setKind('company')} /> Empresa ou condomínio</label>
        <label><input type="radio" name="kind" checked={kind === 'person'} onChange={() => setKind('person')} /> Pessoa</label>
      </fieldset>
      <div className="fld">
        <label htmlFor="nm">{kind === 'company' ? 'Nome da empresa ou do responsável' : 'Seu nome completo'}</label>
        <input id="nm" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {kind === 'company' && (
        <div className="fld">
          <label htmlFor="cj">CNPJ</label>
          <input id="cj" type="text" inputMode="numeric" value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" />
        </div>
      )}
      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Li e aceito os <Link href="/termos/" target="_blank">Termos de uso</Link> e a <Link href="/privacidade/" target="_blank">Política de privacidade</Link>.</span>
      </label>
      {msg && <p className="err" role="alert">{msg}</p>}
      <button className="btn big" onClick={submit} disabled={busy || !ready}>{busy ? 'Criando…' : 'Criar conta'}</button>
      <button className="btn ghost" onClick={onCancel}>Sair</button>
    </>
  );
}
