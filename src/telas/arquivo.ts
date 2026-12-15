import type { Baixado } from '../estado/biblioteca.svelte';

/** Entrega um arquivo ao usuário, na pasta de downloads do navegador. */
export function entregar({ nome, bytes }: Baixado, extensao = 'galaxia'): void {
  // O Windows não aceita estes sinais, nem ponto ou espaço no fim.
  const limpo = nome.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/[. ]+$/, '').trim() || 'galaxia';
  const endereco = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }));
  const ligacao = document.createElement('a');
  ligacao.href = endereco;
  ligacao.download = `${limpo}.${extensao}`;
  ligacao.click();
  setTimeout(() => URL.revokeObjectURL(endereco), 60_000);
}
