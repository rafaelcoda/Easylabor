import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, policySummary } from '../src';

const byId = (cfg = DEFAULT_CONFIG, opts = {}) => Object.fromEntries(policySummary(cfg, opts).items.map((i) => [i.id, i]));

describe('resumo das regras (garantias)', () => {
  it('descreve as regras padrão, em português, com os números da configuração', () => {
    const p = byId();
    expect(Object.keys(p)).toEqual(['cancel_free', 'cancel_late', 'no_show_pro', 'resend', 'proof', 'client_no_show', 'day_pricing']);
    expect(p.cancel_free!.text).toBe('Cancele até 24 horas antes do início do serviço sem nenhum custo.');
    expect(p.cancel_late!.text).toBe('De 24 horas até 4 horas antes do início, 20% da diária é retido para compensar o profissional. Com menos de 4 horas, ou com o profissional já a caminho, 50%. A taxa de serviço é sempre devolvida.');
    expect(p.no_show_pro!.text).toBe('Se ele não confirmar a chegada em até 60 minutos do horário combinado, o pedido é cancelado, você recebe o reembolso integral e o profissional recebe uma advertência (3 advertências em 30 dias suspendem a conta).');
    expect(p.resend!.text).toBe('O profissional tem 15 minutos para responder. Se recusar ou não responder, enviamos o pedido ao próximo profissional disponível (até 3 tentativas). Se ninguém aceitar, o pedido é cancelado com reembolso integral.');
    expect(p.proof!.text).toBe('O profissional confirma a chegada pelo GPS e envia fotos do resultado ao terminar. Você tem 24 horas para contestar; sem contestação, o serviço é aprovado automaticamente em 24 horas.');
    expect(p.client_no_show!.text).toBe('Se o profissional chegar no horário e ninguém atender por mais de 30 minutos, ele pode registrar a ausência do cliente: recebe 50% da diária e o restante é devolvido a você.');
    expect(p.day_pricing!.text).toBe('A diária tem um adicional: aos sábados, 25% e aos domingos e feriados, 50%. O valor já aparece com o adicional antes de você confirmar.');
  });

  it('acompanha a configuração: mudou o número, mudou o texto', () => {
    const cfg = { ...DEFAULT_CONFIG, cancellation: { freeHours: 48, partialHours: 12, partialRetainBps: 3000, lateRetainBps: 7500 }, noShowMinutes: 45, maxResendAttempts: 5, acceptDeadlineMinutes: 1 };
    const p = byId(cfg);
    expect(p.cancel_free!.text).toContain('48 horas');
    expect(p.cancel_late!.text).toContain('De 48 horas até 12 horas');
    expect(p.cancel_late!.text).toContain('30% da diária');
    expect(p.cancel_late!.text).toContain('50%'.replace('50', '75'));
    expect(p.no_show_pro!.text).toContain('45 minutos');
    expect(p.resend!.text).toContain('1 minuto para responder');
    expect(p.resend!.text).toContain('até 5 tentativas');
  });

  it('percentuais quebrados saem com vírgula, e sem adicional o item de fim de semana some', () => {
    const half = byId({ ...DEFAULT_CONFIG, saturdaySurchargeBps: 1250, holidaySurchargeBps: 0 });
    expect(half.day_pricing!.text).toBe('A diária tem um adicional: aos sábados, 12,5%. O valor já aparece com o adicional antes de você confirmar.');
    expect(byId({ ...DEFAULT_CONFIG, saturdaySurchargeBps: 0, holidaySurchargeBps: 0 }).day_pricing).toBeUndefined();
    expect(policySummary(DEFAULT_CONFIG).dayPricing).toEqual({ saturdayPct: 25, holidayPct: 50 });
  });

  it('só promete pagamento protegido quando o pagamento online está ativo', () => {
    expect(byId().payment_protection).toBeUndefined();
    expect(policySummary(DEFAULT_CONFIG).paymentsEnabled).toBe(false);
    const on = byId(DEFAULT_CONFIG, { paymentsEnabled: true });
    expect(on.payment_protection!.text).toBe('O valor pago fica retido pela plataforma e só é repassado ao profissional depois que você aprova o serviço, ou 24 horas após o término, se não houver contestação.');
    expect(policySummary(DEFAULT_CONFIG, { paymentsEnabled: true }).paymentsEnabled).toBe(true);
  });

  it('nunca promete o que o sistema não faz: não há troca de profissional depois de aceito', () => {
    const all = policySummary(DEFAULT_CONFIG, { paymentsEnabled: true }).items.map((i) => `${i.title} ${i.text}`.toLowerCase()).join(' ');
    expect(all).not.toMatch(/troca|substitu/);
  });
});
