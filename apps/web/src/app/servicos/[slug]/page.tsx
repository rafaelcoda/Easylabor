import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/JsonLd';
import { ServiceDetail } from '@/components/ServiceDetail';
import { loadCategories } from '@/lib/data';
import { priceRange } from '@/lib/format';
import { SITE } from '@/lib/site';

export async function generateStaticParams() {
  return (await loadCategories()).map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = (await loadCategories()).find((x) => x.slug === slug);
  if (!c) return {};
  return {
    title: `${c.name} por diária no ${SITE.city}`,
    description: `${c.description ?? c.name}. Diária de ${priceRange(c.min_daily_rate_cents, c.max_daily_rate_cents)} no dia útil, com chegada confirmada por GPS e fotos do resultado.`,
    alternates: { canonical: `/servicos/${slug}/` },
  };
}

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = (await loadCategories()).find((x) => x.slug === slug);
  if (!c) notFound();
  return (
    <>
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'Service', name: `${c.name} por diária`, description: c.description ?? c.name,
        provider: { '@type': 'Organization', name: SITE.name, url: SITE.url }, areaServed: { '@type': 'City', name: SITE.city },
        url: `${SITE.url}/servicos/${slug}/`,
      }} />
      <ServiceDetail slug={slug} />
    </>
  );
}
