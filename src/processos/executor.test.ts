import { expect, it } from 'vitest';
import { sortearDesenho } from '../nucleo/apoioDeTeste';
import { calcularCampos } from '../nucleo/campos';
import { concluir } from '../nucleo/tarefa';
import { criarExecutor } from './executor';
import type { Resposta } from './tarefas';

const { campos, marcos } = concluir(calcularCampos(sortearDesenho('s', { n: 32 })));
const pedido = (id: number, n: number) => ({
  tipo: 'executar' as const, id, nome: 'face' as const,
  parametros: { semente: 's', ilhas: true, campos, marcos, n, face: 0 },
});

it('entrega o resultado sem copiar a memória', async () => {
  const respostas: [Resposta, ArrayBuffer[] | undefined][] = [];
  await criarExecutor((r, t) => respostas.push([r, t]))(pedido(1, 16));
  const [ultima, transferir] = respostas.at(-1)!;
  if (ultima.tipo !== 'resultado') throw new Error(ultima.tipo);
  const valor = ultima.valor as Float32Array;
  expect(valor).toHaveLength(16 * 16);
  expect(transferir).toEqual([valor.buffer]);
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
