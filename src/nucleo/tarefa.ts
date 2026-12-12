/**
 * Uma tarefa é um cálculo longo que avisa o progresso (0 a 1) a cada pausa.
 * Nas pausas ela pode ser interrompida. Nos testes, roda direto com `concluir`.
 */
export type Tarefa<R> = Generator<number, R, void>;

export function concluir<R>(tarefa: Tarefa<R>): R {
  for (;;) {
    const passo = tarefa.next();
    if (passo.done) return passo.value;
  }
}
