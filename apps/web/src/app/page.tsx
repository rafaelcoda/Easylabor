import Link from 'next/link';
import { Ticket } from '@/components/Ticket';
import { Steps } from '@/components/Steps';
import { DayPricing, Faq, GuaranteeList, ServiceRows } from '@/components/Sections';
import { SITE } from '@/lib/site';

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap hero-in">
          <div className="hero-copy">
            <h1>{SITE.tagline}</h1>
            <p className="lead">Condomínios, obras, lojas e residências pedem. O profissional aceita, confirma a chegada por GPS e envia as fotos do resultado antes de você aprovar.</p>
            <div className="cta-row">
              <Link href="/proposta/" className="btn big">Pedir proposta</Link>
              <Link href="/servicos/" className="btn ghost big">Ver os serviços</Link>
            </div>
            <p className="coverage">Atendemos a cidade do {SITE.city}. Em outra cidade? Deixe seu contato na proposta e avisamos quando chegarmos.</p>
          </div>
          <Ticket />
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <h2>O que você pode pedir</h2>
          <p className="sec-lead">Cada serviço mostra o que a diária cobre, o que vem incluso e o que fica por sua conta.</p>
          <ServiceRows />
        </div>
      </section>

      <section className="sec alt">
        <div className="wrap">
          <h2>Do pedido à aprovação</h2>
          <Steps />
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>Preço claro, dia a dia</h2>
            <p className="sec-lead">A diária muda conforme o dia: sábado, domingo e feriado têm adicional. O valor completo, com a taxa de serviço, aparece antes de você confirmar.</p>
          </div>
          <DayPricing />
        </div>
      </section>

      <section className="sec navy">
        <div className="wrap">
          <h2>Quando algo sai do combinado</h2>
          <p className="sec-lead">As regras abaixo são as que o sistema aplica de verdade. Se mudarem, o texto muda junto.</p>
          <GuaranteeList />
          <p className="more"><Link href="/garantias/" className="btn light">Ver garantias e cancelamento</Link></p>
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>Mais de um profissional? Vários dias?</h2>
            <p className="sec-lead">Conte o que o condomínio, a obra ou a loja precisa e nossa equipe monta a proposta com você.</p>
            <p><Link href="/proposta/" className="btn">Pedir proposta</Link></p>
          </div>
          <ul className="plain">
            <li><b>Prova de presença.</b> Chegada por GPS e fotos de cada diária.</li>
            <li><b>Preço sem surpresa.</b> Dia útil, sábado e feriado explicados antes.</li>
            <li><b>Gente de verdade no atendimento.</b> Você fala com a equipe na proposta e durante o serviço.</li>
          </ul>
        </div>
      </section>

      <section className="sec alt">
        <div className="wrap narrow">
          <h2>Perguntas frequentes</h2>
          <Faq />
        </div>
      </section>

      <section className="sec final">
        <div className="wrap">
          <h2>Precisa de gente no {SITE.city}?</h2>
          <p className="sec-lead">Leva dois minutos para pedir. Retornamos pelo telefone que você informar.</p>
          <p><Link href="/proposta/" className="btn big light">Pedir proposta</Link></p>
        </div>
      </section>
    </>
  );
}
