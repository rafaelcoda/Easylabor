import type { Sql } from './db';
import { ApiError } from './errors';
import type { Authenticate, Identify } from './types';

/**
 * Identidade pelo Supabase Auth: valida o token no endpoint /auth/v1/user.
 * O telefone vem do login por SMS (ou dos números de teste do projeto).
 */
export function supabaseIdentity(opts: { supabaseUrl: string; anonKey: string }): Identify {
  return async (req) => {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    let res: Response;
    try {
      res = await fetch(`${opts.supabaseUrl}/auth/v1/user`, {
        headers: { authorization: `Bearer ${token}`, apikey: opts.anonKey },
      });
    } catch {
      throw new ApiError(503, 'auth_unavailable', 'Não foi possível validar o login agora. Tente novamente.');
    }
    if (res.status >= 500) throw new ApiError(503, 'auth_unavailable', 'Não foi possível validar o login agora. Tente novamente.');
    if (!res.ok) return null; // token inválido ou expirado
    const u = (await res.json()) as { id?: string; phone?: string; email?: string; email_confirmed_at?: string | null };
    if (!u.id) return null;
    return { id: u.id, phone: u.phone || null, email: u.email && u.email_confirmed_at ? u.email.trim().toLowerCase() : null };
  };
}

/**
 * Usuário cadastrado e ativo. Premissa: users.id é igual ao id do usuário no Supabase Auth
 * (o cadastro em POST /v1/me/register grava esse id).
 */
export function authenticatorFrom(identify: Identify, sql: Sql): Authenticate {
  return async (req) => {
    const identity = await identify(req);
    if (!identity) return null;
    let rows = await sql`SELECT id, role, status, admin_level FROM users WHERE id = ${identity.id}`;
    // Login por e-mail: o código cria um usuário novo no Supabase Auth, com outro id. Se este e-mail
    // (confirmado agora pelo código) já está confirmado numa conta nossa, é a mesma pessoa.
    if (!rows[0] && identity.email) {
      rows = await sql`SELECT id, role, status, admin_level FROM users WHERE lower(email) = ${identity.email} AND email_verified_at IS NOT NULL`;
    }
    const u = rows[0];
    if (!u || u.status !== 'active') return null;
    return {
      id: u.id as string,
      role: u.role as 'client' | 'professional' | 'admin',
      ...(u.role === 'admin' ? { adminLevel: (u.admin_level as 'owner' | 'operator' | null) ?? 'operator' } : {}),
    };
  };
}

/** Atalho: identidade + usuário cadastrado pelo Supabase Auth. */
export function supabaseAuthenticator(opts: { supabaseUrl: string; anonKey: string; sql: Sql }): Authenticate {
  return authenticatorFrom(supabaseIdentity(opts), opts.sql);
}
