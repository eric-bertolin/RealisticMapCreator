/** Busca as tabelas de radiação, só quando são usadas pela primeira vez. */
import { unzlibSync } from 'fflate';
import { lerTabela, type TabelasDeRadiacao } from '../nucleo/radiacao';
import calor from '../dados/calor.bin?url';
import sol from '../dados/luz-Sol.bin?url';
import fria from '../dados/luz-3000K.bin?url';

let pedido: Promise<TabelasDeRadiacao> | undefined;

/** A tabela de 2600 K fica guardada: nenhuma estrela dos controles é tão fria. */
export function buscarTabelas(): Promise<TabelasDeRadiacao> {
  return (pedido ??= Promise.all([calor, sol, fria].map(async (endereco) => {
    const resposta = await fetch(endereco);
    if (!resposta.ok) throw new Error(`${resposta.status} ${endereco}`);
    return unzlibSync(new Uint8Array(await resposta.arrayBuffer()));
  })).then(([c, s, f]) => ({ calor: lerTabela(c!, 'calor'), sol: lerTabela(s!, 'luz'), fria: lerTabela(f!, 'luz') }))
    .catch((erro: unknown) => { pedido = undefined; throw erro; }));
}
