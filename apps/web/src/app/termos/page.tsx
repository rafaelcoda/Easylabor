import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Termos de uso', alternates: { canonical: '/termos/' }, robots: { index: false, follow: true } };

export default function Termos() {
  return (
    <section className="sec page">
      <div className="wrap narrow prose">
        <p className="draft" role="note"><b>Rascunho em revisão jurídica.</b> Este texto ainda não é a versão final e não deve ser publicado como tal.</p>
        <h1 className="h1s">Termos de uso</h1>
        <h2>O que é a EasyLabor</h2>
        <p><mark>[A definir com a assessoria jurídica: natureza do serviço, quem contrata quem, relação com os profissionais e responsabilidades de cada parte.]</mark></p>
        <h2>Pedidos, preço e pagamento</h2>
        <p>O valor de cada diária, com os adicionais de fim de semana e feriado e a taxa de serviço, aparece antes da confirmação. <mark>[Forma de pagamento e nota fiscal: a definir.]</mark></p>
        <h2>Cancelamento e garantias</h2>
        <p>As regras de cancelamento, falta do profissional e reenvio do pedido estão em <Link href="/garantias/">Garantias e cancelamento</Link>.</p>
        <h2>Responsabilidades e limites</h2>
        <p><mark>[A definir: danos no local, materiais, equipamentos de proteção, segurança do trabalho.]</mark></p>
        <h2>Foro e contato</h2>
        <p><mark>[A definir: foro, razão social, CNPJ e canal de atendimento.]</mark></p>
      </div>
    </section>
  );
}
