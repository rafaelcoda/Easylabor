'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { SYNC_STATUS_LABEL, SYNC_STEP_LABEL, errorMessage, formatSyncLog, syncCodeLabel, type SyncRun } from '../../../../packages/client/src';
import { dateTimeBR } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Badge, useLoad, type Tone } from './ui';

const runTone = (s: SyncRun['status']): Tone => (s === 'ok' ? 'ok' : s === 'error' ? 'bad' : 'wait');
const isActive = (r: SyncRun | null | undefined) => Boolean(r && (r.status === 'queued' || r.status === 'running' || r.status === 'partial'));
const ROUND_MS = 5 * 60_000; // a carga é conferida a cada 5 minutos (cron */5)

/** Erros em que a Easy365 recusou a credencial: repetir não adianta, é preciso trocar ou corrigir a credencial. */
const isAuthError = (e: string | null) => Boolean(e && /Login na Easy365 recusado|HTTP 40[13]\b/.test(e));

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const since = (iso: string | null, now: number) => {
  if (!iso) return '';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};

/** Barra de andamento. Sem total conhecido, fica "indeterminada" (só o contador de lidos). */
function Progress({ run, now }: { run: SyncRun; now: number }) {
  const p = run.percent;
  const nextRound = Math.ceil(now / ROUND_MS) * ROUND_MS - now;
  const tone = run.status === 'error' ? 'bad' : run.status === 'ok' ? 'ok' : '';
  const read = run.expected_total ? `${run.fetched} de ${run.expected_total} colaboradores` : `${run.fetched} colaboradores lidos`;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
        <span><b style={{ fontSize: 28 }}>{p === null ? (run.status === 'queued' ? '0%' : '…') : `${p}%`}</b> <span className="muted">{run.status === 'queued' ? 'aguardando' : read}</span></span>
        <span className="muted">
          {run.status === 'running' && run.started_at ? `rodando há ${since(run.started_at, now)}` : run.status === 'queued' ? `na fila há ${since(run.created_at, now)}` : ''}
        </span>
      </div>
      <div className="progress" role="progressbar" aria-label="Andamento da carga" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p ?? undefined}>
        <div className={`fill ${p === null ? 'indeterminate' : ''} ${tone}`} style={p === null ? undefined : { width: `${p}%` }} />
      </div>
      <div className="hint" style={{ marginTop: 6 }}>
        {run.status === 'queued' && <>Na fila. Começa na próxima rodada automática, em <b>{clock(nextRound)}</b>.</>}
        {run.status === 'running' && run.mode === 'incremental' && <>Verificação incremental: buscando só os colaboradores criados recentemente e conferindo as estatísticas da Easy365.</>}
        {run.status === 'running' && run.mode === 'full' && <>Lendo colaboradores da Easy365… página {run.pages + 1}.{run.expected_source === 'previous' && ' O total é uma estimativa pela última carga.'}{run.expected_total === null && ' O total ainda não é conhecido, por isso não há percentual.'}</>}
        {run.status === 'partial' && <>Pausada para respeitar o limite de tempo de cada rodada. Continua sozinha na próxima, em <b>{clock(nextRound)}</b>.{run.expected_source === 'previous' && ' O total é uma estimativa pela última carga.'}</>}
        {run.status === 'error' && <>Parou em {p === null ? `${run.fetched} colaboradores lidos` : `${p}%`}. O que já foi lido ficou salvo.</>}
      </div>
    </div>
  );
}

/** Log de erros e avisos da carga: do mais recente para o mais antigo; clicar numa linha mostra os detalhes. */
function ErrorLog({ run, onClearRun }: { run: string | null; onClearRun: () => void }) {
  const { api } = useSession();
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const log = useLoad(() => api.collaboratorSyncErrors({ run: run ?? undefined, level: onlyErrors ? 'error' : undefined, limit: 100 }), [api, run, onlyErrors], 10_000);
  const items = log.data ?? [];
  const copy = async () => {
    try { await navigator.clipboard.writeText(formatSyncLog(items)); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  };
  return (
    <div style={{ marginTop: 14 }}>
      <div className="head-row" style={{ marginBottom: 8 }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>Log de erros</h3>
          {run && <span className="pill-custom" style={{ background: '#e6f5fb', color: '#1f6aae' }}>só a carga {run.slice(0, 8)} <button className="btn sm sec" style={{ marginLeft: 6 }} onClick={onClearRun}>ver todas</button></span>}
        </div>
        <div className="actions">
          <label className="row muted"><input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Só erros</label>
          <button className="btn sec sm" disabled={items.length === 0} onClick={copy}>{copied ? 'Log copiado' : 'Copiar log'}</button>
        </div>
      </div>
      {log.error && <p className="err">{log.error}</p>}
      {log.data && items.length === 0 && <p className="muted">Nenhuma ocorrência registrada{run ? ' para esta carga' : ''}. Tudo certo por aqui.</p>}
      {items.length > 0 && (
        <table>
          <thead><tr><th>Quando</th><th>Nível</th><th>Etapa</th><th>O que houve</th><th>Onde</th></tr></thead>
          <tbody>
            {items.map((e) => (
              <Fragment key={e.id}>
                <tr className="click" onClick={() => setOpenId(openId === e.id ? null : e.id)} aria-expanded={openId === e.id}>
                  <td className="nowrap">{dateTimeBR(e.occurred_at)}</td>
                  <td><Badge tone={e.level === 'error' ? 'bad' : 'wait'}>{e.level === 'error' ? 'Erro' : 'Aviso'}</Badge></td>
                  <td>{SYNC_STEP_LABEL[e.step] ?? e.step}</td>
                  <td><b>{syncCodeLabel(e.code)}</b><div className="sub-line">{e.message}</div></td>
                  <td className="nowrap">{e.page ? `página ${e.page}` : '–'}{e.http_status ? <div className="sub-line">HTTP {e.http_status}</div> : null}</td>
                </tr>
                {openId === e.id && (
                  <tr>
                    <td colSpan={5}>
                      <dl className="facts log-detail">
                        {([
                          ['Carga', `${e.run_id.slice(0, 8)} · tentativa ${e.attempt ?? '–'} · ${e.mode === 'incremental' ? 'incremental' : e.mode === 'full' ? 'leitura completa' : '–'}`],
                          ['Chamada', e.request_path],
                          ['Cursor', e.cursor],
                          ['Duração até aqui', e.elapsed_ms !== null ? `${(e.elapsed_ms / 1000).toFixed(1).replace('.', ',')} s` : null],
                          ['Resposta da Easy365', e.details.snippet ?? null],
                        ] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12 }}>{v}</dd></div>)}
                      </dl>
                      {e.details.stack && <pre className="stack">{e.details.stack}</pre>}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint">Guardado por 90 dias. Senhas, tokens, chaves, CPF e e-mails são apagados antes de gravar, então o texto copiado pode ser enviado a quem for investigar.</p>
    </div>
  );
}

export function SyncCard({ configured, last, owner, onChanged }: { configured: boolean; last: SyncRun | null; owner: boolean; onChanged: () => void }) {
  const { api } = useSession();
  const [fast, setFast] = useState(isActive(last));
  const runs = useLoad(() => api.collaboratorSyncRuns(), [api], fast ? 2000 : 30_000);
  const current = runs.data?.[0] ?? last;
  const active = isActive(current);
  const recentErrors = (runs.data ?? []).reduce((n, r) => n + r.error_count, 0);
  const [open, setOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [logRun, setLogRun] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Enquanto há carga em andamento: atualiza a cada 2 s e faz o relógio andar a cada 1 s.
  useEffect(() => { setFast(active); }, [active]);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  // Quando a carga termina, atualiza o resto da página (contagens, lista).
  const was = useRef(active);
  useEffect(() => { if (was.current && !active) onChanged(); was.current = active; }, [active, onChanged]);

  const ask = async (full: boolean) => {
    if (full && !window.confirm('Recarregar tudo lê todos os colaboradores da Easy365 de novo, mesmo que nada tenha mudado. Normalmente não é preciso: a carga já confere sozinha. Continuar?')) return;
    setBusy(true); setMsg(null);
    try { await api.requestCollaboratorSync(full); setMsg(null); setFast(true); runs.reload(); onChanged(); }
    catch (e) { setMsg(errorMessage(e)); } finally { setBusy(false); }
  };

  if (!configured) {
    return (
      <div className="notice">
        <b>Integração com a Easy365 ainda não configurada.</b> No Netlify (site da API), cadastre as variáveis secretas <code>EASY365_CLIENT_ID</code> (o CPF do usuário) e <code>EASY365_CLIENT_SECRET</code> (a senha dele) e publique de novo. É o login que a Easy365 aceita nas rotas de colaboradores. A variável <code>EASY365_API_KEY</code> (chave de uma credencial do tipo API) só funciona se a Easy365 liberar a chave nessas rotas. A carga diária começa sozinha depois disso.
      </div>
    );
  }
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="head-row" style={{ marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>Carga do Protheus</h2>
          <div className="muted">Automática, todos os dias a partir das 03h (horário de São Paulo).</div>
        </div>
        <div className="actions">
          <button className="btn sec" onClick={() => setOpen((v) => !v)}>{open ? 'Esconder histórico' : 'Ver histórico'}</button>
          <button className="btn sec" onClick={() => { setLogOpen((v) => !v || logRun !== null); setLogRun(null); }}>{logOpen && logRun === null ? 'Esconder log' : `Log de erros${recentErrors > 0 ? ` (${recentErrors})` : ''}`}</button>
          {owner && !active && <button className="btn sec" disabled={busy} onClick={() => ask(true)} title="Lê todos os colaboradores, mesmo que nada tenha mudado">Recarregar tudo</button>}
          {owner && <button className="btn" disabled={busy || active} onClick={() => ask(false)}>{active ? 'Carga em andamento' : 'Sincronizar agora'}</button>}
        </div>
      </div>
      {msg && <p className="err" style={{ marginTop: 0 }}>{msg}</p>}
      {!current ? <p className="muted">Nenhuma carga feita ainda.</p> : (
        <>
          <div className="row" style={{ flexWrap: 'wrap', gap: 14 }}>
            <Badge tone={runTone(current.status)}>{SYNC_STATUS_LABEL[current.status].split(' (')[0]}{current.status === 'ok' ? ' · 100%' : ''}</Badge>
            {current.status !== 'queued' && <Badge tone={current.mode === 'incremental' ? 'done' : 'wait'}>{current.mode === 'incremental' ? 'Incremental' : 'Leitura completa'}</Badge>}
            <span className="muted">{current.finished_at ? `terminou em ${dateTimeBR(current.finished_at)}` : `pedida em ${dateTimeBR(current.created_at)}`} · {current.trigger === 'manual' ? `manual${current.requested_by_name ? `, por ${current.requested_by_name}` : ''}` : 'automática'}</span>
          </div>
          {current.status !== 'queued' && current.mode_reason && <div className="hint" style={{ marginTop: 8 }}>{current.mode_reason}.</div>}
          {(active || current.status === 'error') && <Progress run={current} now={now} />}
          {current.status !== 'queued' && (
            <div className="kpis" style={{ marginTop: 12, marginBottom: 0 }}>
              {([['Lidos', current.fetched], ['Novos', current.created], ['Atualizados', current.updated], ['Sem mudança', current.unchanged], ['Saíram da base', current.missing]] as const).map(([l, v]) => (
                <div key={l} className="card kpi"><div className="l">{l}</div><div className="v">{v}</div></div>
              ))}
            </div>
          )}
          {current.status === 'error' && isAuthError(current.error) && (
            <div className="notice" style={{ marginTop: 12, marginBottom: 0 }}>
              <b>A Easy365 recusou a credencial.</b> Nas rotas de colaboradores, a documentação da Easy365 aceita <b>só o login de pessoa</b>: o usuário é o <b>CPF</b> de um colaborador e a senha é a dele. Há duas saídas, e a Easy365 precisa fazer uma delas: (1) criar um <b>usuário técnico</b> (CPF e senha) com permissão de ver colaboradores, que você cadastra no Netlify em <code>EASY365_CLIENT_ID</code> e <code>EASY365_CLIENT_SECRET</code>; ou (2) <b>liberar a chave de API</b> (credencial do tipo API) nas rotas <code>/collaborators</code> e <code>/collaborators/stats</code>, e então você cadastra a chave em <code>EASY365_API_KEY</code>. Depois, publique a API de novo e toque em <b>Sincronizar agora</b>. Enquanto a credencial estiver errada, a carga automática <b>não insiste</b> no mesmo dia, para não bloquear o acesso.
            </div>
          )}
          {current.status === 'error' && current.error && <div className="notice" style={{ marginTop: 12, marginBottom: 0, background: '#fdebe8', borderColor: '#f3c1b8' }}><b>Erro na última carga:</b> {current.error} <button className="btn sm sec" style={{ marginLeft: 8 }} onClick={() => { setLogRun(current.id); setLogOpen(true); }}>Ver detalhes no log</button></div>}
        </>
      )}
      {logOpen && <ErrorLog run={logRun} onClearRun={() => setLogRun(null)} />}
      {open && (
        <table style={{ marginTop: 14 }}>
          <thead><tr><th>Quando</th><th>Origem</th><th>Tipo</th><th>Resultado</th><th>Lidos</th><th>Novos</th><th>Atual.</th><th>Saíram</th><th>Log</th><th>Detalhe</th></tr></thead>
          <tbody>
            {runs.data?.map((r) => (
              <tr key={r.id}>
                <td>{dateTimeBR(r.created_at)}</td><td>{r.trigger === 'manual' ? 'Manual' : 'Automática'}</td>
                <td>{r.mode === 'incremental' ? 'Incremental' : 'Completa'}</td>
                <td><Badge tone={runTone(r.status)}>{SYNC_STATUS_LABEL[r.status].split(' (')[0]}</Badge></td>
                <td>{r.fetched}{r.percent !== null && r.status !== 'ok' ? ` (${r.percent}%)` : ''}</td><td>{r.created}</td><td>{r.updated}</td><td>{r.missing}</td>
                <td>{r.error_count + r.warning_count > 0 ? <button className="btn sm sec" onClick={() => { setLogRun(r.id); setLogOpen(true); }}>{[r.error_count > 0 && `${r.error_count} ${r.error_count === 1 ? 'erro' : 'erros'}`, r.warning_count > 0 && `${r.warning_count} ${r.warning_count === 1 ? 'aviso' : 'avisos'}`].filter(Boolean).join(' · ')}</button> : <span className="muted">–</span>}</td>
                <td className="diff">{r.error ?? r.mode_reason ?? (r.pagination ? `paginação: ${r.pagination}` : '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
