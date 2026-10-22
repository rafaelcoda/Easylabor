'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Category, PolicySummary } from '../../../../packages/client/src';
import { api } from '@/lib/data';

interface LiveData { categories: Category[]; policies: PolicySummary }
const Ctx = createContext<LiveData | null>(null);

/**
 * Entrega serviços e regras a todas as páginas. Começa com o que foi montado na publicação (bom para o Google e para abrir rápido)
 * e, ao abrir a página, troca pelo valor atual da API. Assim o que a operação muda no painel aparece sem nova publicação.
 */
export function LiveProvider({ initial, children }: { initial: LiveData; children: ReactNode }) {
  const [data, setData] = useState(initial);
  useEffect(() => {
    let alive = true;
    Promise.all([api.categories().catch(() => null), api.policies().catch(() => null)]).then(([categories, policies]) => {
      if (!alive) return;
      setData((cur) => ({ categories: categories && categories.length > 0 ? categories : cur.categories, policies: policies && policies.items.length > 0 ? policies : cur.policies }));
    });
    return () => { alive = false; };
  }, []);
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}

export function useLive(): LiveData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLive fora do LiveProvider');
  return v;
}
