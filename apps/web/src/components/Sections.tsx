'use client';

import Link from 'next/link';
import { useLive } from './Live';
import { priceRange, reais, withExtra } from '@/lib/format';

/** Lista de serviços em linhas grandes (não em cartões): nome, o que é e a faixa da diária no dia útil. */
export function ServiceRows({ limit }: { limit?: number }) {
  const { categories } = useLive();
  const list = limit ? categories.slice(0, limit) : categories;
  return (
    <ul className="rows">
      {list.map((c) => (
        <li key={c.slug}>
          <Link href={`/servicos/${c.slug}/`} className="row-link">
            <span className="row-name">{c.name}</span>
            <span className="row-desc">{c.description ?? 'Profissional por diária, com chegada confirmada por GPS e fotos do resultado.'}</span>
            <span className="row-price">Diária de {priceRange(c.min_daily_rate_cents, c.max_daily_rate_cents)} <small>no dia útil</small></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** As garantias, como lista de definição (título e texto), sempre vindas da API. */
export function GuaranteeList({ ids }: { ids?: string[] }) {
  const { policies } = useLive();
  const items = policies.items.filter((i) => i.id !== 'day_pricing' && (!ids || ids.includes(i.id)));
  return (
    <dl className="guarantees">
      {items.map((i) => (
        <div key={i.id}>
          <dt>{i.title}</dt>
          <dd>{i.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Quanto custa em cada tipo de dia, a partir de uma diária de exemplo e dos adicionais em vigor. */
export function DayPricing({ baseCents = 20000 }: { baseCents?: number }) {
  const { policies } = useLive();
  const { saturdayPct, holidayPct } = policies.dayPricing;
  const rows: [string, number, number][] = [['Segunda a sexta', baseCents, 0]];
  if (saturdayPct > 0) rows.push(['Sábado', withExtra(baseCents, saturdayPct), saturdayPct]);
  if (holidayPct > 0) rows.push(['Domingo e feriado', withExtra(baseCents, holidayPct), holidayPct]);
  return (
    <table className="daytable">
      <caption>Exemplo com diária de {reais(baseCents)} no dia útil</caption>
      <thead><tr><th scope="col">Dia</th><th scope="col">Diária</th><th scope="col">Adicional</th></tr></thead>
      <tbody>
        {rows.map(([label, cents, pct]) => (
          <tr key={label}><th scope="row">{label}</th><td>{reais(cents)}</td><td>{pct > 0 ? `+${pct}%` : 'nenhum'}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

/** Perguntas frequentes. As respostas sobre regras usam o texto da API; o resto é texto fixo. */
export function Faq() {
  const { policies } = useLive();
  const t = (id: string) => policies.items.find((i) => i.id === id)?.text;
  const entries: [string, React.ReactNode][] = [
    ['Como faço para cancelar?', <>{t('cancel_free')} {t('cancel_late')}</>],
    ['E se o profissional faltar?', t('no_show_pro') ?? ''],
    ['Como sei que o serviço foi feito?', t('proof') ?? ''],
    ['O que está incluso na diária?', <>Depende do serviço. Na página de cada serviço você vê a jornada que a diária cobre, o que vem incluso e o que fica por sua conta, como materiais e equipamentos. <Link href="/servicos/">Ver os serviços</Link>.</>],
    ['Quanto custa nos fins de semana e feriados?', t('day_pricing') ?? 'O valor de cada dia aparece antes de você confirmar.'],
    ['Como funciona o pagamento?', 'O pagamento online ainda não está disponível. Nesta fase, nossa equipe combina a forma de pagamento com você na proposta.'],
    ['Vocês emitem nota fiscal?', 'As condições fiscais são informadas pela nossa equipe na proposta.'],
    ['Vocês atendem fora do Rio de Janeiro?', 'Começamos pela cidade do Rio de Janeiro. Se você está em outra cidade, deixe seu contato na página de proposta e avisamos quando chegarmos.'],
  ];
  return (
    <div className="faq">
      {entries.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
