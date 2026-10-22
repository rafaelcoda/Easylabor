import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="sec page">
      <div className="wrap narrow">
        <h1 className="h1s">Página não encontrada</h1>
        <p className="sec-lead">O endereço pode ter mudado. <Link href="/">Volte ao início</Link> ou <Link href="/servicos/">veja os serviços</Link>.</p>
      </div>
    </section>
  );
}
