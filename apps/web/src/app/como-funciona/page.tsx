import type { Metadata } from 'next';
import Link from 'next/link';
import { Steps } from '@/components/Steps';
import { Ticket } from '@/components/Ticket';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Como funciona',
  description: 'Do pedido à aprovação: o profissional aceita, confirma a chegada por GPS, envia as fotos do resultado e você aprova.',
  alternates: { canonical: '/como-funciona/' },
};

export default function ComoFunciona() {
  return (
    <>
      <section className="sec page">
        <div className="wrap">
          <h1 className="h1s">Como funciona</h1>
          <p className="sec-lead">Pedir um profissional por diária deve ser simples, e provar que o serviço aconteceu também. Veja o caminho de um pedido.</p>
          <Steps />
        </div>
      </section>
      <section className="sec alt">
        <div className="wrap split">
          <div>
            <h2>A prova de cada diária</h2>
            <p className="sec-lead">Cada diária gera um comprovante: o valor explicado linha a linha, o horário e o lugar da chegada, e as fotos do resultado. É o seu registro em caso de dúvida, e o do profissional também.</p>
            <p>Ao lado, um exemplo. <Link href="/garantias/">Veja o que acontece se algo sair do combinado</Link>.</p>
          </div>
          <Ticket />
        </div>
      </section>
      <section className="sec final">
        <div className="wrap">
          <h2>Pronto para pedir no {SITE.city}?</h2>
          <p><Link href="/proposta/" className="btn big light">Pedir proposta</Link></p>
        </div>
      </section>
    </>
  );
}
