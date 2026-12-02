import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleE } from '@/components/mkt/ExampleE';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta E', robots: { index: false, follow: false } };

export default function E() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleE /></Suspense>;
}
