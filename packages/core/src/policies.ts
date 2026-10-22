import type { Config } from './config';

/** Um item das regras que o cliente vê (garantias e condições). O texto sai da configuração real, para nunca divergir da regra. */
export interface PolicyItem {
  id: string;
  title: string;
  text: string;
}

export interface PolicySummary {
  items: PolicyItem[];
  /** Adicionais de fim de semana, em percentual (25 = +25%). */
  dayPricing: { saturdayPct: number; holidayPct: number };
  /** Se o pagamento online está ativo: sem ele, não se promete retenção do valor. */
  paymentsEnabled: boolean;
}

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','));
const pct = (bps: number) => num(bps / 100);
const horas = (n: number) => `${num(n)} ${n === 1 ? 'hora' : 'horas'}`;
const minutos = (n: number) => `${num(n)} ${n === 1 ? 'minuto' : 'minutos'}`;

/**
 * Resumo das regras, em português, a partir da configuração em vigor. Só descreve o que o sistema realmente faz hoje:
 * não há troca de profissional depois de aceito, por exemplo, então ela não aparece.
 */
export function policySummary(cfg: Config, opts: { paymentsEnabled?: boolean } = {}): PolicySummary {
  const paymentsEnabled = opts.paymentsEnabled ?? false;
  const c = cfg.cancellation;
  const items: PolicyItem[] = [
    {
      id: 'cancel_free', title: 'Cancelamento sem custo',
      text: `Cancele até ${horas(c.freeHours)} antes do início do serviço sem nenhum custo.`,
    },
    {
      id: 'cancel_late', title: 'Cancelamento perto do serviço',
      text: `De ${horas(c.freeHours)} até ${horas(c.partialHours)} antes do início, ${pct(c.partialRetainBps)}% da diária é retido para compensar o profissional. `
        + `Com menos de ${horas(c.partialHours)}, ou com o profissional já a caminho, ${pct(c.lateRetainBps)}%. A taxa de serviço é sempre devolvida.`,
    },
    {
      id: 'no_show_pro', title: 'Se o profissional faltar',
      text: `Se ele não confirmar a chegada em até ${minutos(cfg.noShowMinutes)} do horário combinado, o pedido é cancelado, você recebe o reembolso integral e o profissional `
        + `recebe uma advertência (${cfg.strikesToSuspend} advertências em ${cfg.strikeWindowDays} dias suspendem a conta).`,
    },
    {
      id: 'resend', title: 'Se ninguém aceitar',
      text: `O profissional tem ${minutos(cfg.acceptDeadlineMinutes)} para responder. Se recusar ou não responder, enviamos o pedido ao próximo profissional disponível `
        + `(até ${cfg.maxResendAttempts} tentativas). Se ninguém aceitar, o pedido é cancelado com reembolso integral.`,
    },
    {
      id: 'proof', title: 'Prova do serviço',
      text: `O profissional confirma a chegada pelo GPS e envia fotos do resultado ao terminar. Você tem ${horas(cfg.disputeWindowHours)} para contestar; `
        + `sem contestação, o serviço é aprovado automaticamente em ${horas(cfg.autoApproveHours)}.`,
    },
    {
      id: 'client_no_show', title: 'Se ninguém atender no local',
      text: `Se o profissional chegar no horário e ninguém atender por mais de ${minutos(cfg.lateAlertMinutes)}, ele pode registrar a ausência do cliente: `
        + `recebe ${pct(cfg.clientNoShowCompensationBps)}% da diária e o restante é devolvido a você.`,
    },
  ];
  if (cfg.saturdaySurchargeBps > 0 || cfg.holidaySurchargeBps > 0) {
    const parts: string[] = [];
    if (cfg.saturdaySurchargeBps > 0) parts.push(`aos sábados, ${pct(cfg.saturdaySurchargeBps)}%`);
    if (cfg.holidaySurchargeBps > 0) parts.push(`aos domingos e feriados, ${pct(cfg.holidaySurchargeBps)}%`);
    items.push({ id: 'day_pricing', title: 'Sábados, domingos e feriados', text: `A diária tem um adicional: ${parts.join(' e ')}. O valor já aparece com o adicional antes de você confirmar.` });
  }
  if (paymentsEnabled) {
    items.push({
      id: 'payment_protection', title: 'Pagamento protegido',
      text: `O valor pago fica retido pela plataforma e só é repassado ao profissional depois que você aprova o serviço, ou ${horas(cfg.autoApproveHours)} após o término, se não houver contestação.`,
    });
  }
  return { items, dayPricing: { saturdayPct: cfg.saturdaySurchargeBps / 100, holidayPct: cfg.holidaySurchargeBps / 100 }, paymentsEnabled };
}
