'use client';

import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js';
import { createClient, type ApiClient } from '../../../../packages/client/src';
import { API_URL, PANEL_URL, SUPABASE_KEY, SUPABASE_URL } from './site';

let sb: SupabaseClient | null = null;
/** Cliente do Supabase Auth, criado só no navegador (a sessão fica no armazenamento local do site). */
export function supabase(): SupabaseClient {
  if (!sb) sb = createSupabase(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return sb;
}

/** API com o login de quem está no site. */
export const authedApi: ApiClient = createClient({
  baseUrl: API_URL,
  getToken: async () => (await supabase().auth.getSession()).data.session?.access_token ?? null,
});

export const normalizeEmail = (s: string) => s.trim().toLowerCase();
export const emailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(s));

/** Envia o código de 6 dígitos para o e-mail. Cria o login se ainda não existir. */
export async function sendEmailCode(email: string): Promise<string | null> {
  const { error } = await supabase().auth.signInWithOtp({ email: normalizeEmail(email), options: { shouldCreateUser: true } });
  return error ? friendly(error.message) : null;
}

export async function verifyEmailCode(email: string, code: string): Promise<string | null> {
  const { error } = await supabase().auth.verifyOtp({ email: normalizeEmail(email), token: code.replace(/\D/g, ''), type: 'email' });
  return error ? friendly(error.message) : null;
}

export async function signOutSite() {
  await supabase().auth.signOut();
}

/** Mensagens do Supabase em português, sem expor detalhes técnicos. */
function friendly(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('rate limit') || m.includes('security purposes') || m.includes('too many')) return 'Muitas tentativas. Aguarde um minuto e peça um novo código.';
  if (m.includes('expired') || m.includes('invalid')) return 'Código incorreto ou vencido. Confira os números ou peça um novo código.';
  if (m.includes('email') && m.includes('invalid')) return 'Confira o e-mail digitado.';
  return 'Não foi possível concluir agora. Tente novamente em instantes.';
}

/**
 * Leva a sessão para o painel da operação. Os tokens vão no fragmento (#), que o navegador nunca envia a servidores,
 * e o painel os apaga do endereço assim que lê. O destino é fixo (PANEL_URL): nunca vem de parâmetro da página.
 */
export async function openPanel(): Promise<boolean> {
  const { data } = await supabase().auth.getSession();
  const s = data.session;
  if (!s) return false;
  const frag = new URLSearchParams({ at: s.access_token, rt: s.refresh_token });
  window.location.assign(`${PANEL_URL}/#${frag.toString()}`);
  return true;
}
