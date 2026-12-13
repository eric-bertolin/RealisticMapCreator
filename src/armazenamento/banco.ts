/** Salvamento no banco de dados do navegador (IndexedDB). */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { ErroDeSave, blocosCitados, migrar, type Bloco, type Blocos, type Save } from './formato';

/** O programa de PC poderá trocar esta parte por arquivos. */
export interface Armazenamento {
  abrirUltimo(): Promise<Save | null>;
  /** Os mapas são lidos por planeta, quando ele é aberto: com a história, cada um pode ocupar 10 MB. */
  lerBlocos(save: string, ids: readonly string[]): Promise<Blocos>;
  gravar(save: Save, blocos: Blocos): Promise<void>;
}

interface Estrutura extends DBSchema {
  saves: { key: string; value: Save };
  /** A chave junta o save e o bloco: [save, bloco]. */
  blocos: { key: [string, string]; value: Bloco };
}

export class Banco implements Armazenamento {
  #banco: Promise<IDBPDatabase<Estrutura>> | undefined;

  #abrir(): Promise<IDBPDatabase<Estrutura>> {
    return (this.#banco ??= openDB<Estrutura>('realistic-map-creator', 1, {
      upgrade(b) { b.createObjectStore('saves', { keyPath: 'id' }); b.createObjectStore('blocos'); },
    }));
  }

  async abrirUltimo() {
    const banco = await this.#abrir();
    const saves = await banco.getAll('saves');
    const ultimo = saves.sort((a, b) => a.alteradoEm.localeCompare(b.alteradoEm)).at(-1);
    return ultimo ? migrar(ultimo) : null;
  }

  async lerBlocos(save: string, ids: readonly string[]) {
    const banco = await this.#abrir(), blocos: Blocos = new Map();
    for (const id of ids) {
      const bloco = await banco.get('blocos', [save, id]);
      if (!bloco) throw new ErroDeSave('incompleto', id);
      blocos.set(id, bloco);
    }
    return blocos;
  }

  /** Grava só os blocos novos e apaga os que o save deixou de citar, tudo de uma vez. */
  async gravar(save: Save, blocos: Blocos): Promise<void> {
    const transacao = (await this.#abrir()).transaction(['saves', 'blocos'], 'readwrite');
    const guardados = transacao.objectStore('blocos');
    const chaves = await guardados.getAllKeys(IDBKeyRange.bound([save.id], [save.id, []]));
    const antigos = new Set(chaves.map(([, id]) => id));
    const citados = new Set(blocosCitados(save).map((r) => r.id));
    const pedidos: Promise<unknown>[] = [transacao.objectStore('saves').put(save)];
    for (const id of citados) {
      if (antigos.has(id)) continue;
      const bloco = blocos.get(id);
      // Sem o mapa, o save ficaria quebrado: é melhor manter o anterior.
      if (!bloco) { transacao.abort(); await Promise.allSettled([...pedidos, transacao.done]); throw new ErroDeSave('incompleto', id); }
      pedidos.push(guardados.put(bloco, [save.id, id]));
    }
    for (const id of antigos) if (!citados.has(id)) pedidos.push(guardados.delete([save.id, id]));
    await Promise.all([...pedidos, transacao.done]);
  }
}
