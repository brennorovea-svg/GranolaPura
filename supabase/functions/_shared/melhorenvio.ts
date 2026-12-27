// Frete pelo Melhor Envio, na conta da Lynda.
// O CEP de origem vem do endereço cadastrado na conta (token com users-read).
// CEP_ORIGEM nos segredos, se existir, tem prioridade.
import { brindes, caixasPara, PRECO_CENTAVOS, soDigitos } from './loja.ts';

const BASE = Deno.env.get('MELHOR_ENVIO_BASE') ?? 'https://melhorenvio.com.br/api/v2';
const TOKEN = Deno.env.get('MELHOR_ENVIO_TOKEN');
// Transportadoras que a Lynda usa. Nos Correios, só SEDEX. As outras da conta (J&T etc.) ficam de fora.
const aceita = (empresa: string, servico: string) =>
  empresa === 'Loggi' || empresa === 'Jadlog' || empresa === 'Buslog' || (empresa === 'Correios' && servico === 'SEDEX');

// Serviços que podem ser postados no Melhor Ponto (hoje "Ponto Parceiro"), onde a Lynda deixa
// todos os pacotes da semana: https://centraldeajuda.melhorenvio.com.br/hc/pt-br/articles/31220422959124
const noMelhorPonto = (empresa: string, servico: string) =>
  empresa === 'Jadlog' ? servico === '.Package Centralizado' : empresa === 'Loggi' ? servico === 'Express' : true;

export type OpcaoFrete = {
  id: number;
  empresa: string;
  servico: string;
  frete_centavos: number;
  prazo_dias: number;
};

async function chamar(caminho: string, init: RequestInit = {}) {
  if (!TOKEN) throw new Error('MELHOR_ENVIO_TOKEN ausente');
  const r = await fetch(BASE + caminho, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TOKEN}`,
      'User-Agent': 'Granola Pura (pedidos@granolapura.com.br)',
    },
  });
  if (!r.ok) throw new Error(`Melhor Envio ${caminho}: ${r.status} ${await r.text()}`);
  return r.json();
}

let origemCache: { cep: string; ate: number } | null = null;

// Endereço padrão da conta (o marcado no painel); guarda por 10 minutos para não consultar a cada CEP digitado.
export async function cepOrigem(): Promise<string> {
  const fixo = soDigitos(Deno.env.get('CEP_ORIGEM'));
  if (fixo.length === 8) return fixo;
  if (origemCache && origemCache.ate > Date.now()) return origemCache.cep;

  // /me traz o endereço marcado como padrão no painel; /me/addresses não diz qual é.
  const perfil = await chamar('/me');
  let cep = soDigitos(perfil?.address?.postal_code);
  if (cep.length !== 8) {
    const resposta = await chamar('/me/addresses');
    const enderecos: any[] = Array.isArray(resposta) ? resposta : resposta.data ?? [];
    cep = soDigitos(enderecos[0]?.postal_code);
  }
  if (cep.length !== 8) throw new Error('Conta do Melhor Envio sem endereço cadastrado');

  origemCache = { cep, ate: Date.now() + 10 * 60 * 1000 };
  return cep;
}

// Recebe uma cotação do Melhor Envio por caixa e devolve o que o site mostra: o serviço
// mais barato de cada transportadora, só com postagem no Melhor Ponto. Se nenhum serviço de lá
// atender o CEP, vale qualquer um das transportadoras aceitas. Com mais de uma caixa, soma os preços e usa o maior prazo.
export function escolherOpcoes(cotacoes: any[][]): OpcaoFrete[] {
  const porCaixa = cotacoes.map((resposta) =>
    resposta
      .filter((o) => !o.error && (o.custom_price ?? o.price) && aceita(o.company?.name, o.name))
      .map((o): OpcaoFrete => ({
        id: Number(o.id),
        empresa: o.company.name,
        servico: o.name,
        frete_centavos: Math.round(Number(o.custom_price ?? o.price) * 100),
        prazo_dias: Number(o.custom_delivery_time ?? o.delivery_time),
      }))
  );

  const [primeira = [], ...demais] = porCaixa;
  const somadas = primeira.flatMap((o) => {
    const iguais = demais.map((caixa) => caixa.find((x) => x.id === o.id));
    if (iguais.includes(undefined)) return []; // o serviço precisa levar todas as caixas
    const todas = [o, ...iguais as OpcaoFrete[]];
    return [{
      ...o,
      frete_centavos: todas.reduce((soma, x) => soma + x.frete_centavos, 0),
      prazo_dias: Math.max(...todas.map((x) => x.prazo_dias)),
    }];
  }).sort((a, b) => a.frete_centavos - b.frete_centavos || a.prazo_dias - b.prazo_dias);

  const preferidas = somadas.filter((o) => noMelhorPonto(o.empresa, o.servico));
  const lista = preferidas.length ? preferidas : somadas;
  return lista.filter((o, i) => lista.findIndex((x) => x.empresa === o.empresa) === i);
}

export async function cotar(cepDestino: string, quantidade: number): Promise<OpcaoFrete[]> {
  const from = { postal_code: await cepOrigem() };
  const to = { postal_code: soDigitos(cepDestino) };
  const cotacoes = await Promise.all(caixasPara(quantidade + brindes(quantidade)).map((caixa) =>
    chamar('/me/shipment/calculate', {
      method: 'POST',
      body: JSON.stringify({
        from,
        to,
        package: {
          height: caixa.altura_cm,
          width: caixa.largura_cm,
          length: caixa.comprimento_cm,
          weight: caixa.peso_kg,
        },
        options: { insurance_value: caixa.pacotes * PRECO_CENTAVOS / 100, receipt: false, own_hand: false },
      }),
    })
  ));
  return escolherOpcoes(cotacoes.map((c) => Array.isArray(c) ? c : []));
}

// "Loggi" + "Loggi Ponto" vira "Loggi Ponto", e não "Loggi Loggi Ponto".
export const textoOpcao = (o: OpcaoFrete) =>
  o.servico.toLowerCase().startsWith(o.empresa.toLowerCase()) ? o.servico : `${o.empresa} ${o.servico}`;
// Prazo de 2 dias aparece como "2 a 4" para dar folga ao cliente (regra do Brenno).
export const textoPrazo = (o: OpcaoFrete) =>
  o.prazo_dias === 2 ? '2 a 4 dias úteis' : `até ${o.prazo_dias} ${o.prazo_dias === 1 ? 'dia útil' : 'dias úteis'}`;
