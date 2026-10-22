/** Do pedido à aprovação: uma sequência de verdade, por isso numerada. */
export function Steps() {
  const steps = [
    ['Você pede', 'Escolha o serviço, o dia e o endereço, ou peça uma proposta para uma equipe.'],
    ['O profissional aceita', 'Ele tem alguns minutos para responder. Se recusar ou não responder, passamos o pedido ao próximo disponível.'],
    ['Ele chega e confirma por GPS', 'A chegada só vale com o profissional perto do endereço combinado.'],
    ['Você vê as fotos e aprova', 'Aprove ou conteste no prazo. Sem contestação, o serviço é aprovado sozinho.'],
  ];
  return (
    <ol className="steps">
      {steps.map(([t, d]) => (
        <li key={t}><h3>{t}</h3><p>{d}</p></li>
      ))}
    </ol>
  );
}
