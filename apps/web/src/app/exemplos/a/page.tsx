import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExampleA } from '@/components/mkt/ExampleA';
import '../exemplos.css';

export const metadata: Metadata = { title: 'Proposta A: página de contratação', robots: { index: false, follow: false } };

export default function A() {
  return <Suspense fallback={<p className="wrap muted">Carregando…</p>}><ExampleA /></Suspense>;
}
