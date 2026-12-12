/** Lista dos cálculos que podem rodar fora da tela principal. */
import { comMoldura } from '../nucleo/grade';
import { gerarRelevoDeTeste, type OpcoesRelevoDeTeste } from '../nucleo/relevoDeTeste';
import type { Tarefa } from '../nucleo/tarefa';

export interface RelevoParaTela {
  n: number;
  /** Altura em metros, com a moldura que evita emendas entre as faces. */
  alturaComMoldura: Float32Array<ArrayBuffer>;
}

export const tarefas = {
  *relevoDeTeste(opcoes: OpcoesRelevoDeTeste): Tarefa<RelevoParaTela> {
    const relevo = yield* gerarRelevoDeTeste(opcoes);
    return {
      n: relevo.n,
      alturaComMoldura: comMoldura(relevo.altura, relevo.n) as Float32Array<ArrayBuffer>,
    };
  },
};

export type Tarefas = typeof tarefas;
export type NomeDeTarefa = keyof Tarefas;
export type Parametros<N extends NomeDeTarefa> = Parameters<Tarefas[N]>[0];
export type Resultado<N extends NomeDeTarefa> =
  ReturnType<Tarefas[N]> extends Tarefa<infer R> ? R : never;

export type Pedido =
  | { tipo: 'executar'; id: number; nome: NomeDeTarefa; parametros: unknown }
  | { tipo: 'cancelar'; id: number };

export type Resposta =
  | { tipo: 'progresso'; id: number; valor: number }
  | { tipo: 'resultado'; id: number; valor: unknown }
  | { tipo: 'erro'; id: number; mensagem: string };
