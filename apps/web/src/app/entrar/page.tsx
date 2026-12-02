import type { Metadata } from 'next';
import { EntrarClient } from '@/components/EntrarClient';

export const metadata: Metadata = {
  title: 'Entrar',
  description: 'Entre na sua conta EasyLabor com o e-mail e um código de 6 dígitos.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/entrar/' },
};

export default function EntrarPage() {
  return <EntrarClient />;
}
