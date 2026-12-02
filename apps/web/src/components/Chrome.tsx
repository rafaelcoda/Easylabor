import Link from 'next/link';
import { NAV, SITE } from '@/lib/site';
import { telHref, whatsHref } from '@/lib/format';

function Logo() {
  return (
    <Link href="/" className="logo" aria-label={`${SITE.name}, página inicial`}>
      <img src="/simbolo.svg" alt="" width={26} height={34} />
      <span>{SITE.name}</span>
    </Link>
  );
}

export function Header() {
  return (
    <header className="top">
      <a className="skip" href="#conteudo">Pular para o conteúdo</a>
      <div className="wrap top-in">
        <Logo />
        <nav className="nav" aria-label="Principal">
          {NAV.map((n) => <Link key={n.href} href={n.href}>{n.label}</Link>)}
        </nav>
        <details className="menu">
          <summary>Menu</summary>
          <div className="menu-pop">
            {NAV.map((n) => <Link key={n.href} href={n.href}>{n.label}</Link>)}
            <Link href="/entrar/">Entrar</Link>
          </div>
        </details>
        <Link href="/entrar/" className="entrar">Entrar</Link>
        <Link href="/proposta/" className="btn cta"><span className="long">Pedir proposta</span><span className="short">Proposta</span></Link>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap foot-in">
        <div>
          <Logo />
          <p className="foot-note">Profissionais por diária, com chegada confirmada por GPS e fotos do resultado.</p>
          <p className="foot-note"><b>Atendemos o {SITE.city}.</b> Em outra cidade? Deixe seu contato e avisamos quando chegarmos.</p>
        </div>
        <nav aria-label="Rodapé">
          <h2>Site</h2>
          <Link href="/servicos/">Serviços</Link>
          <Link href="/como-funciona/">Como funciona</Link>
          <Link href="/garantias/">Garantias e cancelamento</Link>
          <Link href="/proposta/">Pedir proposta</Link>
          <Link href="/seja-profissional/">Seja profissional</Link>
        </nav>
        <nav aria-label="Contato e termos">
          <h2>Contato</h2>
          {SITE.whatsapp && <a href={whatsHref(SITE.whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a>}
          {SITE.whatsapp && <a href={telHref(SITE.whatsapp)}>Ligar</a>}
          {SITE.email && <a href={`mailto:${SITE.email}`}>{SITE.email}</a>}
          {!SITE.whatsapp && !SITE.email && <Link href="/proposta/">Pelo formulário de proposta</Link>}
          <h2 className="mt">Legal</h2>
          <Link href="/termos/">Termos de uso</Link>
          <Link href="/privacidade/">Privacidade</Link>
        </nav>
      </div>
      <div className="wrap foot-end">© {new Date().getFullYear()} {SITE.name}</div>
    </footer>
  );
}
