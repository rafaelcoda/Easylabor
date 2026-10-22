'use client';

import Link from 'next/link';
import { useLive } from './Live';
import { DayPricing, GuaranteeList } from './Sections';
import { priceRange } from '@/lib/format';

/** Página de um serviço: o que a diária cobre, o que vem incluso, o que é por conta do cliente e quanto custa em cada dia. */
export function ServiceDetail({ slug }: { slug: string }) {
  const { categories } = useLive();
  const c = categories.find((x) => x.slug === slug);
  if (!c) {
    return (
      <section className="sec page"><div className="wrap narrow">
        <h1 className="h1s">Este serviço não está disponível agora</h1>
        <p className="sec-lead"><Link href="/servicos/">Veja os serviços disponíveis</Link> ou <Link href="/proposta/">conte o que você precisa</Link>.</p>
      </div></section>
    );
  }
  return (
    <>
      <section className="sec page">
        <div className="wrap">
          <p className="crumb"><Link href="/servicos/">Serviços</Link> / {c.name}</p>
          <h1 className="h1s">{c.name} por diária</h1>
          {c.description && <p className="sec-lead">{c.description}</p>}
          <p className="facts-line">
            <span><b>Diária de {priceRange(c.min_daily_rate_cents, c.max_daily_rate_cents)}</b> no dia útil, definida por cada profissional</span>
            <span>Cobre até <b>{c.hours_per_day} horas</b> de trabalho</span>
          </p>
          <p><Link href={`/proposta/?servico=${c.slug}`} className="btn big">Pedir proposta de {c.name.toLowerCase()}</Link></p>
        </div>
      </section>

      {(c.includes.length > 0 || c.client_provides.length > 0) && (
        <section className="sec alt">
          <div className="wrap split even">
            <div>
              <h2>O que está incluso</h2>
              <ul className="checks">{c.includes.map((i) => <li key={i}>{i}</li>)}</ul>
            </div>
            {c.client_provides.length > 0 && (
              <div>
                <h2>Por conta do cliente</h2>
                <ul className="plain dots">{c.client_provides.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>Quanto custa em cada dia</h2>
            <p className="sec-lead">Sábado, domingo e feriado têm adicional. O valor com a taxa de serviço aparece antes de você confirmar.</p>
          </div>
          <DayPricing baseCents={c.min_daily_rate_cents} />
        </div>
      </section>

      <section className="sec navy">
        <div className="wrap">
          <h2>Se algo sair do combinado</h2>
          <GuaranteeList ids={['cancel_free', 'no_show_pro', 'proof']} />
          <p className="more"><Link href="/garantias/" className="btn light">Ver todas as garantias</Link></p>
        </div>
      </section>
    </>
  );
}
