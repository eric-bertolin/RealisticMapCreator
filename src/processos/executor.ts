import type { Tarefa } from '../nucleo/tarefa';
import { tarefas, type Pedido, type Resposta } from './tarefas';

/** Tempo de cálculo entre duas pausas. Nas pausas chegam os cancelamentos. */
const FATIA_MS = 30;

/** Dá ao processo a chance de receber mensagens, sem a espera mínima do setTimeout. */
const pausa = (): Promise<void> =>
  new Promise((continuar) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); continuar(); };
    port2.postMessage(null);
  });

/** Memórias que podem ser entregues à tela sem cópia. */
function transferiveis(valor: unknown, achados = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(valor)) {
    if (valor.buffer instanceof ArrayBuffer) achados.add(valor.buffer);
  } else if (valor && typeof valor === 'object') {
    for (const item of Object.values(valor)) transferiveis(item, achados);
  }
  return achados;
}

export function criarExecutor(responder: (r: Resposta, transferir?: ArrayBuffer[]) => void) {
  const ativas = new Set<number>();

  return async (pedido: Pedido): Promise<void> => {
    const { id } = pedido;
    if (pedido.tipo === 'cancelar') { ativas.delete(id); return; }
    ativas.add(id);
    try {
      const tarefa = tarefas[pedido.nome](pedido.parametros as never) as Tarefa<unknown>;
      let inicio = performance.now();
      for (;;) {
        const passo = tarefa.next();
        if (passo.done) {
          responder({ tipo: 'resultado', id, valor: passo.value }, [...transferiveis(passo.value)]);
          return;
        }
        if (performance.now() - inicio < FATIA_MS) continue;
        responder({ tipo: 'progresso', id, valor: passo.value });
        await pausa();
        if (!ativas.has(id)) return;
        inicio = performance.now();
      }
    } catch (erro) {
      responder({ tipo: 'erro', id, mensagem: erro instanceof Error ? erro.message : String(erro) });
    } finally {
      ativas.delete(id);
    }
  };
}
