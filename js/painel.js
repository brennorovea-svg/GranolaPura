// Painel da Lynda: login por link no e-mail, lista de pedidos pagos e botões
// de status. A leitura passa pela RLS (só quem está em admins vê); a mudança de
// status passa pela função atualizar-status, que também avisa o cliente.

const sb = window.supabase.createClient(window.LOJA.supabaseUrl, window.LOJA.chavePublica);
const $ = (id) => document.getElementById(id);
const brl = (centavos) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const FUSO = 'America/Sao_Paulo';

const STATUS = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Para enviar',
  saiu_para_entrega: 'A caminho',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

// Próximo passo de cada status. O botão pede confirmação porque o cliente recebe e-mail.
const PASSOS = {
  pago: { status: 'saiu_para_entrega', rotulo: 'Já postei', confirma: 'O cliente vai receber um e-mail dizendo que o pedido saiu para entrega.' },
  saiu_para_entrega: { status: 'entregue', rotulo: 'Foi entregue', confirma: 'O cliente vai receber um e-mail dizendo que o pedido foi entregue.' },
};

const DICAS = {
  pago: 'Pagos e ainda não postados. Separe, compre a etiqueta no Melhor Envio e, depois de postar, toque em "Já postei".',
  saiu_para_entrega: 'Já postados. Quando o cliente receber, toque em "Foi entregue".',
  entregue: '',
  todos: '',
};

// Caixas da Lynda (igual a supabase/functions/_shared/loja.ts).
const CAIXAS = [
  { ate: 3, medidas: '24 × 11 × 15 cm', peso: '0,8 kg' },
  { ate: 5, medidas: '15 × 20 × 20 cm', peso: '1,2 kg' },
  { ate: 11, medidas: '30 × 20 × 20 cm', peso: '2,5 kg' },
  { ate: 22, medidas: '30 × 30 × 30 cm', peso: '5 kg' },
];
function caixasPara(pacotes) {
  const maior = CAIXAS[CAIXAS.length - 1];
  const caixas = [];
  for (let resta = pacotes; resta > 0;) {
    const n = Math.min(resta, maior.ate);
    caixas.push({ ...CAIXAS.find((c) => n <= c.ate), pacotes: n });
    resta -= n;
  }
  return caixas;
}

// Dia de São Paulo como número (dias desde 1970), para comparar e somar sem fuso.
function diaSP(quando) {
  const [a, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(quando).split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 864e5;
}
const textoDia = (dia, semana = true) => new Date(dia * 864e5).toLocaleDateString('pt-BR', {
  timeZone: 'UTC', day: '2-digit', month: '2-digit', ...(semana ? { weekday: 'short' } : {}),
});
// Pago até segunda entra na terça seguinte; de terça em diante, na outra (igual a agenda() em loja.ts).
function producaoDe(quando) {
  const dia = diaSP(quando);
  const semana = new Date(dia * 864e5).getUTCDay();
  return dia + (((2 - semana + 7) % 7) || 7);
}

function haQuanto(iso) {
  const dias = diaSP(new Date()) - diaSP(new Date(iso));
  const hora = new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
  if (dias === 0) return `hoje, ${hora}`;
  if (dias === 1) return `ontem, ${hora}`;
  return `${textoDia(diaSP(new Date(iso)), false)} (há ${dias} dias)`;
}

const totalPacotes = (p) => p.quantidade + window.LOJA.brindes(p.quantidade);
const telefoneBonito = (t) => t.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
const cepBonito = (c) => String(c).replace(/^(\d{5})(\d{3})$/, '$1-$2');
const cpfBonito = (c) => String(c ?? '').replace(/\D/g, '').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
const enderecoTexto = (p) => `${p.logradouro}, ${p.numero}${p.complemento ? ` - ${p.complemento}` : ''} - ${p.bairro} - ${p.cidade}/${p.uf}`;

// Só o que o painel usa (a tabela tem colunas pesadas, como a imagem do Pix).
const COLUNAS = 'codigo, status, criado_em, pago_em, quantidade, total_centavos, frete_centavos, regiao, nome, email, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, observacoes';

let todos = [];
let filtro = 'pago';

async function carregar() {
  $('painel-erro').textContent = '';
  const buscar = (colunas) => sb
    .from('pedidos')
    .select(colunas)
    .in('status', ['pago', 'saiu_para_entrega', 'entregue', 'cancelado'])
    .order('pago_em', { ascending: true, nullsFirst: false })
    .limit(500);
  let { data, error } = await buscar(`${COLUNAS}, cpf`);
  // Enquanto a coluna cpf não existir no banco, carrega sem ela.
  if (error) ({ data, error } = await buscar(COLUNAS));
  if (error) {
    $('painel-erro').textContent = 'Não foi possível carregar os pedidos. Confira a internet e toque em "Atualizar agora".';
    return;
  }
  todos = data;
  $('atualizado').textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' })}.`;
  desenhar();
}

function desenhar() {
  const conta = (s) => todos.filter((p) => p.status === s).length;
  document.querySelectorAll('[data-conta]').forEach((el) => {
    const n = conta(el.dataset.conta);
    el.textContent = n ? `(${n})` : '';
  });
  resumo();
  $('dica').textContent = DICAS[filtro];

  const termo = $('busca').value.trim().toLowerCase();
  let lista = filtro === 'todos' ? todos.slice() : todos.filter((p) => p.status === filtro);
  if (termo) {
    lista = todos.filter((p) => [p.codigo, p.nome, p.cidade, p.email, p.telefone].join(' ').toLowerCase().includes(termo));
  }
  // Para enviar: o mais antigo primeiro. O resto: o mais novo primeiro.
  if (filtro !== 'pago' || termo) lista.reverse();

  const el = $('lista');
  el.replaceChildren(...lista.map(cartao));
  if (!lista.length) {
    el.innerHTML = `<p class="pagina__texto">${termo ? 'Nenhum pedido com essa busca.' : filtro === 'pago' ? 'Nada para enviar agora. 🎉' : 'Nenhum pedido aqui.'}</p>`;
  }
}

// Quadro do topo: quantos pacotes produzir em cada terça e o que já está a caminho.
function resumo() {
  const hoje = diaSP(new Date());
  const porTerca = new Map();
  todos.filter((p) => p.status === 'pago').forEach((p) => {
    const terca = producaoDe(new Date(p.pago_em || p.criado_em));
    const g = porTerca.get(terca) || { pedidos: 0, pacotes: 0 };
    g.pedidos += 1;
    g.pacotes += totalPacotes(p);
    porTerca.set(terca, g);
  });
  const blocos = [...porTerca.entries()].sort(([a], [b]) => a - b).map(([terca, g]) => {
    const atrasado = terca + 1 < hoje;
    return `<div class="fila__item${atrasado ? ' fila__item--atrasado' : ''}">
      <p class="fila__rotulo">${atrasado ? 'Atrasado · era para' : 'Produzir'} ${textoDia(terca)}</p>
      <p class="fila__numero">${g.pacotes} pacote${g.pacotes > 1 ? 's' : ''}</p>
      <p>${g.pedidos} pedido${g.pedidos > 1 ? 's' : ''} · postar ${textoDia(terca + 1)}</p>
    </div>`;
  });
  const caminho = todos.filter((p) => p.status === 'saiu_para_entrega').length;
  if (caminho) {
    blocos.push(`<div class="fila__item fila__item--leve"><p class="fila__rotulo">A caminho</p><p class="fila__numero">${caminho}</p><p>pedido${caminho > 1 ? 's' : ''} esperando chegar</p></div>`);
  }
  if (!blocos.length) blocos.push('<div class="fila__item fila__item--leve"><p class="fila__rotulo">Tudo em dia</p><p>Nenhum pedido para produzir.</p></div>');
  $('fila').innerHTML = blocos.join('');
}

function cartao(p) {
  const el = $('tpl-pedido').content.firstElementChild.cloneNode(true);
  const campo = (nome) => el.querySelector(`[data-campo="${nome}"]`);
  const pacotes = totalPacotes(p);
  const gratis = pacotes - p.quantidade;
  const pagoEm = new Date(p.pago_em || p.criado_em);

  campo('nome').textContent = p.nome;
  campo('codigo').textContent = p.codigo;
  campo('quando').textContent = haQuanto(pagoEm);
  campo('status').textContent = STATUS[p.status];
  campo('status').dataset.status = p.status;
  el.dataset.status = p.status;

  const terca = producaoDe(pagoEm);
  if (p.status === 'pago') {
    const atrasado = terca + 1 < diaSP(new Date());
    campo('alerta').textContent = atrasado
      ? `Atrasado: era para postar ${textoDia(terca + 1)}.`
      : `Produzir ${textoDia(terca)} · postar ${textoDia(terca + 1)}.`;
    campo('alerta').classList.toggle('is-atrasado', atrasado);
  }

  campo('pacotes').textContent = `${pacotes} pacote${pacotes > 1 ? 's' : ''}${gratis ? ` (${p.quantidade} + ${gratis} grátis)` : ''}`;
  const caixas = caixasPara(pacotes);
  campo('caixa').textContent = caixas.length === 1
    ? `Caixa ${caixas[0].medidas} · ${caixas[0].peso}`
    : `${caixas.length} caixas: ${caixas.map((c) => `${c.pacotes} pct em ${c.medidas} (${c.peso})`).join(' + ')}`;

  campo('frete').innerHTML = '';
  campo('frete').append(Object.assign(document.createElement('strong'), { textContent: p.regiao || 'Frete' }),
    ` · cliente pagou ${brl(p.frete_centavos)}`);
  // Os 5 dados que o Melhor Envio pede para a etiqueta. CPF vem da coluna pedidos.cpf.
  const cpf = cpfBonito(p.cpf);
  campo('e-nome').textContent = p.nome;
  campo('e-cpf').textContent = cpf || 'não informado (pedir ao cliente)';
  campo('e-cpf').classList.toggle('is-falta', !cpf);
  campo('e-cep').textContent = cepBonito(p.cep);
  campo('e-endereco').textContent = enderecoTexto(p);
  campo('e-telefone').textContent = telefoneBonito(p.telefone);
  if (!cpf) el.querySelector('[data-copiar="cpf"]').hidden = true;

  const zap = campo('whatsapp');
  zap.textContent = `WhatsApp ${telefoneBonito(p.telefone)}`;
  zap.href = `https://wa.me/55${p.telefone}?text=${encodeURIComponent(`Oi, ${p.nome.split(' ')[0]}! Aqui é da Granola Pura, sobre o seu pedido ${p.codigo}.`)}`;
  campo('email').textContent = p.email;
  campo('email').title = 'Copiar e-mail';
  campo('observacoes').textContent = p.observacoes ? `Obs. do cliente: ${p.observacoes}` : '';
  campo('valor').textContent = `Total pago ${brl(p.total_centavos)} (granola ${brl(p.total_centavos - p.frete_centavos)} + frete ${brl(p.frete_centavos)})`;

  const textos = {
    nome: p.nome, cpf: String(p.cpf ?? '').replace(/\D/g, ''), cep: p.cep, endereco: enderecoTexto(p),
    telefone: p.telefone, email: p.email,
    tudo: [`Nome: ${p.nome}`, `CPF: ${cpf || 'não informado'}`, `CEP: ${cepBonito(p.cep)}`, `Endereço: ${enderecoTexto(p)}`, `Telefone: ${telefoneBonito(p.telefone)}`].join('\n'),
  };
  el.querySelectorAll('[data-copiar]').forEach((b) => b.addEventListener('click', () => copiar(textos[b.dataset.copiar], b)));

  const passo = PASSOS[p.status];
  if (passo) el.querySelector('.pedido__acoes').append(botaoPasso(p, passo));
  // Quem entrega em mãos pula o "Já postei".
  if (p.status === 'pago') {
    el.querySelector('.pedido__acoes').append(botaoPasso(p, { ...PASSOS.saiu_para_entrega, rotulo: 'Entreguei em mãos', leve: true }));
  }
  return el;
}

// Primeiro toque abre a confirmação; o segundo muda o status e avisa o cliente.
function botaoPasso(p, passo) {
  const caixa = document.createElement('div');
  caixa.className = 'passo';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = passo.leve ? 'painel__link' : 'btn btn--dark btn--lg';
  b.textContent = passo.rotulo;
  b.addEventListener('click', () => {
    document.querySelectorAll('.confirma').forEach((c) => c.remove());
    const c = document.createElement('div');
    c.className = 'confirma';
    c.innerHTML = '<p></p><div class="confirma__botoes"><button type="button" class="btn btn--dark">Sim, confirmar</button><button type="button" class="painel__link">Voltar</button></div>';
    c.querySelector('p').textContent = `${passo.confirma} Confirmar o pedido de ${p.nome.split(' ')[0]}?`;
    const [sim, voltar] = c.querySelectorAll('button');
    voltar.addEventListener('click', () => c.remove());
    sim.addEventListener('click', () => mudarStatus(p, passo.status, sim));
    caixa.after(c);
    sim.focus();
  });
  caixa.append(b);
  return caixa;
}

async function mudarStatus(p, status, botao) {
  botao.disabled = true;
  botao.textContent = 'Salvando…';
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${window.LOJA.funcoes}/atualizar-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ codigo: p.codigo, status }),
  }).catch(() => null);
  if (!r || !r.ok) {
    const { erro } = r ? await r.json().catch(() => ({})) : {};
    $('painel-erro').textContent = erro || 'Não foi possível salvar. Confira a internet e tente de novo.';
    botao.disabled = false;
    botao.textContent = 'Sim, confirmar';
    return;
  }
  avisar(`Pronto! ${p.nome.split(' ')[0]} foi avisado(a) por e-mail.`);
  carregar();
}

async function copiar(texto, botao) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar('Copiado.');
    botao.classList.add('is-copiado');
    setTimeout(() => botao.classList.remove('is-copiado'), 1500);
  } catch {
    avisar('Não deu para copiar. Segure o dedo no texto para copiar.');
  }
}

let avisoTimer;
function avisar(texto) {
  const a = $('aviso');
  a.textContent = texto;
  a.classList.add('is-visivel');
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => a.classList.remove('is-visivel'), 3000);
}

document.querySelectorAll('[data-filtro]').forEach((b) => {
  b.addEventListener('click', () => {
    filtro = b.dataset.filtro;
    $('busca').value = '';
    document.querySelectorAll('[data-filtro]').forEach((x) => {
      x.classList.toggle('is-ativo', x === b);
      x.setAttribute('aria-selected', x === b);
    });
    desenhar();
  });
});
$('busca').addEventListener('input', desenhar);
$('atualizar').addEventListener('click', carregar);

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.signInWithOtp({
    email: $('login-email').value.trim(),
    // Só entra quem já foi convidado no Supabase (e está na tabela admins).
    options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
  });
  $('login-msg').textContent = error
    ? 'Esse e-mail não tem acesso ao painel.'
    : 'Pronto! Abra o link que chegou no seu e-mail neste aparelho.';
});

$('sair').addEventListener('click', () => sb.auth.signOut());

sb.auth.onAuthStateChange((_evento, session) => {
  $('login').hidden = !!session;
  $('pedidos').hidden = !session;
  $('sair').hidden = !session;
  if (session) carregar();
});

// Atualiza sozinho a cada minuto, para pedidos novos aparecerem, sem fechar uma confirmação aberta.
setInterval(() => {
  if (!$('pedidos').hidden && !document.hidden && !document.querySelector('.confirma')) carregar();
}, 60000);
