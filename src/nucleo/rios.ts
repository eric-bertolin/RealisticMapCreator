/**
 * Terceira parte do relevo: a água escorre, cava vales e forma rios e lagos.
 *
 * A água de cada ponto vem da chuva calculada pelo clima. Na prévia, antes do
 * clima, a chuva é igual em todo o planeta.
 * - Caminho da água: inundação por prioridade (Barnes et al., 2014).
 * - Erosão: E = K · área^m · inclinação, resolvida de uma vez por volta
 *   (Braun e Willett, 2013).
 */
import { RAIO_DA_TERRA_KM, RIOS } from './constantes';
import { areasDaFace, direcaoDaCelula, tabelas, totalDeCelulas } from './grade';
import type { Nascente } from './retoques';
import { criarSorteio } from './sorteio';
import type { Tarefa } from './tarefa';

export interface ResultadoDosRios {
  /** Altura em metros. No lago, é a do fundo. */
  altura: Float32Array<ArrayBuffer>;
  /** Profundidade da água dos lagos, em metros. Zero fora deles. */
  lago: Float32Array<ArrayBuffer>;
  /** Para onde escorre a água de cada célula. No mar e nos lagos sem saída, −1. */
  destino: Int32Array;
  /** Água que passa por cada célula, em km² de terra com o escoamento médio da Terra. */
  drenagem: Float32Array;
}

/** Água que o clima entrega e tira, em mm por ano, para cada célula. */
export interface AguaDoClima {
  /** Parte da chuva que escorre. */
  escoamento: Float32Array;
  /** Evaporação de um lago menos a chuva que cai nele. Pode ser negativa. */
  perdaNoLago: Float32Array;
}

/** Diferença mínima de altura para a água sempre ter para onde descer, em metros. */
const DESNIVEL = 0.01;
const MAR = -1, SEM_VISITA = -2;

/** `nascentes`: água a mais em algumas células, em km² com o escoamento médio da Terra (rios desenhados no God Mode). */
export function* calcularRios(entrada: Float32Array, n: number, clima?: AguaDoClima, raio = 1, nascentes: readonly Nascente[] = []): Tarefa<ResultadoDosRios> {
  const total = totalDeCelulas(n), porFace = n * n;
  const viz = tabelas.vizinhas8(n);
  const altura = new Float32Array(entrada);
  const area = areasDaFace(n).map((a) => a * (RAIO_DA_TERRA_KM * raio) ** 2);
  const passoM = (Math.PI / 2 / n) * RAIO_DA_TERRA_KM * raio * 1000;
  yield 0.1;

  /** Altura da água se toda depressão enchesse até transbordar. */
  const cheia = new Float64Array(total);
  const destino = new Int32Array(total), ordem = new Int32Array(total), drenagem = new Float32Array(total);
  const fila = new Fila(total), lago = new Float32Array(total);
  let terras = 0;

  // A erosão nunca leva a terra para baixo do mar, então a costa é procurada uma vez só.
  const semVisita = new Int32Array(total).fill(SEM_VISITA);
  const saidas: number[] = [];
  let menor = 0;
  for (let k = 0; k < total; k++) {
    if (altura[k]! < altura[menor]!) menor = k;
    if (altura[k]! > 0) continue;
    semVisita[k] = MAR;
    for (let v = 0; v < 8; v++) if (altura[viz[8 * k + v]!]! > 0) { saidas.push(k); break; }
  }
  // Planeta sem mar: a água vai para o ponto mais baixo.
  if (altura[menor]! > 0) { semVisita[menor] = MAR; saidas.push(menor); }

  /** Água própria de cada célula. Mesmo no deserto, os vales guardam a erosão de chuvas raras. */
  const propria = (k: number, minima: number) =>
    area[k % porFace]! * (clima ? Math.max(minima, clima.escoamento[k]!) / RIOS.escoamentoDaTerra : 1);

  const escoar = (minima: number) => {
    terras = 0;
    destino.set(semVisita);
    for (const k of saidas) { cheia[k] = Math.max(0, altura[k]! + lago[k]!); fila.por(k, cheia[k]!); }
    while (fila.quantidade) {
      const k = fila.tirar(), nivel = cheia[k]!;
      if (destino[k] !== MAR) {
        ordem[terras++] = k;
        // Entre as vizinhas mais baixas, a água segue a descida mais forte.
        let melhor = 0;
        for (let v = 0; v < 8; v++) {
          const o = viz[8 * k + v]!;
          if (destino[o] === SEM_VISITA || cheia[o]! >= nivel) continue;
          const queda = (nivel - cheia[o]!) * (v < 4 ? 1 : Math.SQRT1_2);
          if (queda > melhor) { melhor = queda; destino[k] = o; }
        }
      }
      for (let v = 0; v < 8; v++) {
        const o = viz[8 * k + v]!;
        if (destino[o] !== SEM_VISITA) continue;
        destino[o] = k;
        cheia[o] = Math.max(altura[o]!, nivel + DESNIVEL);
        fila.por(o, cheia[o]!);
      }
    }
    for (let q = 0; q < terras; q++) drenagem[ordem[q]!] = propria(ordem[q]!, minima);
    for (const { celula, area: a } of nascentes) if (destino[celula] !== MAR) drenagem[celula]! += a;
    for (let q = terras - 1; q >= 0; q--) {
      const k = ordem[q]!, o = destino[k]!;
      if (destino[o] !== MAR) drenagem[o]! += drenagem[k]!;
    }
  };

  for (let volta = 0; volta < RIOS.voltas; volta++) {
    escoar(RIOS.escoamentoDaErosao);
    yield 0.1 + (0.8 * (volta + 0.6)) / (RIOS.voltas + 0.6);
    for (let q = 0; q < terras; q++) {
      const k = ordem[q]!, o = destino[k]!;
      // Depressões rasas enchem de sedimento e somem; as fundas só em parte, e viram lagos.
      const funda = cheia[k]! - altura[k]!;
      if (funda > RIOS.lagoMinimo) { altura[k]! += RIOS.sedimento * funda; continue; }
      const f = (RIOS.forca * Math.sqrt(drenagem[k]! * 1e6)) / passoM;
      const base = Math.max(0, altura[o]!);
      altura[k] = Math.max((cheia[k]! + f * base) / (1 + f), 0.5);
    }
    // A terra solta das encostas desce um pouco para os vales.
    for (let q = 0; q < terras; q++) {
      const k = ordem[q]!, h = altura[k]!;
      let s = 0;
      for (let v = 0; v < 4; v++) s += Math.max(0, altura[viz[8 * k + v]!]!);
      if (h > s / 4) altura[k] = Math.max(0.5, h + 0.12 * (s / 4 - h));
    }
  }
  // Onde evapora mais do que chega, o lago encolhe e perde a saída. A água em
  // volta passa a descer para ele, então o caminho é refeito uma vez.
  for (let volta = 0; volta < 2; volta++) {
    escoar(0);
    for (let q = 0; q < terras; q++) {
      const k = ordem[q]!, funda = cheia[k]! - altura[k]!;
      lago[k] = funda > RIOS.lagoMinimo ? funda : 0;
    }
    if (!clima || !equilibrarLagos(clima, volta === 0)) break;
  }
  for (let q = 0; q < terras; q++) {
    const k = ordem[q]!;
    if (cheia[k]! - altura[k]! <= RIOS.lagoMinimo) altura[k] = cheia[k]!;
  }

  /** Refaz a soma da água descontando a evaporação dos lagos. Diz se algum perdeu a saída. */
  function equilibrarLagos({ perdaNoLago }: AguaDoClima, abrirCaminho: boolean): boolean {
    const dono = new Int32Array(total).fill(-1), saldo = new Map<number, number>(), celulas = new Map<number, number[]>();
    for (let q = 0; q < terras; q++) {
      const k = ordem[q]!, o = destino[k]!;
      drenagem[k] = lago[k] ? 0 : propria(k, 0);
      if (!lago[k]) continue;
      const d = o >= 0 && dono[o]! >= 0 ? dono[o]! : k;
      dono[k] = d;
      if (d === k) { saldo.set(d, 0); celulas.set(d, []); }
      celulas.get(d)!.push(k);
      saldo.set(d, saldo.get(d)! - (area[k % porFace]! * perdaNoLago[k]!) / RIOS.escoamentoDaTerra);
    }
    let fechou = false;
    for (let q = terras - 1; q >= 0; q--) {
      const k = ordem[q]!, o = destino[k]!, d = dono[k]!;
      if (d === k) {
        drenagem[k] = Math.max(0, saldo.get(d)!);
        if (saldo.get(d)! < 0) { encolher(celulas.get(d)!, saldo.get(d)!, perdaNoLago, abrirCaminho); fechou = true; }
      }
      if (d >= 0 && d !== k) continue;
      if (destino[o] === MAR) continue;
      if (dono[o]! >= 0) saldo.set(dono[o]!, saldo.get(dono[o]!)! + drenagem[k]!);
      drenagem[o]! += drenagem[k]!;
    }
    return fechou;
  }

  /** Baixa o nível até a evaporação igualar a água que chega. */
  function encolher(celulas: number[], falta: number, perdaNoLago: Float32Array, abrirCaminho: boolean): void {
    const perde = (k: number) => Math.max(0, (area[k % porFace]! * perdaNoLago[k]!) / RIOS.escoamentoDaTerra);
    celulas.sort((a, b) => lago[b]! - lago[a]!);
    let chega = falta;
    for (const k of celulas) chega += perde(k);
    let q = 0;
    for (let gasto = 0; q < celulas.length; q++) if ((gasto += perde(celulas[q]!)) > chega) break;
    const baixa = q < celulas.length ? lago[celulas[q]!]! : 0;
    celulas.forEach((k) => { lago[k] = Math.max(0, lago[k]! - baixa); });
    if (!abrirCaminho) return;
    // Sem nenhuma célula cheia, a água some no ponto mais fundo.
    for (const k of celulas) if (lago[k] || k === celulas[0]) { semVisita[k] = MAR; saidas.push(k); }
  }
  return { altura, lago, destino, drenagem };
}

/** Escolha: menor parte da água que ainda muda o nível. Com menos, o chão ficaria alto demais em relação ao ar. */
const RESTO_MINIMO = 0.05;

/** Alturas contadas a partir do nível novo do mar, depois de perder parte da água. */
export function baixarMar(altura: Float32Array<ArrayBuffer>, n: number, restante: number): Float32Array<ArrayBuffer> {
  if (restante >= 1) return altura;
  const area = areasDaFace(n), volume = (nivel: number) => {
    let v = 0;
    for (let k = 0; k < altura.length; k++) if (altura[k]! < nivel) v += (nivel - altura[k]!) * area[k % area.length]!;
    return v;
  };
  const alvo = volume(0) * Math.max(RESTO_MINIMO, restante);
  let fundo = -20_000, topo = 0;
  for (let volta = 0; volta < 20; volta++) {
    const meio = (fundo + topo) / 2;
    if (volume(meio) > alvo) topo = meio; else fundo = meio;
  }
  return altura.map((h) => h - topo);
}

export const NUMEROS_POR_TRECHO = 9;

/** Área drenada, em km², a partir da qual o rio aparece na grade de lado `n`. A exportação usa a mesma. */
export function areaDoRio(n: number, raio = 1): number {
  const celulaKm2 = (4 * Math.PI * (RAIO_DA_TERRA_KM * raio) ** 2) / totalDeCelulas(n);
  return Math.max(RIOS.areaVisivel * Math.min(1, raio ** 2), celulaKm2 * 5);
}

/**
 * Trechos de rio prontos para desenhar: direção e altura das duas pontas e a
 * área drenada. As curvas saem de um pequeno desvio fixo em cada célula.
 */
export function trechosDeRio(semente: string, n: number, r: ResultadoDosRios, raio = 1): Float32Array<ArrayBuffer> {
  const porFace = n * n, minima = areaDoRio(n, raio);
  const chave = criarSorteio(semente, 'rios/curvas').inteiro(1, 2 ** 31) | 1;
  const desvio = (k: number, eixo: number) => {
    let a = Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(eixo, 0x85ebca6b) ^ chave;
    a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d);
    a = Math.imul(a ^ (a >>> 12), 0x297a2d39);
    return ((a >>> 8) / 2 ** 24 - 0.5) * 0.7;
  };

  const rios: number[] = [], maiorAfluente = new Map<number, number>();
  for (let k = 0; k < r.altura.length; k++) {
    if (r.destino[k]! < 0 || r.drenagem[k]! < minima) continue;
    rios.push(k);
    const o = r.destino[k]!, atual = maiorAfluente.get(o);
    if (atual === undefined || r.drenagem[k]! > r.drenagem[atual]!) maiorAfluente.set(o, k);
  }
  const lugar = (k: number): [number, number, number] => {
    const d: [number, number, number] = [0, 0, 0];
    const face = Math.floor(k / porFace), resto = k - face * porFace, j = Math.floor(resto / n);
    direcaoDaCelula(n, face, resto - j * n + desvio(k, 1), j + desvio(k, 2), d);
    return d;
  };
  // Cada ponto é puxado para o anterior e o seguinte, o que tira os cantos de 45°.
  const suave = (k: number): [number, number, number] => {
    const p = lugar(k), acima = maiorAfluente.get(k);
    if (r.destino[k]! < 0 || acima === undefined) return p;
    const b = lugar(r.destino[k]!), c = lugar(acima);
    const x = 2 * p[0] + b[0] + c[0], y = 2 * p[1] + b[1] + c[1], z = 2 * p[2] + b[2] + c[2];
    const t = Math.hypot(x, y, z);
    return [x / t, y / t, z / t];
  };
  const superficie = (k: number) => Math.max(0, r.altura[k]! + r.lago[k]!);
  const saida: number[] = [];
  for (const k of rios) {
    const o = r.destino[k]!;
    if (r.lago[k]! > 0 && r.lago[o]! > 0) continue;
    saida.push(...suave(k), superficie(k), ...suave(o), superficie(o), r.drenagem[k]!);
  }
  return Float32Array.from(saida);
}

/** Fila que entrega sempre a célula mais baixa (monte binário). */
class Fila {
  quantidade = 0;
  #celula: Int32Array;
  #nivel: Float64Array;

  constructor(total: number) {
    this.#celula = new Int32Array(total + 1);
    this.#nivel = new Float64Array(total + 1);
  }

  por(celula: number, nivel: number): void {
    const c = this.#celula, v = this.#nivel;
    let i = ++this.quantidade;
    while (i > 1) {
      const p = i >> 1;
      if (v[p]! <= nivel) break;
      c[i] = c[p]!; v[i] = v[p]!;
      i = p;
    }
    c[i] = celula; v[i] = nivel;
  }

  tirar(): number {
    const c = this.#celula, v = this.#nivel, topo = c[1]!;
    const celula = c[this.quantidade]!, nivel = v[this.quantidade]!;
    const q = --this.quantidade;
    let i = 1;
    for (;;) {
      let f = 2 * i;
      if (f > q) break;
      if (f < q && v[f + 1]! < v[f]!) f++;
      if (v[f]! >= nivel) break;
      c[i] = c[f]!; v[i] = v[f]!;
      i = f;
    }
    if (q) { c[i] = celula; v[i] = nivel; }
    return topo;
  }
}
