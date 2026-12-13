/**
 * Placas em movimento. Cada placa guarda a própria crosta em uma grade que gira
 * com ela, então nada se desgasta por ser copiado a cada passo. A superfície de
 * um momento é montada perguntando, para cada lugar, que placas passam por ali.
 *
 * Um ciclo de 10 Ma tem cinco passos de movimento e, no fim, o que muda
 * devagar: montanhas, separações e velocidades. O estado só usa números que
 * cabem no save, então continuar de uma foto dá o mesmo que nunca ter parado.
 */
import { calcularLimites, type Desenho, type Limites, type Par, type Passado } from './campos';
import { KM_POR_MA, MAR, MONTANHAS, PLACAS, RAIO_DA_TERRA_KM, TECTONICA as T } from './constantes';
import { media, type Continentes } from './continentes';
import { arco, degrau, limitar, mistura, ponto, soma, tamanho, unitario, vetorial, vezes } from './esfera';
import { aplicar, giroEm, inverso, juntar, matriz, PARADO, type Quat } from './giros';
import { celulaDaDirecao, celulaNaGradeMenor, reguaDe, tabelas, totalDeCelulas, type Vetor } from './grade';
import { medirPlacas, radianosPorMa, velocidadeEm, type Giro, type Placas } from './placas';
import { criarRuido, fractal } from './ruido';
import { criarSorteio } from './sorteio';
import { concluir, type Tarefa } from './tarefa';

const MAR_ABERTO = 1, CONTINENTE = 2;
/** Os números dos blocos cabem em 8 bits. */
const LIMITE_DE_BLOCOS = 255;

export interface PlacaViva {
  /** Leva um lugar da grade da placa para onde ele está hoje. */
  q: Quat;
  giro: Giro;
  /** 0 onde a placa não tem crosta, 1 oceânica, 2 continental. */
  tipo: Uint8Array<ArrayBuffer>;
  /** Momentos em Ma: quando a crosta nasceu e quando a montanha parou de subir. */
  nasceu: Int16Array<ArrayBuffer>;
  erguida: Int16Array<ArrayBuffer>;
  /** Altura média das montanhas, em m com a gravidade da Terra. */
  serra: Int16Array<ArrayBuffer>;
  /** Posição em `Estado.blocos`. */
  bloco: Uint8Array<ArrayBuffer>;
}

/** Pedaço de crosta que anda inteiro. `q` leva da grade da placa para o lugar dele no começo. */
export interface BlocoDeCrosta { placa: number; q: Quat }

export interface Evento { momentoMa: number; tipo: 'colisao' | 'separacao' | 'sumiu' }

export interface Estado {
  n: number;
  momentoMa: number;
  placas: PlacaViva[];
  blocos: BlocoDeCrosta[];
  pares: Par[];
  /** Continentes que se sobrepõem e ainda não se juntaram, com a sobreposição em km. */
  choques: { a: number; b: number; km: number }[];
  /** O que aconteceu no último ciclo. */
  eventos: Evento[];
}

/** O que existe na superfície em cada célula: a placa de cima e a célula da grade dela. */
export interface Superficie { placa: Placas; local: Int32Array }

export type Origem = Pick<Desenho, 'semente' | 'giros' | 'continentes' | 'n' | 'raio'> & { placas: Placas };
type Fixos = Pick<Origem, 'semente' | 'raio'>;

const placaVazia = (total: number, q: Quat, giro: Giro): PlacaViva => ({
  q, giro, tipo: new Uint8Array(total), nasceu: new Int16Array(total), erguida: new Int16Array(total),
  serra: new Int16Array(total), bloco: new Uint8Array(total),
});

function copiar(de: PlacaViva, l: number, para: PlacaViva, m: number, bloco: number): void {
  para.tipo[m] = de.tipo[l]!; para.nasceu[m] = de.nasceu[l]!; para.erguida[m] = de.erguida[l]!;
  para.serra[m] = de.serra[l]!; para.bloco[m] = bloco;
}

const raioEmKm = (raio = 1): number => RAIO_DA_TERRA_KM * raio;
const lugar = (d: Float32Array, k: number): Vetor => [d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!];

/** Célula em que cai a célula `k` depois do giro que começa em `i`. */
function celulaGirada(n: number, m: Float64Array, i: number, d: Float32Array, k: number): number {
  const x = d[3 * k]!, y = d[3 * k + 1]!, z = d[3 * k + 2]!;
  return celulaDaDirecao(n, m[i]! * x + m[i + 1]! * y + m[i + 2]! * z,
    m[i + 3]! * x + m[i + 4]! * y + m[i + 5]! * z, m[i + 6]! * x + m[i + 7]! * y + m[i + 8]! * z);
}

/** Altura média das montanhas que os limites de hoje sustentam, em m. A mesma conta do relevo fino no momento 0. */
function serraDosLimites(o: Origem, { forcas: f }: Limites, berco: (k: number) => Vetor): Float32Array<ArrayBuffer> {
  const torcao = criarRuido(criarSorteio(o.semente, 'relevo/torcao')), saida = new Float32Array(o.placas.length);
  for (let k = 0; k < saida.length; k++) {
    const colide = f.colide[k]!, sobe = f.sobe[k]!;
    if (!o.continentes[k] || f.limite[k]! > 1500 || (colide < 0.01 && sobe < 0.01)) continue;
    const [x, y, z] = berco(k), alcance = mistura(260, 950, f.largo[k]!);
    const l = f.limite[k]! / (1 + 0.45 * fractal(torcao, x * 5 + 60, y * 5, z * 5, 3));
    saida[k] = colide * degrau(-160, 70, l) * (1 - degrau(alcance * 0.45, alcance, l)) * MONTANHAS.mediaColisao
      + sobe * degrau(20, 170, l) * (1 - degrau(270, 620, l)) * MONTANHAS.mediaSubduccao;
  }
  return saida;
}

/** Estado do momento em que os continentes foram desenhados. */
export function* iniciar(o: Origem): Tarefa<Estado> {
  const total = totalDeCelulas(o.n), d = tabelas.direcoes(o.n);
  const limites = yield* calcularLimites({ ...o, raioKm: raioEmKm(o.raio) });
  const serra = serraDosLimites(o, limites, (k) => lugar(d, k));
  const placas = o.giros.map((giro) => placaVazia(total, PARADO, giro));
  for (let k = 0; k < total; k++) {
    const p = placas[o.placas[k]!]!;
    p.tipo[k] = o.continentes[k] ? CONTINENTE : MAR_ABERTO;
    p.nasceu[k] = -Math.round(limites.idade[k]!);
    p.serra[k] = Math.round(serra[k]!);
    p.bloco[k] = o.placas[k]!;
  }
  return {
    n: o.n, momentoMa: 0, placas, blocos: placas.map((_, placa) => ({ placa, q: PARADO })),
    pares: limites.pares, choques: [], eventos: [],
  };
}

/** Uma matriz por placa: do lugar de hoje para a grade dela, e o contrário. */
function matrizes(e: Estado): { paraPlaca: Float64Array; paraHoje: Float64Array } {
  const paraPlaca = new Float64Array(9 * e.placas.length), paraHoje = new Float64Array(9 * e.placas.length);
  e.placas.forEach((p, i) => { matriz(inverso(p.q), paraPlaca, 9 * i); matriz(p.q, paraHoje, 9 * i); });
  return { paraPlaca, paraHoje };
}

/**
 * Onde cada placa tem crosta, em uma grade 8 vezes mais grossa que a dela, com
 * folga de duas células. Evita perguntar por placas que não passam perto.
 */
type Ocupacao = Uint8Array[];
const GROSSA = 8;
const celulasGrossas = new Map<number, Uint16Array>();
/** Célula da grade grossa que contém cada célula. */
function grossaDe(n: number): Uint16Array {
  let t = celulasGrossas.get(n);
  if (!t) celulasGrossas.set(n, (t = Uint16Array.from({ length: totalDeCelulas(n) }, (_, k) => celulaNaGradeMenor(k, n, n / GROSSA))));
  return t;
}

function ocupar(e: Estado): Ocupacao {
  const grossa = grossaDe(e.n), viz = tabelas.vizinhas8(e.n / GROSSA);
  return e.placas.map(({ tipo }) => {
    let perto = new Uint8Array(viz.length / 8);
    for (let l = 0; l < tipo.length; l++) if (tipo[l]) perto[grossa[l]!] = 1;
    for (let volta = 0; volta < 2; volta++) {
      const maior = perto.slice();
      for (let g = 0; g < perto.length; g++) if (perto[g]) for (let v = 0; v < 8; v++) maior[viz[8 * g + v]!] = 1;
      perto = maior;
    }
    return perto;
  });
}

/** Placas que podem estar em cada célula da grade grossa: `P` posições por célula, e quantas valem. */
function candidatas(e: Estado, ocupacao: Ocupacao, paraPlaca: Float64Array): { lista: Uint8Array; quantas: Uint8Array } {
  const g = e.n / GROSSA, d = tabelas.direcoes(g), P = e.placas.length, quantas = new Uint8Array(totalDeCelulas(g)), lista = new Uint8Array(P * quantas.length);
  for (let k = 0; k < quantas.length; k++)
    for (let p = 0; p < P; p++)
      if (ocupacao[p]![celulaGirada(g, paraPlaca, 9 * p, d, k)]) lista[P * k + quantas[k]!++] = p;
  return { lista, quantas };
}

/** Dois continentes no mesmo lugar. `fecha` soma o encontro das placas em cada célula. */
interface Sobreposta { a: number; b: number; celulas: number[]; fecha: number }

/**
 * Monta a superfície. Com `fecha` (encontro das placas em cada lugar, em
 * cm/ano), o fundo do mar que está por baixo é engolido e as aberturas ganham
 * crosta nova. Sem ele, só cobre falhas com uma cópia da crosta ao lado.
 */
function cobrir(e: Estado, ocupacao: Ocupacao, fecha: Float32Array | null): Superficie & { sobrepostas: Sobreposta[]; cobriu: boolean } {
  const { n } = e, total = totalDeCelulas(n), d = tabelas.direcoes(n), P = e.placas.length;
  const { paraPlaca: m } = matrizes(e), { lista, quantas } = candidatas(e, ocupacao, m), grossa = grossaDe(n);
  const { bordas, palpite } = reguaDe(n), tipos = e.placas.map((p) => p.tipo);
  // Entre crostas iguais, a placa de fundo mais velho fica por baixo.
  const porBaixo = new Uint8Array(P * P);
  for (const { a, b, velha } of e.pares) porBaixo[velha * P + (velha === a ? b : a)] = 1;

  const placa = new Uint8Array(total), local = new Int32Array(total).fill(-1);
  const faltam: number[] = [], engolidas: number[] = [], sobrepostas = new Map<number, Sobreposta>();
  for (let k = 0; k < total; k++) {
    const x = d[3 * k]!, y = d[3 * k + 1]!, z = d[3 * k + 2]!;
    let dona = -1, celula = -1, tipo = 0;
    const inicio = P * grossa[k]!, fim = inicio + quantas[grossa[k]!]!;
    for (let c = inicio; c < fim; c++) {
      const p = lista[c]!;
      // O mesmo que `celulaDaDirecao`, escrito aqui porque roda milhões de vezes por ciclo.
      const i = 9 * p, X = m[i]! * x + m[i + 1]! * y + m[i + 2]! * z, Y = m[i + 3]! * x + m[i + 4]! * y + m[i + 5]! * z;
      const Z = m[i + 6]! * x + m[i + 7]! * y + m[i + 8]! * z, ax = Math.abs(X), ay = Math.abs(Y), az = Math.abs(Z);
      let face: number, a: number, b: number;
      if (ax >= ay && ax >= az) {
        if (X > 0) { face = 0; a = Y / ax; b = Z / ax; } else { face = 1; a = Z / ax; b = Y / ax; }
      } else if (ay >= az) {
        if (Y > 0) { face = 2; a = Z / ay; b = X / ay; } else { face = 3; a = X / ay; b = Z / ay; }
      } else if (Z > 0) { face = 4; a = X / az; b = Y / az; } else { face = 5; a = Y / az; b = X / az; }
      let ca = palpite[((a + 1) * 2 * n) | 0]!, cb = palpite[((b + 1) * 2 * n) | 0]!;
      if (ca < n - 1 && a >= bordas[ca + 1]!) ca++;
      if (cb < n - 1 && b >= bordas[cb + 1]!) cb++;
      const l = (face * n + cb) * n + ca;
      const dela = tipos[p]![l]!;
      if (!dela) continue;
      if (dona < 0) { dona = p; celula = l; tipo = dela; continue; }
      const vence = dela !== tipo ? dela > tipo : porBaixo[dona * P + p] === 1;
      if (fecha && fecha[k]! > T.movimentoMinimo && Math.min(dela, tipo) === MAR_ABERTO)
        engolidas.push(vence ? dona : p, vence ? celula : l);
      if (dela === CONTINENTE && tipo === CONTINENTE) {
        const a = Math.min(dona, p), b = Math.max(dona, p);
        let s = sobrepostas.get(a * 256 + b);
        if (!s) sobrepostas.set(a * 256 + b, (s = { a, b, celulas: [], fecha: 0 }));
        s.celulas.push(k);
        s.fecha += Math.max(0, fecha?.[k] ?? 0);
      }
      if (vence) { dona = p; celula = l; tipo = dela; }
    }
    if (dona < 0) { faltam.push(k); continue; }
    placa[k] = dona; local[k] = celula;
  }
  for (let q = 0; q < engolidas.length; q += 2) e.placas[engolidas[q]!]!.tipo[engolidas[q + 1]!] = 0;
  if (faltam.length) preencher(e, { placa, local }, faltam, ocupacao, m, fecha);
  return { placa, local, sobrepostas: [...sobrepostas.values()], cobriu: faltam.length > 0 };
}

/** Marca uma célula grossa e as duas voltas de vizinhas. */
function alargar(perto: Uint8Array, g: number, viz: Int32Array): void {
  for (let v = 0; v < 8; v++) {
    const o = viz[8 * g + v]!;
    for (let w = 0; w < 8; w++) perto[viz[8 * o + w]!] = 1;
  }
}

/** Cada falha fica com a placa mais próxima. A ordem por distância divide a abertura ao meio. */
function preencher(
  e: Estado, { placa, local }: Superficie, faltam: number[], ocupacao: Ocupacao, paraPlaca: Float64Array, fecha: Float32Array | null,
): void {
  const { n } = e, viz = tabelas.vizinhas(n), d = tabelas.direcoes(n), principal = e.placas.map((_, p) => {
    const i = e.blocos.findIndex((b) => b.placa === p);
    return i >= 0 ? i : novoBloco(e, p, PARADO);
  });
  const fonte = new Int32Array(placa.length).fill(-1);
  const fila: number[] = [];
  for (const k of faltam)
    for (let v = 0; v < 4; v++) {
      const o = viz[4 * k + v]!;
      if (local[o]! >= 0) { fonte[k] = o; fila.push(k); break; }
    }
  for (let i = 0; i < fila.length; i++)
    for (let v = 0; v < 4; v++) {
      const k = fila[i]!, o = viz[4 * k + v]!;
      if (local[o]! >= 0 || fonte[o]! >= 0) continue;
      fonte[o] = fonte[k]!;
      fila.push(o);
    }
  const prontas = faltam.map((k) => {
    const s = fonte[k]!, p = s < 0 ? 0 : placa[s]!, dela = e.placas[p]!;
    let terra = 0;
    for (let v = 0; v < 4; v++) {
      const o = viz[4 * k + v]!;
      if (local[o]! >= 0 && e.placas[placa[o]!]!.tipo[local[o]!] === CONTINENTE) terra++;
    }
    // Continente não cresce: só fecha um furo cercado por ele. No resto, a abertura é mar.
    const novo = s < 0 || (fecha && fecha[k]! < -T.movimentoMinimo) || (terra < 3 && dela.tipo[local[s]!] === CONTINENTE);
    const la = aplicar(paraPlaca, 9 * p, lugar(d, k)), l = celulaDaDirecao(n, ...la);
    if (novo) {
      dela.tipo[l] = MAR_ABERTO; dela.nasceu[l] = dela.erguida[l] = e.momentoMa;
      dela.serra[l] = 0; dela.bloco[l] = principal[p]!;
    } else copiar(dela, local[s]!, dela, l, dela.bloco[local[s]!]!);
    // A placa cresceu: o mapa dela também.
    alargar(ocupacao[p]!, grossaDe(n)[l]!, tabelas.vizinhas8(n / GROSSA));
    return [k, p, l] as const;
  });
  for (const [k, p, l] of prontas) { placa[k] = p; local[k] = l; }
}

/** Posição de um bloco com essa placa e esse giro. Quando os números acabam, usa o mais parecido. */
function novoBloco(e: Estado, placa: number, q: Quat): number {
  let melhor = 0, perto = -1;
  e.blocos.forEach((b, i) => {
    if (b.placa !== placa) return;
    const igual = Math.abs(b.q[0] * q[0] + b.q[1] * q[1] + b.q[2] * q[2] + b.q[3] * q[3]);
    if (igual > perto) { perto = igual; melhor = i; }
  });
  if (perto > 1 - 1e-12 || (perto >= 0 && e.blocos.length >= LIMITE_DE_BLOCOS - PLACAS.limite) || e.blocos.length >= LIMITE_DE_BLOCOS) return melhor;
  return e.blocos.push({ placa, q }) - 1;
}

/** Passa para a placa `para` a crosta de `de` marcada em `quais` (grade de `de`). Um continente nunca é coberto por mar. */
function transferir(e: Estado, de: number, para: number, quais: Uint8Array): void {
  const { n } = e, A = e.placas[de]!, B = e.placas[para]!, d = tabelas.direcoes(n);
  const deBparaA = juntar(inverso(A.q), B.q), m = new Float64Array(9), blocos = new Map<number, number>();
  matriz(deBparaA, m);
  // Só olha o círculo em volta do que muda de placa.
  let centro: Vetor = [0, 0, 0], cosseno = 1;
  for (let l = 0; l < quais.length; l++) if (quais[l]) centro = soma(centro, lugar(d, l));
  centro = unitario(centro);
  for (let l = 0; l < quais.length; l++) if (quais[l]) cosseno = Math.min(cosseno, ponto(centro, lugar(d, l)));
  const raio = Math.acos(limitar(cosseno, -1, 1)) + Math.PI / n, minimo = raio >= Math.PI ? -2 : Math.cos(raio);
  const volta = new Float64Array(9);
  matriz(inverso(deBparaA), volta);
  const [cx, cy, cz] = aplicar(volta, 0, centro);
  for (let k = 0; k < B.tipo.length; k++) {
    if (cx * d[3 * k]! + cy * d[3 * k + 1]! + cz * d[3 * k + 2]! < minimo) continue;
    const l = celulaGirada(n, m, 0, d, k);
    if (!quais[l] || !A.tipo[l] || B.tipo[k]! > A.tipo[l]!) continue;
    let b = blocos.get(A.bloco[l]!);
    if (b === undefined) blocos.set(A.bloco[l]!, (b = novoBloco(e, para, juntar(e.blocos[A.bloco[l]!]!.q, deBparaA))));
    copiar(A, l, B, k, b);
  }
  for (let l = 0; l < quais.length; l++) if (quais[l]) A.tipo[l] = 0;
}

/** Separa a crosta marcada em outra placa, com a mesma grade e o mesmo movimento. */
function separarPlaca(e: Estado, de: number, quais: Uint8Array): number {
  const A = e.placas[de]!, B = placaVazia(A.tipo.length, A.q, A.giro), nova = e.placas.length, blocos = new Map<number, number>();
  e.placas.push(B);
  for (let l = 0; l < quais.length; l++) {
    if (!quais[l] || !A.tipo[l]) continue;
    let b = blocos.get(A.bloco[l]!);
    if (b === undefined) blocos.set(A.bloco[l]!, (b = novoBloco(e, nova, e.blocos[A.bloco[l]!]!.q)));
    copiar(A, l, B, l, b);
    A.tipo[l] = 0;
  }
  // As duas continuam a história que a placa tinha com as vizinhas.
  for (const p of [...e.pares]) if (p.a === de || p.b === de)
    e.pares.push({ a: p.a === de ? p.b : p.a, b: nova, tempo: p.tempo, velha: p.velha === de ? nova : p.velha });
  return nova;
}

/** Continente ligado às células dadas, na grade da placa. */
function continenteLigado(p: PlacaViva, sementes: readonly number[], n: number): { marcas: Uint8Array; quantas: number } {
  const viz = tabelas.vizinhas(n), marcas = new Uint8Array(p.tipo.length), fila: number[] = [];
  const visitar = (l: number) => { if (p.tipo[l] === CONTINENTE && !marcas[l]) { marcas[l] = 1; fila.push(l); } };
  sementes.forEach(visitar);
  for (let i = 0; i < fila.length; i++) for (let v = 0; v < 4; v++) visitar(viz[4 * fila[i]! + v]!);
  return { marcas, quantas: fila.length };
}

/** Dois continentes se juntam: o menor passa para a placa do outro, e a borda sobe de uma vez (Cortial, 2019). */
function grudar(e: Estado, s: Sobreposta, raioKm: number): void {
  const { n } = e, d = tabelas.direcoes(n), total = totalDeCelulas(n), { paraPlaca, paraHoje } = matrizes(e);
  const ligado = (p: number) =>
    continenteLigado(e.placas[p]!, s.celulas.map((k) => celulaGirada(n, paraPlaca, 9 * p, d, k)), n);
  const A = ligado(s.a), B = ligado(s.b);
  const [de, para, menor] = A.quantas < B.quantas ? [s.a, s.b, A] as const : [s.b, s.a, B] as const;
  if (!menor.quantas) return;
  transferir(e, de, para, menor.marcas);

  const parte = menor.quantas / total, km2 = parte * 4 * Math.PI * raioKm ** 2, v = s.fecha / s.celulas.length;
  const alcance = limitar(T.alcance * Math.sqrt(v / 10) * (parte / T.placaMedia), T.alcanceMinimo, T.alcanceMaximo);
  const sobe = 1 - Math.exp((-T.coeficiente * km2 * 1000) / MONTANHAS.mediaColisao);
  const salto = Math.ceil(s.celulas.length / 80), contato = s.celulas.filter((_, i) => i % salto === 0).map((k) => lugar(d, k));
  const p = e.placas[para]!, corda = (2 * Math.sin(Math.min(Math.PI, alcance / raioKm) / 2)) ** 2;
  for (let l = 0; l < total; l++) {
    if (p.tipo[l] !== CONTINENTE) continue;
    const [x, y, z] = aplicar(paraHoje, 9 * para, lugar(d, l));
    let perto = corda;
    for (const c of contato) perto = Math.min(perto, (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2);
    const ganho = Math.max(0, MONTANHAS.mediaColisao - p.serra[l]!) * sobe * (1 - perto / corda) ** 2;
    if (ganho < 20) continue;
    p.serra[l]! += Math.round(ganho);
    p.erguida[l] = e.momentoMa;
  }
  if (parte > T.colisaoNotavel) e.eventos.push({ momentoMa: e.momentoMa, tipo: 'colisao' });
}

/** A superfície em mapas comuns, para o relevo. */
function descrever(e: Estado, s: Superficie) {
  const total = s.placa.length, idade = new Float32Array(total), serra = new Float32Array(total), gasto = new Float32Array(total);
  const bloco = new Uint8Array(total), continentes = new Uint8Array(total);
  for (let k = 0; k < total; k++) {
    const p = e.placas[s.placa[k]!]!, l = s.local[k]!;
    continentes[k] = p.tipo[l] === CONTINENTE ? 1 : 0;
    idade[k] = e.momentoMa - p.nasceu[l]!;
    serra[k] = p.serra[l]!;
    gasto[k] = 1 - Math.exp((p.erguida[l]! - e.momentoMa) / T.arredonda);
    bloco[k] = p.bloco[l]!;
  }
  return { idade: idadeDoMar(idade, continentes, e.n), serra, gasto, bloco, continentes };
}

/** Em terra, vale a idade do mar mais próximo, para a borda da plataforma não saltar. */
function idadeDoMar(idade: Float32Array<ArrayBuffer>, continentes: Continentes, n: number): Float32Array<ArrayBuffer> {
  const viz = tabelas.vizinhas(n), pronta = continentes.map((c) => 1 - c), fila: number[] = [];
  pronta.forEach((sim, k) => { if (sim) fila.push(k); });
  if (!fila.length) return idade.fill(MAR.idadeSemDorsal);
  for (let i = 0; i < fila.length; i++)
    for (let v = 0; v < 4; v++) {
      const k = fila[i]!, o = viz[4 * k + v]!;
      if (pronta[o]) continue;
      pronta[o] = 1; idade[o] = idade[k]!; fila.push(o);
    }
  return media(media(idade, viz), viz);
}

type Pedidas = NonNullable<Parameters<typeof calcularLimites>[0]['quais']>;
/** As forças que `serraDosLimites` lê. */
const DAS_SERRAS: Pedidas = ['sobe', 'colide', 'largo'];

const origemDe = (o: Fixos, e: Estado, placas: Placas, continentes: Continentes): Origem =>
  ({ semente: o.semente, raio: o.raio, n: e.n, placas, continentes, giros: e.placas.map((p) => p.giro) });

function* limitesDe(e: Estado, s: Superficie, o: Fixos, quais: Pedidas = []): Tarefa<{ limites: Limites; origem: Origem }> {
  const { idade, continentes } = descrever(e, s), origem = origemDe(o, e, s.placa, continentes);
  return { origem, limites: yield* calcularLimites({ ...origem, raioKm: raioEmKm(o.raio), quais, passado: { idade, pares: e.pares } }) };
}

/** Superfície sem falhas. Pedir de novo, ou depois de salvar e abrir, dá a mesma. */
function assentar(e: Estado): Superficie {
  const s = cobrir(e, ocupar(e), null);
  return s.cobriu ? cobrir(e, ocupar(e), null) : s;
}

/** Faz o tempo andar um ciclo. Devolve o que o ciclo seguinte e o retrato aproveitam. Altera o estado recebido. */
export function* avancarCiclo(e: Estado, o: Fixos, conhecidos?: Limites): Tarefa<{ limites: Limites | undefined; superficie: Superficie }> {
  const { n } = e, total = totalDeCelulas(n), d = tabelas.direcoes(n), raioKm = raioEmKm(o.raio), PASSOS = T.ciclo / T.passo;
  e.eventos = [];
  let ocupacao = ocupar(e);
  const limites = conhecidos ?? (yield* limitesDe(e, assentar(e), o)).limites;
  const fecha = Float32Array.from(limites.origem, (t) => (t < 0 ? 0 : limites.trechos[t]!.fecha));

  for (let passo = 0; passo < PASSOS; passo++) {
    e.momentoMa += T.passo;
    for (const p of e.placas) p.q = juntar(giroEm(p.giro, (radianosPorMa(p.giro) / (o.raio ?? 1)) * T.passo), p.q);
    const { sobrepostas } = cobrir(e, ocupacao, fecha), antes = e.choques;
    e.choques = [];
    for (const s of sobrepostas) {
      const km = (antes.find((c) => c.a === s.a && c.b === s.b)?.km ?? 0) + (s.fecha / s.celulas.length) * KM_POR_MA * T.passo;
      if (km < T.sobreposicao) { e.choques.push({ a: s.a, b: s.b, km }); continue; }
      grudar(e, s, raioKm);
      ocupacao = ocupar(e);
    }
    yield 0.2 + (0.4 * (passo + 1)) / PASSOS;
  }

  puxar(e, limites);
  for (const p of e.pares) p.tempo += T.ciclo;
  // Cada conta diz se mudou a superfície. Sem mudança, a mesma serve para a próxima.
  let s: Superficie = cobrir(e, ocupar(e), null);
  if (arrumarPedacos(e, s)) s = cobrir(e, ocupar(e), null);
  if (separarContinentes(e, s, o.semente)) s = cobrir(e, ocupar(e), null);
  if (tirarVazias(e, s)) s = cobrir(e, ocupar(e), null);
  yield 0.75;

  // As montanhas antigas se gastam, e os limites de hoje erguem as suas.
  const fim = yield* limitesDe(e, s, o, DAS_SERRAS);
  e.pares = fim.limites.pares;
  const berco = bercos(e);
  const hoje = serraDosLimites(fim.origem, fim.limites, (k) =>
    aplicar(berco, 9 * e.placas[s.placa[k]!]!.bloco[s.local[k]!]!, lugar(d, k)));
  const resta = Math.exp((-T.erosao * T.ciclo) / MONTANHAS.maxima), { paraHoje } = matrizes(e);
  const aVista = visiveis(e, s);
  e.placas.forEach((p, i) => {
    for (let l = 0; l < total; l++) {
      if (p.tipo[l] !== CONTINENTE) continue;
      const k = aVista[i]![l] ? aVista[i]![l]! - 1 : celulaGirada(n, paraHoje, 9 * i, d, l);
      const velha = p.serra[l]! * resta, nova = s.placa[k] === i ? hoje[k]! : 0;
      p.serra[l] = Math.round(Math.max(velha, nova));
      if (nova > 200 && nova >= velha) p.erguida[l] = e.momentoMa;
    }
  });
  // Os pares novos mudam quem fica por cima. Os limites só servem ao próximo ciclo se a superfície final for
  // a mesma em que foram medidos; senão ele os refaz, como faria depois de salvar e abrir.
  const final = assentar(e);
  const igual = final.placa.every((p, k) => p === s.placa[k]) && final.local.every((l, k) => l === s.local[k]);
  return { limites: igual ? fim.limites : undefined, superficie: final };
}

/** Para cada célula das placas, onde ela aparece na superfície, contado a partir de 1. Zero nas que nenhum lugar leu. */
function visiveis(e: Estado, { placa, local }: Superficie): Int32Array[] {
  const saida = e.placas.map((p) => new Int32Array(p.tipo.length));
  for (let k = 0; k < placa.length; k++) saida[placa[k]!]![local[k]!] = k + 1;
  return saida;
}

/** A placa que afunda puxa o resto dela na direção da fossa, e todas perdem um pouco de velocidade. */
function puxar(e: Estado, { trechos, desce }: Limites): void {
  const puxao = e.placas.map((): Vetor => [0, 0, 0]), quantos = e.placas.map(() => 0);
  trechos.forEach((t, i) => {
    quantos[t.eu]!++;
    if (desce[i]! > 0.1) puxao[t.eu] = soma(puxao[t.eu]!, vetorial(t.lugar, t.rumo), desce[i]!);
  });
  e.placas.forEach((p, i) => {
    if (!quantos[i] || !tamanho(p.giro)) return; // a placa que o usuário parou continua parada
    p.giro = soma(vezes(p.giro, 1 - T.freio), puxao[i]!, T.puxao / quantos[i]!);
  });
}

/** Pedaços soltos de uma placa: os grandes viram outra placa, os pequenos passam para a vizinha. */
function arrumarPedacos(e: Estado, s: Superficie): boolean {
  const { n } = e, total = s.placa.length, viz = tabelas.vizinhas(n), d = tabelas.direcoes(n), { paraHoje } = matrizes(e);
  const hoje = (p: number, l: number) => celulaGirada(n, paraHoje, 9 * p, d, l);
  const pedaco = new Int32Array(total).fill(-1), lista: { placa: number; celulas: number[] }[] = [];
  for (let k = 0; k < total; k++) {
    if (pedaco[k]! >= 0) continue;
    const celulas = [k], placa = s.placa[k]!;
    pedaco[k] = lista.length;
    for (let i = 0; i < celulas.length; i++)
      for (let v = 0; v < 4; v++) {
        const o = viz[4 * celulas[i]! + v]!;
        if (pedaco[o]! < 0 && s.placa[o] === placa) { pedaco[o] = lista.length; celulas.push(o); }
      }
    lista.push({ placa, celulas });
  }
  // Crosta oceânica escondida sob outra placa não volta mais à superfície.
  const aVista = visiveis(e, s);
  e.placas.forEach((p, i) => {
    for (let l = 0; l < total; l++) {
      if (p.tipo[l] !== MAR_ABERTO || aVista[i]![l]) continue;
      const k = hoje(i, l);
      if (s.placa[k] !== i && [0, 1, 2, 3].every((v) => s.placa[viz[4 * k + v]!] !== i)) p.tipo[l] = 0;
    }
  });
  const maior = new Map<number, number>();
  lista.forEach((p, i) => {
    const m = maior.get(p.placa);
    if (m === undefined || p.celulas.length > lista[m]!.celulas.length) maior.set(p.placa, i);
  });
  lista.forEach(({ placa, celulas }, i) => {
    if (maior.get(placa) === i) return;
    const quais = new Uint8Array(total), { tipo } = e.placas[placa]!;
    for (const k of celulas) quais[s.local[k]!] = 1;
    for (let l = 0; l < total; l++) if (tipo[l] && pedaco[hoje(placa, l)] === i) quais[l] = 1;
    if (celulas.length > T.pedacoGrande * total && e.placas.length < PLACAS.limite) { separarPlaca(e, placa, quais); return; }
    const contato = new Map<number, number>();
    for (const k of celulas)
      for (let v = 0; v < 4; v++) {
        const o = s.placa[viz[4 * k + v]!]!;
        if (o !== placa) contato.set(o, (contato.get(o) ?? 0) + 1);
      }
    const [para] = [...contato].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
    transferir(e, placa, para, quais);
  });
  return lista.length > maior.size;
}

/** Sorteia que placas se partem. Grandes e com muito continente se partem mais. */
function separarContinentes(e: Estado, s: Superficie, semente: string): boolean {
  const { n } = e, total = s.placa.length, d = tabelas.direcoes(n), quantas = e.placas.length;
  const medidas = medirPlacas(s.placa, n), celulas = e.placas.map((): number[] => []), terra = e.placas.map(() => 0);
  for (let k = 0; k < total; k++) {
    const p = s.placa[k]!;
    celulas[p]!.push(k);
    if (e.placas[p]!.tipo[s.local[k]!] === CONTINENTE) terra[p]!++;
  }
  const { paraHoje } = matrizes(e);
  for (let p = 0; p < quantas; p++) {
    const minhas = celulas[p]!, placa = e.placas[p]!;
    if (!minhas.length) continue;
    // O puxão não leva nenhuma placa além da velocidade vista na Terra.
    const v = tamanho(velocidadeEm(placa.giro, medidas[p]!.centro)), continental = terra[p]! / minhas.length;
    const maxima = continental > 0.25 ? PLACAS.maximaContinental : PLACAS.maximaOceanica;
    if (v > maxima) placa.giro = vezes(placa.giro, maxima / v);

    const sorteio = criarSorteio(semente, `tempo/${e.momentoMa}/separacao/${p}`);
    if (minhas.length < 2 * T.pedacoGrande * total || e.placas.length >= PLACAS.limite || !tamanho(placa.giro)) continue;
    const chance = 1 - Math.exp(-T.separacao * mistura(T.separacaoNoMar, 1, continental) * (medidas[p]!.parte / T.placaMedia));
    if (sorteio.proximo() >= chance) continue;
    let centros: [Vetor, Vetor] | null = null, longe = 0;
    const qualquer = () => lugar(d, minhas[sorteio.inteiro(0, minhas.length - 1)]!);
    for (let i = 0; i < 12; i++) {
      const a = qualquer(), b = qualquer(), x = arco(a, b);
      if (x > longe) { longe = x; centros = [a, b]; }
    }
    if (!centros || longe < 0.2) continue;
    const ruido = criarRuido(criarSorteio(semente, `tempo/${e.momentoMa}/fenda/${p}`)), [a, b] = centros, quais = new Uint8Array(total);
    const forca = 0.35 * Math.min(1, longe);
    let marcadas = 0, todas = 0;
    for (let l = 0; l < total; l++) {
      if (!placa.tipo[l]) continue;
      const [x, y, z] = aplicar(paraHoje, 9 * p, lugar(d, l)), f = 2.5;
      const torto: Vetor = [
        x + forca * fractal(ruido, x * f + 7, y * f, z * f, 5), y + forca * fractal(ruido, x * f, y * f + 31, z * f, 5),
        z + forca * fractal(ruido, x * f, y * f, z * f + 53, 5),
      ];
      todas++;
      if (tamanho(soma(torto, b, -1)) < tamanho(soma(torto, a, -1))) { quais[l] = 1; marcadas++; }
    }
    if (marcadas < 0.12 * todas || marcadas > 0.88 * todas) continue;
    const outra = separarPlaca(e, p, quais);
    for (const [qual, eu, ela] of [[p, a, b], [outra, b, a]] as const) {
      const longeDela = soma(eu, ela, -1), rumo = unitario(soma(longeDela, eu, -ponto(longeDela, eu)));
      e.placas[qual]!.giro = soma(e.placas[qual]!.giro, vetorial(eu, rumo), sorteio.entre(...T.afastamento));
    }
    if (continental > 0.15) e.eventos.push({ momentoMa: e.momentoMa, tipo: 'separacao' });
  }
  return e.placas.length > quantas;
}

/** Placas que quase sumiram saem da lista, e os números são refeitos sem falhas. */
function tirarVazias(e: Estado, s: Superficie): boolean {
  const contagem = e.placas.map(() => 0);
  for (const p of s.placa) contagem[p]!++;
  const ficam = e.placas.map((_, i) => i).filter((i) => contagem[i]! >= PLACAS.menorPedaco);
  for (let i = ficam.length; i < e.placas.length; i++) e.eventos.push({ momentoMa: e.momentoMa, tipo: 'sumiu' });
  const sumiram = ficam.length < e.placas.length, numero = new Map(ficam.map((velho, novo) => [velho, novo]));
  e.placas = ficam.map((i) => e.placas[i]!);

  const usados = new Set<number>();
  for (const p of e.placas) for (let l = 0; l < p.tipo.length; l++) if (p.tipo[l]) usados.add(p.bloco[l]!);
  const blocos = [...usados].sort((a, b) => a - b), novo = new Map(blocos.map((velho, i) => [velho, i]));
  e.blocos = blocos.map((i) => ({ q: e.blocos[i]!.q, placa: numero.get(e.blocos[i]!.placa)! }));
  for (const p of e.placas)
    for (let l = 0; l < p.tipo.length; l++) {
      if (p.tipo[l]) p.bloco[l] = novo.get(p.bloco[l]!)!;
      else p.nasceu[l] = p.erguida[l] = p.serra[l] = p.bloco[l] = 0;
    }
  const renumerar = <X extends { a: number; b: number }>(x: X): X[] => {
    const a = numero.get(x.a), b = numero.get(x.b);
    return a === undefined || b === undefined ? [] : [{ ...x, a: Math.min(a, b), b: Math.max(a, b) }];
  };
  e.pares = e.pares.flatMap((p) => renumerar(p).map((r) => ({ ...r, velha: numero.get(p.velha)! })));
  e.choques = e.choques.flatMap(renumerar);
  return sumiram;
}

/** Uma matriz por bloco: leva um lugar de hoje para onde ele estava no começo. */
function bercos(e: Estado): Float64Array {
  const berco = new Float64Array(9 * e.blocos.length);
  e.blocos.forEach((b, i) => matriz(juntar(b.q, inverso(e.placas[b.placa]!.q)), berco, 9 * i));
  return berco;
}

export interface Retrato {
  placas: Placas;
  giros: Giro[];
  continentes: Continentes;
  passado: Passado;
}

/** Mapas de um estado, na grade média. */
export function retratar(e: Estado, s: Superficie = assentar(e)): Retrato {
  const { continentes, ...resto } = descrever(e, s);
  return { placas: s.placa, giros: e.placas.map((p) => p.giro), continentes, passado: { ...resto, berco: bercos(e), pares: e.pares } };
}

/** O que o usuário mudou em um momento que não é o começo. */
export type Edicao = Pick<Retrato, 'placas' | 'continentes'> & { giros: readonly Giro[] };

/** Aplica o desenho do usuário sobre um estado. A crosta que ele não mudou guarda a história. */
export function editar(e: Estado, { placas: novas, giros, continentes }: Edicao, o: Fixos): Estado {
  const { n } = e, total = totalDeCelulas(n), d = tabelas.direcoes(n), s = assentar(e);
  // Cada placa nova continua a antiga com que mais se parece.
  const votos = giros.map(() => new Map<number, number>());
  novas.forEach((p, k) => votos[p]!.set(s.placa[k]!, (votos[p]!.get(s.placa[k]!) ?? 0) + 1));
  const mae = votos.map((v) => [...v].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0);
  const saida: Estado = {
    n, momentoMa: e.momentoMa, choques: [], eventos: e.eventos, blocos: [], pares: [],
    placas: giros.map((giro, i) => placaVazia(total, e.placas[mae[i]!]!.q, giro)),
  };
  const blocos = new Map<number, number>(), { paraHoje, paraPlaca } = matrizes(saida);
  const passar = (i: number, l: number, velha: PlacaViva, lv: number) => {
    const b = velha.bloco[lv]!, chave = i * 256 + b;
    let novo = blocos.get(chave);
    if (novo === undefined)
      blocos.set(chave, (novo = novoBloco(saida, i, juntar(juntar(e.blocos[b]!.q, inverso(velha.q)), saida.placas[i]!.q))));
    copiar(velha, lv, saida.placas[i]!, l, novo);
  };
  const pintar = (p: PlacaViva, l: number, k: number) => {
    const tipo = continentes[k] ? CONTINENTE : MAR_ABERTO;
    if (p.tipo[l] === tipo) return;
    p.tipo[l] = tipo; p.serra[l] = 0; p.erguida[l] = e.momentoMa; p.nasceu[l] = e.momentoMa - MAR.idadeSemDorsal;
  };
  saida.placas.forEach((p, i) => {
    const velha = e.placas[mae[i]!]!;
    for (let l = 0; l < total; l++) {
      if (!velha.tipo[l]) continue;
      const k = celulaGirada(n, paraHoje, 9 * i, d, l);
      if (novas[k] === i && s.placa[k] === mae[i]) { passar(i, l, velha, l); pintar(p, l, k); }
    }
  });
  for (let k = 0; k < total; k++) {
    const i = novas[k]!, p = saida.placas[i]!, l = celulaGirada(n, paraPlaca, 9 * i, d, k);
    if (!p.tipo[l]) passar(i, l, e.placas[s.placa[k]!]!, s.local[k]!);
    pintar(p, l, k);
  }
  for (let i = 0; i < giros.length; i++)
    for (let j = i + 1; j < giros.length; j++) {
      const antes = e.pares.find((p) => p.a === Math.min(mae[i]!, mae[j]!) && p.b === Math.max(mae[i]!, mae[j]!));
      if (antes) saida.pares.push({ a: i, b: j, tempo: antes.tempo, velha: antes.velha === mae[i] ? i : j });
    }
  tirarVazias(saida, assentar(saida));
  saida.pares = concluir(limitesDe(saida, assentar(saida), o)).limites.pares;
  return saida;
}
