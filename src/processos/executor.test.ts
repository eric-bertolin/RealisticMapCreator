import { expect, it } from 'vitest';
import { criarExecutor } from './executor';
import type { RelevoParaTela, Resposta } from './tarefas';

const pedido = (id: number, n: number) => ({
  tipo: 'executar' as const, id, nome: 'relevoDeTeste' as const,
  parametros: { semente: 's', n, agua: 0.7 },
});

it('entrega o resultado sem copiar a memória', async () => {
  const respostas: [Resposta, ArrayBuffer[] | undefined][] = [];
  await criarExecutor((r, t) => respostas.push([r, t]))(pedido(1, 16));
  const [ultima, transferir] = respostas.at(-1)!;
  if (ultima.tipo !== 'resultado') throw new Error(ultima.tipo);
  const valor = ultima.valor as RelevoParaTela;
  expect(valor.alturaComMoldura).toHaveLength(6 * 18 * 18);
  expect(transferir).toEqual([valor.alturaComMoldura.buffer]);
});

it('avisa o progresso e para quando é cancelado', async () => {
  const respostas: Resposta[] = [];
  const executar = criarExecutor((r) => {
    respostas.push(r);
    if (r.tipo === 'progresso') void executar({ tipo: 'cancelar', id: 2 });
  });
  await executar(pedido(2, 512));
  expect(respostas.map((r) => r.tipo)).toEqual(['progresso']);
});
