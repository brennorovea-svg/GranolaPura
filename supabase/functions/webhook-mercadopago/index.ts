// Notificação do Mercado Pago. Valida a assinatura, confere a ordem na API
// e marca o pedido como pago uma única vez (o MP repete avisos).
import { db } from '../_shared/db.ts';
import { emailPedidoPago } from '../_shared/email.ts';
import { json } from '../_shared/http.ts';
import { assinaturaValida } from '../_shared/mercadopago.ts';

const MP_ACCESS_TOKEN = Deno.env.get('MP_ACCESS_TOKEN')!;
const MP_WEBHOOK_SECRET = Deno.env.get('MP_WEBHOOK_SECRET');

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const corpo = await req.json().catch(() => ({}));
  const tipo = url.searchParams.get('type') ?? corpo.type;
  const dataId = String(url.searchParams.get('data.id') ?? corpo?.data?.id ?? '');

  // Só interessa o evento Order. Outros avisos recebem 200 e são ignorados.
  if (tipo !== 'order' || !dataId) return json({ ok: true });

  if (MP_WEBHOOK_SECRET && !(await assinaturaValida(req, dataId, MP_WEBHOOK_SECRET))) {
    console.warn('Assinatura inválida', dataId);
    return json({ erro: 'assinatura inválida' }, 401);
  }

  const r = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(dataId)}`, {
    headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` },
  });
  if (!r.ok) {
    console.error('Ordem não encontrada', dataId, r.status);
    return json({ erro: 'ordem não encontrada' }, 502); // o MP tenta de novo
  }
  const ordem = await r.json();

  const { data: pedido } = await db.from('pedidos').select('*').eq('id', ordem.external_reference).maybeSingle();
  if (!pedido) return json({ ok: true, ignorado: 'pedido desconhecido' });

  if (ordem.status === 'processed' && ordem.status_detail === 'accredited') {
    const valorCentavos = Math.round(Number(ordem.total_amount) * 100);
    if (valorCentavos !== pedido.total_centavos) {
      console.error('Valor da ordem diferente do pedido', pedido.codigo, valorCentavos, pedido.total_centavos);
      return json({ ok: true, ignorado: 'valor divergente' });
    }
    const pagamento = ordem.transactions?.payments?.find((p: any) => p.status === 'processed');

    // O filtro por status garante que só o primeiro aviso confirma o pedido e manda e-mail.
    const { data: atualizado } = await db
      .from('pedidos')
      .update({ status: 'pago', pago_em: new Date().toISOString(), mp_pagamento_id: pagamento?.id ?? null })
      .eq('id', pedido.id)
      .eq('status', 'aguardando_pagamento')
      .select('*')
      .maybeSingle();

    if (atualizado) {
      await db.from('eventos_pedido').insert({
        pedido_id: pedido.id,
        status: 'pago',
        detalhe: `${pagamento?.payment_method?.id ?? 'pagamento'} · ordem ${ordem.id}`,
      });
      await emailPedidoPago(atualizado);
    }
  } else if (['refunded', 'charged_back'].includes(ordem.status) && pedido.status !== 'cancelado') {
    await db.from('pedidos').update({ status: 'cancelado' }).eq('id', pedido.id);
    await db.from('eventos_pedido').insert({ pedido_id: pedido.id, status: 'cancelado', detalhe: `ordem ${ordem.status}` });
  }

  return json({ ok: true });
});
