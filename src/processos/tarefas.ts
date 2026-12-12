/** Lista dos cálculos que podem rodar fora da tela principal. */
import { calcularCampos, type Desenho } from '../nucleo/campos';
import { sortearContinentes } from '../nucleo/continentes';
import { GRADE_MEDIA, celulaNaGradeMenor, comMoldura, tabelas, totalDeCelulas } from '../nucleo/grade';
import { sortearPlacas, type Placas } from '../nucleo/placas';
import { calcularFace, type PedidoDeFace } from '../nucleo/relevo';
import { resumir, type ResumoDoRelevo } from '../nucleo/resumo';
import { calcularRios, trechosDeRio } from '../nucleo/rios';
import type { Tarefa } from '../nucleo/tarefa';

export interface RelevoParaTela {
  n: number;
  /** Dois números por ponto, altura e profundidade do lago em metros, com moldura. */
  superficie: Float32Array<ArrayBuffer>;
  rios: Float32Array<ArrayBuffer>;
  /** Altura média na grade média, para a foto do histórico. */
  alturaMedia: Int16Array<ArrayBuffer>;
  resumo: ResumoDoRelevo;
}

export const tarefas = {
  /** Cria as tabelas fixas da grade antes de serem necessárias. Não calcula nada do planeta. */
  *preparar(o: { grades: readonly number[] }): Tarefa<null> {
    for (const n of o.grades) { tabelas.vizinhas8(n); yield 0; }
    return null;
  },

  *placas(o: { semente: string; quantidade: number; n: number }): Tarefa<Placas> {
    return sortearPlacas(o.semente, o.quantidade, o.n);
  },

  *continentes(o: { semente: string; mar: number; placas: Placas | null; n: number }) {
    return sortearContinentes(o.semente, o.mar, o.placas, o.n);
  },

  campos: (o: Desenho) => calcularCampos(o),
  face: (o: PedidoDeFace) => calcularFace(o),

  *rios(o: { semente: string; altura: Float32Array; n: number }): Tarefa<RelevoParaTela> {
    const r = yield* calcularRios(o.altura, o.n);
    const altura = comMoldura(r.altura, o.n), lago = comMoldura(r.lago, o.n);
    const superficie = new Float32Array(2 * altura.length);
    for (let k = 0; k < altura.length; k++) { superficie[2 * k] = altura[k]!; superficie[2 * k + 1] = lago[k]!; }
    return {
      n: o.n, superficie, rios: trechosDeRio(o.semente, o.n, r),
      alturaMedia: reduzir(r.altura, o.n), resumo: resumir(r, o.n),
    };
  },
};

function reduzir(altura: Float32Array, n: number): Int16Array<ArrayBuffer> {
  const soma = new Float64Array(totalDeCelulas(GRADE_MEDIA)), porCelula = (n / GRADE_MEDIA) ** 2;
  for (let k = 0; k < altura.length; k++) soma[celulaNaGradeMenor(k, n, GRADE_MEDIA)]! += altura[k]!;
  return Int16Array.from(soma, (s) => Math.round(s / porCelula));
}

export type Tarefas = typeof tarefas;
export type NomeDeTarefa = keyof Tarefas;
export type Parametros<N extends NomeDeTarefa> = Parameters<Tarefas[N]>[0];
export type Resultado<N extends NomeDeTarefa> =
  ReturnType<Tarefas[N]> extends Generator<number, infer R, void> ? R : never;

export type Pedido =
  | { tipo: 'executar'; id: number; nome: NomeDeTarefa; parametros: unknown }
  | { tipo: 'cancelar'; id: number };

export type Resposta =
  | { tipo: 'progresso'; id: number; valor: number }
  | { tipo: 'resultado'; id: number; valor: unknown }
  | { tipo: 'erro'; id: number; mensagem: string };
