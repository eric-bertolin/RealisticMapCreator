/**
 * Última etapa: o clima em cada ponto da grade fina e a cor que ele dá ao
 * planeta, com e sem vegetação. Cada face é calculada sozinha.
 */
import { CLIMAS, LISTA_DE_BIOMAS, classificar, type Bioma } from './climas';
import { DIAS_DO_MES, GRADE_DO_CLIMA, evaporacaoDoAno } from './clima';
import { CLIMA, type CondicoesDoPlaneta } from './constantes';
import { degrau, limitar, mistura } from './esfera';
import { comMoldura, criarAmostra, direcaoDaCelula, ler, localizar, totalDeCelulas } from './grade';
import { biomasDaFace } from './retoques';
import type { Tarefa } from './tarefa';

export interface PedidoDaSuperficie {
  n: number;
  face: number;
  /** Altura da superfície da face, em metros, com os lagos cheios. Zero ou menos é mar. */
  altura: Float32Array;
  /** 12 meses, ao nível do mar, na grade do clima, em °C. */
  temperatura: Float32Array;
  /** 12 meses, em mm por dia. */
  chuva: Float32Array;
  condicoes: CondicoesDoPlaneta;
  /** Biomas forçados no God Mode, na grade média: 0 é o calculado, b + 1 é `LISTA_DE_BIOMAS[b]`. */
  bioma?: Uint8Array | null;
}

export interface Superficie {
  /** Posição em CLIMAS. Zero no mar. */
  clima: Uint8Array<ArrayBuffer>;
  /** Três números por ponto: raiz da cor, de 0 a 255, para guardar bem os tons escuros. */
  vida: Uint8Array<ArrayBuffer>;
  esteril: Uint8Array<ArrayBuffer>;
  /** Bioma forçado de cada ponto, como em `PedidoDaSuperficie.bioma`. Nulo se nenhum foi. */
  forcado: Uint8Array<ArrayBuffer> | null;
}

const GELO = CLIMAS.indexOf('EF');

export function* calcularSuperficie(o: PedidoDaSuperficie): Tarefa<Superficie> {
  const { n, face, altura } = o, g = GRADE_DO_CLIMA, origem = totalDeCelulas(g);
  const meses = (campo: Float32Array) =>
    Array.from({ length: 12 }, (_, m) => comMoldura(campo.subarray(m * origem, (m + 1) * origem), g));
  const temperatura = meses(o.temperatura), chuva = meses(o.chuva);
  const porMetro = (CLIMA.quedaPorKm * o.condicoes.gravidade) / 1000;
  const clima = new Uint8Array(n * n), vida = new Uint8Array(3 * n * n), esteril = new Uint8Array(3 * n * n);
  const d: [number, number, number] = [0, 0, 0], a = criarAmostra();
  const t = new Float64Array(12), p = new Float64Array(12), cor: Cor = [0, 0, 0];
  const forcado = o.bioma ? biomasDaFace(o.bioma, n, face) : null;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i, h = altura[k]!;
      if (h <= 0) continue;
      direcaoDaCelula(n, face, i, j, d);
      localizar(g, d[0], d[1], d[2], a);
      let media = 0, ano = 0, quente = -Infinity;
      for (let m = 0; m < 12; m++) {
        t[m] = ler(temperatura[m]!, a) - porMetro * h;
        p[m] = Math.max(0, ler(chuva[m]!, a)) * DIAS_DO_MES;
        media += t[m]! / 12; ano += p[m]!;
        if (t[m]! > quente) quente = t[m]!;
      }
      const c = (clima[k] = classificar(t, p));
      const umidade = ano / Math.max(60, evaporacaoDoAno(t));
      // Sem nenhuma chuva nem neve, o lugar frio fica com a rocha à mostra.
      const coberto = c === GELO && ano > 1;
      const bioma = forcado?.[k] ? LISTA_DE_BIOMAS[forcado[k]! - 1] : undefined;
      // O bioma forçado tem a cor própria, e a neve do mês frio continua por cima, no globo.
      if (bioma) copiar(cor, COR_DO_BIOMA[bioma]);
      else {
        corComVida(cor, umidade, media, quente);
        if (coberto) misturar(cor, BRANCO, 1);
      }
      guardar(vida, k, cor);
      corSemVida(cor, umidade, media);
      if (coberto) misturar(cor, BRANCO, 1);
      guardar(esteril, k, cor);
    }
    if ((j & 15) === 15) yield (j + 1) / n;
  }
  if (forcado) for (let k = 0; k < forcado.length; k++) if (altura[k]! <= 0) forcado[k] = 0;
  return { clima, vida, esteril, forcado: forcado?.some((v) => v > 0) ? forcado as Uint8Array<ArrayBuffer> : null };
}

type Cor = [number, number, number];
/** Cores em luz linear, escolhidas a partir de imagens de satélite da Terra. */
const AREIA: Cor = [0.5, 0.35, 0.18], PEDRA_FRIA: Cor = [0.33, 0.27, 0.2], SOLO: Cor = [0.2, 0.135, 0.08];
const CAPIM_SECO: Cor = [0.29, 0.25, 0.1], CAMPO: Cor = [0.15, 0.2, 0.06], TUNDRA: Cor = [0.19, 0.17, 0.1];
const MATA_TROPICAL: Cor = [0.03, 0.095, 0.022], MATA_TEMPERADA: Cor = [0.06, 0.125, 0.035], TAIGA: Cor = [0.04, 0.08, 0.04];
const FERRUGEM: Cor = [0.4, 0.23, 0.12], CINZA: Cor = [0.24, 0.22, 0.2], LAVADO: Cor = [0.17, 0.13, 0.1], BRANCO: Cor = [0.78, 0.83, 0.88];

const meio = (a: Cor, b: Cor, t = 0.5): Cor => [mistura(a[0], b[0], t), mistura(a[1], b[1], t), mistura(a[2], b[2], t)];
/** Cor de cada bioma forçado: a que o próprio clima daria, num lugar típico dele. */
const COR_DO_BIOMA: Record<Bioma, Cor> = {
  florestaTropical: MATA_TROPICAL, savana: meio(CAPIM_SECO, CAMPO), desertoQuente: AREIA, desertoFrio: PEDRA_FRIA,
  estepe: CAPIM_SECO, mediterraneo: meio(CAMPO, MATA_TEMPERADA, 0.4), florestaSubtropical: meio(MATA_TROPICAL, MATA_TEMPERADA),
  florestaTemperada: MATA_TEMPERADA, florestaMista: meio(MATA_TEMPERADA, TAIGA), taiga: TAIGA, tundra: TUNDRA, gelo: BRANCO,
};

function misturar(cor: Cor, outra: Cor, t: number): void {
  for (let e = 0; e < 3; e++) cor[e] = mistura(cor[e]!, outra[e]!, t);
}
const copiar = (cor: Cor, de: Cor): void => { cor[0] = de[0]; cor[1] = de[1]; cor[2] = de[2]; };

/** `umidade` é a chuva dividida pela evaporação possível. */
function corComVida(cor: Cor, umidade: number, media: number, quente: number): void {
  copiar(cor, PEDRA_FRIA);
  misturar(cor, AREIA, degrau(8, 20, media));
  misturar(cor, CAPIM_SECO, degrau(0.1, 0.3, umidade));
  misturar(cor, CAMPO, degrau(0.3, 0.6, umidade));
  const mata: Cor = [0, 0, 0];
  copiar(mata, TAIGA);
  misturar(mata, MATA_TEMPERADA, degrau(2, 9, media));
  misturar(mata, MATA_TROPICAL, degrau(16, 24, media));
  misturar(cor, mata, degrau(0.5, 1.05, umidade));
  // Sem um mês de calor, não crescem árvores.
  misturar(cor, TUNDRA, degrau(12, 8, quente) * degrau(0.05, 0.3, umidade));
  misturar(cor, CINZA, degrau(4, 0, quente));
}

function corSemVida(cor: Cor, umidade: number, media: number): void {
  copiar(cor, CINZA);
  misturar(cor, FERRUGEM, degrau(0, 18, media));
  misturar(cor, AREIA, degrau(0.2, 0.05, umidade) * degrau(8, 20, media) * 0.7);
  misturar(cor, LAVADO, degrau(0.4, 1.4, umidade) * 0.8);
  misturar(cor, SOLO, degrau(1, 2, umidade) * 0.4);
}

function guardar(saida: Uint8Array, k: number, cor: Cor): void {
  for (let e = 0; e < 3; e++) saida[3 * k + e] = Math.round(255 * Math.sqrt(limitar(cor[e]!, 0, 1)));
}
