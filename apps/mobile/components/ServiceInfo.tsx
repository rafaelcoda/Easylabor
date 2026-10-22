import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSession } from '../lib/session';
import { useLoad } from '../lib/useLoad';
import { C } from '../lib/theme';
import { Card, Muted } from './ui';

/** "O que está incluso" no serviço: o que a diária cobre, o que vem incluso e o que fica por conta do cliente. Some se a operação ainda não preencheu. */
export function ServiceInfo({ category }: { category: string }) {
  const { api } = useSession();
  const cats = useLoad(() => api.categories(), [api]);
  const c = cats.data?.find((x) => x.slug === category);
  if (!c || (!c.description && c.includes.length === 0 && c.client_provides.length === 0)) return null;
  return (
    <Card>
      <Text style={{ fontWeight: '800', fontSize: 16, color: C.ink }} accessibilityRole="header">O que está incluso</Text>
      {c.description ? <Muted>{c.description}</Muted> : null}
      <Text style={{ color: C.ink }}>A diária corresponde a até {c.hours_per_day} horas de trabalho.</Text>
      {c.includes.map((i) => <Text key={i} style={{ color: C.ink }}>✓  {i}</Text>)}
      {c.client_provides.length > 0 && (
        <View style={{ gap: 4, marginTop: 6 }}>
          <Text style={{ fontWeight: '700', color: C.ink }}>Por conta do cliente</Text>
          {c.client_provides.map((i) => <Text key={i} style={{ color: C.muted }}>•  {i}</Text>)}
        </View>
      )}
    </Card>
  );
}

/** Garantias e regras de cancelamento, em texto vindo da API (sempre iguais ao que o sistema faz de verdade). */
export function Guarantees() {
  const { api } = useSession();
  const [open, setOpen] = useState(false);
  const pol = useLoad(() => api.policies(), [api]);
  const items = pol.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '800', fontSize: 16, color: C.ink }}>Garantias e cancelamento</Text>
        <Text style={{ color: C.pri, fontWeight: '700' }}>{open ? 'Esconder' : 'Ver'}</Text>
      </Pressable>
      {!open && <Muted>{items[0]!.text}</Muted>}
      {open && items.map((i) => (
        <View key={i.id} style={{ gap: 2, marginTop: 6 }}>
          <Text style={{ fontWeight: '700', color: C.ink }}>{i.title}</Text>
          <Text style={{ color: C.muted }}>{i.text}</Text>
        </View>
      ))}
    </Card>
  );
}
