// Projeto da loja no Supabase (granola-pura). A chave publicável pode ficar no
// site: o banco só aceita leitura de quem estiver na tabela admins.
window.LOJA = {
  funcoes: 'https://khjizxhjygtemxyqbsio.supabase.co/functions/v1',
  supabaseUrl: 'https://khjizxhjygtemxyqbsio.supabase.co',
  chavePublica: 'sb_publishable_lMwwjYYw20OJbLJgEmV6qQ_wqtrOT8g',
  // Chave do site no Cloudflare Turnstile (verificação de humano na compra).
  // Vazia = sem verificação. Preencha antes de salvar TURNSTILE_SECRET no Supabase.
  turnstile: '',
  // Promoção compre 10, leve 11. A conta que vale é a de supabase/functions/_shared/loja.ts.
  brindes: (quantidade) => Math.floor(quantidade / 10),
};
