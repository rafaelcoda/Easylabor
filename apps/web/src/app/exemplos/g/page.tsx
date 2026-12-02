import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleG } from '@/components/mkt/ExampleG';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta G', robots: { index: false, follow: false } };

export default function G() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleG /></Suspense>;
}
