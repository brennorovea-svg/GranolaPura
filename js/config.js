// Projeto da loja no Supabase (granola-pura). A chave publicável pode ficar no
// site: o banco só aceita leitura de quem estiver na tabela admins.
window.LOJA = {
  funcoes: 'https://khjizxhjygtemxyqbsio.supabase.co/functions/v1',
  supabaseUrl: 'https://khjizxhjygtemxyqbsio.supabase.co',
  chavePublica: 'sb_publishable_lMwwjYYw20OJbLJgEmV6qQ_wqtrOT8g',
  // Promoção compre 10, leve 11. A conta que vale é a de supabase/functions/_shared/loja.ts.
  brindes: (quantidade) => Math.floor(quantidade / 10),
  // Dígitos verificadores do CPF, só números. O servidor confere de novo.
  cpfValido: (cpf) => {
    if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
    const digito = (n) => {
      let soma = 0;
      for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
      return ((soma * 10) % 11) % 10;
    };
    return digito(9) === Number(cpf[9]) && digito(10) === Number(cpf[10]);
  },
};
