/** Linhas que seguem um campo de velocidades, finas no começo e grossas na ponta. */
import { comMoldura, criarAmostra, ler, localizar, type Vetor } from '../nucleo/grade';
import { NUMEROS_POR_TRECHO } from '../nucleo/rios';

export interface OpcoesDasLinhas {
  quantidade: number;
  /** Velocidade que dá o comprimento máximo, e abaixo da qual a linha não aparece. */
  cheia: number;
  minima: number;
  /** Comprimento máximo, em radianos. */
  comprimento: number;
}
const PASSOS = 9;

/**
 * `campo` tem 3 números por célula. Devolve trechos no formato das fitas. O
 * último número é a força na ponta (0 a 1), negativa quando o fluxo vai para o equador.
 */
export function tracarLinhas(campo: Float32Array, n: number, o: OpcoesDasLinhas): Float32Array<ArrayBuffer> {
  const partes = [0, 1, 2].map((e) => comMoldura(Float32Array.from({ length: 6 * n * n }, (_, k) => campo[3 * k + e]!), n));
  const a = criarAmostra(), trechos: number[] = [];
  const passoMaximo = o.comprimento / PASSOS;
  for (let i = 0; i < o.quantidade; i++) {
    const y0 = 1 - (2 * i + 1) / o.quantidade, r = Math.sqrt(1 - y0 * y0), angulo = i * Math.PI * (3 - Math.sqrt(5));
    let p: Vetor = [r * Math.cos(angulo), y0, r * Math.sin(angulo)];
    const caminho: number[] = [];
    let paraOPolo = 0;
    for (let passo = 0; passo < PASSOS; passo++) {
      localizar(n, p[0], p[1], p[2], a);
      const v: Vetor = [ler(partes[0]!, a), ler(partes[1]!, a), ler(partes[2]!, a)];
      const rapidez = Math.hypot(...v);
      if (rapidez < o.minima) break;
      const anda = (passoMaximo * Math.min(1, Math.sqrt(rapidez / o.cheia))) / rapidez;
      const x = p[0] + v[0] * anda, y = p[1] + v[1] * anda, z = p[2] + v[2] * anda, t = Math.hypot(x, y, z);
      const q: Vetor = [x / t, y / t, z / t];
      paraOPolo += Math.abs(q[1]) - Math.abs(p[1]);
      caminho.push(...p, 0, ...q, 0, (passo + 1) / PASSOS);
      p = q;
    }
    if (caminho.length < 3 * NUMEROS_POR_TRECHO) continue;
    if (paraOPolo < 0) for (let k = 8; k < caminho.length; k += NUMEROS_POR_TRECHO) caminho[k] = -caminho[k]!;
    for (const v of caminho) trechos.push(v);
  }
  return Float32Array.from(trechos);
}
