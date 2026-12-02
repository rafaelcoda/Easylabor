import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleC } from '@/components/mkt/ExampleC';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta C', robots: { index: false, follow: false } };

export default function C() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleC /></Suspense>;
}
