import type { Metadata } from 'next';
import { ContaClient } from '@/components/ContaClient';

export const metadata: Metadata = {
  title: 'Minha conta',
  robots: { index: false, follow: false },
  alternates: { canonical: '/conta/' },
};

export default function ContaPage() {
  return <ContaClient />;
}
