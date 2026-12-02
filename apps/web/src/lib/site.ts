/** Dados do site. Quem edita aqui: nome, cidade de lançamento e contatos. */
export const SITE = {
  name: 'EasyLabor',
  /** Endereço público do site (usado em links, mapa do site e redes). Defina NEXT_PUBLIC_SITE_URL na publicação quando houver domínio próprio. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://easylabor-web.netlify.app').replace(/\/$/, ''),
  city: 'Rio de Janeiro',
  tagline: 'Profissionais por diária no Rio de Janeiro, com prova de que o serviço foi feito.',
  description: 'Condomínios, obras, lojas e residências do Rio de Janeiro contratam profissionais por diária. O profissional confirma a chegada por GPS e envia fotos do resultado antes de você aprovar.',
  /** WhatsApp da equipe, só números com 55 e DDD (ex.: 5521999990000). Vazio = o botão não aparece. */
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP ?? '',
  /** E-mail de contato. Vazio = não aparece. */
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '',
} as const;

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'https://easylabor-api.netlify.app';
/** Painel da operação. A sessão é entregue a ele pelo login do site (só este endereço é aceito como destino). */
export const PANEL_URL = (process.env.NEXT_PUBLIC_PANEL_URL ?? 'https://easylabor-painel.netlify.app').replace(/\/$/, '');
/** Valores PÚBLICOS do Supabase (a chave publicável é feita para ir ao navegador). */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://hbyzutbpkzaiuutgiaqs.supabase.co';
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_k4sDbuakhrxCfW7Lg2ROYA_QtcpX55Q';
/** Versão dos termos aceita no cadastro (a mesma do aplicativo). */
export const TERMS_VERSION = 'v1';

export const NAV = [
  { href: '/servicos/', label: 'Serviços' },
  { href: '/como-funciona/', label: 'Como funciona' },
  { href: '/garantias/', label: 'Garantias' },
  { href: '/seja-profissional/', label: 'Seja profissional' },
] as const;
