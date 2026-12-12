import { criarExecutor } from './executor';
import type { Pedido } from './tarefas';

const escopo = self as unknown as {
  onmessage: ((e: MessageEvent<Pedido>) => void) | null;
  postMessage(mensagem: unknown, transferir?: Transferable[]): void;
};
const executar = criarExecutor((r, transferir = []) => escopo.postMessage(r, transferir));
escopo.onmessage = (e) => void executar(e.data);
