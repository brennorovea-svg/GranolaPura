// Regras da loja que valem para todas as funções.

export const PRODUTO = 'Granola Pura · pacote 200 g';
export const PRECO_CENTAVOS = 1700;
export const QTD_MAX = 20;

// Caixas que a Lynda usa, com medidas e peso da caixa cheia. Da menor para a maior.
export const CAIXAS = [
  { ate: 3, altura_cm: 24, largura_cm: 11, comprimento_cm: 15, peso_kg: 0.8 },
  { ate: 5, altura_cm: 15, largura_cm: 20, comprimento_cm: 20, peso_kg: 1.2 },
  { ate: 11, altura_cm: 30, largura_cm: 20, comprimento_cm: 20, peso_kg: 2.5 },
];

// Divide o pedido em caixas: enche a maior e põe o resto na menor que couber.
export function caixasPara(quantidade: number) {
  const maior = CAIXAS[CAIXAS.length - 1];
  const caixas = [];
  for (let resta = quantidade; resta > 0;) {
    const pacotes = Math.min(resta, maior.ate);
    caixas.push({ ...CAIXAS.find((c) => pacotes <= c.ate)!, pacotes });
    resta -= pacotes;
  }
  return caixas;
}

export const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://www.granolapura.com.br';

export const STATUS_TEXTO: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pagamento confirmado',
  saiu_para_entrega: 'Saiu para entrega',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

export const brl = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const soDigitos = (valor: unknown) => String(valor ?? '').replace(/\D/g, '');

// Código curto e difícil de adivinhar para o link de acompanhamento.
export function novoCodigo(tamanho = 10) {
  const alfabeto = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(tamanho));
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join('');
}
