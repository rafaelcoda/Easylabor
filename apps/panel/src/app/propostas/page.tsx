'use client';

import { Fragment, useState } from 'react';
import {
  LEAD_KIND_LABEL, LEAD_STATUS_LABEL, categoryName, errorMessage,
  type Lead, type LeadKind, type LeadStatus,
} from '../../../../../packages/client/src';
import { Shell } from '@/components/Shell';
import { Badge, Chip, useDebounced, useLoad, type Tone } from '@/components/ui';
import { dateTimeBR, phoneBR } from '@/lib/format';
import { useSession } from '@/lib/session';

const TONE: Record<LeadStatus, Tone> = { new: 'wait', contacted: 'ok', won: 'done', lost: 'bad', archived: 'done' };
const STATUSES: LeadStatus[] = ['new', 'contacted', 'won', 'lost', 'archived'];

/** O telefone vira link do WhatsApp (só números, com +55) para a equipe responder com um toque. */
const whats = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`;

export default function Propostas() {
  const { api } = useSession();
  const [status, setStatus] = useState<LeadStatus | ''>('new');
  const [kind, setKind] = useState<LeadKind | ''>('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const list = useLoad(() => api.adminLeads({ status: status || undefined, kind: kind || undefined, q: dq || undefined, limit: 100 }), [api, status, kind, dq], 20_000);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, patch: { status?: LeadStatus; note?: string | null }) => {
    setBusy(id); setMsg(null);
    try { await api.updateLead(id, patch); list.reload(); } catch (e) { setMsg(errorMessage(e)); } finally { setBusy(null); }
  };
  const counts = list.data?.counts;

  return (
    <Shell title="Propostas" subtitle="Pedidos de proposta e interesse que chegam pelo site">
      <div className="toolbar">
        <Chip label="Todas" on={status === ''} onClick={() => setStatus('')} />
        {STATUSES.map((s) => <Chip key={s} label={LEAD_STATUS_LABEL[s]} count={counts?.[s]} on={status === s} onClick={() => setStatus(s)} />)}
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Buscar por nome, empresa, telefone, e-mail ou cidade" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar propostas" />
        <select value={kind} onChange={(e) => setKind(e.target.value as LeadKind | '')} aria-label="Tipo">
          <option value="">Todos os tipos</option>
          {(Object.keys(LEAD_KIND_LABEL) as LeadKind[]).map((k) => <option key={k} value={k}>{LEAD_KIND_LABEL[k]}</option>)}
        </select>
      </div>
      {(list.error || msg) && <p className="err">{msg ?? list.error}</p>}
      <div className="card">
        {list.data && list.data.items.length === 0 && <p className="muted">Nenhuma proposta {status ? `com o estado "${LEAD_STATUS_LABEL[status].toLowerCase()}"` : ''} por aqui.</p>}
        {list.data && list.data.items.length > 0 && (
          <table>
            <thead><tr><th>Chegou</th><th>Quem</th><th>Pediu</th><th>Cidade</th><th>Estado</th></tr></thead>
            <tbody>
              {list.data.items.map((l: Lead) => (
                <Fragment key={l.id}>
                  <tr className="click" onClick={() => setOpen(open === l.id ? null : l.id)} aria-expanded={open === l.id}>
                    <td className="nowrap">{dateTimeBR(l.created_at)}</td>
                    <td><b>{l.name}</b><div className="sub-line">{LEAD_KIND_LABEL[l.kind]}{l.company ? `, ${l.company}` : ''}</div></td>
                    <td>{l.service_slug ? categoryName(l.service_slug) : <span className="muted">Sem serviço</span>}{l.quantity ? <div className="sub-line">{l.quantity} {l.quantity === 1 ? 'profissional' : 'profissionais'}</div> : null}</td>
                    <td>{l.city}{!l.in_launch_area && <div className="sub-line">Lista de espera</div>}</td>
                    <td><Badge tone={TONE[l.status]}>{LEAD_STATUS_LABEL[l.status]}</Badge></td>
                  </tr>
                  {open === l.id && (
                    <tr>
                      <td colSpan={5}>
                        <dl className="facts log-detail">
                          <div><dt>Telefone</dt><dd><a href={whats(l.phone)} target="_blank" rel="noreferrer">{phoneBR(l.phone)}</a></dd></div>
                          {l.email && <div><dt>E-mail</dt><dd><a href={`mailto:${l.email}`}>{l.email}</a></dd></div>}
                          {l.cnpj && <div><dt>CNPJ</dt><dd>{l.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}</dd></div>}
                          {l.when_text && <div><dt>Quando</dt><dd>{l.when_text}</dd></div>}
                          {l.message && <div><dt>Mensagem</dt><dd>{l.message}</dd></div>}
                          {l.source && <div><dt>Veio de</dt><dd>{l.source}</dd></div>}
                        </dl>
                        <label className="field" htmlFor={`n-${l.id}`}>Anotação da equipe</label>
                        <textarea id={`n-${l.id}`} rows={2} maxLength={500} style={{ width: '100%' }} value={notes[l.id] ?? l.note ?? ''} onChange={(e) => setNotes({ ...notes, [l.id]: e.target.value })} />
                        <div className="actions" style={{ marginTop: 10, flexWrap: 'wrap' }}>
                          <button className="btn sec sm" disabled={busy === l.id || (notes[l.id] ?? l.note ?? '') === (l.note ?? '')} onClick={() => act(l.id, { note: (notes[l.id] ?? '').trim() || null })}>Salvar anotação</button>
                          {STATUSES.filter((s) => s !== l.status).map((s) => <button key={s} className="btn sec sm" disabled={busy === l.id} onClick={() => act(l.id, { status: s })}>Marcar como {LEAD_STATUS_LABEL[s].toLowerCase()}</button>)}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        <p className="hint">Os dados foram informados pela própria pessoa, com consentimento, para que a equipe retorne o contato. Use só para isso. Pedidos de fora do Rio de Janeiro entram como lista de espera.</p>
      </div>
    </Shell>
  );
}
