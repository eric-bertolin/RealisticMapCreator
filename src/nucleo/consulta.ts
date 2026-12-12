/** Clima de um ponto qualquer do planeta, lido dos mesmos dados que o globo e o mapa mostram. */
import { DIAS_DO_MES, GRADE_DO_CLIMA } from './clima';
import { CLIMA, type CondicoesDoPlaneta } from './constantes';
import { celulaDaDirecao, comMoldura, criarAmostra, ler, localizar, totalDeCelulas, type Vetor } from './grade';

export interface DadosDoPlaneta {
  n: number;
  /** Altura da superfície na grade `n`; zero ou menos é mar. */
  nivel: Float32Array;
  /** Clima de cada ponto em `vida`, no quarto número, com moldura. */
  vida: Uint8Array;
  temperatura: Float32Array;
  chuva: Float32Array;
}

export interface Ponto {
  /** Graus. Norte e leste são positivos. */
  latitude: number;
  longitude: number;
  /** Metros. Negativa no mar. */
  altura: number;
  /** Posição em CLIMAS. Zero no mar. */
  clima: number;
  /** 12 meses, em °C na superfície e em mm. */
  temperatura: number[];
  chuva: number[];
}

/** Para ler muitos pontos do mesmo planeta sem repetir a preparação. */
export function prepararConsulta(o: DadosDoPlaneta, c: CondicoesDoPlaneta): (d: Vetor) => Ponto {
  const total = totalDeCelulas(GRADE_DO_CLIMA), a = criarAmostra();
  const meses = (campo: Float32Array) =>
    Array.from({ length: 12 }, (_, m) => comMoldura(campo.subarray(m * total, (m + 1) * total), GRADE_DO_CLIMA));
  const temperatura = meses(o.temperatura), chuva = meses(o.chuva);
  return (d) => {
    const k = celulaDaDirecao(o.n, ...d), porFace = o.n * o.n, face = Math.floor(k / porFace), resto = k - face * porFace;
    const j = Math.floor(resto / o.n), i = resto - j * o.n, m = o.n + 2, altura = o.nivel[k]!;
    const queda = (CLIMA.quedaPorKm * c.gravidade * Math.max(0, altura)) / 1000;
    localizar(GRADE_DO_CLIMA, ...d, a);
    return {
      latitude: (Math.asin(d[1]) * 180) / Math.PI, longitude: (Math.atan2(-d[2], d[0]) * 180) / Math.PI,
      altura, clima: o.vida[4 * (face * m * m + (j + 1) * m + i + 1) + 3]!,
      temperatura: temperatura.map((campo) => ler(campo, a) - queda),
      chuva: chuva.map((campo) => Math.max(0, ler(campo, a)) * DIAS_DO_MES),
    };
  };
}
