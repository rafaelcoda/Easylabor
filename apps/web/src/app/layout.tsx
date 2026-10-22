import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/bricolage-grotesque/wdth.css';
import '@fontsource-variable/instrument-sans';
import './globals.css';
import { Footer, Header } from '@/components/Chrome';
import { JsonLd } from '@/components/JsonLd';
import { LiveProvider } from '@/components/Live';
import { loadCategories, loadPolicies } from '@/lib/data';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name}: profissionais por diária no ${SITE.city}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', locale: 'pt_BR', siteName: SITE.name, title: `${SITE.name}: profissionais por diária no ${SITE.city}`, description: SITE.description, url: SITE.url },
  twitter: { card: 'summary', title: SITE.name, description: SITE.description },
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { themeColor: '#12304C', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [categories, policies] = await Promise.all([loadCategories(), loadPolicies()]);
  return (
    <html lang="pt-BR">
      <body>
        <JsonLd data={{
          '@context': 'https://schema.org', '@type': 'Organization', name: SITE.name, url: SITE.url, logo: `${SITE.url}/simbolo.svg`,
          description: SITE.description, areaServed: { '@type': 'City', name: SITE.city },
        }} />
        <LiveProvider initial={{ categories, policies }}>
          <Header />
          <main id="conteudo">{children}</main>
          <Footer />
        </LiveProvider>
      </body>
    </html>
  );
}
