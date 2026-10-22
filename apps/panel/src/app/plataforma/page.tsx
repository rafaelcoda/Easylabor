'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  auditLabel, categoryName, errorMessage, formatBRL, formatSetting,
  type AdminCategory, type AdminSetting, type AuditItem, type Holiday, type PlatformOverview,
} from '../../../../../packages/client/src';
import { Shell } from '@/components/Shell';
import { SyncCard } from '@/components/SyncCard';
import { Badge, Modal, useLoad } from '@/components/ui';
import { dateTimeBR, dayShort } from '@/lib/format';
import { useSession } from '@/lib/session';

type Tab = 'geral' | 'servicos' | 'feriados' | 'parametros' | 'integracoes' | 'auditoria';

const reaisToCents = (t: string): number | null => {
  const v = t.trim().replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(v) ? Math.round(parseFloat(v) * 100) : null;
};
const centsToText = (c: number) => (c / 100).toFixed(2).replace('.', ',');

// ------------------------------------------------------------------ visão geral
function Bars({ points, a, b, labelA, labelB }: { points: { day: string }[]; a: (i: number) => number; b?: (i: number) => number; labelA: string; labelB?: string }) {
  const max = Math.max(1, ...points.map((_, i) => a(i)));
  const none = points.every((_, i) => a(i) === 0);
  return (
    <>
      {none ? <div className="empty-chart">Sem dados neste período.</div> : (
        <div className="chart" role="img" aria-label={labelA}>
          {points.map((p, i) => (
            <div key={p.day} className="col" title={`${dayShort(p.day)}: ${a(i)} ${labelA.toLowerCase()}${b ? `, ${b(i)} ${labelB?.toLowerCase()}` : ''}`}>
              <div className="bar-total" style={{ height: `${(a(i) / max) * 100}%`, minHeight: a(i) > 0 ? 3 : 0 }}>
                {b && a(i) > 0 && <div className="bar-done" style={{ height: `${(b(i) / a(i)) * 100}%` }} />}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="axis"><span>{points[0] ? dayShort(points[0].day) : ''}</span><span>{points.at(-1) ? dayShort(points.at(-1)!.day) : ''}</span></div>
      <div className="legend"><span><i style={{ background: '#cfe3ef' }} />{labelA}</span>{b && <span><i style={{ background: '#1f6aae' }} />{labelB}</span>}</div>
    </>
  );
}

function Geral() {
  const { api } = useSession();
  const [days, setDays] = useState(30);
  const o = useLoad<PlatformOverview>(() => api.platformOverview(days), [api, days]);
  const d = o.data;
  const q = d?.queues;
  const queue = (label: string, n: number | undefined, href: string | null, alert = false) => {
    const inner = (<><div className="l">{label}</div><div className="v">{n ?? '–'}</div></>);
    const cls = `card kpi queue ${alert && n ? 'alert' : ''}`;
    return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
  };
  return (
    <>
      <div className="toolbar">
        <label className="row muted">Período
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option>
          </select>
        </label>
        {o.error && <span className="err">{o.error}</span>}
      </div>

      <h2 style={{ margin: '4px 0 10px' }}>O que precisa de atenção</h2>
      <div className="kpis">
        {queue('Cadastros para verificar', q?.kyc_pending, '/verificacao/')}
        {queue('Serviços sem check-in (atraso)', q?.late_without_checkin, '/pedidos/', true)}
        {queue('Contestações abertas', q?.disputes_open, null, true)}
        {queue('Estornos pendentes', q?.refunds_pending, null)}
        {queue('Repasses em aberto', q?.payouts_open, null)}
      </div>

      <h2 style={{ margin: '18px 0 10px' }}>Números do período</h2>
      <div className="kpis">
        <div className="card kpi"><div className="l">Pedidos criados</div><div className="v">{d?.bookings.total ?? '–'}</div><div className="s">{d ? `${d.bookings.done} concluídos · ${d.bookings.lost} perdidos` : ''}</div></div>
        <div className="card kpi"><div className="l">Valor contratado</div><div className="v">{d ? formatBRL(d.bookings.gmv_cents) : '–'}</div><div className="s">serviços concluídos</div></div>
        <div className="card kpi"><div className="l">Receita da plataforma</div><div className="v">{d ? formatBRL(d.bookings.revenue_cents) : '–'}</div><div className="s">taxa de serviço + comissão (estimada)</div></div>
        <div className="card kpi"><div className="l">Clientes</div><div className="v">{d?.users.clients ?? '–'}</div></div>
        <div className="card kpi"><div className="l">Profissionais</div><div className="v">{d?.users.professionals ?? '–'}</div><div className="s">{d ? `${d.professionals.approved} aprovados · ${d.professionals.visible} visíveis` : ''}</div></div>
        <div className="card kpi"><div className="l">Contas suspensas</div><div className="v">{d?.users.suspended ?? '–'}</div></div>
      </div>

      <div className="grid2">
        <div className="card"><h2 style={{ marginTop: 0 }}>Pedidos por dia</h2>{d && <Bars points={d.bookings_by_day} a={(i) => d.bookings_by_day[i]!.total} b={(i) => d.bookings_by_day[i]!.done} labelA="Pedidos" labelB="Concluídos" />}</div>
        <div className="card"><h2 style={{ marginTop: 0 }}>Novos cadastros por dia</h2>{d && <Bars points={d.signups_by_day} a={(i) => d.signups_by_day[i]!.clients + d.signups_by_day[i]!.professionals} labelA="Clientes e profissionais" />}</div>
      </div>
      <p className="hint">O pagamento online ainda não está ativo: o valor contratado e a receita contam os pedidos concluídos, mesmo sem cobrança real.</p>
    </>
  );
}

// ------------------------------------------------------------------ serviços
function Servicos() {
  const { api, state } = useSession();
  const owner = state.status === 'ready' && state.me.admin_level === 'owner';
  const list = useLoad(() => api.adminCategories(), [api], 0);
  const [edit, setEdit] = useState<AdminCategory | 'novo' | null>(null);
  const EMPTY = { slug: '', name: '', min: '', max: '', photos: '1', active: true, desc: '', hours: '8', includes: '', provides: '' };
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = (c: AdminCategory | 'novo') => {
    setMsg(null); setEdit(c);
    setForm(c === 'novo' ? EMPTY
      : { slug: c.slug, name: c.name, min: centsToText(c.min_daily_rate_cents), max: centsToText(c.max_daily_rate_cents), photos: String(c.min_photos_checkout), active: c.active,
          desc: c.description ?? '', hours: String(c.hours_per_day), includes: c.includes.join('\n'), provides: c.client_provides.join('\n') });
  };
  const lines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
  const save = async () => {
    const min = reaisToCents(form.min); const max = reaisToCents(form.max); const photos = Number(form.photos);
    if (min === null || max === null) return setMsg('Informe os valores da diária em reais, por exemplo 150,00.');
    if (max < min) return setMsg('O valor máximo não pode ser menor que o mínimo.');
    if (!Number.isInteger(photos) || photos < 0 || photos > 10) return setMsg('As fotos mínimas devem ser de 0 a 10.');
    const hours = Number(form.hours); const includes = lines(form.includes); const provides = lines(form.provides);
    if (!Number.isInteger(hours) || hours < 1 || hours > 12) return setMsg('A jornada da diária deve ser de 1 a 12 horas.');
    if (form.desc.trim().length > 400) return setMsg('A descrição pode ter no máximo 400 letras.');
    if (includes.length > 12 || provides.length > 12) return setMsg('Use no máximo 12 itens em cada lista.');
    if ([...includes, ...provides].some((l) => l.length > 120)) return setMsg('Cada item pode ter no máximo 120 letras.');
    setBusy(true); setMsg(null);
    try {
      const info = { description: form.desc.trim() || null, hours_per_day: hours, includes, client_provides: provides };
      if (edit === 'novo') await api.createCategory({ slug: form.slug.trim(), name: form.name.trim(), min_daily_rate_cents: min, max_daily_rate_cents: max, min_photos_checkout: photos, ...info });
      else if (edit) await api.updateCategory(edit.slug, { name: form.name.trim(), min_daily_rate_cents: min, max_daily_rate_cents: max, min_photos_checkout: photos, active: form.active, ...info });
      setEdit(null); list.reload();
    } catch (e) { setMsg(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <>
      {owner ? <div className="toolbar"><button className="btn" onClick={() => open('novo')}>Novo serviço</button></div> : <div className="notice">Somente administradores criam ou alteram serviços. Você pode consultar.</div>}
      {list.error && <p className="err">{list.error}</p>}
      <div className="card">
        <table>
          <thead><tr><th>Serviço</th><th>Faixa da diária</th><th>Jornada</th><th>Incluso</th><th>Fotos mínimas</th><th>Profissionais</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {list.data?.map((c) => (
              <tr key={c.slug}>
                <td><b>{c.name}</b><div className="sub-line">{c.slug}</div></td>
                <td>{formatBRL(c.min_daily_rate_cents)} a {formatBRL(c.max_daily_rate_cents)}</td>
                <td>{c.hours_per_day} h</td>
                <td>{c.includes.length + c.client_provides.length > 0 ? <span className="muted">{c.includes.length} incluso{c.includes.length === 1 ? '' : 's'} · {c.client_provides.length} do cliente</span> : <Badge tone="wait">A preencher</Badge>}</td>
                <td>{c.min_photos_checkout}</td><td>{c.professionals}</td>
                <td>{c.active ? <Badge tone="ok">Ativo</Badge> : <Badge tone="bad">Desativado</Badge>}</td>
                <td>{owner && <button className="btn sec" onClick={() => open(c)}>Editar</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Mudar a faixa não altera os valores que os profissionais já cadastraram; vale para os próximos cadastros. Um serviço desativado deixa de aparecer para os clientes.</p>
      </div>

      {edit && (
        <Modal title={edit === 'novo' ? 'Novo serviço' : `Editar ${edit.name}`} onClose={() => setEdit(null)}>
          {edit === 'novo' && (<><label className="field" htmlFor="slug">Código (letras minúsculas, números e hífen)</label><input id="slug" value={form.slug} placeholder="ex.: jardineiro" onChange={(e) => setForm({ ...form, slug: e.target.value })} /></>)}
          <label className="field" htmlFor="nm">Nome</label><input id="nm" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}><label className="field" htmlFor="mn">Diária mínima (R$)</label><input id="mn" value={form.min} inputMode="decimal" onChange={(e) => setForm({ ...form, min: e.target.value })} style={{ width: '100%' }} /></div>
            <div style={{ flex: 1 }}><label className="field" htmlFor="mx">Diária máxima (R$)</label><input id="mx" value={form.max} inputMode="decimal" onChange={(e) => setForm({ ...form, max: e.target.value })} style={{ width: '100%' }} /></div>
          </div>
          <label className="field" htmlFor="ph">Fotos mínimas ao encerrar o serviço</label><input id="ph" value={form.photos} inputMode="numeric" onChange={(e) => setForm({ ...form, photos: e.target.value })} />
          <label className="field" htmlFor="ds">Descrição do serviço (aparece para o cliente)</label>
          <textarea id="ds" rows={2} value={form.desc} maxLength={400} onChange={(e) => setForm({ ...form, desc: e.target.value })} style={{ width: '100%' }} />
          <label className="field" htmlFor="hr">Jornada que a diária cobre (horas)</label><input id="hr" value={form.hours} inputMode="numeric" onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          <label className="field" htmlFor="inc">O que está incluso na diária (um item por linha)</label>
          <textarea id="inc" rows={4} value={form.includes} onChange={(e) => setForm({ ...form, includes: e.target.value })} style={{ width: '100%' }} placeholder={'Mão de obra do profissional\nCheck-in por GPS e fotos do resultado'} />
          <label className="field" htmlFor="prv">Por conta do cliente (um item por linha)</label>
          <textarea id="prv" rows={3} value={form.provides} onChange={(e) => setForm({ ...form, provides: e.target.value })} style={{ width: '100%' }} placeholder={'Materiais e insumos\nEquipamentos de grande porte'} />
          <p className="hint">Prometa só o que a plataforma entrega. O cliente vê estes textos antes de solicitar, e eles ficam registrados na auditoria.</p>
          {edit !== 'novo' && (<label className="row" style={{ marginTop: 14 }}><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Serviço ativo (aparece para os clientes)</label>)}
          {msg && <p className="err">{msg}</p>}
          <div className="actions" style={{ marginTop: 16 }}><button className="btn" disabled={busy} onClick={save}>Salvar</button><button className="btn sec" onClick={() => setEdit(null)}>Cancelar</button></div>
        </Modal>
      )}
    </>
  );
}

// ------------------------------------------------------------------ feriados
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const weekday = (day: string) => new Date(`${day}T12:00:00-03:00`).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');

function Feriados() {
  const { api, state } = useSession();
  const owner = state.status === 'ready' && state.me.admin_level === 'owner';
  const thisYear = Number(new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const list = useLoad(() => api.adminHolidays(year), [api, year], 0);
  const pol = useLoad(() => api.policies(), [api], 0);
  const [form, setForm] = useState({ day: '', name: '', uf: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.day)) return setMsg('Escolha a data.');
    if (form.name.trim().length < 2) return setMsg('Informe o nome do feriado.');
    setBusy(true); setMsg(null);
    try {
      await api.createHoliday({ day: form.day, name: form.name.trim(), uf: form.uf || null });
      setForm({ day: '', name: '', uf: '' });
      if (Number(form.day.slice(0, 4)) !== year) setYear(Number(form.day.slice(0, 4))); else list.reload();
    } catch (e) { setMsg(errorMessage(e)); } finally { setBusy(false); }
  };
  const remove = async (h: Holiday) => {
    if (!h.id || !window.confirm(`Remover o feriado "${h.name}" de ${h.day.split('-').reverse().join('/')}?`)) return;
    try { await api.deleteHoliday(h.id); list.reload(); } catch (e) { setMsg(errorMessage(e)); }
  };
  const dp = pol.data?.dayPricing;

  return (
    <>
      <div className="notice">
        Nos sábados, domingos e feriados a diária tem um adicional{dp ? <> (hoje: sábado <b>+{dp.saturdayPct}%</b>, domingo e feriado <b>+{dp.holidayPct}%</b>)</> : null}, que você ajusta em <b>Parâmetros</b>.
        Os feriados nacionais são calculados sozinhos. Cadastre aqui os estaduais, os municipais e os pontos facultativos (como Carnaval) que valem na sua região. A mudança vale para pedidos novos.
      </div>
      {!owner && <div className="notice">Somente administradores cadastram ou removem feriados. Você pode consultar.</div>}
      {owner && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Cadastrar feriado</h3>
          <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div><label className="field" htmlFor="hd">Data</label><input id="hd" type="date" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} /></div>
            <div style={{ flex: 1, minWidth: 200 }}><label className="field" htmlFor="hn">Nome</label><input id="hn" value={form.name} maxLength={80} placeholder="ex.: Carnaval" onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ width: '100%' }} /></div>
            <div><label className="field" htmlFor="hu">Vale para</label>
              <select id="hu" value={form.uf} onChange={(e) => setForm({ ...form, uf: e.target.value })}><option value="">Todo o Brasil</option>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</select></div>
            <button className="btn" disabled={busy} onClick={add}>Cadastrar</button>
          </div>
          {msg && <p className="err">{msg}</p>}
        </div>
      )}
      <div className="card">
        <div className="head-row" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Feriados de {year}</h3>
          <div className="actions">
            <button className="btn sec sm" aria-label="Ano anterior" onClick={() => setYear((y) => Math.max(2024, y - 1))}>←</button>
            <button className="btn sec sm" aria-label="Próximo ano" onClick={() => setYear((y) => Math.min(2100, y + 1))}>→</button>
          </div>
        </div>
        {list.error && <p className="err">{list.error}</p>}
        {list.data && (
          <table>
            <thead><tr><th>Data</th><th>Feriado</th><th>Vale para</th><th>Origem</th><th></th></tr></thead>
            <tbody>
              {list.data.items.map((h) => (
                <tr key={h.id ?? `${h.day}-${h.name}`}>
                  <td className="nowrap">{h.day.split('-').reverse().join('/')} <span className="muted">{weekday(h.day)}</span></td>
                  <td><b>{h.name}</b></td>
                  <td>{h.uf ?? 'Todo o Brasil'}</td>
                  <td>{h.source === 'national' ? <Badge tone="done">Nacional</Badge> : <Badge tone="ok">Cadastrado</Badge>}</td>
                  <td>{owner && h.source === 'custom' && <button className="btn sec sm" onClick={() => remove(h)}>Remover</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="hint">Carnaval e Corpus Christi são pontos facultativos, não feriados nacionais, por isso não vêm prontos. Feriados municipais e estaduais mudam de lugar para lugar: cadastre os das cidades onde a plataforma atua.</p>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ parâmetros
function Parametros() {
  const { api, state } = useSession();
  const owner = state.status === 'ready' && state.me.admin_level === 'owner';
  const list = useLoad(() => api.adminConfig(), [api], 0);
  const [edit, setEdit] = useState<AdminSetting | null>(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = (s: AdminSetting, v: number) => (s.unit === 'bps' ? String(v / 100).replace('.', ',') : String(v));
  const open = (s: AdminSetting) => { setEdit(s); setText(shown(s, s.value)); setMsg(null); };

  const save = async () => {
    if (!edit) return;
    const n = Number(text.replace(',', '.'));
    const value = edit.unit === 'bps' ? Math.round(n * 100) : n;
    if (!text.trim() || !Number.isFinite(n) || !Number.isInteger(value)) return setMsg(edit.unit === 'bps' ? 'Informe um percentual, por exemplo 5 ou 5,5.' : 'Informe um número inteiro.');
    setBusy(true); setMsg(null);
    try { await api.setConfigValue(edit.key, value); setEdit(null); list.reload(); } catch (e) { setMsg(errorMessage(e)); } finally { setBusy(false); }
  };
  const reset = async (s: AdminSetting) => {
    if (!window.confirm(`Voltar “${s.label}” ao padrão (${formatSetting(s.default, s.unit)})?`)) return;
    try { await api.resetConfigValue(s.key); list.reload(); } catch (e) { setMsg(errorMessage(e)); }
  };
  const groups = ['Taxas', 'Prazos', 'Regras'] as const;

  return (
    <>
      <div className="notice">Estas regras valem para <b>pedidos novos</b>, em até 1 minuto. Pedidos que já existem mantêm os valores combinados. Toda alteração fica registrada na aba Auditoria.{!owner && ' Somente administradores alteram os parâmetros; você pode consultar.'}</div>
      {(list.error || msg) && !edit && <p className="err">{list.error ?? msg}</p>}
      {groups.map((g) => (
        <div key={g} className="set-group">
          <h3>{g}</h3>
          <div className="card">
            <table>
              <thead><tr><th>Parâmetro</th><th>Valor atual</th><th>Padrão</th><th></th></tr></thead>
              <tbody>
                {list.data?.filter((s) => s.group === g).map((s) => (
                  <tr key={s.key}>
                    <td><b>{s.label}</b>{s.custom && <span className="pill-custom">alterado</span>}<div className="sub-line">{s.help}</div></td>
                    <td><b>{formatSetting(s.value, s.unit)}</b>{s.custom && s.updated_by_name && <div className="sub-line">por {s.updated_by_name}</div>}</td>
                    <td className="muted">{formatSetting(s.default, s.unit)}</td>
                    <td>{owner && <span className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn sec" onClick={() => open(s)}>Alterar</button>
                      {s.custom && <button className="btn warn" onClick={() => reset(s)}>Restaurar padrão</button>}
                    </span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {edit && (
        <Modal title={edit.label} onClose={() => setEdit(null)}>
          <p className="muted" style={{ marginTop: 0 }}>{edit.help}</p>
          <label className="field" htmlFor="val">{edit.unit === 'bps' ? 'Novo valor (%)' : `Novo valor (${edit.unit})`}</label>
          <input id="val" value={text} inputMode="decimal" autoFocus onChange={(e) => setText(e.target.value)} />
          <div className="hint">Permitido: de {formatSetting(edit.min, edit.unit)} a {formatSetting(edit.max, edit.unit)}. Padrão: {formatSetting(edit.default, edit.unit)}.</div>
          {msg && <p className="err">{msg}</p>}
          <div className="actions" style={{ marginTop: 16 }}><button className="btn" disabled={busy} onClick={save}>Salvar</button><button className="btn sec" onClick={() => setEdit(null)}>Cancelar</button></div>
        </Modal>
      )}
    </>
  );
}

// ------------------------------------------------------------------ integrações
function Integracoes() {
  const { api, state } = useSession();
  const owner = state.status === 'ready' && state.me.admin_level === 'owner';
  const d = useLoad(() => api.adminCollaborators({ limit: 1 }), [api]);
  const s = d.data?.summary;
  return (
    <>
      <div className="notice">
        <b>Easy365 / Protheus.</b> Traz os colaboradores para dentro da plataforma. Quem é convidado vira profissional no primeiro acesso, e a lista completa fica em <b>Profissionais → Base Protheus</b>.
      </div>
      {d.error && <p className="err">{d.error}</p>}
      {d.data && <SyncCard configured={d.data.sync.configured} last={d.data.sync.last} owner={owner} onChanged={d.reload} />}
      {s && (
        <div className="kpis">
          <div className="card kpi"><div className="l">Colaboradores no Protheus</div><div className="v">{s.total}</div><div className="s">{s.active} ativos</div></div>
          <div className="card kpi"><div className="l">Já são profissionais</div><div className="v">{s.linked}</div></div>
          <div className="card kpi"><div className="l">Convidados, aguardando</div><div className="v">{s.waiting}</div></div>
          <div className="card kpi"><div className="l">Saíram da base</div><div className="v">{s.missing}</div></div>
        </div>
      )}
      <p className="hint">Salário e ficha médica vêm do Protheus, mas ficam guardados à parte e não aparecem em nenhuma tela.</p>
    </>
  );
}

// ------------------------------------------------------------------ auditoria
function detail(a: AuditItem): string {
  const af = (a.after ?? {}) as Record<string, unknown>;
  const bf = (a.before ?? {}) as Record<string, unknown>;
  if (a.action.startsWith('config.')) return `${String(af.key)}: ${String(bf.value)} → ${String(af.value)}`;
  if (typeof af.reason === 'string' && af.reason) return af.reason;
  if (a.action.startsWith('holiday.')) {
    const h = (a.action === 'holiday.deleted' ? bf : af) as { day?: string; name?: string; uf?: string | null };
    return `${(h.day ?? '').split('-').reverse().join('/')} · ${h.name ?? ''}${h.uf ? ` (${h.uf})` : ''}`;
  }
  if (a.action === 'category.updated') {
    const ch = Object.keys(af).filter((k) => JSON.stringify(af[k]) !== JSON.stringify(bf[k]));
    return ch.map((k) => `${k}: ${String(bf[k])} → ${String(af[k])}`).join('; ');
  }
  return '';
}

function Auditoria() {
  const { api } = useSession();
  const list = useLoad(() => api.adminAudit(100), [api]);
  return (
    <>
      {list.error && <p className="err">{list.error}</p>}
      <div className="card">
        {list.data && list.data.length === 0 && <p className="muted">Nenhuma ação registrada ainda.</p>}
        {list.data && list.data.length > 0 && (
          <table>
            <thead><tr><th>Quando</th><th>Ação</th><th>Quem fez</th><th>Detalhe</th></tr></thead>
            <tbody>{list.data.map((a) => <tr key={a.id}><td>{dateTimeBR(a.created_at)}</td><td><b>{auditLabel(a.action)}</b></td><td>{a.actor_name}</td><td className="diff">{detail(a)}</td></tr>)}</tbody>
          </table>
        )}
        <p className="hint">Mostra as 100 ações mais recentes. O registro é só de leitura: ninguém consegue editar ou apagar.</p>
      </div>
    </>
  );
}

export default function Plataforma() {
  const [tab, setTab] = useState<Tab>('geral');
  const tabs: [Tab, string][] = [['geral', 'Visão geral'], ['servicos', 'Serviços'], ['feriados', 'Feriados'], ['parametros', 'Parâmetros'], ['integracoes', 'Integrações'], ['auditoria', 'Auditoria']];
  return (
    <Shell title="Gestão da plataforma" subtitle="Indicadores, serviços, regras de negócio, integrações e registro de ações">
      <div className="seg" role="tablist">{tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}</div>
      {tab === 'geral' && <Geral />}
      {tab === 'servicos' && <Servicos />}
      {tab === 'feriados' && <Feriados />}
      {tab === 'parametros' && <Parametros />}
      {tab === 'integracoes' && <Integracoes />}
      {tab === 'auditoria' && <Auditoria />}
    </Shell>
  );
}
