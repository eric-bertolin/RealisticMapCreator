import type { NomeDeTarefa, Parametros, Pedido, Resposta, Resultado } from './tarefas';

interface Espera {
  resolver(valor: unknown): void;
  rejeitar(erro: Error): void;
  aoProgredir?: ((valor: number) => void) | undefined;
}

export interface OpcoesDeExecucao {
  aoProgredir?: (valor: number) => void;
  sinal?: AbortSignal;
  /** Memórias entregues ao processo sem cópia: deixam de valer aqui. */
  transferir?: ArrayBuffer[];
}

export const foiCancelado = (erro: unknown): boolean =>
  erro instanceof DOMException && erro.name === 'AbortError';

/** Envia cálculos para um processo separado e devolve o resultado. */
export class Processador {
  #trabalhador: Worker;
  #esperas = new Map<number, Espera>();
  #proximo = 1;

  constructor() {
    this.#trabalhador = new Worker(new URL('./trabalhador.ts', import.meta.url), { type: 'module' });
    this.#trabalhador.onmessage = (e: MessageEvent<Resposta>) => this.#receber(e.data);
    this.#trabalhador.onerror = (e) => {
      for (const espera of this.#esperas.values()) espera.rejeitar(new Error(e.message));
      this.#esperas.clear();
    };
  }

  executar<N extends NomeDeTarefa>(
    nome: N, parametros: Parametros<N>, { aoProgredir, sinal, transferir }: OpcoesDeExecucao = {},
  ): Promise<Resultado<N>> {
    const id = this.#proximo++;
    return new Promise<Resultado<N>>((resolver, rejeitar) => {
      const cancelar = () => {
        if (!this.#esperas.delete(id)) return;
        this.#enviar({ tipo: 'cancelar', id });
        rejeitar(new DOMException('Cálculo cancelado', 'AbortError'));
      };
      if (sinal?.aborted) {
        rejeitar(new DOMException('Cálculo cancelado', 'AbortError'));
        return;
      }
      const encerrar = () => sinal?.removeEventListener('abort', cancelar);
      this.#esperas.set(id, {
        resolver: (v) => { encerrar(); resolver(v as Resultado<N>); },
        rejeitar: (e) => { encerrar(); rejeitar(e); },
        aoProgredir,
      });
      sinal?.addEventListener('abort', cancelar, { once: true });
      this.#enviar({ tipo: 'executar', id, nome, parametros }, transferir);
    });
  }

  encerrar(): void {
    this.#trabalhador.terminate();
    for (const e of this.#esperas.values())
      e.rejeitar(new DOMException('Cálculo cancelado', 'AbortError'));
    this.#esperas.clear();
  }

  #enviar(pedido: Pedido, transferir: ArrayBuffer[] = []): void { this.#trabalhador.postMessage(pedido, transferir); }

  #receber(r: Resposta): void {
    const espera = this.#esperas.get(r.id);
    if (!espera) return;
    if (r.tipo === 'progresso') { espera.aoProgredir?.(r.valor); return; }
    this.#esperas.delete(r.id);
    if (r.tipo === 'resultado') espera.resolver(r.valor);
    else espera.rejeitar(new Error(r.mensagem));
  }
}
