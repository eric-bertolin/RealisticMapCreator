/**
 * Trocas entre células vizinhas, para calor, vento e umidade. Tudo é medido em
 * uma esfera de raio 1. O que sai de uma célula entra na outra, então as
 * quantidades se conservam, inclusive nas emendas entre as faces do cubo.
 */
import { direcaoDaCelula, tabelas, totalDeCelulas } from './grade';
import { arco, lesteNorte, ponto, soma, unitario, vetorial, vezes } from './esfera';
import type { Vetor } from './grade';

export interface Malha {
  n: number;
  total: number;
  /** Centro de cada célula, 3 números. */
  d: Float32Array;
  /** Quatro vizinhas por célula. */
  viz: Int32Array;
  area: Float32Array;
  /** Comprimento da borda com cada vizinha, e distância até o centro dela. */
  borda: Float32Array;
  distancia: Float32Array;
  /** Direção de saída em cada borda, 3 números por borda. */
  saida: Float32Array;
  /** Quanto a diferença com cada vizinha pesa na inclinação, 3 números por borda. */
  plano: Float32Array;
}

const prontas = new Map<number, Malha>();

export function malhaDe(n: number): Malha {
  const pronta = prontas.get(n);
  if (pronta) return pronta;
  const total = totalDeCelulas(n), d = tabelas.direcoes(n), viz = tabelas.vizinhas(n);
  const m: Malha = {
    n, total, d, viz, area: new Float32Array(total), borda: new Float32Array(4 * total),
    distancia: new Float32Array(4 * total), saida: new Float32Array(12 * total), plano: new Float32Array(12 * total),
  };
  const canto = (face: number, i: number, j: number): Vetor => {
    const s: [number, number, number] = [0, 0, 0];
    direcaoDaCelula(n, face, i - 0.5, j - 0.5, s);
    return s;
  };
  const areaDoTriangulo = (a: Vetor, b: Vetor, c: Vetor) =>
    2 * Math.atan2(Math.abs(ponto(a, vetorial(b, c))), 1 + ponto(a, b) + ponto(b, c) + ponto(c, a));
  for (let k = 0; k < total; k++) {
    const face = Math.floor(k / (n * n)), resto = k - face * n * n, j = Math.floor(resto / n), i = resto - j * n;
    const c00 = canto(face, i, j), c10 = canto(face, i + 1, j), c01 = canto(face, i, j + 1), c11 = canto(face, i + 1, j + 1);
    m.area[k] = areaDoTriangulo(c00, c10, c11) + areaDoTriangulo(c00, c11, c01);
    const centro: Vetor = [d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!];
    ([[c00, c01], [c10, c11], [c00, c10], [c01, c11]] as const).forEach(([a, b], v) => {
      const o = viz[4 * k + v]!, q = 4 * k + v;
      let fora = unitario(vetorial(a, b));
      const meio = unitario(soma(a, b));
      if (ponto(fora, soma(meio, centro, -1)) < 0) fora = [-fora[0], -fora[1], -fora[2]];
      m.borda[q] = arco(a, b);
      m.distancia[q] = arco(centro, [d[3 * o]!, d[3 * o + 1]!, d[3 * o + 2]!]);
      m.saida.set(fora, 3 * q);
    });
    // Mínimos quadrados no plano que encosta na esfera neste ponto.
    const { leste, norte } = lesteNorte(centro);
    const lados = [0, 1, 2, 3].map((v) => {
      const o = viz[4 * k + v]!, p: Vetor = [d[3 * o]!, d[3 * o + 1]!, d[3 * o + 2]!];
      const a = ponto(p, leste), b = ponto(p, norte), escala = arco(centro, p) / Math.hypot(a, b);
      return [a * escala, b * escala] as const;
    });
    let aa = 0, ab = 0, bb = 0;
    for (const [a, b] of lados) { aa += a * a; ab += a * b; bb += b * b; }
    const det = aa * bb - ab * ab;
    lados.forEach(([a, b], v) => {
      m.plano.set(soma(vezes(leste, (bb * a - ab * b) / det), norte, (aa * b - ab * a) / det), 3 * (4 * k + v));
    });
  }
  prontas.set(n, m);
  return m;
}

/**
 * Inclinação do campo em cada célula (por radiano), em 3 números, sempre no
 * plano da superfície. É o plano que melhor passa pelas quatro vizinhas, o que
 * não deixa marcas nas emendas das faces.
 */
export function inclinacao({ total, viz, plano }: Malha, campo: ArrayLike<number>): Float32Array<ArrayBuffer> {
  const g = new Float32Array(3 * total);
  for (let k = 0; k < total; k++) {
    const aqui = campo[k]!;
    let x = 0, y = 0, z = 0;
    for (let q = 4 * k; q < 4 * k + 4; q++) {
      const dif = campo[viz[q]!]! - aqui;
      x += dif * plano[3 * q]!; y += dif * plano[3 * q + 1]!; z += dif * plano[3 * q + 2]!;
    }
    g[3 * k] = x; g[3 * k + 1] = y; g[3 * k + 2] = z;
  }
  return g;
}

/** Mistura cada célula com as vizinhas, `voltas` vezes. */
export function suavizar({ total, viz }: Malha, campo: Float32Array, voltas: number): Float32Array<ArrayBuffer> {
  let a = new Float32Array(campo), b = new Float32Array(total);
  for (let v = 0; v < voltas; v++) {
    for (let k = 0; k < total; k++)
      b[k] = 0.5 * a[k]! + 0.125 * (a[viz[4 * k]!]! + a[viz[4 * k + 1]!]! + a[viz[4 * k + 2]!]! + a[viz[4 * k + 3]!]!);
    [a, b] = [b, a];
  }
  return a;
}
