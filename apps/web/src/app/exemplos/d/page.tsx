import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleD } from '@/components/mkt/ExampleD';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta D', robots: { index: false, follow: false } };

export default function D() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleD /></Suspense>;
}
