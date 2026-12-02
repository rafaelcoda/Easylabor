import type { Metadata } from 'next';
import Link from 'next/link';
import './exemplos.css';

export const metadata: Metadata = { title: 'Propostas de página de serviço', robots: { index: false, follow: false } };

export default function Exemplos() {
  return (
    <section className="sec page">
      <div className="wrap narrow">
        <p className="draft" role="note"><b>Protótipos de design.</b> Servem só para escolher o desenho da página de serviço. Os profissionais, as avaliações e os valores por pessoa são ilustrativos.</p>
        <h1 className="h1s">Sete propostas para a página de serviço</h1>
        <ul className="ex-index">
          <li><h2><Link href="/exemplos/a/">A: página de contratação</Link></h2><p>No estilo de loja: o serviço e os profissionais à esquerda e, ao lado, o painel &quot;monte a sua diária&quot; que acompanha a rolagem. Foco em decidir e pedir rápido.</p></li>
          <li><h2><Link href="/exemplos/b/">B: busca com filtros e equipe</Link></h2><p>No estilo de marketplace: filtros, lista de profissionais e &quot;Sua equipe&quot;, onde a empresa junta várias pessoas e dias num só pedido. Foco em comparar e montar equipes.</p></li>
          <li><h2><Link href="/exemplos/c/">C: mapa por distância</Link></h2><p>O seu endereço no centro e cada profissional à sua distância, com o preço do dia no marcador. Foco em quem está perto, o que significa menos deslocamento e mais chance de chegar no horário.</p></li>
          <li><h2><Link href="/exemplos/d/">D: assistente em três respostas</Link></h2><p>A empresa diz quantos, por quantos dias, quando e onde, e a plataforma indica a equipe (com troca de qualquer pessoa). Foco em quem não quer comparar perfis e quer o serviço resolvido.</p></li>
          <li><h2><Link href="/exemplos/e/">E: grade de escala</Link></h2><p>Profissionais nas linhas, dias nas colunas, preço em cada célula: a empresa marca quem trabalha em cada dia. Foco em escalas de vários profissionais por vários dias.</p></li>
          <li><h2><Link href="/exemplos/f/">F: mapa e escala (a C com dias)</Link></h2><p>A C com uma ideia nova: ao tocar numa pessoa no mapa, a semana dela aparece com o preço de cada dia, e a empresa marca os dias que precisa. Os marcadores mostram quantos dias cada um já tem. Foco em montar uma escala vendo quem está perto.</p></li>
          <li><h2><Link href="/exemplos/g/">G: mapa de obras (a C com vários endereços)</Link></h2><p>A C para quem tem mais de um endereço: a empresa escolhe a obra, vê quem está mais perto dela e monta a equipe de cada endereço, com o total das obras somado. Foco em empresas, construtoras, redes de lojas e condomínios.</p></li>
        </ul>
      </div>
    </section>
  );
}
