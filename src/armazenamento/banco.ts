/** Salvamento no banco de dados do navegador (IndexedDB). */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Galaxia } from '../nucleo/galaxia';
import { ErroDeSave, blocosCitados, migrar, type Bloco, type Blocos, type MotivoDoErro, type Save } from './formato';

/** O que a lista mostra de cada galáxia salva. */
export interface ItemSalvo {
  id: string;
  nome: string;
  alteradoEm: string;
  /** Nulo quando o save não pode ser aberto. */
  galaxia: Galaxia | null;
  sistemas: number;
  planetas: number;
  problema: MotivoDoErro | null;
}

/** O programa de PC poderá trocar esta parte por arquivos. */
export interface Armazenamento {
  /** Da mais nova para a mais antiga, inclusive as que não podem ser abertas. */
  listar(): Promise<ItemSalvo[]>;
  abrir(id: string): Promise<Save>;
  excluir(id: string): Promise<void>;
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

  async listar() {
    const saves = await (await this.#abrir()).getAll('saves');
    return saves.map((lido): ItemSalvo => {
      const { id, nome, alteradoEm } = lido;
      try {
        const { galaxia, sistemas } = migrar(lido);
        return { id, nome, alteradoEm, galaxia, sistemas: sistemas.length, planetas: sistemas.reduce((n, s) => n + s.planetas.length, 0), problema: null };
      } catch (e) {
        return { id, nome: String(nome), alteradoEm: String(alteradoEm), galaxia: null, sistemas: 0, planetas: 0, problema: e instanceof ErroDeSave ? e.motivo : 'invalido' };
      }
    }).sort((a, b) => b.alteradoEm.localeCompare(a.alteradoEm));
  }

  async abrir(id: string) {
    const save = await (await this.#abrir()).get('saves', id);
    if (!save) throw new ErroDeSave('incompleto', id);
    return migrar(save);
  }

  async excluir(id: string) {
    const transacao = (await this.#abrir()).transaction(['saves', 'blocos'], 'readwrite');
    await Promise.all([
      transacao.objectStore('saves').delete(id), transacao.objectStore('blocos').delete(IDBKeyRange.bound([id], [id, []])), transacao.done,
    ]);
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

/** Pede ao navegador para não apagar os dados quando faltar espaço. Pode ser recusado, sem aviso. */
export async function protegerDados(): Promise<void> {
  try { if (!(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* o programa funciona igual */ }
}
export async function espacoUsado(): Promise<{ bytes: number; protegido: boolean } | null> {
  try { return { bytes: (await navigator.storage.estimate()).usage ?? 0, protegido: await navigator.storage.persisted() }; } catch { return null; }
}
