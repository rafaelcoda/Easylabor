import { formatBRL } from '../../../../packages/client/src';
export { formatBRL };

/** "R$ 150 a R$ 350" (sem centavos quando redondo). */
const reais = (cents: number) => (cents % 100 === 0 ? `R$ ${(cents / 100).toLocaleString('pt-BR')}` : formatBRL(cents));
export const priceRange = (min: number, max: number) => `${reais(min)} a ${reais(max)}`;
export const priceFrom = (min: number) => reais(min);
/** Valor com adicional (percentual inteiro ou quebrado, como 25 ou 12.5). */
export const withExtra = (cents: number, pct: number) => Math.round((cents * (100 + pct)) / 100);
export { reais };

export const telHref = (digits: string) => `tel:+${digits.replace(/\D/g, '')}`;
export const whatsHref = (digits: string, text?: string) => `https://wa.me/${digits.replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
