'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useSession } from '@/lib/session';

type Way = 'email' | 'phone';

export default function LoginPage() {
  const { state, sendCode, verifyCode, sendEmailCode, verifyEmailCode } = useSession();
  const router = useRouter();
  const [way, setWay] = useState<Way>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+55');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.status === 'ready' || state.status === 'denied') router.replace('/');
  }, [state.status, router]);

  const target = way === 'email' ? email.trim() : phone.trim();
  const targetOk = way === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target) : target.length >= 8;

  const send = async () => {
    setBusy(true); setMsg(null);
    const e = way === 'email' ? await sendEmailCode(target) : await sendCode(target);
    setBusy(false);
    if (e) setMsg(e); else setSent(true);
  };
  const verify = async () => {
    setBusy(true); setMsg(null);
    const e = way === 'email' ? await verifyEmailCode(target, code) : await verifyCode(target, code.trim());
    setBusy(false);
    if (e) setMsg(e);
  };
  const pick = (w: Way) => { setWay(w); setSent(false); setCode(''); setMsg(null); };

  return (
    <div className="login card">
      <div className="logo-head"><img src="/simbolo.svg" alt="" /><div><div className="t">EasyLabor</div><div className="s">Operação</div></div></div>
      <div className="seg" role="tablist" aria-label="Forma de entrar">
        <button role="tab" aria-selected={way === 'email'} className={way === 'email' ? 'on' : ''} onClick={() => pick('email')}>E-mail</button>
        <button role="tab" aria-selected={way === 'phone'} className={way === 'phone' ? 'on' : ''} onClick={() => pick('phone')}>Telefone</button>
      </div>
      <p className="muted">{way === 'email' ? 'Entre com o e-mail da sua conta. Enviamos um código de 6 dígitos.' : 'Entre com o telefone da sua conta de administrador.'}</p>
      {way === 'email' ? (
        <>
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" disabled={sent} />
        </>
      ) : (
        <>
          <label htmlFor="phone">Telefone (com +55)</label>
          <input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" disabled={sent} />
        </>
      )}
      {sent && (
        <>
          <label htmlFor="code">Código recebido</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" inputMode="numeric" />
        </>
      )}
      {msg && <p className="err">{msg}</p>}
      <div className="row" style={{ marginTop: 16 }}>
        {!sent ? (
          <button className="btn" onClick={send} disabled={busy || !targetOk}>Enviar código</button>
        ) : (
          <>
            <button className="btn" onClick={verify} disabled={busy || code.trim().length < 4}>Entrar</button>
            <button className="btn sec" onClick={() => { setSent(false); setCode(''); }}>{way === 'email' ? 'Trocar e-mail' : 'Trocar número'}</button>
          </>
        )}
      </div>
    </div>
  );
}
