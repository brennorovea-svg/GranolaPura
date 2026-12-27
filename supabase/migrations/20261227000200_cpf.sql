-- CPF do comprador, só dígitos: a transportadora exige para gerar a etiqueta.
-- Fica vazio nos pedidos feitos antes desta mudança.
alter table public.pedidos
  add column cpf text check (cpf ~ '^[0-9]{11}$');
