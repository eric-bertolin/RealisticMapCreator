/**
 * Primeira parte do relevo, na grade média: o que acontece em cada limite de
 * placas, a idade do fundo do mar e onde ficam os vulcões.
 *
 * O desenho fica parado. As forças são calculadas como se as placas já
 * estivessem se movendo assim há muito tempo.
 */
import { KM_POR_MA, MAR, MONTANHAS, RAIO_DA_TERRA_KM } from './constantes';
import { media, type Continentes } from './continentes';
import { arco, degrau, girar, limitar, mistura, ponto, soma, unitario, vezes } from './esfera';
import { celulaDaDirecao, comMoldura, tabelas, totalDeCelulas, type Vetor } from './grade';
import { radianosPorMa, velocidadeEm, type Giro, type Placas } from './placas';
import { criarRuido, fractal } from './ruido';
import { criarSorteio } from './sorteio';
import type { Tarefa } from './tarefa';

/** Escolhas do usuário que definem o relevo. */
export interface Desenho {
  semente: string;
  /** Planeta sem placas móveis: o relevo vem de vulcões e crateras. */
  crostaUnica: boolean;
  placas: Placas | null;
  giros: readonly Giro[];
  continentes: Continentes;
  /** Permite que vulcões criem ilhas fora do desenho. */
  ilhas: boolean;
  /** Células por lado da grade do desenho. */
  n: number;
  /** Em relação à Terra. Sem eles, vale 1. */
  raio?: number;
  gravidade?: number;
}

/** Campos com moldura, lidos pelo relevo fino. Distâncias em km; intensidades de 0 a 1. */
export interface Campos {
  n: number;
  /** Distância até a costa: positiva em terra, negativa no mar. */
  costa: Float32Array;
  /** Distância até o limite de placas mais próximo. */
  limite: Float32Array;
  /** Esta placa fica por cima e ganha vulcões. */
  sobe: Float32Array;
  /** Esta placa afunda e forma a fossa. */
  desce: Float32Array;
  /** Dois continentes se chocam. */
  colide: Float32Array;
  /** No choque, 1 para o lado que vira planalto largo. */
  largo: Float32Array;
  /** As placas se afastam. */
  abre: Float32Array;
  /** Profundidade do fundo do mar pela idade, em metros. */
  fundo: Float32Array;
  /** Só depois que a linha do tempo avança. `bloco` e `berco` como em `Passado`; todos com moldura, menos `berco`. */
  historia?: { serra: Float32Array; gasto: Float32Array; bloco: Uint8Array; berco: Float64Array };
}

/** Vulcão ou cratera: direção (3), raio em km, altura em m. Cratera tem altura negativa. */
export type Marcos = Float32Array;
export const NUMEROS_POR_MARCO = 5;

export interface ResultadoDosCampos {
  campos: Campos;
  marcos: Marcos;
  /** Idade da crosta oceânica em Ma. Em terra, e na crosta única, vale 0. */
  idade: Uint8Array;
  /** Maior encontro e maior abertura entre placas, em cm/ano. */
  encontro: number;
  abertura: number;
}

/** Um trecho de limite visto por uma das duas placas. */
export interface Trecho {
  celula: number;
  eu: number;
  lugar: Vetor;
  /** Direção desta placa para a outra. */
  rumo: Vetor;
  outra: number;
  /** Aproximação (positiva) ou afastamento (negativo), em cm/ano. */
  fecha: number;
  /** Parte continental deste lado e do outro. */
  minha: number;
  dela: number;
}

const FORCAS = ['sobe', 'desce', 'colide', 'largo', 'abre'] as const;

/** O que o planeta já viveu, na grade média. Sem ele, o relevo supõe placas que se movem assim há muito tempo. */
export interface Passado {
  /** Idade do fundo do mar, em Ma. Em terra, a do mar mais próximo. */
  idade: Float32Array;
  /** Altura média das montanhas já erguidas, em m com a gravidade da Terra, e quanto já se gastaram, de 0 a 1. */
  serra: Float32Array;
  gasto: Float32Array;
  /** Pedaço de crosta de cada célula. */
  bloco: Uint8Array;
  /** 9 números por pedaço: leva um lugar de hoje para onde ele estava no começo. */
  berco: Float64Array;
  pares: readonly Par[];
}

/** Duas placas que se encostam. */
export interface Par {
  a: number; b: number;
  /** Há quanto tempo se encostam, em Ma. */
  tempo: number;
  /** A placa de fundo mais velho, que afunda quando as duas são iguais. */
  velha: number;
}

export type Forcas = Record<(typeof FORCAS)[number] | 'limite', Float32Array<ArrayBuffer>>;

export interface Limites {
  forcas: Forcas;
  idade: Float32Array<ArrayBuffer>;
  trechos: Trecho[];
  /** Trecho mais próximo de cada célula, ou −1. */
  origem: Int32Array;
  /** Quanto a placa de cada trecho afunda, de 0 a 1. */
  desce: Float32Array;
  pares: Par[];
  encontro: number;
  abertura: number;
}

type PedidoDosLimites = Pick<Desenho, 'semente' | 'giros' | 'continentes' | 'n'> & {
  placas: Placas; raioKm: number; passado?: Pick<Passado, 'idade' | 'pares'> | undefined;
  /** Forças necessárias em cada célula. Sem a lista, todas: elas custam metade do tempo. */
  quais?: readonly (typeof FORCAS)[number][];
};

/** Encontro de placas: forças em cada célula, e idade do fundo do mar quando ela ainda não é conhecida. */
export function* calcularLimites({ placas, giros, continentes, n, semente, raioKm, passado, quais = FORCAS }: PedidoDosLimites): Tarefa<Limites> {
  const total = totalDeCelulas(n), d = tabelas.direcoes(n), viz = tabelas.vizinhas(n);
  const vazio = () => new Float32Array(total);
  const forcas: Forcas = { limite: vazio().fill(20_000), sobe: vazio(), desce: vazio(), colide: vazio(), largo: vazio(), abre: vazio() };
  let encontro = 0, abertura = 0;
  let terra = Float32Array.from(continentes);
  for (let volta = 0; volta < 5; volta++) terra = media(terra, viz);
  const trechos = acharTrechos(placas, giros, terra, n);
  yield 0.4;

  const { origem, distancia } = maisProximo(trechos, placas, n, raioKm, () => true);
  let idade: Float32Array<ArrayBuffer>;
  if (passado) idade = new Float32Array(passado.idade);
  else {
    idade = vazio();
    const ruido = criarRuido(criarSorteio(semente, 'relevo/idade'));
    const dorsais = maisProximo(trechos, placas, n, raioKm, (t) =>
      -t.fecha > MAR.aberturaMinima && Math.min(t.minha, t.dela) < 0.5);
    for (let k = 0; k < total; k++) {
      const t = dorsais.origem[k]!;
      const semDorsal = MAR.idadeSemDorsal + 160 * fractal(ruido, d[3 * k]! * 2, d[3 * k + 1]! * 2, d[3 * k + 2]! * 2, 3);
      // Cada lado recebe metade da crosta nova.
      const pelaDorsal = t < 0 ? Infinity : dorsais.distancia[k]! / ((-trechos[t]!.fecha / 2) * KM_POR_MA);
      idade[k] = limitar(Math.min(pelaDorsal, semDorsal), 0, MAR.idadeMaxima);
    }
    for (let volta = 0; volta < 2; volta++) idade = media(idade, viz);
  }
  yield 0.6;

  // Cada par de placas tem a própria história: há quanto tempo se encontra e qual afunda.
  const pares = new Map<number, Par & { idades: [number, number]; novo: boolean }>();
  for (const p of passado?.pares ?? []) pares.set(p.a * 256 + p.b, { ...p, idades: [0, 0], novo: false });
  const encostam = new Set<number>();
  const par = (t: Trecho) => {
    const eu = placas[t.celula]!, a = Math.min(eu, t.outra), b = Math.max(eu, t.outra), chave = a * 256 + b;
    let p = pares.get(chave);
    if (!p) {
      const tempo = passado ? 0 : criarSorteio(semente, `relevo/par/${a}-${b}`).entre(MONTANHAS.tempoMinimo, MONTANHAS.tempoMaximo);
      pares.set(chave, (p = { a, b, tempo, velha: b, idades: [0, 0], novo: true }));
    }
    encostam.add(chave);
    return p;
  };
  for (const t of trechos) par(t).idades[placas[t.celula]! < t.outra ? 0 : 1] += idade[t.celula]!;
  for (const p of pares.values()) if (p.novo) p.velha = p.idades[0] > p.idades[1] ? p.a : p.b;
  const doTrecho = trechos.map((t) => {
    encontro = Math.max(encontro, t.fecha);
    abertura = Math.max(abertura, -t.fecha);
    const p = par(t), maisVelha = p.velha === placas[t.celula];
    // A crosta oceânica afunda sob a continental. Entre iguais, afunda a mais velha.
    const afunda = degrau(0.15, 0.85, 0.5 + 1.2 * (t.dela - t.minha) + (maisVelha ? 0.3 : -0.3));
    const choque = degrau(0.35, 0.75, t.minha) * degrau(0.35, 0.75, t.dela);
    const cresce = (alvo: number) => t.fecha <= 0 ? 0
      : 1 - Math.exp((-MONTANHAS.elevacaoPorMa * (t.fecha / 10) * p.tempo) / alvo);
    const subducao = cresce(MONTANHAS.mediaSubduccao) * (1 - choque);
    return {
      sobe: subducao * (1 - afunda), desce: subducao * afunda,
      colide: cresce(MONTANHAS.mediaColisao) * choque,
      largo: 1 - afunda, abre: limitar(-t.fecha / 4, 0, 1),
    };
  });
  if (quais.length) for (let k = 0; k < total; k++) {
    const t = origem[k]!;
    if (t < 0) continue;
    // O limite passa entre duas células: o centro da mais próxima já fica a meio passo dele.
    forcas.limite[k] = Math.max(0, distancia[k]! - 15);
    for (const nome of quais) forcas[nome][k] = doTrecho[t]![nome];
  }
  for (const nome of quais) forcas[nome] = suavizarPorPlaca(forcas[nome], placas, viz, 6);
  return {
    forcas, idade, trechos, origem, desce: Float32Array.from(doTrecho, (f) => f.desce), encontro, abertura,
    pares: [...encostam].sort((a, b) => a - b).map((c) => pares.get(c)!).map(({ a, b, tempo, velha }) => ({ a, b, tempo, velha })),
  };
}

export function* calcularCampos(o: Desenho & { passado?: Passado | undefined }): Tarefa<ResultadoDosCampos> {
  const { n } = o, total = totalDeCelulas(n), raioKm = RAIO_DA_TERRA_KM * (o.raio ?? 1);
  const d = tabelas.direcoes(n), vazio = () => new Float32Array(total);

  const costa = distanciaDaCosta(o.continentes, n, raioKm);
  yield 0.2;

  const placas = o.crostaUnica ? null : o.placas;
  let forcas: Forcas, fundo = vazio(), idade = vazio(), encontro = 0, abertura = 0;
  if (placas) {
    const limites = yield* calcularLimites({ ...o, placas, raioKm });
    ({ forcas, idade, encontro, abertura } = limites);
    for (let k = 0; k < total; k++) fundo[k] = MAR.profundidade(idade[k]!);
  } else {
    forcas = { limite: vazio().fill(20_000), sobe: vazio(), desce: vazio(), colide: vazio(), largo: vazio(), abre: vazio() };
    const ruido = criarRuido(criarSorteio(o.semente, 'relevo/idade'));
    for (let k = 0; k < total; k++)
      fundo[k] = 4300 + 900 * fractal(ruido, d[3 * k]! * 2, d[3 * k + 1]! * 2, d[3 * k + 2]! * 2, 4);
  }
  yield 0.8;

  const marcos = placas ? pontosQuentes(o, placas, costa) : vulcoesECrateras(o, costa);
  const saida = { n, costa: comMoldura(costa, n), fundo: comMoldura(fundo, n) } as Campos;
  for (const nome of ['limite', ...FORCAS] as const) saida[nome] = comMoldura(forcas[nome], n);
  if (o.passado) {
    const { serra, gasto, bloco, berco } = o.passado;
    saida.historia = {
      serra: comMoldura(serra, n), gasto: comMoldura(gasto, n), berco,
      bloco: Uint8Array.from(tabelas.origemComMoldura(n), (k) => bloco[k]!),
    };
  }
  return {
    campos: saida, marcos, encontro, abertura,
    idade: Uint8Array.from(idade, (v, k) => (o.continentes[k] ? 0 : Math.min(255, Math.round(v)))),
  };
}

function distanciaDaCosta(continentes: Continentes, n: number, raioKm: number): Float32Array<ArrayBuffer> {
  const viz = tabelas.vizinhas(n), d = tabelas.direcoes(n);
  const fontes: { celula: number; lugar: Vetor }[] = [];
  for (let k = 0; k < continentes.length; k++)
    for (let v = 0; v < 4; v++) {
      const o = viz[4 * k + v]!;
      if (continentes[o] !== continentes[k]) fontes.push({ celula: k, lugar: meio(d, k, o) });
    }
  const { distancia } = maisProximo(fontes, continentes, n, raioKm, () => true);
  return distancia.map((x, k) => (continentes[k] ? x : -x));
}

const meio = (d: Float32Array, a: number, b: number): Vetor =>
  unitario([d[3 * a]! + d[3 * b]!, d[3 * a + 1]! + d[3 * b + 1]!, d[3 * a + 2]! + d[3 * b + 2]!]);

/**
 * Fonte mais próxima de cada célula e a distância até ela, em km. Só caminha
 * por células com o mesmo valor em `regiao`.
 */
function maisProximo<F extends { celula: number; lugar: Vetor }>(
  fontes: readonly F[], regiao: ArrayLike<number>, n: number, raioKm: number, serve: (f: F) => boolean,
): { origem: Int32Array; distancia: Float32Array<ArrayBuffer> } {
  const d = tabelas.direcoes(n), viz = tabelas.vizinhas(n), total = totalDeCelulas(n);
  const origem = new Int32Array(total).fill(-1);
  // Precisão dupla: com a simples, o arredondamento faz a mesma fonte parecer sempre mais perto.
  const corda = new Float64Array(total).fill(Infinity);
  const naFila = new Uint8Array(total);
  let fila: number[] = [];
  const tentar = (k: number, f: number) => {
    const p = fontes[f]!.lugar;
    const e = (d[3 * k]! - p[0]) ** 2 + (d[3 * k + 1]! - p[1]) ** 2 + (d[3 * k + 2]! - p[2]) ** 2;
    if (e >= corda[k]! - 1e-7) return;
    corda[k] = e;
    origem[k] = f;
    if (!naFila[k]) { naFila[k] = 1; fila.push(k); }
  };
  fontes.forEach((f, i) => { if (serve(f)) tentar(f.celula, i); });
  while (fila.length) {
    const agora = fila;
    fila = [];
    for (const k of agora) naFila[k] = 0;
    for (const k of agora)
      for (let v = 0; v < 4; v++) {
        const o = viz[4 * k + v]!;
        if (regiao[o] === regiao[k]) tentar(o, origem[k]!);
      }
  }
  return {
    origem,
    distancia: Float32Array.from(corda, (e) =>
      e === Infinity ? 20_000 : 2 * Math.asin(Math.min(1, Math.sqrt(e) / 2)) * raioKm),
  };
}

function acharTrechos(placas: Placas, giros: readonly Giro[], terra: Float32Array, n: number): Trecho[] {
  const d = tabelas.direcoes(n), viz = tabelas.vizinhas(n), passo = Math.PI / 2 / n;
  const trechos: Trecho[] = [];
  for (let k = 0; k < placas.length; k++)
    for (let v = 0; v < 4; v++) {
      const o = viz[4 * k + v]!, eu = placas[k]!, outra = placas[o]!;
      if (eu === outra) continue;
      const lugar = meio(d, k, o);
      // A grade é feita de quadrados. O rumo real do limite sai das placas em volta.
      const reto = unitario([d[3 * o]! - d[3 * k]!, d[3 * o + 1]! - d[3 * k + 1]!, d[3 * o + 2]! - d[3 * k + 2]!]);
      let rumo: Vetor = vezes(reto, 0.5);
      for (const raio of [1.5, 3])
        for (let g = 0; g < 12; g++) {
          const para = girar(reto, lugar, (g * Math.PI) / 6);
          const p = placas[celulaDaDirecao(n, ...soma(lugar, para, raio * passo))];
          rumo = soma(rumo, para, p === outra ? 1 : p === eu ? -1 : 0);
        }
      rumo = unitario(rumo);
      const aproximacao = soma(velocidadeEm(giros[eu]!, lugar), velocidadeEm(giros[outra]!, lugar), -1);
      const terraEm = (s: number) => terra[celulaDaDirecao(n, ...soma(lugar, rumo, s * 1.6 * passo))]!;
      trechos.push({
        celula: k, eu, lugar, rumo, outra, fecha: ponto(aproximacao, rumo), minha: terraEm(-1), dela: terraEm(1),
      });
    }
  return trechos;
}

/** Média com as vizinhas da mesma placa, para os efeitos mudarem aos poucos ao longo do limite. */
function suavizarPorPlaca(
  campo: Float32Array, placas: Placas, viz: Int32Array, voltas: number,
): Float32Array<ArrayBuffer> {
  let atual = new Float32Array(campo), outro = new Float32Array(campo.length);
  for (let volta = 0; volta < voltas; volta++) {
    for (let k = 0; k < atual.length; k++) {
      let s = atual[k]!, q = 1;
      for (let v = 0; v < 4; v++) {
        const o = viz[4 * k + v]!;
        if (placas[o] === placas[k]) { s += atual[o]!; q++; }
      }
      outro[k] = s / q;
    }
    [atual, outro] = [outro, atual];
  }
  return atual;
}

const sortearLugar = (s: { entre(a: number, b: number): number }): Vetor => {
  const y = s.entre(-1, 1), a = s.entre(0, 2 * Math.PI), r = Math.sqrt(1 - y * y);
  return [r * Math.cos(a), y, r * Math.sin(a)];
};

/**
 * Pontos quentes: o vulcão fica parado e a placa passa por cima, deixando uma
 * fila de ilhas cada vez mais velhas e afundadas, como no Havaí.
 */
function pontosQuentes(o: Desenho, placas: Placas, costa: Float32Array): Marcos {
  const s = criarSorteio(o.semente, 'relevo/pontosQuentes');
  const marcos: number[] = [];
  const quantos = s.inteiro(6, 12), raioKm = RAIO_DA_TERRA_KM * (o.raio ?? 1);
  for (let i = 0; i < quantos; i++) {
    const fonte = sortearLugar(s), forca = s.entre(0.6, 1);
    const tremor = criarSorteio(o.semente, `relevo/pontoQuente/${i}`);
    const placa = placas[celulaDaDirecao(o.n, ...fonte)]!, giro = o.giros[placa]!;
    const eixo = unitario(giro), ritmo = radianosPorMa(giro) / (o.raio ?? 1);
    let anterior: Vetor | null = null;
    for (let idade = 0; idade <= 60; idade += 2) {
      const p = girar(fonte, eixo, ritmo * idade);
      const celula = celulaDaDirecao(o.n, ...p);
      if (placas[celula] !== placa) break;
      if (anterior && arco(anterior, p) * raioKm < 130) continue;
      anterior = p;
      const lugar = unitario(soma(p, sortearLugar(tremor), 0.006));
      const raio = tremor.entre(70, 130) * forca;
      // Altura medida a partir do fundo do mar; em terra o vulcão é só um monte.
      const altura = costa[celula]! > 0 ? tremor.entre(400, 1500) * forca
        : tremor.entre(5200, 7200) * forca * Math.exp(-idade / 45);
      marcos.push(...lugar, raio, altura);
    }
  }
  return Float32Array.from(marcos);
}

/** Crosta única: poucos vulcões enormes, que crescem parados, e crateras já gastas. */
function vulcoesECrateras(o: Desenho, costa: Float32Array): Marcos {
  const s = criarSorteio(o.semente, 'relevo/crostaUnica');
  const d = tabelas.direcoes(o.n);
  const marcos: number[] = [], terras: number[] = [];
  costa.forEach((c, k) => { if (c > 100) terras.push(k); });
  const quantos = s.inteiro(9, 18);
  for (let i = 0; i < quantos; i++) {
    const t = terras.length && s.proximo() < 0.75 ? terras[s.inteiro(0, terras.length - 1)]! : -1;
    const p: Vetor = t < 0 ? sortearLugar(s) : [d[3 * t]!, d[3 * t + 1]!, d[3 * t + 2]!];
    const raio = mistura(150, 480, s.proximo() ** 1.5);
    marcos.push(...p, raio, raio * s.entre(14, 20));
  }
  for (let i = 0; i < 260; i++) {
    // Para cada cratera grande existem muitas pequenas.
    const raio = Math.min(320, 34 * (1 - s.proximo()) ** -0.6);
    const p = sortearLugar(s);
    if (costa[celulaDaDirecao(o.n, ...p)]! > raio * 0.5) marcos.push(...p, raio, -Math.min(2600, 500 + raio * 9));
  }
  return Float32Array.from(marcos);
}
