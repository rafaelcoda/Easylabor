import type { MetadataRoute } from 'next';
import { loadCategories } from '@/lib/data';
import { SITE } from '@/lib/site';

export const dynamic = 'force-static';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed = ['/', '/servicos/', '/como-funciona/', '/garantias/', '/proposta/', '/seja-profissional/'];
  const services = (await loadCategories()).map((c) => `/servicos/${c.slug}/`);
  return [...fixed, ...services].map((p) => ({ url: `${SITE.url}${p}`, changeFrequency: 'weekly', priority: p === '/' ? 1 : 0.7 }));
}
