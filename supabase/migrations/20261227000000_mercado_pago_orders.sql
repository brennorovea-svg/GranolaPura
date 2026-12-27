-- Pagamento pela API de Orders do Mercado Pago (a de Preferences será descontinuada).
alter table public.pedidos rename column mp_preferencia_id to mp_ordem_id;
