-- Pix pago dentro do site: guarda o código e a imagem que o Mercado Pago devolve,
-- para a página do pedido mostrar o QR Code (inclusive se o cliente recarregar).
alter table public.pedidos
  add column pix_codigo    text,
  add column pix_imagem    text,
  add column pix_expira_em timestamptz;
