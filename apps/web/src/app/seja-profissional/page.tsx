import type { Metadata } from 'next';
import { LeadForm } from '@/components/LeadForm';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Seja profissional',
  description: `Trabalhe por diária no ${SITE.city}: escolha seus dias e horários, aceite os pedidos que quiser e receba pelo serviço feito.`,
  alternates: { canonical: '/seja-profissional/' },
};

export default function SejaProfissional() {
  return (
    <section className="sec page">
      <div className="wrap split form-page">
        <div>
          <h1 className="h1s">Seja profissional</h1>
          <p className="sec-lead">Trabalhe por diária no {SITE.city}: você escolhe os dias em que está disponível, aceita os pedidos que quiser e o serviço fica registrado com a sua chegada e as fotos do resultado.</p>
          <ul className="plain">
            <li><b>Você define o valor da sua diária</b>, dentro da faixa de cada serviço.</li>
            <li><b>Você escolhe a agenda.</b> Marca os dias da semana e o horário em que pode trabalhar.</li>
            <li><b>Seu trabalho fica comprovado.</b> O registro de chegada e as fotos protegem você também.</li>
          </ul>
          <p className="hint">O cadastro pelo aplicativo ainda está em fase de testes. Deixe seu contato e avisamos quando ele abrir no {SITE.city}.</p>
        </div>
        <LeadForm mode="profissional" source="seja-profissional" />
      </div>
    </section>
  );
}
