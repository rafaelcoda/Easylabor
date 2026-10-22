'use client';

import { useSearchParams } from 'next/navigation';
import { LeadForm } from './LeadForm';

/** Lê o serviço escolhido na URL (?servico=pintor) para já vir marcado no formulário. */
export function ProposalClient() {
  const sp = useSearchParams();
  return <LeadForm mode="proposta" defaultService={sp.get('servico') ?? ''} source="proposta" />;
}
