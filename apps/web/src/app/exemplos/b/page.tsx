import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleB } from '@/components/mkt/ExampleB';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta B: busca com filtros e equipe', robots: { index: false, follow: false } };

export default function B() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleB /></Suspense>;
}
