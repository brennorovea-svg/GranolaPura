// Página de acompanhamento: lê o código da URL e mostra o status do pedido.
// Logo depois do pagamento o aviso do Mercado Pago pode demorar alguns
// segundos, então enquanto estiver "aguardando pagamento" a página consulta de novo.

const $ = (id) => document.getElementById(id);
const brl = (centavos) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const data = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const ETAPAS = [
  ['pago', 'Pagamento confirmado'],
  ['saiu_para_entrega', 'Saiu para entrega'],
  ['entregue', 'Entregue'],
];

const TITULOS = {
  aguardando_pagamento: 'AGUARDANDO PAGAMENTO',
  pago: 'PEDIDO CONFIRMADO',
  saiu_para_entrega: 'SAIU PARA ENTREGA',
  entregue: 'ENTREGUE',
  cancelado: 'PEDIDO CANCELADO',
};

const codigo = new URLSearchParams(location.search).get('c') || '';
let tentativas = 0;
let ultimo = null; // última resposta boa, para saber quando o status muda
let espera = null;

// Consulta a cada 5 s nos três primeiros minutos e a cada 15 s por mais uns 15 minutos.
const RAPIDAS = 36;
const MAXIMO = 96;

// Selo do topo: girando enquanto espera, carimbado quando o pagamento entra.
// A comemoração roda uma vez, na hora da confirmação; quem abre o link depois
// vê só o selo parado.
function selo(p) {
  const el = $('selo');
  // Com o QR Code na tela, o selo só entra quando o pagamento confirma.
  el.hidden = p.status !== 'pago' && (p.status !== 'aguardando_pagamento' || !!p.pix);
  el.classList.toggle('is-esperando', p.status === 'aguardando_pagamento');
  el.classList.toggle('is-pago', p.status === 'pago');
  if (p.status !== 'pago' || ultimo?.status === 'pago') return;

  const evento = p.eventos.find((e) => e.status === 'pago');
  const recente = evento && Date.now() - new Date(evento.criado_em) < 10 * 60000;
  const chave = `selo-${p.codigo}`;
  let visto = false;
  try {
    visto = !!sessionStorage.getItem(chave);
    sessionStorage.setItem(chave, '1');
  } catch { /* navegador sem armazenamento: só anima de novo */ }
  if (ultimo || (recente && !visto)) comemorar(el);
}

const venceu = (p) => !!p.pix && new Date(p.pix.expira_em) < new Date();

// QR Code do Pix, só enquanto o pagamento não entrou.
function mostrarPix(p) {
  const el = $('pix');
  el.hidden = !p.pix || venceu(p);
  if (el.hidden || $('pix-codigo').value === p.pix.codigo) return;
  $('pix-codigo').value = p.pix.codigo;
  $('pix-imagem').hidden = !p.pix.imagem;
  if (p.pix.imagem) $('pix-imagem').src = `data:image/png;base64,${p.pix.imagem}`;
  $('pix-validade').textContent = `O código vale até ${data(p.pix.expira_em)}.`;
}

$('pix-copiar').addEventListener('click', async () => {
  const campo = $('pix-codigo');
  let copiou = false;
  try {
    await navigator.clipboard.writeText(campo.value);
    copiou = true;
  } catch { // navegador que não deixa copiar: seleciona para a pessoa copiar à mão
    campo.focus();
    campo.select();
  }
  $('pix-copiar').classList.toggle('is-copiado', copiou);
  $('pix-copiar').textContent = copiou ? 'Código copiado' : 'Código selecionado, copie';
  setTimeout(() => {
    $('pix-copiar').classList.remove('is-copiado');
    $('pix-copiar').textContent = 'Copiar código Pix';
  }, 3000);
});

function comemorar(el) {
  // O QR Code some e a página encolhe: volta ao topo para a pessoa ver o selo.
  window.scrollTo({ top: 0 });
  $('pedido').classList.add('is-comemorando');
  const cores = ['var(--honey)', 'var(--green)', 'var(--kraft)', 'var(--ink)'];
  for (let i = 0; i < 16; i++) {
    const floco = document.createElement('i');
    const angulo = (i / 16) * Math.PI * 2 + 0.2;
    const distancia = 82 + (i % 3) * 22;
    floco.style.setProperty('--x', `${Math.cos(angulo) * distancia}px`);
    floco.style.setProperty('--y', `${Math.sin(angulo) * distancia}px`);
    floco.style.setProperty('--giro', `${i % 2 ? 200 : -160}deg`);
    floco.style.background = cores[i % cores.length];
    floco.addEventListener('animationend', () => floco.remove());
    el.append(floco);
  }
}

function mostrar(p) {
  $('titulo').textContent = p.pix ? (venceu(p) ? 'PIX VENCIDO' : 'PAGUE COM PIX') : TITULOS[p.status] || p.status.toUpperCase();

  const mensagens = {
    aguardando_pagamento: tentativas < RAPIDAS
      ? 'Estamos esperando a confirmação do Mercado Pago. Se você já pagou, esta página atualiza sozinha.'
      : 'Ainda não recebemos a confirmação do pagamento. Pix pode levar alguns minutos, e esta página atualiza sozinha. Se precisar, fale com a gente no WhatsApp.',
    pago: `Obrigado, ${p.primeiro_nome}! A sua granola será produzida na ${p.producao}, e postada na ${p.postagem}. Prazo de entrega: ${p.prazo}. A confirmação foi para o seu e-mail.`,
    saiu_para_entrega: `${p.primeiro_nome}, o seu pedido está a caminho.`,
    entregue: 'Pedido entregue. Bom apetite!',
    cancelado: 'Este pedido foi cancelado. Se tiver dúvida, fale com a gente no WhatsApp.',
  };
  if (p.pix) {
    mensagens.aguardando_pagamento = venceu(p)
      ? 'O código deste pedido venceu e nada foi cobrado. Faça um pedido novo para gerar outro Pix.'
      : `${p.primeiro_nome}, leia o QR Code com o app do seu banco. Assim que o pagamento entrar, esta página confirma sozinha.`;
  }
  $('mensagem').textContent = mensagens[p.status] || '';
  mostrarPix(p);

  const quando = Object.fromEntries(p.eventos.map((e) => [e.status, e.criado_em]));
  const linha = $('linha');
  linha.replaceChildren(...ETAPAS.map(([status, rotulo]) => {
    const li = document.createElement('li');
    li.className = quando[status] ? 'is-feito' : '';
    li.innerHTML = '<span></span>';
    li.querySelector('span').textContent = quando[status] ? `${rotulo} · ${data(quando[status])}` : rotulo;
    return li;
  }));
  linha.hidden = p.status === 'aguardando_pagamento' || p.status === 'cancelado';

  const resumo = $('resumo');
  resumo.innerHTML = '';
  [
    [`${p.quantidade} × pacote 200 g${window.LOJA.brindes(p.quantidade) ? ` + ${window.LOJA.brindes(p.quantidade)} grátis` : ''}`, brl(p.quantidade * p.preco_centavos)],
    [`Entrega · ${p.regiao}`, brl(p.frete_centavos)],
    ['Total', brl(p.total_centavos)],
  ].forEach(([dt, dd], i, todos) => {
    const div = document.createElement('div');
    if (i === todos.length - 1) div.className = 'resumo__total';
    div.innerHTML = '<dt></dt><dd></dd>';
    div.querySelector('dt').textContent = dt;
    div.querySelector('dd').textContent = dd;
    resumo.append(div);
  });
  resumo.hidden = false;

  $('rodape').innerHTML = `Pedido <strong>${p.codigo}</strong> · <a href="https://wa.me/5511948177429?text=${encodeURIComponent(`Oi! Sobre o pedido ${p.codigo}`)}" target="_blank" rel="noopener">dúvidas no WhatsApp</a>`;
}

function agendar() {
  if (tentativas++ < MAXIMO) espera = setTimeout(carregar, tentativas <= RAPIDAS ? 5000 : 15000);
}

async function carregar() {
  clearTimeout(espera);
  if (!codigo) {
    $('titulo').textContent = 'PEDIDO NÃO ENCONTRADO';
    $('mensagem').textContent = 'Use o link que chegou no seu e-mail.';
    return;
  }
  try {
    const r = await fetch(`${window.LOJA.funcoes}/status-pedido?c=${encodeURIComponent(codigo)}`);
    const p = await r.json();
    if (!r.ok) throw new Error(p.erro);
    mostrar(p);
    selo(p);
    ultimo = p;
    if (p.status === 'aguardando_pagamento' && !venceu(p)) agendar();
  } catch (e) {
    // Falha de rede no meio da espera não apaga o pedido da tela.
    if (ultimo) return agendar();
    $('titulo').textContent = 'PEDIDO NÃO ENCONTRADO';
    $('mensagem').textContent = e.message || 'Confira o link que chegou no seu e-mail.';
  }
}

// Voltou do aplicativo do banco: consulta na hora, sem esperar o próximo ciclo.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && ultimo?.status === 'aguardando_pagamento') carregar();
});

carregar();
