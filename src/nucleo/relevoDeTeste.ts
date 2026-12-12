/**
 * Relevo sorteado só para a parte 1 do plano, sem base física.
 * Será substituído na parte 2 pelo relevo calculado a partir das placas.
 */
import { direcaoDaCelula, direcoes, totalDeCelulas } from './grade';
import { criarRuido, cristas, fractal } from './ruido';
import { criarSorteio } from './sorteio';
import type { Tarefa } from './tarefa';

export interface OpcoesRelevoDeTeste {
  semente: string;
  /** Células por lado de cada face. */
  n: number;
  /** Parte da superfície coberta por água, de 0 a 1. */
  agua: number;
}

export interface RelevoDeTeste {
  n: number;
  /** Altura em metros em relação ao nível do mar. */
  altura: Float32Array;
}

const mistura = (a: number, b: number, t: number) => a + (b - a) * t;
const degrau = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function* gerarRelevoDeTeste(o: OpcoesRelevoDeTeste): Tarefa<RelevoDeTeste> {
  const base = criarRuido(criarSorteio(o.semente, 'teste/continentes'));
  const torcao = criarRuido(criarSorteio(o.semente, 'teste/torcao'));
  const serra = criarRuido(criarSorteio(o.semente, 'teste/montanhas'));

  const continente = (x: number, y: number, z: number, oitavas: number) => {
    const t = 0.35;
    const tx = fractal(torcao, x * 1.7 + 5.2, y * 1.7, z * 1.7, 3);
    const ty = fractal(torcao, x * 1.7, y * 1.7 + 9.1, z * 1.7, 3);
    const tz = fractal(torcao, x * 1.7, y * 1.7, z * 1.7 + 2.8, 3);
    return fractal(base, (x + t * tx) * 1.3, (y + t * ty) * 1.3, (z + t * tz) * 1.3, oitavas);
  };

  // O nível do mar sai de uma amostra fixa, para ser igual em qualquer grade.
  const amostra = direcoes(24);
  const valores = new Float32Array(amostra.length / 3);
  for (let k = 0; k < valores.length; k++)
    valores[k] = continente(amostra[3 * k]!, amostra[3 * k + 1]!, amostra[3 * k + 2]!, 9);
  valores.sort();
  const posicao = Math.min(valores.length - 1, Math.max(0, Math.round(o.agua * valores.length)));
  const nivelDoMar =
    o.agua <= 0 ? valores[0]! - 0.1 : o.agua >= 1 ? valores.at(-1)! + 0.1 : valores[posicao]!;

  const altura = new Float32Array(totalDeCelulas(o.n));
  const d: [number, number, number] = [0, 0, 0];
  let k = 0;
  for (let face = 0; face < 6; face++)
    for (let j = 0; j < o.n; j++) {
      for (let i = 0; i < o.n; i++) {
        direcaoDaCelula(o.n, face, i, j, d);
        const [x, y, z] = d;
        const c = continente(x, y, z, 9) - nivelDoMar;
        if (c > 0) {
          const interior = degrau(0, 0.16, c);
          const faixa = degrau(0.02, 0.3, fractal(serra, x * 1.6 + 3, y * 1.6, z * 1.6, 2));
          const montanha = cristas(serra, x * 5, y * 5, z * 5, 7);
          const colinas = fractal(serra, x * 14, y * 14, z * 14, 6);
          altura[k++] = Math.max(1, c * 2200 + interior * (250 + colinas * 900 + faixa * montanha * 7000));
        } else {
          const plataforma = degrau(0, -0.05, c);
          const fundo = 3800 + 1100 * fractal(serra, x * 6, y * 6, z * 6, 5);
          altura[k++] = mistura(c * 4000, -fundo, plataforma);
        }
      }
      if (j % 8 === 7) yield (face + (j + 1) / o.n) / 6;
    }
  return { n: o.n, altura };
}
