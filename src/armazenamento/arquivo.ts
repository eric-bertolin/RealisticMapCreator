/** Save em um único arquivo compactado, para baixar e abrir de novo. */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  ErroDeSave, TIPOS_DE_BLOCO, blocosCitados, migrar, type Bloco, type Blocos, type Save,
} from './formato';

const TEXTO = 'galaxia.json';
const caminho = (id: string) => `blocos/${id}.bin`;

/** Só os blocos citados pelo save entram no arquivo. Os números vão em little-endian. */
export function paraArquivo(save: Save, blocos: Blocos): Uint8Array {
  const arquivos: Record<string, Uint8Array> = { [TEXTO]: strToU8(JSON.stringify(save)) };
  for (const { id } of blocosCitados(save)) {
    const bloco = blocos.get(id);
    if (!bloco) throw new ErroDeSave('incompleto', id);
    arquivos[caminho(id)] = new Uint8Array(bloco.buffer, bloco.byteOffset, bloco.byteLength);
  }
  return zipSync(arquivos, { level: 6 });
}

export function deArquivo(bytes: Uint8Array): { save: Save; blocos: Blocos } {
  let arquivos: Record<string, Uint8Array>;
  let lido: unknown;
  try {
    arquivos = unzipSync(bytes);
    lido = JSON.parse(strFromU8(arquivos[TEXTO]!));
  } catch {
    throw new ErroDeSave('invalido');
  }
  const save = migrar(lido);
  const blocos: Blocos = new Map();
  for (const { id, tipo, tamanho } of blocosCitados(save)) {
    const dados = arquivos[caminho(id)];
    const Classe = TIPOS_DE_BLOCO[tipo];
    if (!dados || !Classe || dados.byteLength !== tamanho * Classe.BYTES_PER_ELEMENT)
      throw new ErroDeSave('incompleto', id);
    // A cópia garante o alinhamento que as listas de números exigem.
    blocos.set(id, new Classe(dados.slice().buffer) as Bloco);
  }
  return { save, blocos };
}
