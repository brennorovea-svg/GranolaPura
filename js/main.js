// Granola Pura: checkout (frete, dados de entrega e pagamento) e animações de entrada.

const PRECO = 1700; // centavos; o valor que vale é o das funções da loja
const QTD_MAX = 20;
const FUNCOES = window.LOJA.funcoes;

// frete: resposta da cotação (endereço e opções); opcao: o serviço escolhido.
const state = { qtd: 1, frete: null, opcao: null };

const $ = (id) => document.getElementById(id);
const form = $('order-form');
const cepEl = $('cep');
const freteEl = $('frete');
const opcoesEl = $('opcoes-frete');
const entregaEl = $('entrega');
const erroEl = $('form-erro');
const pagarEl = $('pagar');

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const brl = (centavos) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function atualizar() {
  const produtos = PRECO * state.qtd;
  $('qtd').textContent = state.qtd;
  $('subtotal').textContent = brl(produtos);
  const gratis = window.LOJA.brindes(state.qtd);
  $('promo').textContent = gratis
    ? `Você leva ${state.qtd + gratis}: ${gratis} ${gratis === 1 ? 'pacote é grátis' : 'pacotes são grátis'}.`
    : 'Compre 10, leve 11.';
  $('resumo-produtos').textContent = brl(produtos);
  const frete = state.opcao ? state.opcao.frete_centavos : null;
  $('resumo-frete').textContent = frete === null ? '–' : brl(frete);
  $('resumo-total').textContent = frete === null ? '–' : brl(produtos + frete);
}

document.querySelectorAll('[data-qty]').forEach((botao) => {
  botao.addEventListener('click', () => {
    state.qtd = Math.min(QTD_MAX, Math.max(1, state.qtd + Number(botao.dataset.qty)));
    atualizar();
    // Mais pacotes, caixa maior: o frete precisa ser cotado de novo.
    if (state.frete) calcularFreteDepois();
  });
});

cepEl.addEventListener('input', () => {
  const d = cepEl.value.replace(/\D/g, '').slice(0, 8);
  cepEl.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
  // CEP mudou: o frete calculado antes não vale mais.
  if (state.frete && state.frete.endereco.cep !== cepEl.value) {
    limparFrete();
  }
  if (d.length === 8 && !state.frete) calcularFrete();
});

async function chamar(funcao, opcoes) {
  const r = await fetch(`${FUNCOES}/${funcao}`, opcoes);
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro || 'Algo deu errado. Tente de novo.');
  return dados;
}

function limparFrete() {
  state.frete = null;
  state.opcao = null;
  entregaEl.hidden = true;
  freteEl.textContent = '';
  opcoesEl.replaceChildren();
  atualizar();
}

let esperaQtd = null;
function calcularFreteDepois() {
  clearTimeout(esperaQtd);
  esperaQtd = setTimeout(calcularFrete, 500);
}

function mostrarOpcoes(opcoes) {
  const escolhida = opcoes.find((o) => o.id === state.opcao?.id) ?? opcoes[0];
  state.opcao = escolhida;
  opcoesEl.replaceChildren(...opcoes.map((o) => {
    const label = document.createElement('label');
    label.className = 'opcao-frete';
    label.innerHTML = '<input type="radio" name="servico"><span class="opcao-frete__nome"></span><span class="opcao-frete__prazo"></span><strong></strong>';
    const radio = label.querySelector('input');
    radio.value = o.id;
    radio.checked = o === escolhida;
    radio.addEventListener('change', () => { state.opcao = o; atualizar(); });
    label.querySelector('.opcao-frete__nome').textContent = o.nome;
    label.querySelector('.opcao-frete__prazo').textContent = o.prazo;
    label.querySelector('strong').textContent = brl(o.frete_centavos);
    return label;
  }));
}

async function calcularFrete() {
  const cep = cepEl.value.replace(/\D/g, '');
  erroEl.textContent = '';
  if (cep.length !== 8) {
    freteEl.textContent = 'Digite os 8 números do CEP.';
    return;
  }
  freteEl.textContent = 'Calculando…';
  try {
    const f = await chamar(`cotar-frete?cep=${cep}&qtd=${state.qtd}`);
    if (!f.atende) {
      limparFrete();
      freteEl.innerHTML = `Ainda não entregamos em ${esc([f.endereco.bairro, f.endereco.cidade].filter(Boolean).join(", "))}. ` +
        '<a href="https://wa.me/5511948177429" target="_blank" rel="noopener">Chama a gente no WhatsApp</a>.';
    } else {
      const primeiraVez = !state.frete;
      state.frete = f;
      freteEl.textContent = `Entrega para ${[f.endereco.bairro, f.endereco.cidade].filter(Boolean).join(', ')}. Postamos na ${f.postagem}, e o prazo conta a partir daí:`;
      mostrarOpcoes(f.opcoes);
      if (primeiraVez) {
        $('logradouro').value = f.endereco.logradouro || $('logradouro').value;
        $('bairro').value = f.endereco.bairro || $('bairro').value;
        entregaEl.hidden = false;
        (f.endereco.logradouro ? $('numero') : $('logradouro')).focus();
      }
    }
  } catch (e) {
    freteEl.textContent = e.message;
  }
  atualizar();
}

$('calcular-frete').addEventListener('click', calcularFrete);
cepEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); calcularFrete(); }
});

$('telefone').addEventListener('input', (e) => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 11);
  e.target.value = d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`
    : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d;
});

// O ?. cobre quem abriu a página antiga, sem estes campos, com este arquivo novo.
const forma = () => form.elements.forma?.value;
function rotuloPagar() {
  pagarEl.textContent = forma() === 'pix' ? 'Pagar com Pix' : 'Ir para o pagamento';
}
form.elements.forma?.forEach((r) => r.addEventListener('change', rotuloPagar));

const cpfEl = $('cpf');
cpfEl?.addEventListener('input', () => {
  const d = cpfEl.value.replace(/\D/g, '').slice(0, 11);
  cpfEl.value = d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/(\.\d{3})(\d{1,2})$/, '$1-$2');
  cpfEl.setCustomValidity(window.LOJA.cpfValido(d) ? '' : 'Confira o CPF.');
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  erroEl.textContent = '';
  if (!state.frete || !state.opcao) { calcularFrete(); return; }
  if (!form.reportValidity()) return;

  const campos = ['logradouro', 'numero', 'complemento', 'bairro', 'nome', 'cpf', 'email', 'telefone', 'observacoes'];
  const corpo = { quantidade: state.qtd, cep: state.frete.endereco.cep, servico: state.opcao.id, forma: forma() };
  campos.forEach((c) => { corpo[c] = $(c)?.value.trim(); });
  corpo.site_ref = $('site_ref')?.value ?? ''; // campo-isca: pessoa deixa vazio

  pagarEl.disabled = true;
  pagarEl.textContent = corpo.forma === 'pix' ? 'Gerando o Pix…' : 'Abrindo o pagamento…';
  try {
    const { codigo, pagamento_url } = await chamar('criar-pedido', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    // No Pix não há link: o QR Code aparece na página do pedido.
    window.location.href = pagamento_url || `pedido.html?c=${codigo}`;
  } catch (err) {
    erroEl.textContent = err.message;
    pagarEl.disabled = false;
    rotuloPagar();
  }
});

// Voltar do pagamento pelo botão do navegador reabre a página como estava.
window.addEventListener('pageshow', () => {
  pagarEl.disabled = false;
  rotuloPagar();
});

atualizar();

// Filme do pacote: toca sozinho e em loop enquanto a seção estiver na tela, e a
// lista destaca o ingrediente que está caindo. Os tempos são os do vídeo.
const FILME = { comeca: 2.3, passo: 0.62, segura: 0.3 };

function filmeDoPacote(el) {
  const video = el.querySelector('video');
  const botao = el.querySelector('.filme__botao');
  const itens = [...el.querySelectorAll('li')].reverse(); // cai de baixo para cima
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let naTela = false;
  let pausado = calmo; // quem pede menos movimento vê o pacote pronto e escolhe tocar
  let quadro = 0;

  const marcar = () => {
    const i = Math.floor((video.currentTime - FILME.comeca - FILME.segura) / FILME.passo);
    itens.forEach((li, n) => li.classList.toggle('is-caindo', n === i));
    quadro = video.paused ? 0 : requestAnimationFrame(marcar);
  };
  const mostrarBotao = () => {
    botao.classList.toggle('is-parado', video.paused);
    botao.setAttribute('aria-label', video.paused ? 'Tocar vídeo' : 'Pausar vídeo');
  };
  const atualizar = () => {
    if (naTela && !pausado) video.play().catch(mostrarBotao); // ex.: modo de pouca energia
    else video.pause();
  };

  video.addEventListener('play', () => { mostrarBotao(); if (!quadro) quadro = requestAnimationFrame(marcar); });
  video.addEventListener('pause', mostrarBotao);
  botao.addEventListener('click', () => { pausado = !video.paused; naTela = true; atualizar(); });
  botao.hidden = false;
  mostrarBotao();

  return (visivel) => { naTela = visivel; atualizar(); };
}

const filme = document.querySelector('[data-filme]');
const tocarFilme = filme ? filmeDoPacote(filme) : null;

// Entradas no scroll: blocos com .reveal aparecem uma vez; o filme só toca na tela.
const alvos = document.querySelectorAll('[data-filme], .reveal');

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entradas) => {
    entradas.forEach((entrada) => {
      if (entrada.target === filme) tocarFilme(entrada.isIntersecting);
      else if (entrada.isIntersecting) {
        entrada.target.classList.add('is-visible');
        observer.unobserve(entrada.target);
      }
    });
  }, { threshold: 0.3 });
  alvos.forEach((el) => observer.observe(el));
} else {
  alvos.forEach((el) => el.classList.add('is-visible'));
  if (filme) tocarFilme(true);
}

document.getElementById('ano').textContent = new Date().getFullYear();

// Tag da Neon Scripts (logo v3): a placa liga uma vez quando aparece e depois, a cada
// 2,6 a 6 s, pisca uma letra, o olho ou a placa toda, e às vezes rosa e azul trocam.
// Só roda com a placa na tela e a aba visível.
const neonTag = document.querySelector('.neon-tag');
const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (neonTag && !semMovimento && 'IntersectionObserver' in window) {
  const palavras = neonTag.querySelectorAll('.neon-tag__word');
  const letras = neonTag.querySelectorAll('.neon-tag__word > span:not(.o-olho)');
  const olho = neonTag.querySelector('.o-olho');
  let timer = null;

  const piscar = (el) => {
    el.classList.remove('is-blink');
    void el.offsetWidth;
    el.classList.add('is-blink');
  };

  const tick = () => {
    if (!document.hidden) {
      const r = Math.random();
      if (r < 0.3) piscar(letras[Math.floor(Math.random() * letras.length)]);
      else if (r < 0.5) { olho.classList.add('fecha'); setTimeout(() => olho.classList.remove('fecha'), 150); }
      else if (r < 0.7) palavras.forEach(piscar);
      else { palavras.forEach(piscar); neonTag.classList.toggle('is-azul'); }
    }
    timer = setTimeout(tick, 2600 + Math.random() * 3400);
  };

  neonTag.classList.add('is-off');
  const observerNeon = new IntersectionObserver(([entrada]) => {
    if (entrada.isIntersecting) {
      if (neonTag.classList.contains('is-off')) {
        neonTag.classList.replace('is-off', 'is-on');
        timer = setTimeout(tick, 2400);
      } else if (!timer) {
        timer = setTimeout(tick, 2600);
      }
    } else {
      clearTimeout(timer);
      timer = null;
    }
  }, { threshold: 0.5 });
  observerNeon.observe(neonTag);
  window.addEventListener('pagehide', () => { clearTimeout(timer); observerNeon.disconnect(); });
}
