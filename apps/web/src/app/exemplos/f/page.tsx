import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleF } from '@/components/mkt/ExampleF';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta F', robots: { index: false, follow: false } };

export default function F() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleF /></Suspense>;
}
