// Regras da loja que valem para todas as funções.

export const PRODUTO = 'Granola Pura · pacote 200 g';
export const PRECO_CENTAVOS = 1700;
export const QTD_MAX = 20;

// Promoção: a cada 10 pacotes comprados, 1 de brinde. O site repete esta conta em js/config.js.
export const brindes = (quantidade: number) => Math.floor(quantidade / 10);
export const textoPacotes = (quantidade: number) => {
  const gratis = brindes(quantidade);
  return `${quantidade} × pacote 200 g${gratis ? ` + ${gratis} grátis` : ''}`;
};

// Caixas que a Lynda usa, com medidas e peso da caixa cheia. Da menor para a maior.
export const CAIXAS = [
  { ate: 3, altura_cm: 24, largura_cm: 11, comprimento_cm: 15, peso_kg: 0.8 },
  { ate: 5, altura_cm: 15, largura_cm: 20, comprimento_cm: 20, peso_kg: 1.2 },
  { ate: 11, altura_cm: 30, largura_cm: 20, comprimento_cm: 20, peso_kg: 2.5 },
  { ate: 22, altura_cm: 30, largura_cm: 30, comprimento_cm: 30, peso_kg: 5 },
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

// Produção sob encomenda toda terça e postagem na quarta. Pedido pago até segunda
// entra na produção da semana; de terça em diante, na da semana seguinte.
export function agenda(quando: Date) {
  // Data de São Paulo guardada em UTC, para somar dias sem depender do fuso do servidor.
  const [ano, mes, dia] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
    .format(quando).split('-').map(Number);
  const diaDaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
  const espera = ((2 - diaDaSemana + 7) % 7) || 7; // dias até a próxima terça
  const data = (dias: number) => {
    const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  return { producao: `terça, ${data(espera)}`, postagem: `quarta, ${data(espera + 1)}` };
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

// Confere os dois dígitos verificadores do CPF. O site repete esta conta em js/config.js.
export function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  const digito = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    return ((soma * 10) % 11) % 10;
  };
  return digito(9) === Number(cpf[9]) && digito(10) === Number(cpf[10]);
}

// Código curto e difícil de adivinhar para o link de acompanhamento.
export function novoCodigo(tamanho = 10) {
  const alfabeto = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(tamanho));
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join('');
}
