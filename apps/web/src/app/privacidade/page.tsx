import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Política de privacidade', alternates: { canonical: '/privacidade/' }, robots: { index: false, follow: true } };

export default function Privacidade() {
  return (
    <section className="sec page">
      <div className="wrap narrow prose">
        <p className="draft" role="note"><b>Rascunho em revisão jurídica.</b> Preencha os campos marcados e peça a revisão antes de divulgar o site.</p>
        <h1 className="h1s">Política de privacidade</h1>
        <h2>Quem cuida dos seus dados</h2>
        <p>Controladora: <mark>[razão social e CNPJ]</mark>. Contato para assuntos de privacidade: <mark>[e-mail do encarregado]</mark>.</p>
        <h2>Que dados coletamos</h2>
        <p>Só o que você digita nos formulários do site: nome, telefone, cidade e, se quiser informar, e-mail, nome da empresa, CNPJ, serviço, quantidade de profissionais, datas e uma mensagem. O site não usa cookies de publicidade nem ferramentas de análise de visitas.</p>
        <h2>Para que usamos</h2>
        <p>Para retornar o seu contato, montar propostas e, se você está fora do Rio de Janeiro, avisar quando chegarmos à sua cidade. Não vendemos seus dados.</p>
        <h2>Base legal</h2>
        <p>Seu consentimento, dado ao marcar a concordância no formulário, e os procedimentos preliminares de um possível contrato, quando você pede uma proposta (LGPD, art. 7º, I e V).</p>
        <h2>Com quem compartilhamos</h2>
        <p>Com provedores de hospedagem e banco de dados que operam o serviço (atualmente Netlify e Supabase). <mark>[Revisar transferência internacional e salvaguardas.]</mark> Para evitar abusos, guardamos apenas uma impressão digital irreversível do seu endereço de rede, nunca o endereço em si.</p>
        <h2>Por quanto tempo guardamos</h2>
        <p>Pelo tempo necessário para atender o seu pedido e cumprir obrigações legais. <mark>[Definir prazo.]</mark></p>
        <h2>Seus direitos</h2>
        <p>Você pode pedir acesso, correção ou eliminação dos seus dados, a portabilidade, informações sobre o uso e a retirada do consentimento, a qualquer momento (LGPD, art. 18), pelo contato acima.</p>
      </div>
    </section>
  );
}
