import { assertEquals } from 'jsr:@std/assert@1';
import { agenda, brindes, caixasPara, cpfValido } from './loja.ts';
import { escolherOpcoes, textoPrazo } from './melhorenvio.ts';
import { assinaturaValida } from './mercadopago.ts';

// Trecho real de uma cotação do Melhor Envio (02/11/2026), resumido.
const cotacao = [
  { id: 1, name: 'PAC', company: { name: 'Correios' }, error: 'Transportadora não atende este trecho.' },
  { id: 2, name: 'SEDEX', company: { name: 'Correios' }, price: '12.62', custom_price: '12.62', delivery_time: 1, custom_delivery_time: 2 },
  { id: 4, name: '.Com', company: { name: 'Jadlog' }, price: '13.16', custom_price: '13.16', custom_delivery_time: 6 },
  { id: 27, name: '.Package Centralizado', company: { name: 'Jadlog' }, price: '13.49', custom_price: '13.49', custom_delivery_time: 7 },
  { id: 31, name: 'Express', company: { name: 'Loggi' }, price: '9.85', custom_price: '9.85', custom_delivery_time: 2 },
  { id: 32, name: 'Loggi Ponto', company: { name: 'Loggi' }, price: '10.43', custom_price: '10.43', custom_delivery_time: 4 },
  { id: 40, name: 'Standard', company: { name: 'JeT' }, price: '8.00', custom_price: '8.00', custom_delivery_time: 5 },
];

Deno.test('A mais barata de cada transportadora, sem J&T e sem as que deram erro', () => {
  assertEquals(escolherOpcoes([cotacao]).map((o) => o.id), [31, 2, 27]);
});

Deno.test('Só fora do Melhor Ponto quando nada de lá atende', () => {
  const semPonto = cotacao.filter((o) => ['.Com', 'Loggi Ponto'].includes(o.name));
  assertEquals(escolherOpcoes([semPonto]).map((o) => o.id), [32, 4]);
});

Deno.test('Preço em centavos e prazo combinado do Melhor Envio', () => {
  assertEquals(escolherOpcoes([cotacao])[1], { id: 2, empresa: 'Correios', servico: 'SEDEX', frete_centavos: 1262, prazo_dias: 2 });
});

Deno.test('Duas caixas: soma os preços e só oferece quem leva as duas', () => {
  const segunda = [
    { ...cotacao[1], custom_price: '10.00', custom_delivery_time: 3 },
    { ...cotacao[3], error: 'Peso acima do limite.' },
  ];
  assertEquals(escolherOpcoes([cotacao, segunda]), [
    { id: 2, empresa: 'Correios', servico: 'SEDEX', frete_centavos: 2262, prazo_dias: 3 },
  ]);
});

Deno.test('Nenhuma transportadora atende: lista vazia', () => {
  assertEquals(escolherOpcoes([[cotacao[0]]]), []);
});

Deno.test('Caixas por quantidade', () => {
  const pesos = (q: number) => caixasPara(q).map((c) => c.peso_kg);
  assertEquals([1, 3, 4, 5, 6, 11].map(pesos), [[0.8], [0.8], [1.2], [1.2], [2.5], [2.5]]);
  assertEquals([12, 22].map(pesos), [[5], [5]]); // 22 = maior pedido (20) com os 2 de brinde
  assertEquals(caixasPara(25).map((c) => c.pacotes), [22, 3]);
});

Deno.test('Compre 10, leve 11', () => {
  assertEquals([1, 9, 10, 19, 20].map(brindes), [0, 0, 1, 1, 2]);
});

Deno.test('Produção na próxima terça e postagem na quarta, no horário de São Paulo', () => {
  const quarta = (iso: string) => agenda(new Date(iso)).postagem;
  assertEquals(agenda(new Date('2026-12-27T22:00:00Z')), { producao: 'terça, 29/12', postagem: 'quarta, 30/12' });
  assertEquals(quarta('2026-12-29T02:59:00Z'), 'quarta, 30/12'); // segunda, 23:59
  assertEquals(quarta('2026-12-29T03:00:00Z'), 'quarta, 06/01'); // terça, 00:00
});

async function assinar(segredo: string, manifesto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(manifesto));
  return Array.from(new Uint8Array(s), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.test('Assinatura do Mercado Pago', async () => {
  const v1 = await assinar('segredo', 'id:123456;request-id:abc;ts:1700000000;');
  const req = (assinatura: string) =>
    new Request('https://x', { headers: { 'x-signature': `ts=1700000000,v1=${assinatura}`, 'x-request-id': 'abc' } });
  assertEquals(await assinaturaValida(req(v1), '123456', 'segredo'), true);
  assertEquals(await assinaturaValida(req(v1), '999', 'segredo'), false);
  assertEquals(await assinaturaValida(req('00'), '123456', 'segredo'), false);
});

Deno.test('CPF: confere os dígitos verificadores', () => {
  assertEquals(cpfValido('52998224725'), true); // número fictício usado em exemplos
  assertEquals(cpfValido('52998224724'), false);
  assertEquals(cpfValido('11111111111'), false);
  assertEquals(cpfValido('5299822472'), false);
});

Deno.test('Prazo de 2 dias aparece como 2 a 4; os outros não mudam', () => {
  const texto = (prazo_dias: number) => textoPrazo({ id: 1, empresa: '', servico: '', frete_centavos: 0, prazo_dias });
  assertEquals([1, 2, 3].map(texto), ['até 1 dia útil', '2 a 4 dias úteis', 'até 3 dias úteis']);
});
