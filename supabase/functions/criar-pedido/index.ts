// Grava o pedido e cria a ordem no Mercado Pago (API de Orders). No Pix, o QR Code
// aparece na página do pedido; no cartão, o cliente vai para o Checkout Pro.
// Preço e frete são sempre recalculados aqui: o navegador só manda a quantidade,
// o CEP e o serviço de entrega escolhido.
import { db } from '../_shared/db.ts';
import { buscarEndereco } from '../_shared/frete.ts';
import { cors, erro, json } from '../_shared/http.ts';
import { brindes, cpfValido, novoCodigo, PRECO_CENTAVOS, PRODUTO, QTD_MAX, SITE_URL, soDigitos } from '../_shared/loja.ts';
import { cotar, textoOpcao, textoPrazo } from '../_shared/melhorenvio.ts';

const MP_ACCESS_TOKEN = Deno.env.get('MP_ACCESS_TOKEN');

// O Pix aceita validade de 30 minutos a 30 dias.
const PIX_HORAS = 24;

const texto = (v: unknown, max = 120) => String(v ?? '').trim().slice(0, max);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return erro('Use POST.', 405);
  if (!MP_ACCESS_TOKEN) return erro('Pagamento ainda não configurado.', 503);

  const b = await req.json().catch(() => null);
  if (!b) return erro('Pedido inválido.');
  // Campo-isca invisível no formulário: só robô preenche.
  if (String(b.site_ref ?? '').trim()) {
    console.warn('Pedido recusado pelo campo-isca');
    return erro('Pedido inválido.');
  }

  const pix = b.forma === 'pix'; // sem a forma, vale o caminho do Checkout Pro
  const quantidade = Number(b.quantidade);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > QTD_MAX) {
    return erro(`Escolha de 1 a ${QTD_MAX} pacotes.`);
  }

  const nome = texto(b.nome);
  const email = texto(b.email).toLowerCase();
  const telefone = soDigitos(b.telefone);
  const cpf = soDigitos(b.cpf);
  const numero = texto(b.numero, 20);
  if (nome.length < 2) return erro('Informe o seu nome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro('Confira o e-mail.');
  if (telefone.length < 10 || telefone.length > 11) return erro('Informe o celular com DDD.');
  // A transportadora exige o CPF. Página antiga em cache não manda nem a forma nem o CPF.
  if ((b.forma || cpf) && !cpfValido(cpf)) return erro('Confira o CPF.');
  if (!numero) return erro('Informe o número do endereço.');

  const endereco = await buscarEndereco(b.cep);
  if (!endereco) return erro('CEP não encontrado.');
  // Cota de novo para o preço vir do Melhor Envio, e não do navegador.
  let opcoes;
  try {
    opcoes = await cotar(endereco.cep, quantidade);
  } catch (e) {
    console.error(e);
    return erro('Não conseguimos calcular o frete agora. Tente de novo em instantes.', 502);
  }
  const frete = opcoes.find((o) => o.id === Number(b.servico));
  if (!frete) return erro('O frete mudou. Calcule de novo e escolha a entrega.', 409);

  // Alguns CEPs (cidades pequenas, CEP geral) vêm sem rua: aí vale o que o cliente digitou.
  const logradouro = endereco.logradouro || texto(b.logradouro);
  const bairro = endereco.bairro || texto(b.bairro, 80);
  if (!logradouro || !bairro) return erro('Informe a rua e o bairro.');

  const pedido = {
    codigo: novoCodigo(),
    quantidade,
    preco_centavos: PRECO_CENTAVOS,
    frete_centavos: frete.frete_centavos,
    total_centavos: quantidade * PRECO_CENTAVOS + frete.frete_centavos,
    regiao: textoOpcao(frete),
    prazo: `${textoPrazo(frete)} após a postagem`,
    servico_frete: frete.id,
    nome,
    email,
    telefone,
    cpf: cpf || null,
    cep: endereco.cep,
    logradouro,
    numero,
    complemento: texto(b.complemento, 80) || null,
    bairro,
    cidade: endereco.cidade,
    uf: endereco.uf,
    observacoes: texto(b.observacoes, 300) || null,
  };

  const { data: salvo, error } = await db.from('pedidos').insert(pedido).select('id, codigo').single();
  if (error) {
    console.error(error);
    return erro('Não conseguimos registrar o pedido. Tente de novo.', 500);
  }
  await db.from('eventos_pedido').insert({ pedido_id: salvo.id, status: 'aguardando_pagamento' });

  const voltar = `${SITE_URL}/pedido.html?c=${salvo.codigo}`;
  const reais = (centavos: number) => (centavos / 100).toFixed(2); // a API quer texto com 2 casas
  const itens = [
    { external_code: 'granola-200g', title: brindes(quantidade) ? `${PRODUTO} (+${brindes(quantidade)} grátis)` : PRODUTO, quantity: quantidade, unit_price: reais(PRECO_CENTAVOS) },
    { external_code: 'entrega', title: `Entrega · ${textoOpcao(frete)}`, quantity: 1, unit_price: reais(frete.frete_centavos) },
  ];

  // Os avisos de pagamento chegam na URL cadastrada em Webhooks, no painel do Mercado Pago.
  const r = await fetch('https://api.mercadopago.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': salvo.id,
    },
    body: JSON.stringify(pix ? {
      type: 'online',
      processing_mode: 'automatic',
      external_reference: salvo.id,
      total_amount: reais(pedido.total_centavos),
      payer: { email },
      transactions: {
        payments: [{
          amount: reais(pedido.total_centavos),
          payment_method: { id: 'pix', type: 'bank_transfer' },
          expiration_time: `PT${PIX_HORAS}H`,
        }],
      },
    } : {
      type: 'online',
      processing_mode: 'manual',
      external_reference: salvo.id,
      total_amount: reais(pedido.total_centavos),
      items: itens,
      payer: { email },
      config: {
        statement_descriptor: 'GRANOLAPURA',
        online: { success_url: voltar, pending_url: voltar, failure_url: voltar, auto_return: 'approved' },
        payment_method: { max_installments: 1 },
      },
    }),
  });

  const ordem = await r.json().catch(() => null);
  const codigoPix = ordem?.transactions?.payments?.[0]?.payment_method;
  if (!r.ok || (pix && !codigoPix?.qr_code)) {
    console.error('Mercado Pago recusou a ordem', r.status, JSON.stringify(ordem));
    await db.from('pedidos').update({ status: 'cancelado' }).eq('id', salvo.id);
    await db.from('eventos_pedido').insert({ pedido_id: salvo.id, status: 'cancelado', detalhe: 'falha ao criar pagamento' });
    return erro(pix
      ? 'O Pix está indisponível agora. Tente de novo ou escolha cartão.'
      : 'O pagamento está indisponível agora. Tente de novo em instantes.', 502);
  }

  if (pix) {
    const { error: semPix } = await db.from('pedidos').update({
      mp_ordem_id: ordem.id,
      pix_codigo: codigoPix.qr_code,
      pix_imagem: codigoPix.qr_code_base64 ?? null,
      pix_expira_em: new Date(Date.now() + PIX_HORAS * 3600000).toISOString(),
    }).eq('id', salvo.id);
    if (semPix) {
      console.error(semPix);
      return erro('Não conseguimos mostrar o Pix. Tente de novo ou escolha cartão.', 500);
    }
    return json({ codigo: salvo.codigo });
  }

  await db.from('pedidos').update({ mp_ordem_id: ordem.id }).eq('id', salvo.id);
  return json({ codigo: salvo.codigo, pagamento_url: ordem.checkout_url });
});
