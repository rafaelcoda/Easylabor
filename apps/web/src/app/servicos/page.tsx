import type { Metadata } from 'next';
import Link from 'next/link';
import { ServiceRows } from '@/components/Sections';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Serviços',
  description: `Pintor, diarista, ajudante geral e outros profissionais por diária no ${SITE.city}, com o que está incluso e o que fica por conta do cliente.`,
  alternates: { canonical: '/servicos/' },
};

export default function Servicos() {
  return (
    <section className="sec page">
      <div className="wrap">
        <h1 className="h1s">Serviços</h1>
        <p className="sec-lead">Profissionais por diária no {SITE.city}. Escolha o serviço para ver o que a diária cobre, o que vem incluso e o que fica por sua conta.</p>
        <ServiceRows />
        <p className="more">Não achou o que precisa? <Link href="/proposta/">Conte para nós</Link>.</p>
      </div>
    </section>
  );
}
