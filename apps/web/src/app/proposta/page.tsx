import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProposalClient } from '@/components/ProposalClient';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Pedir proposta',
  description: `Conte o que a sua empresa, condomínio ou residência precisa no ${SITE.city}. Nossa equipe retorna pelo telefone e monta a proposta com você.`,
  alternates: { canonical: '/proposta/' },
};

export default function Proposta() {
  return (
    <section className="sec page">
      <div className="wrap split form-page">
        <div>
          <h1 className="h1s">Pedir proposta</h1>
          <p className="sec-lead">Conte o que você precisa. Nossa equipe retorna pelo telefone e monta a proposta com você, seja um profissional por um dia ou uma equipe por semanas.</p>
          <ul className="plain">
            <li>Atendemos a cidade do {SITE.city}. Em outra cidade, você entra na lista de espera.</li>
            <li>O pagamento online ainda não está disponível: combinamos a forma com você na proposta.</li>
            <li>Usamos seus dados só para retornar o contato.</li>
          </ul>
        </div>
        <Suspense fallback={<p className="muted">Carregando o formulário…</p>}>
          <ProposalClient />
        </Suspense>
      </div>
    </section>
  );
}
