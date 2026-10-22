import type { Metadata } from 'next';
import Link from 'next/link';
import { DayPricing, GuaranteeList } from '@/components/Sections';

export const metadata: Metadata = {
  title: 'Garantias e cancelamento',
  description: 'Regras de cancelamento, falta do profissional, reenvio do pedido, prova do serviço e adicionais de fim de semana e feriado.',
  alternates: { canonical: '/garantias/' },
};

export default function Garantias() {
  return (
    <>
      <section className="sec page">
        <div className="wrap">
          <h1 className="h1s">Garantias e cancelamento</h1>
          <p className="sec-lead">Estas são as regras que o sistema aplica de verdade, sem letra miúda. Os números vêm da configuração em vigor: se mudarem, esta página muda junto.</p>
          <GuaranteeList />
        </div>
      </section>
      <section className="sec alt">
        <div className="wrap split">
          <div>
            <h2>Sábados, domingos e feriados</h2>
            <p className="sec-lead">A diária que cada profissional define vale para o dia útil. Nos fins de semana e feriados há um adicional, que aparece no valor antes de você confirmar.</p>
          </div>
          <DayPricing />
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <p className="sec-lead">Ficou com dúvida? <Link href="/proposta/">Fale com a nossa equipe</Link>.</p>
        </div>
      </section>
    </>
  );
}
